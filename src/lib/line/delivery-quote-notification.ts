import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getMessagingConfig } from "./config";
import { dispatchQueuedNotifications } from "./dispatcher";
import { DELIVERY_QUOTE_NOTIFICATION } from "./messages";
import { createSupabaseNotificationStore } from "./supabase-store";

export async function sendDeliveryQuoteNotification(db: SupabaseClient<Database>, id: string) {
  const messaging = getMessagingConfig();
  if (!messaging || (!messaging.sendingEnabled && process.env.LINE_DELIVERY_QUOTE_NOTIFICATIONS_ENABLED !== "true")) return false;

  const store = createSupabaseNotificationStore(db, { id, type: DELIVERY_QUOTE_NOTIFICATION });
  const config = { ...messaging, sendingEnabled: true };
  const result = await dispatchQueuedNotifications({ store, config, limit: 1 });
  if (result.ran && result.retryLater && !result.stoppedByRateLimit) {
    await new Promise<void>((resolve) => setTimeout(resolve, 500));
    await dispatchQueuedNotifications({ store, config, limit: 1 });
  }
  const { data } = await db.from("notifications").select("status").eq("id", id).maybeSingle();
  return data?.status === "sent";
}
