import "server-only";
import { LINE_TEXT_MAX } from "./client-limits";

// ส่งข้อความ push ผ่าน Messaging API (POST https://api.line.me/v2/bot/message/push)
// กันส่งซ้ำด้วย X-Line-Retry-Key (UUID ที่เราสร้าง ใช้ได้ 24 ชม. นับจากคำขอแรก):
//   200 = LINE รับแล้ว · 409 = คีย์นี้เคยถูกรับไปแล้ว (ไม่ส่งซ้ำ ถือว่าส่งแล้ว)
//   5xx / 429 / เครือข่ายล้ม = ลองใหม่ได้ด้วยคีย์เดิม · 4xx อื่น = ลองซ้ำไม่ช่วย
// หมายเหตุจากเอกสาร LINE: 200 ไม่ได้รับประกันว่าลูกค้าเห็น (เช่น ลูกค้าบล็อก OA) — สถานะ "sent" = LINE รับคำขอแล้ว

export const LINE_PUSH_URL = "https://api.line.me/v2/bot/message/push";
export const LINE_REPLY_URL = "https://api.line.me/v2/bot/message/reply";

export type PushResult =
  | { kind: "accepted"; requestId: string | null }
  | { kind: "duplicate"; requestId: string | null } // 409: เคยส่งสำเร็จด้วยคีย์นี้แล้ว
  | { kind: "retry"; reason: string } // ลองใหม่ภายหลังด้วยคีย์เดิม
  | { kind: "rejected"; reason: string }; // ลองซ้ำไม่ช่วย

export type ReplyResult =
  | { kind: "accepted"; requestId: string | null }
  | { kind: "retry"; reason: string }
  | { kind: "rejected"; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function pushText(
  input: { to: string; text: string; retryKey: string; accessToken: string },
  fetchImpl: typeof fetch = fetch,
): Promise<PushResult> {
  if (!UUID.test(input.retryKey)) return { kind: "rejected", reason: "retry key must be a UUID" };
  if (!/^U[0-9a-f]{32}$/.test(input.to)) return { kind: "rejected", reason: "invalid LINE user id" };
  if (!input.text || input.text.length > LINE_TEXT_MAX) return { kind: "rejected", reason: "text empty or too long" };

  let res: Response;
  try {
    res = await fetchImpl(LINE_PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.accessToken}`,
        "X-Line-Retry-Key": input.retryKey,
      },
      body: JSON.stringify({ to: input.to, messages: [{ type: "text", text: input.text }] }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    // เครือข่าย/หมดเวลา: ไม่รู้ว่า LINE รับหรือยัง → ลองใหม่ด้วยคีย์เดิมได้อย่างปลอดภัย
    return { kind: "retry", reason: e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network error" };
  }

  const requestId = res.headers.get("x-line-request-id");
  if (res.ok) return { kind: "accepted", requestId };
  if (res.status === 409) return { kind: "duplicate", requestId: res.headers.get("x-line-accepted-request-id") };
  // ข้อความ error จาก LINE (ไม่มี token อยู่ในนั้น) — ตัดให้สั้น
  const detail = (await res.text().catch(() => "")).slice(0, 300);
  if (res.status >= 500 || res.status === 429) return { kind: "retry", reason: `HTTP ${res.status} ${detail}`.trim() };
  return { kind: "rejected", reason: `HTTP ${res.status} ${detail}`.trim() };
}

export async function replyText(
  input: { replyToken: string; text: string; accessToken: string },
  fetchImpl: typeof fetch = fetch,
): Promise<ReplyResult> {
  if (!input.replyToken || input.replyToken.length > 200) return { kind: "rejected", reason: "invalid reply token" };
  if (!input.text || input.text.length > LINE_TEXT_MAX) return { kind: "rejected", reason: "text empty or too long" };
  try {
    const res = await fetchImpl(LINE_REPLY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${input.accessToken}` },
      body: JSON.stringify({ replyToken: input.replyToken, messages: [{ type: "text", text: input.text }] }),
      signal: AbortSignal.timeout(10_000),
    });
    const requestId = res.headers.get("x-line-request-id");
    if (res.ok) return { kind: "accepted", requestId };
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    if (res.status >= 500 || res.status === 429) return { kind: "retry", reason: `HTTP ${res.status} ${detail}`.trim() };
    return { kind: "rejected", reason: `HTTP ${res.status} ${detail}`.trim() };
  } catch (e) {
    return { kind: "retry", reason: e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network error" };
  }
}
