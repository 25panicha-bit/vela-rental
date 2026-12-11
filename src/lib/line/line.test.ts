// ทดสอบจำลองทั้งหมด: ไม่เรียก LINE จริง ไม่แตะฐานข้อมูลจริง (fetch และ store เป็นของปลอม)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyLineSignature } from "./signature.ts";
import { handleLineWebhook, parseActionableLineMessages } from "./webhook.ts";
import { pushText, replyText, LINE_PUSH_URL, LINE_REPLY_URL } from "./client.ts";
import { dispatchQueuedNotifications, type NotificationStore, type QueuedNotification } from "./dispatcher.ts";
import { DELIVERY_QUOTE_NOTIFICATION, renderNotification } from "./messages.ts";
import { verifyLineIdToken } from "./login.ts";
import { getLineAiConfig, getMessagingConfig } from "./config.ts";

const SECRET = "test-channel-secret-not-real";
const TOKEN = "test-access-token-not-real";
const USER = "U" + "a".repeat(32);
const sign = (body: string, secret = SECRET) => createHmac("sha256", secret).update(body).digest("base64");
const config = { channelSecret: SECRET, accessToken: TOKEN, sendingEnabled: true };

test("delivery quote shows the exact fee and a booking link preserving the item, dates, and delivery method", (t) => {
  const oldLiffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID;
  t.after(() => {
    if (oldLiffId === undefined) delete process.env.NEXT_PUBLIC_LINE_LIFF_ID;
    else process.env.NEXT_PUBLIC_LINE_LIFF_ID = oldLiffId;
  });
  process.env.NEXT_PUBLIC_LINE_LIFF_ID = "1234567890-abc123";
  const payload = { product_code: "AU-TP-001", product_name: "Cobain corset top", delivery_fee: 120.50,
    rental_start: "2026-12-10", rental_end: "2026-12-12", delivery_method: "messenger" };
  const text = renderNotification(DELIVERY_QUOTE_NOTIFICATION, payload)!;
  assert.match(text, /\n\nชุด Cobain corset top\nวันรับ 10 ธ\.ค\.\nวันคืน 12 ธ\.ค\.\nวิธีส่ง เมสเซนเจอร์\n\nค่าส่ง 120\.50 บาท\n\nดูยอดรวมและจองต่อ/);
  const link = new URL(text.split("\n").at(-1)!);
  assert.equal(link.href, "https://liff.line.me/1234567890-abc123/booking?product=AU-TP-001&start=2026-12-10&end=2026-12-12&delivery=messenger");
  assert.match(renderNotification(DELIVERY_QUOTE_NOTIFICATION, { ...payload, delivery_fee: 0, delivery_method: "parcel" })!, /วิธีส่ง ส่งพัสดุ\n\nค่าส่งฟรี/);
  assert.equal(renderNotification(DELIVERY_QUOTE_NOTIFICATION, { ...payload, delivery_fee: null }), null);
});

// ---------------------------------------------------------------- signature + webhook
test("signature: valid body passes; changed body, wrong secret, missing header fail", () => {
  const body = '{"destination":"U1","events":[]}';
  assert.equal(verifyLineSignature(body, sign(body), SECRET), true);
  assert.equal(verifyLineSignature(body + " ", sign(body), SECRET), false, "re-serialized/changed body must fail");
  assert.equal(verifyLineSignature(body, sign(body, "other"), SECRET), false);
  assert.equal(verifyLineSignature(body, null, SECRET), false);
  assert.equal(verifyLineSignature(body, "not-base64!!", SECRET), false);
  const thai = '{"events":[{"type":"message","message":{"text":"สวัสดี 🌸"}}]}';
  assert.equal(verifyLineSignature(Buffer.from(thai, "utf8"), sign(thai), SECRET), true, "UTF-8 Thai + emoji");
});

test("webhook: not configured → 503, bad signature → 401 (nothing processed), empty events → 200", () => {
  const body = '{"destination":"U1","events":[]}';
  assert.equal(handleLineWebhook(body, sign(body), null).status, 503);
  const bad = handleLineWebhook(body, sign(body, "attacker"), config);
  assert.equal(bad.status, 401);
  assert.equal(bad.events, undefined);
  const ping = handleLineWebhook(body, sign(body), config);
  assert.deepEqual([ping.status, ping.body], [200, { received: 0 }]);
});

