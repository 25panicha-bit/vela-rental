// ทดสอบจำลอง LINE Login + session ลูกค้า + "เห็นเฉพาะการจองของตัวเอง" (ไม่เรียก LINE/ฐานข้อมูลจริง)
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const SECRET = "x".repeat(40);
process.env.CUSTOMER_SESSION_SECRET = SECRET;
const USER = "U" + "b".repeat(32);
const OTHER = "U" + "c".repeat(32);
const CONFIG = { channelId: "2000000001", channelSecret: "login-secret-not-real", redirectUri: "https://vela.example/auth/line/callback" };

// ---- mocks: cookies ของ Next, ฐานข้อมูล (บันทึกตัวกรองที่ถูกใช้), redirect
const jar = new Map<string, string>();
mock.module("next/headers", {
  namedExports: {
    cookies: async () => ({
      get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
      set: (n: string, v: string) => void jar.set(n, v),
      delete: (n: string) => void jar.delete(n),
    }),
  },
});
class Redirect extends Error {
  url: string;
  constructor(url: string) {
    super(`redirect ${url}`);
    this.url = url;
  }
}
mock.module("next/navigation", { namedExports: { redirect: (u: string) => { throw new Redirect(u); } } });

const BOOKINGS = [
  { id: "b1", customer_id: "cust-me", booking_number: "VELA-1" },
  { id: "b2", customer_id: "cust-other", booking_number: "VELA-2" },
  { id: "b3", customer_id: "cust-me", booking_number: "VELA-3" },
];
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
let filters: [string, unknown][] = [];
mock.module("@/lib/supabase/admin", {
  namedExports: {
    createSupabaseAdminClient: () => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "order", "limit"]) q[m] = () => q;
      q.eq = (col: string, v: unknown) => {
        filters.push([col, v]);
        return q;
      };
      q.then = (resolve: (v: unknown) => unknown) =>
        resolve({ data: BOOKINGS.filter((b) => filters.every(([c, v]) => (b as Record<string, unknown>)[c] === v)), error: null });
      return {
        from: () => q,
        rpc: async (fn: string, args: Record<string, unknown>) => {
          rpcCalls.push({ fn, args });
          if (fn === "redeem_customer_link_token") return { data: { ok: true, customer_id: "cust-me" }, error: null };
          if (fn === "upsert_line_customer") return { data: "cust-new", error: null };
          return { data: null, error: null };
        },
      };
    },
  },
});

const { signValue, verifySignedValue } = await import("./signed.ts");
const { startLogin, handleCallback } = await import("./login-flow.ts");
const { verifyLineLiffIdToken } = await import("../line/login.ts");
const { getCustomerSession, encodeSession, safeNextPath, CUSTOMER_COOKIE, PENDING_LINK_COOKIE, LOGIN_FLOW_COOKIE } = await import("./session.ts");
const { listMyBookings } = await import("./service.ts");
const { confirmLinkAction } = await import("../../app/(customer)/link/actions.ts");

beforeEach(() => {
  jar.clear();
  rpcCalls.length = 0;
  filters = [];
});

// ---------------------------------------------------------------- signed values
test("signed cookie: round trip; tampered body/mac, wrong secret, expired → rejected", () => {
  const v = signValue({ cid: "c1", lid: USER }, SECRET, 60);
  assert.deepEqual({ ...verifySignedValue(v, SECRET), exp: undefined }, { cid: "c1", lid: USER, exp: undefined });
  const [body, mac] = v.split(".");
  const forged = Buffer.from(JSON.stringify({ cid: "someone-else", lid: USER, exp: 9e9 })).toString("base64url");
  assert.equal(verifySignedValue(`${forged}.${mac}`, SECRET), null, "changing the customer id breaks the signature");
  assert.equal(verifySignedValue(`${body}.${mac.slice(0, -2)}xx`, SECRET), null);
  assert.equal(verifySignedValue(v, "y".repeat(40)), null);
  assert.equal(verifySignedValue(signValue({ cid: "c1" }, SECRET, 60, Date.now() - 120_000), SECRET), null, "expired");
  assert.equal(verifySignedValue(undefined, SECRET), null);
});

// ---------------------------------------------------------------- start
test("start: openid+profile only (no email), PKCE S256, add-friend prompt, state/nonce kept server-side in a signed cookie", () => {
  const { redirectUrl, flowCookie } = startLogin({ config: CONFIG, secret: SECRET, next: "/my-bookings" });
  const u = new URL(redirectUrl);
  assert.equal(u.origin + u.pathname, "https://access.line.me/oauth2/v2.1/authorize");
  assert.equal(u.searchParams.get("scope"), "openid profile");
  assert.ok(!redirectUrl.includes("email"));
  assert.equal(u.searchParams.get("response_type"), "code");
  assert.equal(u.searchParams.get("redirect_uri"), CONFIG.redirectUri);
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(u.searchParams.get("bot_prompt"), "aggressive");
  const flow = verifySignedValue<{ state: string; nonce: string; verifier: string }>(flowCookie, SECRET)!;
  assert.equal(u.searchParams.get("state"), flow.state);
  assert.equal(u.searchParams.get("nonce"), flow.nonce);
  assert.equal(u.searchParams.get("code_challenge"), createHash("sha256").update(flow.verifier).digest("base64url"));
  assert.ok(!redirectUrl.includes(flow.verifier), "PKCE verifier never leaves the server");
  const again = startLogin({ config: CONFIG, secret: SECRET });
  assert.notEqual(new URL(again.redirectUrl).searchParams.get("state"), flow.state, "fresh state each time");
});

