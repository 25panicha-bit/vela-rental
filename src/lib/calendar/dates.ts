// วันที่ในระบบเป็น "YYYY-MM-DD" (วันตามปฏิทินไทย ไม่มีเวลา) คำนวณแบบ UTC ล้วนเพื่อไม่ให้เพี้ยนตาม timezone

export type IsoDate = string;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string" || !ISO.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function toDate(iso: IsoDate) {
  return new Date(`${iso}T00:00:00Z`);
}

function toIso(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: IsoDate, days: number): IsoDate {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

export function addMonths(iso: IsoDate, months: number): IsoDate {
  const d = toDate(iso);
  return toIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)));
}

// "วันนี้" ตามเวลาประเทศไทยเสมอ
export function bangkokToday(now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now);
}

// สัปดาห์เริ่มวันอาทิตย์ (แบบปฏิทินไทยทั่วไป)
export function startOfWeek(iso: IsoDate): IsoDate {
  return addDays(iso, -toDate(iso).getUTCDay());
}

export function startOfMonth(iso: IsoDate): IsoDate {
  return `${iso.slice(0, 7)}-01`;
}

export function daysBetween(from: IsoDate, to: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

// ช่วงวันที่ที่ปฏิทินต้องแสดง: เดือน = ทั้งตาราง 6 แถวรวมวันของเดือนข้างเคียง, สัปดาห์ = 7 วัน
export function calendarRange(view: "month" | "week", anchor: IsoDate): { from: IsoDate; to: IsoDate } {
  if (view === "week") {
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 6) };
  }
  const from = startOfWeek(startOfMonth(anchor));
  return { from, to: addDays(from, 41) };
}

export const THAI_WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

export function thaiMonthYear(iso: IsoDate) {
  return new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "UTC" }).format(toDate(iso));
}

export function thaiShortDate(iso: IsoDate) {
  return new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }).format(toDate(iso));
}

export function thaiLongDate(iso: IsoDate) {
  return new Intl.DateTimeFormat("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(toDate(iso));
}

export function weekdayIndex(iso: IsoDate) {
  return toDate(iso).getUTCDay();
}

// ---------------------------------------------------------------------
// ช่วงต่าง ๆ ของชุดหนึ่งตัวในใบจอง (ตามกฎวันเช่าที่อนุมัติไว้ใน docs/ARCHITECTURE.md Step 4)
//   ส่งออก   = ship_by_date … วันก่อนเริ่มเช่า        (พัสดุ 2 วัน / เมสเซนเจอร์ 0–1 / รับเอง 0)
//   เช่า     = rental_start … rental_end             (วันที่ลูกค้าจ่ายเงิน นับรวมวันแรกและวันคืน)
//   ขากลับ   = วันหลังคืน … back_date                 (วันที่ของกลับถึงร้าน: จริงหรือประมาณการ)
//   ทำความสะอาด = วันหลังของกลับถึงร้าน … วันก่อน available_again_date
// ---------------------------------------------------------------------

export type SegmentKind = "outbound" | "rental" | "return" | "cleaning";

export type Segment = { kind: SegmentKind; start: IsoDate; end: IsoDate };

export type ItemDates = {
  ship_by_date: IsoDate | null;
  rental_start: IsoDate;
  rental_end: IsoDate;
  back_date: IsoDate | null;
  available_again_date: IsoDate | null;
};

export function itemSegments(item: ItemDates): Segment[] {
  const segments: Segment[] = [];
  const shipBy = item.ship_by_date ?? item.rental_start;
  const back = item.back_date ?? item.rental_end;
  const availableAgain = item.available_again_date ?? addDays(back, 1);

  if (shipBy < item.rental_start) {
    segments.push({ kind: "outbound", start: shipBy, end: addDays(item.rental_start, -1) });
  }
  segments.push({ kind: "rental", start: item.rental_start, end: item.rental_end });
  if (back > item.rental_end) {
    segments.push({ kind: "return", start: addDays(item.rental_end, 1), end: back });
  }
  const cleaningEnd = addDays(availableAgain, -1);
  if (cleaningEnd > back) {
    segments.push({ kind: "cleaning", start: addDays(back, 1), end: cleaningEnd });
  }
  return segments;
}

export const SEGMENT_LABELS: Record<SegmentKind, string> = {
  outbound: "ส่งออก",
  rental: "เช่า",
  return: "ขากลับ",
  cleaning: "ทำความสะอาด",
};
