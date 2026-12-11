import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { NotificationStore, QueuedNotification } from "./dispatcher";

// อ่าน/อัปเดต notification queue เดิมผ่าน admin client (service role) — ใช้ตอนส่งจริงเท่านั้น
// ไม่เปลี่ยนโครงสร้างฐานข้อมูล: ใช้คอลัมน์ status / message / error / sent_at ที่มีอยู่
export function createSupabaseNotificationStore(db: SupabaseClient<Database>, scope?: { id: string; type: string }): NotificationStore {
  return {
    async listQueued(limit) {
      const queued = db.from("notifications").select("id, notification_type, payload, created_at, customers ( line_user_id )")
        .eq("status", "queued").order("created_at").limit(limit);
      const [{ data, error }, { data: templates, error: tErr }] = await Promise.all([
        scope ? queued.eq("id", scope.id).eq("notification_type", scope.type) : queued,
        db.from("notification_templates").select("notification_type, template, enabled"),
      ]);
      if (error || tErr) throw new Error(`Could not load notification queue: ${(error ?? tErr)!.message}`);
      const byType = new Map(templates.map((t) => [t.notification_type, t]));
      return data.map(
        (n): QueuedNotification => ({
          id: n.id,
          type: n.notification_type,
          payload: (n.payload ?? {}) as Record<string, unknown>,
          createdAt: n.created_at,
          lineUserId: n.customers?.line_user_id ?? null,
          template: byType.get(n.notification_type)?.template ?? null,
          // ไม่มีแถวแม่แบบ = ประเภทใหม่ที่ร้านยังไม่ได้ตั้ง → ใช้ข้อความมาตรฐาน
          templateEnabled: byType.get(n.notification_type)?.enabled ?? true,
        }),
      );
    },
    async markSent(id, message, sentAt) {
      const { data, error } = await db
        .from("notifications")
        .update({ status: "sent", message, sent_at: sentAt, error: null })
        .eq("id", id)
        .eq("status", "queued")
        .select("id");
      if (error) throw new Error(`Could not mark notification sent: ${error.message}`);
      return data.length === 1;
    },
    async markClosed(id, status, reason) {
      const { error } = await db
        .from("notifications")
        .update({ status, error: reason.slice(0, 500) })
        .eq("id", id)
        .eq("status", "queued");
      if (error) throw new Error(`Could not update notification: ${error.message}`);
    },
    async noteRetry(id, reason) {
      const { error } = await db
        .from("notifications")
        .update({ error: `retry: ${reason}`.slice(0, 500) })
        .eq("id", id)
        .eq("status", "queued");
      if (error) throw new Error(`Could not update notification: ${error.message}`);
    },
  };
}