test("start: only a well-formed link token is carried; next must be an internal path", () => {
  const ok = startLogin({ config: CONFIG, secret: SECRET, link: "a".repeat(64) });
  assert.equal(verifySignedValue<{ link?: string }>(ok.flowCookie, SECRET)!.link, "a".repeat(64));
  const bad = startLogin({ config: CONFIG, secret: SECRET, link: "../../evil" });
  assert.equal(verifySignedValue<{ link?: string }>(bad.flowCookie, SECRET)!.link, undefined);
  assert.equal(safeNextPath("https://evil.example"), "/my-bookings");
  assert.equal(safeNextPath("//evil.example"), "/my-bookings");
  for (const value of ["/\n/evil.example", "/\t/evil.example", "/\r/evil.example", "/\\evil.example", "///evil.example"]) {
    assert.equal(safeNextPath(value), "/my-bookings");
  }
  assert.equal(safeNextPath("/my-bookings?x=1"), "/my-bookings?x=1");
});

// ---------------------------------------------------------------- callback
function fakeLine(claims: Record<string, unknown>) {
  const calls: string[] = [];
  const fetchImpl = (async (url: string) => {
    calls.push(url);
    if (url.endsWith("/token")) return new Response(JSON.stringify({ id_token: "header.payload.sig", access_token: "a" }), { status: 200 });
    return new Response(JSON.stringify(claims), { status: 200 });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}
function begin(link?: string) {
  const s = startLogin({ config: CONFIG, secret: SECRET, link, next: "/my-bookings" });
  const flow = verifySignedValue<{ state: string; nonce: string }>(s.flowCookie, SECRET)!;
  const claims = { iss: "https://access.line.me", aud: CONFIG.channelId, exp: Math.floor(Date.now() / 1000) + 600, nonce: flow.nonce, sub: USER, name: "Mint" };
  return { cookie: s.flowCookie, state: flow.state, claims };
}

test("callback: valid state + verified ID token → signed in as the customer for that LINE user id", async () => {
  const b = begin();
  const line = fakeLine(b.claims);
  const seen: string[] = [];
  const out = await handleCallback({
    params: new URLSearchParams({ code: "c", state: b.state }),
    flowCookie: b.cookie,
    config: CONFIG,
    secret: SECRET,
    fetchImpl: line.fetchImpl,
    customerForLineUser: async (u) => (seen.push(u.userId), "cust-me"),
  });
  assert.deepEqual(out, { kind: "signed_in", customerId: "cust-me", lineUserId: USER, next: "/my-bookings" });
  assert.deepEqual(seen, [USER]);
  assert.deepEqual(line.calls, ["https://api.line.me/oauth2/v2.1/token", "https://api.line.me/oauth2/v2.1/verify"]);
});

test("callback: state mismatch / missing or forged flow cookie / user cancelled → rejected BEFORE exchanging the code", async () => {
  const b = begin();
  const cases: [URLSearchParams, string | undefined, string][] = [
    [new URLSearchParams({ code: "c", state: "attacker" }), b.cookie, "state_mismatch"],
    [new URLSearchParams({ code: "c", state: b.state }), undefined, "expired_flow"],
    [new URLSearchParams({ code: "c", state: b.state }), b.cookie.replace(/.$/, "x"), "expired_flow"],
    [new URLSearchParams({ error: "ACCESS_DENIED", state: b.state }), b.cookie, "cancelled"],
  ];
  for (const [params, cookie, reason] of cases) {
    const line = fakeLine(b.claims);
    const out = await handleCallback({ params, flowCookie: cookie, config: CONFIG, secret: SECRET, fetchImpl: line.fetchImpl, customerForLineUser: async () => "x" });
    assert.deepEqual(out, { kind: "error", reason });
    assert.equal(line.calls.length, 0, `${reason}: LINE was not called`);
  }
});

test("callback: nonce / audience / issuer / expiry problems in the ID token → no customer created", async () => {
  for (const bad of [{ nonce: "replayed" }, { aud: "other-channel" }, { iss: "https://evil" }, { exp: 1 }, { sub: "Mint" }]) {
    const b = begin();
    let created = false;
    const out = await handleCallback({
      params: new URLSearchParams({ code: "c", state: b.state }),
      flowCookie: b.cookie,
      config: CONFIG,
      secret: SECRET,
      fetchImpl: fakeLine({ ...b.claims, ...bad }).fetchImpl,
      customerForLineUser: async () => ((created = true), "x"),
    });
    assert.deepEqual(out, { kind: "error", reason: "invalid_token" }, JSON.stringify(bad));
    assert.equal(created, false);
  }
});

test("callback with a link token → asks for confirmation; does NOT link or create a customer yet", async () => {
  const b = begin("d".repeat(64));
  let created = false;
  const out = await handleCallback({
    params: new URLSearchParams({ code: "c", state: b.state }),
    flowCookie: b.cookie,
    config: CONFIG,
    secret: SECRET,
    fetchImpl: fakeLine(b.claims).fetchImpl,
    customerForLineUser: async () => ((created = true), "x"),
  });
  assert.equal(out.kind, "confirm_link");
  assert.deepEqual(out.kind === "confirm_link" && out.pending, { lid: USER, name: "Mint", picture: null, link: "d".repeat(64) });
  assert.equal(created, false);
  assert.equal(rpcCalls.length, 0);
});

test("LIFF raw ID token is verified for the configured channel without trusting browser profile data", async () => {
  const claims = {
    iss: "https://access.line.me",
    aud: CONFIG.channelId,
    exp: Math.floor(Date.now() / 1000) + 600,
    sub: USER,
    name: "Mint",
    picture: "https://profile.line-scdn.net/example",
  };
  const line = fakeLine(claims);
  const result = await verifyLineLiffIdToken(
    { idToken: "raw.header.signature", channelId: CONFIG.channelId },
    line.fetchImpl,
  );
  assert.deepEqual(result, {
    ok: true,
    user: { userId: USER, displayName: "Mint", pictureUrl: "https://profile.line-scdn.net/example" },
  });
  assert.deepEqual(line.calls, ["https://api.line.me/oauth2/v2.1/verify"]);

  const wrongChannel = await verifyLineLiffIdToken(
    { idToken: "raw.header.signature", channelId: CONFIG.channelId },
    fakeLine({ ...claims, aud: "another-channel" }).fetchImpl,
  );
  assert.equal(wrongChannel.ok, false);
});

// ---------------------------------------------------------------- confirm link (server action)
test("confirm link: uses the verified LINE id from the signed cookie — a LINE id typed into the form is ignored", async () => {
  jar.set(PENDING_LINK_COOKIE, signValue({ lid: USER, name: "Mint", picture: null, link: "e".repeat(64) }, SECRET, 600));
  const form = new FormData();
  form.set("confirm", "yes");
  form.set("phoneLast4", "5678");
  form.set("lineUserId", OTHER); // พยายามแอบใส่บัญชีอื่น
  await assert.rejects(confirmLinkAction({}, form), (e: unknown) => e instanceof Redirect && e.url === "/my-bookings?linked=1");
  const call = rpcCalls.find((c) => c.fn === "redeem_customer_link_token")!;
  assert.equal(call.args.p_line_user_id, USER);
  assert.equal(call.args.p_token, "e".repeat(64));
  assert.equal(call.args.p_phone_last4, "5678");
  assert.ok(!jar.has(PENDING_LINK_COOKIE), "pending cookie cleared");
  assert.deepEqual(verifySignedValue<{ cid: string; lid: string }>(jar.get(CUSTOMER_COOKIE), SECRET) && { ...verifySignedValue<{ cid: string; lid: string }>(jar.get(CUSTOMER_COOKIE), SECRET)!, exp: 0 }, { cid: "cust-me", lid: USER, exp: 0 });
});

test("confirm link: no/expired/forged pending cookie or unticked confirmation → nothing linked", async () => {
  const form = new FormData();
  form.set("confirm", "yes");
  assert.match((await confirmLinkAction({}, form)).message!, /หมดเวลา/);
  jar.set(PENDING_LINK_COOKIE, signValue({ lid: USER, link: "e".repeat(64) }, "z".repeat(40), 600));
  assert.match((await confirmLinkAction({}, form)).message!, /หมดเวลา/);
  jar.set(PENDING_LINK_COOKIE, signValue({ lid: USER, name: null, picture: null, link: "e".repeat(64) }, SECRET, 600));
  assert.match((await confirmLinkAction({}, new FormData())).message!, /ยืนยัน/);
  assert.equal(rpcCalls.length, 0);
});

// ---------------------------------------------------------------- session + own bookings
test("customer session is separate from staff: a staff (Supabase) cookie alone gives no customer session", async () => {
  jar.set("sb-nshxkzehaoengttzzfse-auth-token", "staff-session");
  assert.equal(await getCustomerSession(), null);
  jar.set(CUSTOMER_COOKIE, encodeSession({ cid: "cust-me", lid: USER }, SECRET));
  assert.deepEqual(await getCustomerSession(), { cid: "cust-me", lid: USER });
  assert.notEqual(CUSTOMER_COOKIE.startsWith("sb-"), true);
  assert.notEqual(LOGIN_FLOW_COOKIE, CUSTOMER_COOKIE);
});

test("my bookings: query is always filtered by the session's customer id → only own bookings", async () => {
  const mine = await listMyBookings("cust-me");
  assert.deepEqual(filters, [["customer_id", "cust-me"]]);
  assert.deepEqual(mine.map((b) => b.booking_number), ["VELA-1", "VELA-3"]);
  assert.ok(!mine.some((b) => b.booking_number === "VELA-2"));
});
