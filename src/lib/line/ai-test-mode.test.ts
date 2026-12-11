import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { selectLineAiMessage } from "./ai-test-mode.ts";
import type { ActionableLineMessage } from "./webhook.ts";

test("test-only mode accepts a correct code without processing customer text or images", () => {
  const code = "a".repeat(32);
  const ai = { apiKey: "test", model: "test", replyEnabled: false, testCodeHash: createHash("sha256").update(code).digest("hex") };
  const event: ActionableLineMessage = {
    webhookEventId: "event", replyToken: "token", userId: "user", messageId: "message",
    messageType: "text", text: "ชุดนี้ว่างไหม", timestamp: 1,
  };
  assert.equal(selectLineAiMessage(event, ai), null);
  assert.equal(selectLineAiMessage({ ...event, messageType: "image", text: null }, ai), null);
  assert.equal(selectLineAiMessage({ ...event, text: `VELA-TEST ${"b".repeat(32)} hello` }, ai), null);
  const testMessage = { ...event, text: `VELA-TEST ${code} ขอวิธีเช่าค่ะ` };
  assert.deepEqual(selectLineAiMessage(testMessage, ai), { ...event, text: "ขอวิธีเช่าค่ะ" });
  assert.equal(selectLineAiMessage(testMessage, { ...ai, testCodeHash: undefined }), null);
  assert.deepEqual(selectLineAiMessage(event, { ...ai, replyEnabled: true }), event);
});
