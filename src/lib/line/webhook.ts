import "server-only";
import type { MessagingConfig } from "./config";
import { verifyLineSignature } from "./signature";

// รับ webhook จาก LINE Messaging API
//   1) ตรวจลายเซ็นจาก body ดิบก่อนทำอย่างอื่น (ไม่ผ่าน → 401 ไม่ประมวลผล)
//   2) ตอบ 2xx ให้เร็ว (LINE ส่งซ้ำถ้าไม่ได้ 2xx) — events ว่าง = LINE ทดสอบการเชื่อมต่อ
// ตอนนี้ยังไม่ทำงานตาม event (ไม่ตอบข้อความ ไม่ผูกลูกค้า) — แค่รับและนับ
// เมื่อจะเพิ่มงานที่มีผลข้างเคียง ต้องกันซ้ำด้วย webhookEventId (อาจถูกส่งซ้ำ/สลับลำดับ) และงดส่งข้อความเมื่อ mode = standby
// ไม่ log userId หรือข้อความของลูกค้า

export type WebhookEventSummary = { type: string; webhookEventId: string | null; isRedelivery: boolean };

export type ActionableLineMessage = {
  webhookEventId: string;
  replyToken: string;
  userId: string;
  messageId: string;
  messageType: "text" | "image";
  text: string | null;
  timestamp: number;
};

// เรียกหลังตรวจ signature สำเร็จเท่านั้น และคืนเฉพาะข้อความจากผู้ใช้ที่ AI รองรับ
export function parseActionableLineMessages(rawBody: string): ActionableLineMessage[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return [];
  }
  const events = Array.isArray((parsed as { events?: unknown }).events)
    ? ((parsed as { events: unknown[] }).events as Record<string, unknown>[])
    : [];
  const out: ActionableLineMessage[] = [];
  for (const event of events) {
    const source = event.source as Record<string, unknown> | undefined;
    const message = event.message as Record<string, unknown> | undefined;
    const messageType = message?.type;
    if (
      event.type !== "message" ||
      event.mode === "standby" ||
      source?.type !== "user" ||
      typeof source.userId !== "string" ||
      !/^U[0-9a-f]{32}$/.test(source.userId) ||
      typeof event.webhookEventId !== "string" ||
      typeof event.replyToken !== "string" ||
      typeof message?.id !== "string" ||
      (messageType !== "text" && messageType !== "image")
    ) continue;
    const text = messageType === "text" && typeof message.text === "string" ? message.text.trim().slice(0, 5000) : null;
    if (messageType === "text" && !text) continue;
    out.push({
      webhookEventId: event.webhookEventId,
      replyToken: event.replyToken,
      userId: source.userId,
      messageId: message.id,
      messageType,
      text,
      timestamp: typeof event.timestamp === "number" ? event.timestamp : Date.now(),
    });
  }
  return out;
}

export function handleLineWebhook(
  rawBody: string,
  signature: string | null,
  config: MessagingConfig | null,
): { status: number; body: Record<string, unknown>; events?: WebhookEventSummary[] } {
  if (!config) return { status: 503, body: { error: "LINE Messaging API is not configured" } };
  if (!verifyLineSignature(rawBody, signature, config.channelSecret)) {
    return { status: 401, body: { error: "invalid signature" } };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: "invalid JSON" } };
  }
  const events = Array.isArray((parsed as { events?: unknown }).events)
    ? ((parsed as { events: unknown[] }).events as Record<string, unknown>[])
    : [];
  const summaries = events.map((e) => ({
    type: typeof e.type === "string" ? e.type : "unknown",
    webhookEventId: typeof e.webhookEventId === "string" ? e.webhookEventId : null,
    isRedelivery: Boolean((e.deliveryContext as { isRedelivery?: boolean } | undefined)?.isRedelivery),
  }));
  return { status: 200, body: { received: summaries.length }, events: summaries };
}
