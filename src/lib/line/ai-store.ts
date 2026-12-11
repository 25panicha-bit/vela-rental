import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import type { AiCatalogProduct, AiChatMessage } from "./ai-admin";

export async function claimLineWebhookEvent(webhookEventId: string, userId: string): Promise<boolean> {
  const db = createSupabaseAdminClient();
  const { error } = await db.from("line_webhook_events").insert({
    webhook_event_id: webhookEventId,
    event_type: "message",
    line_user_id: userId,
  });
  if (!error) return true;
  if (error.code === "23505") return false;
  throw new Error(`Could not claim LINE webhook event: ${error.message}`);
}

export async function ensureLineSession(userId: string) {
  const db = createSupabaseAdminClient();
  const now = new Date().toISOString();
  // ignoreDuplicates สำคัญ: ห้าม reset mode=human กลับเป็น ai เมื่อมีข้อความใหม่ระหว่างที่แอดมินรับช่วง
  const { error: insertError } = await db.from("line_chat_sessions").upsert(
    { line_user_id: userId },
    { onConflict: "line_user_id", ignoreDuplicates: true },
  );
  if (insertError) throw new Error(`Could not create LINE chat session: ${insertError.message}`);
  const { error } = await db.from("line_chat_sessions").update({ last_customer_message_at: now, updated_at: now }).eq("line_user_id", userId);
  if (error) throw new Error(`Could not update LINE chat session: ${error.message}`);
}

export async function getLineSession(userId: string) {
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("line_chat_sessions")
    .select("mode, paused_until")
    .eq("line_user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not read LINE chat session: ${error.message}`);
  return data;
}

export async function saveLineMessage(input: {
  userId: string;
  role: "user" | "assistant";
  messageType: "text" | "image";
  text: string;
  lineMessageId?: string | null;
  metadata?: Json;
}) {
  const db = createSupabaseAdminClient();
  const { error } = await db.from("line_chat_messages").insert({
    line_user_id: input.userId,
    role: input.role,
    message_type: input.messageType,
    text: input.text,
    line_message_id: input.lineMessageId ?? null,
    metadata: input.metadata ?? {},
  });
  if (error && error.code !== "23505") throw new Error(`Could not save LINE message: ${error.message}`);
}

export async function getRecentLineMessages(userId: string, currentMessageId: string): Promise<AiChatMessage[]> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("line_chat_messages")
    .select("role, text, line_message_id")
    .eq("line_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(7);
  if (error) throw new Error(`Could not load LINE conversation: ${error.message}`);
  return (data ?? []).filter((m) => m.line_message_id !== currentMessageId).slice(0, 6).reverse()
    .map((m) => ({ role: m.role as AiChatMessage["role"], text: m.text.slice(0, 800) }));
}

export async function getActiveCatalogForAi(limit = 200): Promise<AiCatalogProduct[]> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("products")
    .select("product_code, product_name, brand, category, size, colour, rental_1_day, rental_3_day, rental_5_day")
    .eq("status", "active")
    .order("product_code")
    .limit(limit);
  if (error) throw new Error(`Could not load product catalog for LINE: ${error.message}`);
  return data ?? [];
}

export async function setLineSessionResult(userId: string, handoffReason: string | null) {
  const db = createSupabaseAdminClient();
  const now = new Date();
  const handoff = Boolean(handoffReason);
  const { error } = await db.from("line_chat_sessions").update({
    mode: handoff ? "human" : "ai",
    handoff_reason: handoffReason,
    paused_until: handoff ? new Date(now.getTime() + 12 * 60 * 60 * 1000).toISOString() : null,
    last_ai_reply_at: now.toISOString(),
    updated_at: now.toISOString(),
  }).eq("line_user_id", userId);
  if (error) throw new Error(`Could not update LINE handoff state: ${error.message}`);
}

export async function finishLineWebhookEvent(webhookEventId: string, status: "completed" | "failed" | "skipped", error?: string) {
  const db = createSupabaseAdminClient();
  const { error: updateError } = await db.from("line_webhook_events").update({
    status,
    error: error?.slice(0, 500) ?? null,
    updated_at: new Date().toISOString(),
  }).eq("webhook_event_id", webhookEventId);
  if (updateError) throw new Error(`Could not finish LINE webhook event: ${updateError.message}`);
}
