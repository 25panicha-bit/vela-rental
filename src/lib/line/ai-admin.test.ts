import { test } from "node:test";
import assert from "node:assert/strict";
import { generateAiDecision, parseAiDecision } from "./ai-admin.ts";

test("AI decision parser only accepts the three safe actions and valid reply text", () => {
  assert.deepEqual(parseAiDecision('{"action":"reply","text":"ได้เลยค่ะ","reason":"normal"}'), {
    action: "reply", text: "ได้เลยค่ะ", reason: "normal",
  });
  assert.equal(parseAiDecision('{"action":"pay","text":"โอนเลย","reason":"x"}'), null);
  assert.equal(parseAiDecision('{"action":"reply","text":"","reason":"x"}'), null);
  assert.deepEqual(parseAiDecision('```json\n{"action":"ignore","text":"","reason":"sticker"}\n```')?.action, "ignore");
});

test("AI sections render as plain LINE text with balanced spacing", () => {
  const reply = parseAiDecision(JSON.stringify({ action: "reply", title: "## รายละเอียดชุด", text: "**Cobain corset top**\r\nไซซ์: M\r\nเช่า 3 วัน 140 บาท\r\nnext_step:\nreason: internal catalog",
    next_step: "next_step: ส่งวันรับ–วันคืนมาได้เลยค่ะ", reason: "catalog" }));
  assert.equal(reply?.text, "รายละเอียดชุด\n\nCobain corset top\nไซซ์ M\nเช่า 3 วัน 140 บาท\n\nส่งวันรับ–วันคืนมาได้เลยค่ะ");
  const duplicated = parseAiDecision(JSON.stringify({ action: "reply", text: "ชื่อชุด\nCobain corset top\nไซซ์\nM\n\nnext_step ส่งวันรับ–วันคืนได้เลยค่ะ",
    next_step: "ส่งวันรับ–วันคืนได้เลยค่ะ" }));
  assert.equal(duplicated?.text, "ชื่อชุด Cobain corset top\nไซซ์ M\n\nส่งวันรับ–วันคืนได้เลยค่ะ");
  const embedded = parseAiDecision(JSON.stringify({ action: "reply", text: "ราคาเช่า 140 บาทค่ะ\n\nnext_step\nส่งวันรับ–วันคืนได้เลยค่ะ" }));
  assert.equal(embedded?.text, "ราคาเช่า 140 บาทค่ะ\n\nส่งวันรับ–วันคืนได้เลยค่ะ");
  assert.equal(parseAiDecision(JSON.stringify({ action: "reply", title: "หัวข้อเท่านั้น", text: "" })), null);
});

test("AI request does not store provider data and accepts a structured handoff", async () => {
  let requestBody = "";
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    requestBody = String(init.body);
    return new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "output_text", text: '{"action":"handoff","text":"รับเรื่องให้แล้วค่ะ แอดมินจะตรวจให้นะคะ","reason":"payment proof"}' }] }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const decision = await generateAiDecision({
    config: { apiKey: "sk-not-real", model: "gpt-5-mini", replyEnabled: true },
    recentMessages: [{ role: "user", text: "ส่งสลิปแล้วค่ะ" }],
    products: [],
    currentText: "ช่วยเช็กยอดให้หน่อย",
    fetchImpl,
  });
  const request = JSON.parse(requestBody) as Record<string, unknown>;
  assert.equal(decision.action, "handoff");
  assert.equal(request.store, false);
  assert.equal(request.model, "gpt-5-mini");
  assert.deepEqual(request.reasoning, { effort: "minimal" });
  assert.ok(!JSON.stringify(request).includes("sk-not-real"), "API key belongs in the header, never the request body");
  const input = request.input as { content: { type: string }[] }[];
  assert.deepEqual(input.flatMap((message) => message.content.map((part) => part.type)), ["input_text"]);
});

test("OpenAI quota errors are distinguishable without retaining provider error text", async () => {
  const fetchImpl: typeof fetch = async () => Response.json({
    error: { code: "insufficient_quota", message: "private provider details" },
  }, { status: 429 });
  await assert.rejects(generateAiDecision({
    config: { apiKey: "sk-not-real", model: "gpt-test", replyEnabled: false },
    recentMessages: [],
    products: [],
    currentText: "สวัสดีค่ะ",
    fetchImpl,
  }), { message: "OpenAI response failed: HTTP 429 (insufficient_quota)" });
});
