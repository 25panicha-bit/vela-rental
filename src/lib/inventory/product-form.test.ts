import { test } from "node:test";
import assert from "node:assert/strict";
import { parseProductForm, type ProductFormValues } from "./product-form.ts";

const CATEGORIES = ["DR", "TP", "SK", "PT", "SET", "BL", "JK", "BG", "AC", "HT", "SH"];

const valid: ProductFormValues = {
  product_code: "th-dr-001",
  product_name: "Silk Slip Dress",
  brand: "Vela",
  size: "S",
  colour: "Black",
  measurements: "",
  description: "",
  condition: "ดีมาก",
  rental_1_day: "500",
  rental_3_day: "1,200",
  rental_5_day: "1800.50",
  buffer_days: "",
  status: "active",
  cost_price: "1500",
  security_value: "",
};

test("valid form: uppercases code, derives country + category, parses prices", () => {
  const r = parseProductForm(valid, CATEGORIES);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.data.product.product_code, "TH-DR-001");
  assert.equal(r.data.product.brand_country, "TH");
  assert.equal(r.data.product.category, "DR");
  assert.equal(r.data.product.rental_3_day, 1200);
  assert.equal(r.data.product.rental_5_day, 1800.5);
  assert.equal(r.data.product.buffer_days, null);
  assert.deepEqual(r.data.costs, { cost_price: 1500, security_value: null });
});

test("three-letter category (SET) is accepted", () => {
  const r = parseProductForm({ ...valid, product_code: "TH-SET-003" }, CATEGORIES);
  assert.equal(r.ok, true);
});

test("bad code format and unknown category are rejected", () => {
  for (const code of ["TH-DR-1", "THDR001", "T-DR-001", "TH-DR-00A", ""]) {
    const r = parseProductForm({ ...valid, product_code: code }, CATEGORIES);
    assert.equal(r.ok, false, code);
    if (!r.ok) assert.ok(r.errors.product_code);
  }
  const unknown = parseProductForm({ ...valid, product_code: "TH-XX-001" }, CATEGORIES);
  assert.equal(unknown.ok, false);
  if (!unknown.ok) assert.match(unknown.errors.product_code ?? "", /XX/);
});

test("prices: required, numeric, not negative", () => {
  for (const price of ["", "-1", "abc", "12.345"]) {
    const r = parseProductForm({ ...valid, rental_1_day: price }, CATEGORIES);
    assert.equal(r.ok, false, price);
    if (!r.ok) assert.ok(r.errors.rental_1_day);
  }
  const zero = parseProductForm({ ...valid, rental_1_day: "0" }, CATEGORIES);
  assert.equal(zero.ok, true);
});

test("cost and security value are optional but must be numbers", () => {
  const bad = parseProductForm({ ...valid, cost_price: "x" }, CATEGORIES);
  assert.equal(bad.ok, false);
  const empty = parseProductForm({ ...valid, cost_price: "", security_value: "2,000" }, CATEGORIES);
  assert.equal(empty.ok, true);
  if (empty.ok) assert.deepEqual(empty.data.costs, { cost_price: null, security_value: 2000 });
});

test("buffer days only 0/1/2 or default; status must be known", () => {
  assert.equal(parseProductForm({ ...valid, buffer_days: "3" }, CATEGORIES).ok, false);
  const two = parseProductForm({ ...valid, buffer_days: "2" }, CATEGORIES);
  assert.equal(two.ok && two.data.product.buffer_days, 2);
  assert.equal(parseProductForm({ ...valid, status: "sold" }, CATEGORIES).ok, false);
  assert.equal(parseProductForm({ ...valid, status: "repair" }, CATEGORIES).ok, true);
});

test("missing name reports the name field", () => {
  const r = parseProductForm({ ...valid, product_name: "" }, CATEGORIES);
  assert.equal(r.ok, false);
  if (!r.ok) assert.ok(r.errors.product_name);
});