test("webhook: summarizes event types and redelivery without exposing user id or text", () => {
  const body = JSON.stringify({
    destination: "U1",
    events: [
      { type: "follow", webhookEventId: "01H0", source: { type: "user", userId: USER }, deliveryContext: { isRedelivery: false } },
      { type: "message", webhookEventId: "01H1", message: { type: "text", text: "ขอจองชุด" }, source: { userId: USER }, deliveryContext: { isRedelivery: true } },
    ],
  });
  const r = handleLineWebhook(body, sign(body), config);
  assert.equal(r.status, 200);
  assert.deepEqual(r.events, [
    { type: "follow", webhookEventId: "01H0", isRedelivery: false },
    { type: "message", webhookEventId: "01H1", isRedelivery: true },
  ]);
  assert.ok(!JSON.stringify(r).includes(USER) && !JSON.stringify(r).includes("ขอจอง"));
});

test("webhook: actionable parser accepts user text/image but skips standby, groups and unsupported messages", () => {
  const event = (over: Record<string, unknown> = {}) => ({
    type: "message",
    mode: "active",
    webhookEventId: "01H1",
    replyToken: "reply-token",
    timestamp: 123,
    source: { type: "user", userId: USER },
    message: { id: "12345", type: "text", text: "  ชุดนี้ว่างไหมคะ  " },
    ...over,
  });
  const parsed = parseActionableLineMessages(JSON.stringify({ events: [event(), event({ webhookEventId: "01H2", message: { id: "67890", type: "image" } })] }));
  assert.deepEqual(parsed.map((e) => [e.messageType, e.text]), [["text", "ชุดนี้ว่างไหมคะ"], ["image", null]]);
  assert.equal(parseActionableLineMessages(JSON.stringify({ events: [event({ mode: "standby" }), event({ source: { type: "group", groupId: "G1" } })] })).length, 0);
});

// ---------------------------------------------------------------- push client
type Call = { url: string; headers: Record<string, string>; body: { to: string; messages: { text: string }[] } };
function fakeLine(script: (call: Call, n: number) => Response | Error) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const call = { url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) };
    calls.push(call);
    const out = script(call, calls.length);
    if (out instanceof Error) throw out;
    return out;
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
const ok = () => new Response("{}", { status: 200, headers: { "x-line-request-id": "req-1" } });

test("push: official endpoint, bearer token, retry key header, one text message", async () => {
  const line = fakeLine(ok);
  const key = "123e4567-e89b-12d3-a456-426614174000";
  const r = await pushText({ to: USER, text: "hi", retryKey: key, accessToken: TOKEN }, line.fetchImpl);
  assert.deepEqual(r, { kind: "accepted", requestId: "req-1" });
  const c = line.calls[0];
  assert.equal(c.url, LINE_PUSH_URL);
  assert.equal(c.headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(c.headers["X-Line-Retry-Key"], key);
  assert.deepEqual(c.body, { to: USER, messages: [{ type: "text", text: "hi" }] });
});

test("push: 409 = already accepted, 500/429/network = retry, 400 = rejected; bad input never calls LINE", async () => {
  const key = "123e4567-e89b-12d3-a456-426614174000";
  const send = (res: Response | Error) =>
    pushText({ to: USER, text: "hi", retryKey: key, accessToken: TOKEN }, fakeLine(() => res).fetchImpl);
  assert.equal((await send(new Response("", { status: 409, headers: { "x-line-accepted-request-id": "a" } }))).kind, "duplicate");
  assert.equal((await send(new Response("oops", { status: 500 }))).kind, "retry");
  assert.equal((await send(new Response("slow down", { status: 429 }))).kind, "retry");
  assert.equal((await send(new TypeError("fetch failed"))).kind, "retry");
  const rejected = await send(new Response('{"message":"bad"}', { status: 400 }));
  assert.equal(rejected.kind, "rejected");
  assert.ok(!JSON.stringify(rejected).includes(TOKEN), "token never appears in results");

  const never = fakeLine(ok);
  for (const input of [
    { to: "not-a-user", text: "hi", retryKey: key },
    { to: USER, text: "", retryKey: key },
    { to: USER, text: "x".repeat(5001), retryKey: key },
    { to: USER, text: "hi", retryKey: "not-uuid" },
  ]) {
    assert.equal((await pushText({ ...input, accessToken: TOKEN }, never.fetchImpl)).kind, "rejected");
  }
  assert.equal(never.calls.length, 0);
});

test("reply: uses reply endpoint and never includes a user id", async () => {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return ok();
  }) as unknown as typeof fetch;
  const result = await replyText({ replyToken: "reply-token", text: "ได้เลยค่ะ", accessToken: TOKEN }, fetchImpl);
  assert.equal(result.kind, "accepted");
  assert.equal(calls[0].url, LINE_REPLY_URL);
  assert.deepEqual(calls[0].body, { replyToken: "reply-token", messages: [{ type: "text", text: "ได้เลยค่ะ" }] });
  assert.ok(!JSON.stringify(calls[0]).includes(USER));
});

