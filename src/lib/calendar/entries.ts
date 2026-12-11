import { daysBetween, itemSegments, type IsoDate, type ItemDates, type SegmentKind } from "./dates.ts";
import type { Database } from "@/types/database";

type BookingStatus = Database["public"]["Enums"]["booking_status"];

export type CalendarEntry = {
  key: string;
  kind: SegmentKind | "manual" | "repair";
  productCode: string;
  customer?: string;
  bookingId?: string;
  bookingNumber?: string;
  bookingStatus?: BookingStatus;
  overdue?: boolean;
  note?: string;
};

export type CalendarItemRow = ItemDates & {
  status: string;
  products: { product_code: string };
  bookings: {
    id: string;
    booking_number: string;
    status: BookingStatus;
    customers: { name: string; line_display_name: string | null } | null;
  };
};

export type CalendarBlockRow = {
  block_type: string;
  during: unknown;
  note: string;
  products: { product_code: string };
};

// "[2026-10-18,2026-10-22)" → วันแรกที่บล็อก และวันสุดท้ายที่บล็อก (นับรวม)
export function parseDateRange(range: string): { start: IsoDate; end: IsoDate } | null {
  const m = /^\[(\d{4}-\d{2}-\d{2}),(\d{4}-\d{2}-\d{2})\)$/.exec(range);
  if (!m) return null;
  const end = new Date(`${m[2]}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  return { start: m[1], end: end.toISOString().slice(0, 10) };
}

// วางทุกช่วง (ส่งออก / เช่า / ขากลับ / ทำความสะอาด / บล็อก) ลงในแต่ละวันของช่วงที่แสดง
export function buildCalendarEntries(
  items: CalendarItemRow[],
  blocks: CalendarBlockRow[],
  from: IsoDate,
  to: IsoDate,
): Map<IsoDate, CalendarEntry[]> {
  const byDay = new Map<IsoDate, CalendarEntry[]>();
  const put = (start: IsoDate, end: IsoDate, entry: Omit<CalendarEntry, "key">, id: string) => {
    const s = start < from ? from : start;
    const e = end > to ? to : end;
    if (s > e) return;
    for (const d of daysBetween(s, e)) {
      const list = byDay.get(d) ?? [];
      list.push({ ...entry, key: `${id}-${entry.kind}-${d}` });
      byDay.set(d, list);
    }
  };
  items.forEach((item, i) => {
    const booking = item.bookings;
    const customer = booking.customers?.name || booking.customers?.line_display_name || "ลูกค้า";
    for (const seg of itemSegments(item)) {
      put(
        seg.start,
        seg.end,
        {
          kind: seg.kind,
          productCode: item.products.product_code,
          customer,
          bookingId: booking.id,
          bookingNumber: booking.booking_number,
          bookingStatus: booking.status,
          overdue: item.status === "overdue",
        },
        `item${i}`,
      );
    }
  });
  blocks.forEach((block, i) => {
    const range = parseDateRange(String(block.during));
    if (!range) return;
    const repair = block.block_type === "repair";
    put(
      range.start,
      range.end,
      { kind: repair ? "repair" : "manual", productCode: block.products.product_code, note: block.note || (repair ? "ซ่อม" : "บล็อกวัน") },
      `block${i}`,
    );
  });
  return byDay;
}
