import { test } from "node:test";
import assert from "node:assert/strict";
import { canEndOn, canStartOn, rangeProblem, rentalDays, type RangeRules } from "./rules.ts";

const pickup: RangeRules = { today: "2026-10-12", outboundDays: 0, returnTransitDays: 0, bufferDays: 1 };
const parcel: RangeRules = { today: "2026-10-12", outboundDays: 2, returnTransitDays: 2, bufferDays: 1 };
const none = new Set<string>();
// อีกการจองหนึ่ง (รับเอง) เช่า 18–20 ต.ค. → ชุดไม่ว่าง 18,19,20 + ทำความสะอาด 21
const booked18to20 = new Set(["2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21"]);

test("fully free range", () => {
  assert.equal(rangeProblem("2026-10-14", "2026-10-16", pickup, none), null);
  assert.equal(rentalDays("2026-10-14", "2026-10-16"), 3);
});

test("partly booked range is rejected", () => {
  assert.equal(rangeProblem("2026-10-16", "2026-10-19", pickup, booked18to20), "booked");
  assert.equal(rangeProblem("2026-10-21", "2026-10-21", pickup, booked18to20), "booked"); // cleaning day
});

test("back-to-back: our cleaning day must not hit the next booking", () => {
  // return 16 + cleaning 17 → free on 18? yes: block is 14–17
  assert.equal(rangeProblem("2026-10-14", "2026-10-16", pickup, booked18to20), null);
  // return 17 + cleaning 18 → collides with the booking that starts 18
  assert.equal(rangeProblem("2026-10-14", "2026-10-17", pickup, booked18to20), "booked");
  // next customer after 18–20 (+cleaning 21) can start on 22, not 21
  assert.equal(canStartOn("2026-10-22", pickup, booked18to20), true);
  assert.equal(canStartOn("2026-10-21", pickup, booked18to20), false);
});

test("product with 0 cleaning days can be returned the day before the next booking starts", () => {
  const noBuffer = { ...pickup, bufferDays: 0 };
  assert.equal(rangeProblem("2026-10-14", "2026-10-17", noBuffer, booked18to20), null);
});

test("parcel needs 2 outbound + 2 return days free and cannot start too soon", () => {
  // start 23 → outbound 21–22, but 21 is the other booking's cleaning day
  assert.equal(rangeProblem("2026-10-23", "2026-10-24", parcel, booked18to20), "booked");
  assert.equal(rangeProblem("2026-10-24", "2026-10-25", parcel, booked18to20), null);
  // today is 12 → parcel can start 14 at the earliest (ship 12)
  assert.equal(rangeProblem("2026-10-13", "2026-10-13", parcel, none), "too_soon");
  assert.equal(rangeProblem("2026-10-14", "2026-10-14", parcel, none), null);
});

test("end picker stops before the next unavailable day", () => {
  assert.equal(canEndOn("2026-10-14", "2026-10-16", pickup, booked18to20), true);
  assert.equal(canEndOn("2026-10-14", "2026-10-17", pickup, booked18to20), false);
  assert.equal(canEndOn("2026-10-14", "2026-10-25", pickup, booked18to20), false); // would span the booking
  assert.equal(canEndOn("2026-10-14", "2026-10-13", pickup, none), false); // before start
});

test("pickup today is allowed (Bangkok today), yesterday is not", () => {
  assert.equal(rangeProblem("2026-10-12", "2026-10-12", pickup, none), null);
  assert.equal(rangeProblem("2026-10-11", "2026-10-12", pickup, none), "too_soon");
});
