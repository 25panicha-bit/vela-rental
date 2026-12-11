import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  bangkokToday,
  calendarRange,
  isIsoDate,
  itemSegments,
  startOfWeek,
  thaiMonthYear,
} from "./dates.ts";

// ตัวอย่าง 18–20 ต.ค. ที่อนุมัติไว้ใน docs/ARCHITECTURE.md (ทำความสะอาด 1 วัน)
const compact = (s: ReturnType<typeof itemSegments>) => s.map((x) => `${x.kind}:${x.start.slice(8)}-${x.end.slice(8)}`).join(" ");

test("self pickup 18–20 Oct: rental 18–20, cleaning 21, free 22", () => {
  const s = itemSegments({
    ship_by_date: "2026-10-18",
    rental_start: "2026-10-18",
    rental_end: "2026-10-20",
    back_date: "2026-10-20",
    available_again_date: "2026-10-22",
  });
  assert.equal(compact(s), "rental:18-20 cleaning:21-21");
});

test("parcel 18–20 Oct: outbound 16–17, rental 18–20, return 21–22, cleaning 23", () => {
  const s = itemSegments({
    ship_by_date: "2026-10-16",
    rental_start: "2026-10-18",
    rental_end: "2026-10-20",
    back_date: "2026-10-22",
    available_again_date: "2026-10-24",
  });
  assert.equal(compact(s), "outbound:16-17 rental:18-20 return:21-22 cleaning:23-23");
});

test("messenger +1/+1 days: outbound 17, return 21, cleaning 22", () => {
  const s = itemSegments({
    ship_by_date: "2026-10-17",
    rental_start: "2026-10-18",
    rental_end: "2026-10-20",
    back_date: "2026-10-21",
    available_again_date: "2026-10-23",
  });
  assert.equal(compact(s), "outbound:17-17 rental:18-20 return:21-21 cleaning:22-22");
});

test("product with 0 cleaning days and a 1-day rental", () => {
  const s = itemSegments({
    ship_by_date: "2026-10-18",
    rental_start: "2026-10-18",
    rental_end: "2026-10-18",
    back_date: "2026-10-18",
    available_again_date: "2026-10-19",
  });
  assert.equal(compact(s), "rental:18-18");
});

test("parcel returned early on 21: return 21, cleaning 22", () => {
  const s = itemSegments({
    ship_by_date: "2026-10-16",
    rental_start: "2026-10-18",
    rental_end: "2026-10-20",
    back_date: "2026-10-21",
    available_again_date: "2026-10-23",
  });
  assert.equal(compact(s), "outbound:16-17 rental:18-20 return:21-21 cleaning:22-22");
});

test("date helpers", () => {
  assert.equal(addDays("2026-10-31", 1), "2026-11-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(startOfWeek("2026-10-14"), "2026-10-11"); // Wed → Sunday
  assert.deepEqual(calendarRange("week", "2026-10-14"), { from: "2026-10-11", to: "2026-10-17" });
  const month = calendarRange("month", "2026-10-14");
  assert.equal(month.from, "2026-09-27");
  assert.equal(month.to, "2026-11-07");
  assert.ok(isIsoDate("2026-02-28"));
  assert.ok(!isIsoDate("2026-02-30"));
  assert.ok(!isIsoDate("2026/10/14"));
  assert.match(thaiMonthYear("2026-10-01"), /ตุลาคม/);
});

test("Bangkok 'today' crosses midnight before UTC does", () => {
  // 2026-10-11 17:30 UTC = 2026-10-12 00:30 in Bangkok
  assert.equal(bangkokToday(new Date("2026-10-11T17:30:00Z")), "2026-10-12");
  assert.equal(bangkokToday(new Date("2026-10-11T16:30:00Z")), "2026-10-11");
});
