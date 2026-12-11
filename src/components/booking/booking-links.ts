import type { IsoDate } from "@/lib/calendar/dates";
import type { DeliveryMethod } from "@/lib/availability/rules";

// ส่งช่วงวันที่เลือกต่อไปทุกหน้าผ่าน URL (?start=&end=&delivery=)
export function withDates(path: string, start?: IsoDate, end?: IsoDate, delivery?: DeliveryMethod) {
  const q = new URLSearchParams();
  if (start) q.set("start", start);
  if (end) q.set("end", end);
  if (delivery) q.set("delivery", delivery);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}
