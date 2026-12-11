import { timingSafeEqual } from "node:crypto";
import { getMessagingConfig } from "@/lib/line/config";
import { dispatchQueuedNotifications } from "@/lib/line/dispatcher";
import { createSupabaseNotificationStore } from "@/lib/line/supabase-store";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// ตัวส่งข้อความจาก queue (ให้ cron เรียก) — ต้องมี Authorization: Bearer <LINE_DISPATCH_SECRET>
// ส่งจริงเฉพาะเมื่อ LINE_MESSAGING_SENDING_ENABLED=true (ค่าเริ่มต้นปิด)
export async function POST(request: Request) {
  const secret = process.env.LINE_DISPATCH_SECRET?.trim();
  if (!secret) return Response.json({ error: "dispatcher is not configured" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const config = getMessagingConfig();
  if (!config?.sendingEnabled) {
    return Response.json({ ran: false, reason: config ? "sending_disabled" : "not_configured" }, { status: 409 });
  }
  const summary = await dispatchQueuedNotifications({
    store: createSupabaseNotificationStore(createSupabaseAdminClient()),
    config,
  });
  return Response.json(summary);
}
