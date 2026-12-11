import "server-only";
import type { MessagingConfig } from "./config";
import { pushText, type PushResult } from "./client";
import { renderNotification } from "./messages";

// ส่งข้อความจาก notification queue เดิม (ตาราง notifications) ไป LINE — กันส่งซ้ำได้
//
// กันส่งซ้ำ:
//   • X-Line-Retry-Key = id ของ notification (UUID เดิมทุกครั้งที่ลองใหม่) → LINE ไม่ส่งซ้ำภายใน 24 ชม. (ได้ 409)
//   • ส่งเฉพาะรายการอายุไม่เกิน 23 ชม. — เกินกว่านั้นคีย์อาจหมดอายุ จึงไม่ส่ง (บันทึก failed พร้อมเหตุผล)
//   • เปลี่ยนสถานะเป็น sent แบบมีเงื่อนไข (เฉพาะที่ยัง queued) → ตัวส่ง 2 ตัวทำงานพร้อมกันก็ไม่ทับกัน
// ไม่ส่งอะไรเลยถ้ายังไม่ตั้งค่า หรือยังไม่เปิดสวิตช์ LINE_MESSAGING_SENDING_ENABLED
// ไม่ log userId / ข้อความ / token

export const MAX_AGE_MS = 23 * 3600 * 1000;

export type QueuedNotification = {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  lineUserId: string | null;
  template: string | null;
  templateEnabled: boolean;
};

export interface NotificationStore {
  listQueued(limit: number): Promise<QueuedNotification[]>;
  /** queued → sent (คืน false ถ้ามีตัวอื่นเปลี่ยนไปก่อนแล้ว) */
  markSent(id: string, message: string, sentAt: string): Promise<boolean>;
  /** queued → failed / skipped พร้อมเหตุผล */
  markClosed(id: string, status: "failed" | "skipped", reason: string): Promise<void>;
  /** ยังเป็น queued แต่บันทึกเหตุผลล่าสุด (จะลองใหม่รอบหน้า ด้วยคีย์เดิม) */
  noteRetry(id: string, reason: string): Promise<void>;
}

export type DispatchSummary =
  | { ran: false; reason: "not_configured" | "sending_disabled" }
  | { ran: true; sent: number; alreadySent: number; retryLater: number; failed: number; skipped: number; stoppedByRateLimit: boolean };

export async function dispatchQueuedNotifications({
  store,
  config,
  fetchImpl = fetch,
  now = () => new Date(),
  limit = 50,
}: {
  store: NotificationStore;
  config: MessagingConfig | null;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  limit?: number;
}): Promise<DispatchSummary> {
  if (!config) return { ran: false, reason: "not_configured" };
  if (!config.sendingEnabled) return { ran: false, reason: "sending_disabled" };

  const summary = { ran: true as const, sent: 0, alreadySent: 0, retryLater: 0, failed: 0, skipped: 0, stoppedByRateLimit: false };
  const items = await store.listQueued(limit);

  for (const n of items) {
    if (now().getTime() - Date.parse(n.createdAt) > MAX_AGE_MS) {
      await store.markClosed(n.id, "failed", "เกิน 23 ชม. ไม่ส่ง เพื่อกันข้อความซ้ำ (คีย์กันซ้ำของ LINE ใช้ได้ 24 ชม.)");
      summary.failed++;
      continue;
    }
    if (!n.templateEnabled) {
      await store.markClosed(n.id, "skipped", "ร้านปิดข้อความประเภทนี้");
      summary.skipped++;
      continue;
    }
    // ส่งได้เฉพาะลูกค้าที่ผูก LINE userId จากการล็อกอิน/เว็บฮุกที่ตรวจแล้ว (ไม่จับคู่จากชื่อ)
    if (!n.lineUserId) {
      await store.markClosed(n.id, "skipped", "ลูกค้ายังไม่ได้ผูกบัญชี LINE");
      summary.skipped++;
      continue;
    }
    const text = renderNotification(n.type, n.payload, n.template);
    if (!text) {
      await store.markClosed(n.id, "skipped", `ยังไม่มีข้อความสำหรับประเภท ${n.type}`);
      summary.skipped++;
      continue;
    }

    const result: PushResult = await pushText(
      { to: n.lineUserId, text, retryKey: n.id, accessToken: config.accessToken },
      fetchImpl,
    );
    if (result.kind === "accepted" || result.kind === "duplicate") {
      await store.markSent(n.id, text, now().toISOString());
      if (result.kind === "accepted") summary.sent++;
      else summary.alreadySent++;
    } else if (result.kind === "retry") {
      await store.noteRetry(n.id, result.reason);
      summary.retryLater++;
      if (result.reason.startsWith("HTTP 429")) {
        summary.stoppedByRateLimit = true; // โดนจำกัดอัตรา/โควตา → หยุดรอบนี้
        break;
      }
    } else {
      await store.markClosed(n.id, "failed", result.reason);
      summary.failed++;
    }
  }
  return summary;
}
