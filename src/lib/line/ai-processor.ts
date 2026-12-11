import "server-only";
import type { ActionableLineMessage } from "./webhook";
import type { LineAiConfig, MessagingConfig } from "./config";
import { generateAiDecision } from "./ai-admin";
import { handoffForStaff, messengerQuoteReply, relevantProducts, reviewLineMessage } from "./ai-context";
import { replyText } from "./client";
import { selectLineAiMessage } from "./ai-test-mode";
import {
  claimLineWebhookEvent,
  ensureLineSession,
  finishLineWebhookEvent,
  getActiveCatalogForAi,
  getLineSession,
  getRecentLineMessages,
  saveLineMessage,
  setLineSessionResult,
} from "./ai-store";

export async function processLineAiMessage(
  incoming: ActionableLineMessage,
  config: { messaging: MessagingConfig; ai: LineAiConfig },
) {
  const event = selectLineAiMessage(incoming, config.ai);
  if (!event) return { kind: "disabled" as const };
  if (!(await claimLineWebhookEvent(event.webhookEventId, event.userId))) return { kind: "duplicate" as const };
  try {
    const review = reviewLineMessage(event.text);
    await ensureLineSession(event.userId);
    const [, session] = await Promise.all([
      saveLineMessage({
        userId: event.userId,
        role: "user",
        messageType: event.messageType,
        text: review ? "[แอดมินตรวจข้อความหรือรูปใน LINE]" : event.text ?? "",
        lineMessageId: event.messageId,
      }),
      getLineSession(event.userId),
    ]);

    if (session?.mode === "human" && session.paused_until && new Date(session.paused_until) > new Date()) {
      await finishLineWebhookEvent(event.webhookEventId, "skipped", "human handoff is active");
      return { kind: "human" as const };
    }

    let decision = review ?? messengerQuoteReply(event.text ?? "");
    if (!decision) {
      const currentText = event.text ?? "";
      const [history, catalog] = await Promise.all([getRecentLineMessages(event.userId, event.messageId), getActiveCatalogForAi()]);
      const recentMessages = history.filter((message) => !reviewLineMessage(message.text));
      try {
        decision = await generateAiDecision({
          config: config.ai,
          recentMessages,
          products: relevantProducts(currentText, recentMessages, catalog),
          currentText,
        });
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "TimeoutError") throw error;
        decision = handoffForStaff("Reply timed out");
      }
    }
    if (decision.action === "ignore") {
      await finishLineWebhookEvent(event.webhookEventId, "completed");
      return { kind: "ignored" as const };
    }
    const sent = await replyText(
      { replyToken: event.replyToken, text: decision.text, accessToken: config.messaging.accessToken },
    );
    if (sent.kind !== "accepted") throw new Error(`LINE reply ${sent.kind}: ${sent.reason}`);
    await saveLineMessage({ userId: event.userId, role: "assistant", messageType: "text", text: decision.text });
    await setLineSessionResult(event.userId, decision.action === "handoff" ? decision.reason || "needs human review" : null);
    await finishLineWebhookEvent(event.webhookEventId, "completed");
    return { kind: decision.action as "reply" | "handoff" };
  } catch (error) {
    const reason = error instanceof Error && /^OpenAI response failed: HTTP \d{3}(?: \((?:insufficient_quota|rate_limit_exceeded|billing_hard_limit_reached)\))?$/.test(error.message)
      ? error.message
      : "LINE AI processing failed";
    await finishLineWebhookEvent(event.webhookEventId, "failed", reason).catch(() => undefined);
    throw error;
  }
}