// ---------------------------------------------------------------- dispatcher
const NOW = new Date("2026-10-13T10:00:00Z");
let idn = 0;
function note(over: Partial<QueuedNotification> = {}): QueuedNotification {
  idn++;
  return {
    id: `00000000-0000-4000-8000-${String(idn).padStart(12, "0")}`,
    type: "payment_confirmed",
    payload: { booking_number: `VELA-2610-00${idn}` },
    createdAt: new Date(NOW.getTime() - 60_000).toISOString(),
    lineUserId: USER,
    template: null,
    templateEnabled: true,
    ...over,
  };
}
function fakeStore(items: QueuedNotification[]) {
  const status = new Map(items.map((n) => [n.id, { status: "queued", error: null as string | null, message: null as string | null }]));
  const store: NotificationStore = {
    async listQueued(limit) {
      return items.filter((n) => status.get(n.id)!.status === "queued").slice(0, limit);
    },
    async markSent(id, message) {
      const s = status.get(id)!;
      if (s.status !== "queued") return false;
      Object.assign(s, { status: "sent", message, error: null });
      return true;
    },
    async markClosed(id, st, reason) {
      const s = status.get(id)!;
      if (s.status === "queued") Object.assign(s, { status: st, error: reason });
    },
    async noteRetry(id, reason) {
      status.get(id)!.error = `retry: ${reason}`;
    },
  };
  return { store, status };
}
// LINE จำลอง: จำ retry key ที่รับแล้ว → คีย์ซ้ำได้ 409 (ตามเอกสาร) และนับข้อความที่ "ส่งจริง"
function lineWithRetryKeys() {
  const accepted = new Set<string>();
  const delivered: string[] = [];
  const line = fakeLine((c) => {
    const key = c.headers["X-Line-Retry-Key"];
    if (accepted.has(key)) return new Response("The retry key is already accepted", { status: 409 });
    accepted.add(key);
    delivered.push(c.body.messages[0].text);
    return ok();
  });
  return { ...line, delivered };
}

test("dispatcher: does nothing unless configured AND sending explicitly enabled", async () => {
  const { store, status } = fakeStore([note()]);
  const line = lineWithRetryKeys();
  assert.deepEqual(await dispatchQueuedNotifications({ store, config: null, fetchImpl: line.fetchImpl }), {
    ran: false,
    reason: "not_configured",
  });
  assert.deepEqual(
    await dispatchQueuedNotifications({ store, config: { ...config, sendingEnabled: false }, fetchImpl: line.fetchImpl }),
    { ran: false, reason: "sending_disabled" },
  );
  assert.equal(line.calls.length, 0);
  assert.equal([...status.values()][0].status, "queued");
});

