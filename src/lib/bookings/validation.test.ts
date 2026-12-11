import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPaymentAmount, parseBaht, parseBookingDraft, parseDepositCharge, parseRefundInput } from "./validation.ts";

const C = "c0000000-0000-0000-0000-000000000001";
const P1 = "00000000-0000-0000-0000-000000000001";
const P2 = "00000000-0000-0000-0000-000000000002";
const base = { customerId: C, delivery: "pickup", start: "2026-10-18", end: "2026-10-20", productIds: [P1], deliveryFee: "", discount: "" };

test("valid single and multi-item drafts", () => {
  const one = parseBookingDraft(base);
  assert.equal(one.ok, true);
  if (one.ok) assert.deepEqual([one.draft.deliveryFee, one.draft.discount, one.draft.messengerOutboundDays], [0, 0, 0]);
  const two = parseBookingDraft({ ...base, productIds: [P1, P2], deliveryFee: "1,200", discount: "50.5" });
  assert.equal(two.ok, true);
  if (two.ok) assert.deepEqual([two.draft.deliveryFee, two.draft.discount], [1200, 50.5]);
});

test("rejects missing customer, products, bad dates, duplicates", () => {
  const r = parseBookingDraft({ ...base, customerId: "x", productIds: [P1, P1], end: "2026-10-17" });
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.ok(r.errors.some((e) => e.includes("ลูกค้า")));
    assert.ok(r.errors.some((e) => e.includes("ซ้ำ")));
    assert.ok(r.errors.some((e) => e.includes("วันคืน")));
  }
  assert.equal(parseBookingDraft({ ...base, productIds: [] }).ok, false);
  assert.equal(parseBookingDraft({ ...base, start: "2026-02-30" }).ok, false);
});

test("messenger extra transit days only 0/1 and only for messenger", () => {
  assert.equal(parseBookingDraft({ ...base, delivery: "messenger", messengerOutboundDays: 1, messengerReturnDays: 1 }).ok, true);
  assert.equal(parseBookingDraft({ ...base, delivery: "messenger", messengerOutboundDays: 2 }).ok, false);
  assert.equal(parseBookingDraft({ ...base, delivery: "parcel", messengerOutboundDays: 1 }).ok, false);
});

test("money parsing", () => {
  assert.equal(parseBaht("1,250.75"), 1250.75);
  assert.equal(parseBaht(""), 0);
  assert.equal(parseBaht("", { required: true }), null);
  assert.equal(parseBaht("-5"), null);
  assert.equal(parseBaht("1.234"), null);
  assert.equal(parseBaht("abc"), null);
});

test("payment amount vs outstanding", () => {
  assert.deepEqual(checkPaymentAmount(1500, 1500), { kind: "exact" });
  assert.deepEqual(checkPaymentAmount(1000, 1500), { kind: "partial", shortBy: 500 });
  assert.deepEqual(checkPaymentAmount(1600, 1500), { kind: "over", overBy: 100 });
  assert.deepEqual(checkPaymentAmount(0.1 + 0.2, 0.3), { kind: "exact" }); // no float surprises
  assert.equal(checkPaymentAmount(0, 1500).kind, "invalid");
  assert.equal(checkPaymentAmount(null, 1500).kind, "invalid");
  assert.equal(checkPaymentAmount(100, 0).kind, "invalid");
});

const KEY = "d0000000-0000-4000-8000-000000000001";

test("refund input: must confirm the transfer was really made, with amount and reference", () => {
  const good = { amount: "1,200", reference: " KBANK-123 ", idempotencyKey: KEY, note: " ok ", transferred: true };
  assert.deepEqual(parseRefundInput(good), {
    ok: true,
    value: { amount: 1200, reference: "KBANK-123", idempotencyKey: KEY, note: "ok" },
  });
  const notConfirmed = parseRefundInput({ ...good, transferred: false });
  assert.equal(notConfirmed.ok, false);
  assert.match(notConfirmed.ok ? "" : notConfirmed.message, /โอนคืนให้ลูกค้าแล้วจริง/);
  assert.equal(parseRefundInput({ ...good, transferred: "true" }).ok, false, "only a real boolean true counts");
  assert.equal(parseRefundInput({ ...good, amount: "0" }).ok, false);
  assert.equal(parseRefundInput({ ...good, amount: "-5" }).ok, false);
  assert.equal(parseRefundInput({ ...good, amount: "" }).ok, false);
  assert.equal(parseRefundInput({ ...good, reference: "   " }).ok, false);
  assert.equal(parseRefundInput({ ...good, idempotencyKey: "reuse-me" }).ok, false);
  assert.equal(parseRefundInput({ ...good, idempotencyKey: undefined }).ok, false);
});

test("deposit deduction input: type from the list, reason required", () => {
  const good = { amount: "150", chargeType: "damage", reason: "stain", idempotencyKey: KEY };
  assert.equal(parseDepositCharge(good).ok, true);
  assert.equal(parseDepositCharge({ ...good, chargeType: "bonus" }).ok, false);
  assert.equal(parseDepositCharge({ ...good, reason: " " }).ok, false);
  assert.equal(parseDepositCharge({ ...good, amount: "0" }).ok, false);
  assert.equal(parseDepositCharge({ ...good, idempotencyKey: "x" }).ok, false);
});
