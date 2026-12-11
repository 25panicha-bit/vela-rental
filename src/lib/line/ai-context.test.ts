import assert from "node:assert/strict";
import { test } from "node:test";
import type { AiCatalogProduct } from "./ai-admin.ts";
import { messengerQuoteReply, relevantProducts, reviewLineMessage } from "./ai-context.ts";

const cobain: AiCatalogProduct = {
  product_code: "AU-TP-001", product_name: "Cobain corset top", brand: "Aurelia",
  category: "top", size: "M", colour: "black", rental_1_day: 90, rental_3_day: 140, rental_5_day: 170,
};
const other = { ...cobain, product_code: "SL-TP-014", product_name: "Vintage Blue Stripe Top", brand: "Sleepat11" };
const catalog = [other, cobain];

test("messenger quote questions get the pickup pin, while parcel and mixed questions use their normal flow", () => {
  for (const question of ["ขอเช็คค่าแมสหน่อยค่ะ", "เมสเซนเจอร์ค่าส่งเท่าไร", "ขอหมุดต้นทางของ messenger ค่ะ"]) {
    const reply = messengerQuoteReply(question);
    assert.equal(reply?.action, "reply");
    assert.match(reply?.text ?? "", /Maxxi Prime Condo รัชดา–สุทธิสาร/);
    assert.match(reply?.text ?? "", /https:\/\/goo\.gl\/maps\/kJnDNUSc4vrVn3Ea8/);
    assert.match(reply?.text ?? "", /\n\nMaxxi Prime Condo รัชดา–สุทธิสาร\nhttps:\/\/goo\.gl\/maps\/kJnDNUSc4vrVn3Ea8\n\n/);
  }
  assert.equal(messengerQuoteReply("ค่าส่งพัสดุเท่าไหร่"), null);
  assert.equal(messengerQuoteReply("Cobain ค่าเช่าเท่าไหร่ ไซซ์อะไร ขอเช็กค่าส่งแมสด้วยค่ะ"), null);
  assert.equal(messengerQuoteReply("ส่งแมสออกหรือยังคะ"), null);
  assert.equal(messengerQuoteReply("ขอเช็กสถานะเมสเซนเจอร์ให้หน่อยค่ะ"), null);
});

test("only includes products identified by code, name, or a follow-up reference", () => {
  const previous = [{ role: "user", text: "สนใจ Cobain ค่ะ" }] as const;
  assert.deepEqual(relevantProducts("ขอราคา au–tp–001 กับไซซ์ค่ะ", [], catalog), [cobain]);
  assert.deepEqual(relevantProducts("เช่า 3 วันเท่าไหร่คะ", [...previous], catalog), [cobain]);
  assert.deepEqual(relevantProducts("AU-TP-999 ตัวนี้ราคาเท่าไหร่", [...previous], catalog), []);
  assert.deepEqual(relevantProducts("Somerset ราคาเท่าไหร่คะ", [...previous], catalog), []);
  assert.deepEqual(relevantProducts("เช่ายังไงคะ", [...previous], catalog), []);
  assert.deepEqual(relevantProducts("Vintage Blue Stripe Top ไซซ์อะไร", [], catalog), [other]);
});

test("routes photos and document or payment messages to staff", () => {
  assert.equal(reviewLineMessage(null)?.action, "handoff");
  assert.equal(reviewLineMessage("ส่งรูปบัตรประชาชนแล้วค่ะ")?.action, "handoff");
  assert.equal(reviewLineMessage("แนบสลิปไว้ค่ะ")?.action, "handoff");
  assert.equal(reviewLineMessage("ต้องจ่ายมัดจำไหมคะ")?.action, "handoff");
  assert.equal(reviewLineMessage("สอบถามราคา Cobain ค่ะ"), null);
});
