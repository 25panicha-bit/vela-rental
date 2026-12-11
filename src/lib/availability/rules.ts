// กฎเลือกช่วงวันเช่า (ฝั่งหน้าจอ) — ตรงกับฟังก์ชัน product_unavailable_reason ในฐานข้อมูล
// ใช้เพื่อ "ปิดวันที่เลือกไม่ได้" ให้ลูกค้าเห็นทันทีเท่านั้น
// การตัดสินจริงทำฝั่งเซิร์ฟเวอร์เสมอ (ฐานข้อมูลตรวจซ้ำ + exclusion constraint กันจองทับ)
//
//   ช่วงที่ชุดถูกกันไว้ = [วันเริ่มเช่า − วันขนส่งขาไป, วันคืน + วันขนส่งขากลับ + วันทำความสะอาด]
//   เลือกได้เมื่อ: ไม่มีวันไหนในช่วงนั้นไม่ว่าง และวันส่งออกต้องไม่ก่อนวันนี้ (เวลาไทย)
import { addDays, type IsoDate } from "../calendar/dates.ts";

export type DeliveryMethod = "pickup" | "messenger" | "parcel";

export const DELIVERY_OPTIONS: { value: DeliveryMethod; label: string }[] = [
  { value: "pickup", label: "รับเองที่ร้าน" },
  { value: "messenger", label: "เมสเซนเจอร์" },
  { value: "parcel", label: "ส่งพัสดุ" },
];

export function isDeliveryMethod(value: unknown): value is DeliveryMethod {
  return value === "pickup" || value === "messenger" || value === "parcel";
}

export type RangeRules = {
  today: IsoDate; // วันนี้ตามเวลาไทย
  outboundDays: number; // วันขนส่งขาไป (ไม่คิดค่าเช่า แต่กันชุดไว้)
  returnTransitDays: number; // วันขนส่งขากลับ
  bufferDays: number; // วันทำความสะอาดหลังของกลับถึงร้าน
};

// วันแรก/วันสุดท้ายที่ชุดถูกกันไว้ หากเช่า start–end (นับรวมทั้งสองวัน)
export function blockedSpan(start: IsoDate, end: IsoDate, r: RangeRules) {
  return { first: addDays(start, -r.outboundDays), last: addDays(end, r.returnTransitDays + r.bufferDays) };
}

function spanIsFree(first: IsoDate, last: IsoDate, unavailable: ReadonlySet<IsoDate>) {
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (unavailable.has(d)) return false;
  }
  return true;
}

// เหตุผลที่ช่วงนี้เลือกไม่ได้ (null = เลือกได้) — ชื่อเหตุผลตรงกับฐานข้อมูล
export function rangeProblem(
  start: IsoDate,
  end: IsoDate,
  r: RangeRules,
  unavailable: ReadonlySet<IsoDate>,
): "invalid_dates" | "too_soon" | "booked" | null {
  if (end < start) return "invalid_dates";
  const { first, last } = blockedSpan(start, end, r);
  if (first < r.today) return "too_soon";
  return spanIsFree(first, last, unavailable) ? null : "booked";
}

// วันเริ่มเช่าที่กดได้: อย่างน้อยเช่า 1 วันต้องผ่าน
export function canStartOn(day: IsoDate, r: RangeRules, unavailable: ReadonlySet<IsoDate>) {
  return rangeProblem(day, day, r, unavailable) === null;
}

// เมื่อเลือกวันเริ่มแล้ว วันคืนที่กดได้ (ช่วงที่ต่อเนื่องไม่ทับวันไม่ว่าง)
export function canEndOn(start: IsoDate, day: IsoDate, r: RangeRules, unavailable: ReadonlySet<IsoDate>) {
  return day >= start && rangeProblem(start, day, r, unavailable) === null;
}

export function rentalDays(start: IsoDate, end: IsoDate) {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

export const UNAVAILABLE_REASON_TEXT: Record<string, string> = {
  booked: "ช่วงวันนี้ชุดไม่ว่าง (ติดการจอง หรือช่วงทำความสะอาด/ขนส่ง)",
  too_soon: "เริ่มเร็วเกินไป ไม่ทันส่งชุดก่อนวันเริ่มเช่า",
  invalid_dates: "วันคืนต้องไม่ก่อนวันรับ",
  not_active: "ชุดนี้ยังไม่เปิดให้เช่า",
  not_returned: "ชุดนี้ยังไม่ได้รับคืนจากการเช่าครั้งก่อน",
  not_ready: "ชุดนี้ยังอยู่ระหว่างทำความสะอาด",
  not_found: "ไม่พบชุดนี้",
};
