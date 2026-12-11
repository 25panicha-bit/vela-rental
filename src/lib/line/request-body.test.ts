import { test } from "node:test";
import assert from "node:assert/strict";
import { readWebhookBody } from "./request-body.ts";
test("webhook body: rejects oversized declared and streamed payloads", async () => {
  assert.equal(await readWebhookBody(new Request("https://vela.example", { method: "POST", body: "12345" }), 4), null);
  assert.equal(await readWebhookBody(new Request("https://vela.example", { method: "POST", body: "ok", headers: { "content-length": "999" } }), 4), null);
  assert.equal(await readWebhookBody(new Request("https://vela.example", { method: "POST", body: "ไทย" }), 4), null);
  assert.equal(await readWebhookBody(new Request("https://vela.example", { method: "POST", body: "{}" }), 4), "{}");
});