test("dispatcher: sends with notification id as retry key and marks sent", async () => {
  const n = note();
  const { store, status } = fakeStore([n]);
  const line = lineWithRetryKeys();
  const r = await dispatchQueuedNotifications({ store, config, fetchImpl: line.fetchImpl, now: () => NOW });
  assert.equal(r.ran && r.sent, 1);
  assert.equal(line.calls[0].headers["X-Line-Retry-Key"], n.id);
  assert.equal(status.get(n.id)!.status, "sent");
  assert.match(status.get(n.id)!.message!, /ยืนยันการชำระเงิน/);
});

test("dispatcher: crash after LINE accepted (DB not updated) → next run gets 409, customer gets ONE message", async () => {
  const n = note();
  const { store, status } = fakeStore([n]);
  const line = lineWithRetryKeys();
  // รอบแรก: LINE รับแล้ว แต่บันทึกสถานะล้มเหลว (จำลองเซิร์ฟเวอร์ล่ม)
  const crashing: NotificationStore = { ...store, markSent: async () => Promise.reject(new Error("db down")) };
  await assert.rejects(dispatchQueuedNotifications({ store: crashing, config, fetchImpl: line.fetchImpl, now: () => NOW }));
  assert.equal(status.get(n.id)!.status, "queued");
  // รอบสอง: ส่งซ้ำด้วยคีย์เดิม → 409 → ถือว่าส่งแล้ว
  const r = await dispatchQueuedNotifications({ store, config, fetchImpl: line.fetchImpl, now: () => NOW });
  assert.equal(r.ran && r.alreadySent, 1);
  assert.equal(status.get(n.id)!.status, "sent");
  assert.equal(line.delivered.length, 1, "only one real message reached the customer");
});

test("dispatcher: two workers at the same time → still one message per notification", async () => {
  const items = [note(), note(), note()];
  const { store } = fakeStore(items);
  const line = lineWithRetryKeys();
  await Promise.all([
    dispatchQueuedNotifications({ store, config, fetchImpl: line.fetchImpl, now: () => NOW }),
    dispatchQueuedNotifications({ store, config, fetchImpl: line.fetchImpl, now: () => NOW }),
  ]);
  assert.equal(line.delivered.length, 3);
});

test("dispatcher: unlinked customer, disabled template, unknown type, too old → closed with reason, not sent", async () => {
  const unlinked = note({ lineUserId: null });
  const disabled = note({ templateEnabled: false });
  const unknown = note({ type: "something_new" });
  const old = note({ createdAt: new Date(NOW.getTime() - 24 * 3600e3).toISOString() });
  const { store, status } = fakeStore([unlinked, disabled, unknown, old]);
  const line = lineWithRetryKeys();
  const r = await dispatchQueuedNotifications({ store, config, fetchImpl: line.fetchImpl, now: () => NOW });
  assert.equal(line.calls.length, 0);
  assert.equal(status.get(unlinked.id)!.status, "skipped");
  assert.match(status.get(unlinked.id)!.error!, /ผูกบัญชี LINE/);
  assert.equal(status.get(disabled.id)!.status, "skipped");
  assert.equal(status.get(unknown.id)!.status, "skipped");
  assert.equal(status.get(old.id)!.status, "failed");
  assert.match(status.get(old.id)!.error!, /กันข้อความซ้ำ/);
  assert.ok(r.ran && r.skipped === 3 && r.failed === 1);
});

test("dispatcher: 5xx stays queued for retry; 429 stops the run; 400 fails without retry", async () => {
  const a = note(), b = note(), c = note();
  const { store, status } = fakeStore([a, b, c]);
  const responses = [new Response("x", { status: 500 }), new Response("limit", { status: 429 })];
  const line = fakeLine((_, i) => responses[i - 1] ?? ok());
  const r = await dispatchQueuedNotifications({ store, config, fetchImpl: line.fetchImpl, now: () => NOW });
  assert.ok(r.ran && r.retryLater === 2 && r.stoppedByRateLimit);
  assert.equal(line.calls.length, 2, "stopped after 429");
  assert.deepEqual([a, b, c].map((n) => status.get(n.id)!.status), ["queued", "queued", "queued"]);

  const d = note();
  const s2 = fakeStore([d]);
  await dispatchQueuedNotifications({
    store: s2.store,
    config,
    fetchImpl: fakeLine(() => new Response("bad", { status: 400 })).fetchImpl,
    now: () => NOW,
  });
  assert.equal(s2.status.get(d.id)!.status, "failed");
});

