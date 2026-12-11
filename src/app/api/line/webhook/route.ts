import { after } from "next/server";
import { readWebhookBody } from "@/lib/line/request-body";
import { getLineAiConfig, getMessagingConfig } from "@/lib/line/config";
import { handleLineWebhook, parseActionableLineMessages } from "@/lib/line/webhook";
import { processLineAiMessage } from "@/lib/line/ai-processor";

export const maxDuration = 60;

// Webhook URL สำหรับ Messaging API channel: https://<โดเมนจริง>/api/line/webhook (ต้องเป็น HTTPS)
export async function POST(request: Request) {
  const rawBody = await readWebhookBody(request);
  if (rawBody === null) return Response.json({ error: "payload too large" }, { status: 413 }); // body ดิบสำหรับตรวจลายเซ็น
  const messaging = getMessagingConfig();
  const result = handleLineWebhook(rawBody, request.headers.get("x-line-signature"), messaging);
  if (result.events?.length) {
    // บันทึกเฉพาะประเภท event (ไม่มี userId/ข้อความ)
    console.info("[line-webhook]", result.events.map((e) => `${e.type}${e.isRedelivery ? "(redelivery)" : ""}`).join(","));
  }
  const ai = getLineAiConfig();
  if (result.status === 200 && messaging && ai && (ai.testCodeHash || ai.replyEnabled)) {
    const actionable = parseActionableLineMessages(rawBody);
    if (actionable.length) {
      after(async () => {
        const conversations = Map.groupBy(actionable, (event) => event.userId);
        const counts = await Promise.all(Array.from(conversations.values(), async (events) => {
          let failures = 0;
          for (const event of events) {
            await processLineAiMessage(event, { messaging, ai }).catch(() => { failures++; });
          }
          return failures;
        }));
        const failed = counts.reduce((sum, count) => sum + count, 0);
        if (failed) console.error(`[line-ai] ${failed} event(s) failed`);
      });
    }
  }
  return Response.json(result.body, { status: result.status });
}
