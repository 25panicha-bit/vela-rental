import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { LineAiConfig } from "./config";
import type { ActionableLineMessage } from "./webhook";

export function selectLineAiMessage(
  event: ActionableLineMessage,
  ai: LineAiConfig,
): ActionableLineMessage | null {
  const text = event.text;
  if (text?.startsWith("VELA-TEST ")) {
    const match = /^VELA-TEST ([a-f0-9]{32})\s+([\s\S]+)$/.exec(text);
    if (!match || !ai.testCodeHash) return null;
    const expected = Buffer.from(ai.testCodeHash, "hex");
    const provided = createHash("sha256").update(match[1]).digest();
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;
    const question = match[2].trim();
    return question ? { ...event, text: question } : null;
  }
  return ai.replyEnabled ? event : null;
}