// ---------------------------------------------------------------- messages
test("messages: Thai defaults, shop template override, no internal cancel reasons", () => {
  assert.match(renderNotification("payment_refunded", { booking_number: "VELA-1", amount: 400 })!, /โอนเงินคืนแล้วค่ะ\n\nเลขจอง VELA-1\nยอดที่คืน 400 บาท/);
  assert.match(renderNotification("deposit_required", { booking_number: "VELA-1", amount: 350 })!, /เลขจอง VELA-1\nยอดมัดจำ 350 บาท/);
  assert.doesNotMatch(renderNotification("booking_created", { booking_number: "VELA-1", total_due: null })!, /ยอดที่ต้องชำระ/);
  assert.match(renderNotification("booking_cancelled", { booking_number: "VELA-1", reason: "payment_timeout" })!, /เลยเวลาชำระ/);
  const adminReason = renderNotification("booking_cancelled", { booking_number: "VELA-1", reason: "ลูกค้าโทรมายกเลิก โน้ตภายใน" })!;
  assert.ok(!adminReason.includes("โน้ตภายใน"), "admin free-text cancel reasons are not sent to customers");
  assert.equal(renderNotification("payment_confirmed", { booking_number: "V-9" }, "จ่ายแล้ว {booking_number} ✓"), "จ่ายแล้ว V-9 ✓");
  assert.equal(renderNotification("no_such_type", {}), null);
});

// ---------------------------------------------------------------- LINE Login
test("LINE Login: accepts only a verified token for our channel with matching nonce", async () => {
  const cfg = { channelId: "1234567890" };
  const claims = { iss: "https://access.line.me", aud: "1234567890", exp: 2_000_000_000, nonce: "n1", sub: USER, name: "Mint" };
  const verify = (body: unknown, status = 200) =>
    verifyLineIdToken(
      { idToken: "id.token.value", nonce: "n1", channelId: cfg.channelId },
      (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch,
      () => 1_900_000_000,
    );
  const good = await verify(claims);
  assert.ok(good.ok && good.user.userId === USER);
  assert.equal((await verify({ ...claims, aud: "999" })).ok, false);
  assert.equal((await verify({ ...claims, iss: "https://evil" })).ok, false);
  assert.equal((await verify({ ...claims, nonce: "other" })).ok, false);
  assert.equal((await verify({ ...claims, exp: 1 })).ok, false);
  assert.equal((await verify({ ...claims, sub: "Mint" })).ok, false, "a display name is never accepted as identity");
  assert.equal((await verify({ error: "invalid_request" }, 400)).ok, false);
});

test("config: secrets only from server env, sending off unless explicitly 'true'", () => {
  assert.equal(getMessagingConfig({}), null);
  assert.equal(getMessagingConfig({ LINE_MESSAGING_CHANNEL_SECRET: "s" }), null);
  assert.equal(getMessagingConfig({ LINE_MESSAGING_CHANNEL_SECRET: "s", LINE_MESSAGING_CHANNEL_ACCESS_TOKEN: "t" })!.sendingEnabled, false);
  assert.equal(
    getMessagingConfig({ LINE_MESSAGING_CHANNEL_SECRET: "s", LINE_MESSAGING_CHANNEL_ACCESS_TOKEN: "t", LINE_MESSAGING_SENDING_ENABLED: "yes" })!
      .sendingEnabled,
    false,
  );
  assert.equal(getLineAiConfig({}), null);
  assert.equal(getLineAiConfig({ OPENAI_API_KEY: "sk-test", LINE_AI_MODEL: "gpt-test" })!.replyEnabled, false);
  assert.equal(getLineAiConfig({ OPENAI_API_KEY: "sk-test", LINE_AI_MODEL: "gpt-test", LINE_AI_REPLY_ENABLED: "true" })!.replyEnabled, true);
});
