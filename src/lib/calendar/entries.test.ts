import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCalendarEntries, parseDateRange, type CalendarItemRow } from "./entries.ts";

// ข้อมูลจำลองในหน่วยความจำเท่านั้น (ไม่แตะฐานข้อมูล) — รูปแบบเดียวกับที่ Supabase ส่งกลับ
const parcel: CalendarItemRow = {
  ship_by_date: "2026-10-16",
  rental_start: "2026-10-18",
  rental_end: "2026-10-20",
  back_date: "2026-10-22",
  available_again_date: "2026-10-24",
  status: "confirmed",
  products: { product_code: "CN-DR-001" },
  bookings: {
    id: "b1",
    booking_number: "VELA-2610-001",
    status: "confirmed",
    customers: { name: "", line_display_name: "Ploy" },
  },
};

const summary = (m: Map<string, { kind: string; productCode: string }[]>) =>
  [...m.entries()].sort().map(([d, es]) => `${d.slice(8)}:${es.map((e) => `${e.productCode}/${e.kind}`).join("+")}`);

test("parcel booking is laid out day by day with every segment", () => {
  const m = buildCalendarEntries([parcel], [], "2026-10-01", "2026-10-31");
  assert.deepEqual(summary(m), [
    "16:CN-DR-001/outbound",
    "17:CN-DR-001/outbound",
    "18:CN-DR-001/rental",
    "19:CN-DR-001/rental",
    "20:CN-DR-001/rental",
    "21:CN-DR-001/return",
    "22:CN-DR-001/return",
    "23:CN-DR-001/cleaning",
  ]);
  const rental = m.get("2026-10-18")![0];
  assert.equal(rental.customer, "Ploy"); // falls back to LINE display name
  assert.equal(rental.bookingId, "b1");
});

test("entries are clipped to the visible range (week view)", () => {
  const m = buildCalendarEntries([parcel], [], "2026-10-18", "2026-10-24");
  assert.deepEqual([...m.keys()].sort(), ["2026-10-18", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"]);
});

test("manual / repair blocks appear as their own entries", () => {
  const m = buildCalendarEntries(
    [],
    [{ block_type: "repair", during: "[2026-10-05,2026-10-07)", note: "", products: { product_code: "TH-TP-003" } }],
    "2026-10-01",
    "2026-10-31",
  );
  assert.deepEqual(summary(m), ["05:TH-TP-003/repair", "06:TH-TP-003/repair"]);
  assert.equal(m.get("2026-10-05")![0].note, "ซ่อม");
});

test("two bookings on the same day stack; overdue is flagged", () => {
  const other: CalendarItemRow = {
    ...parcel,
    ship_by_date: "2026-10-20",
    rental_start: "2026-10-20",
    rental_end: "2026-10-20",
    back_date: "2026-10-20",
    available_again_date: "2026-10-22",
    status: "overdue",
    products: { product_code: "TH-TP-002" },
    bookings: { ...parcel.bookings, id: "b2", booking_number: "VELA-2610-002", customers: { name: "Mint", line_display_name: null } },
  };
  const m = buildCalendarEntries([parcel, other], [], "2026-10-01", "2026-10-31");
  const day20 = m.get("2026-10-20")!;
  assert.equal(day20.length, 2);
  assert.equal(day20.find((e) => e.productCode === "TH-TP-002")?.overdue, true);
});

test("no bookings → empty map; date ranges parse", () => {
  assert.equal(buildCalendarEntries([], [], "2026-10-01", "2026-10-31").size, 0);
  assert.deepEqual(parseDateRange("[2026-10-18,2026-10-22)"), { start: "2026-10-18", end: "2026-10-21" });
  assert.equal(parseDateRange("garbage"), null);
});
