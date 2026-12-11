import Link from "next/link";
import { SEGMENT_LABELS, THAI_WEEKDAYS, thaiLongDate, weekdayIndex, type IsoDate, type SegmentKind } from "@/lib/calendar/dates";
import type { CalendarEntry } from "@/lib/calendar/entries";
import { bookingStatusLabel } from "@/lib/calendar/queries";

export type { CalendarEntry };


// สีตามช่วงเวลา (สีของช่วง "เช่า" เปลี่ยนตามสถานะการจอง)
function chipClass(e: CalendarEntry) {
  if (e.kind === "rental") {
    switch (e.bookingStatus) {
      case "pending_payment":
        return "bg-amber-100 border-amber-400 text-amber-900";
      case "active":
        return "bg-indigo-100 border-indigo-400 text-indigo-900";
      case "completed":
        return "bg-gray-100 border-gray-300 text-gray-600";
      case "cancelled":
        return "bg-red-50 border-red-300 text-red-700 line-through";
      default:
        return "bg-blue-100 border-blue-400 text-blue-900";
    }
  }
  if (e.kind === "outbound" || e.kind === "return") return "bg-sky-50 border-sky-300 border-dashed text-sky-900";
  if (e.kind === "cleaning") return "bg-purple-100 border-purple-300 text-purple-900";
  if (e.kind === "repair") return "bg-zinc-200 border-zinc-400 text-zinc-800";
  return "bg-gray-200 border-gray-400 text-gray-800";
}

function chipText(e: CalendarEntry) {
  if (e.kind === "manual") return `${e.productCode} · บล็อก`;
  if (e.kind === "repair") return `${e.productCode} · ซ่อม`;
  if (e.kind === "rental") return `${e.productCode} · ${e.customer ?? "ลูกค้า"}`;
  return `${e.productCode} · ${SEGMENT_LABELS[e.kind]}`;
}

export function Chip({ entry }: { entry: CalendarEntry }) {
  const title = [
    entry.bookingNumber,
    entry.productCode,
    entry.customer,
    entry.kind === "manual" || entry.kind === "repair" ? entry.note : SEGMENT_LABELS[entry.kind as SegmentKind],
    entry.bookingStatus && bookingStatusLabel(entry.bookingStatus),
    entry.overdue ? "คืนช้า" : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const className = `block truncate rounded border px-1.5 py-0.5 text-xs ${chipClass(entry)} ${
    entry.overdue ? "ring-2 ring-red-500" : ""
  }`;
  if (entry.bookingId) {
    return (
      <Link href={`/admin/bookings/${entry.bookingId}`} title={title} className={`${className} hover:opacity-80`}>
        {chipText(entry)}
        {entry.overdue && " · คืนช้า"}
      </Link>
    );
  }
  return (
    <span title={title} className={className}>
      {chipText(entry)}
    </span>
  );
}

export function Legend() {
  const items: { label: string; entry: CalendarEntry }[] = [
    { label: "เช่า · รอชำระ", entry: { key: "a", kind: "rental", productCode: "", bookingStatus: "pending_payment" } },
    { label: "เช่า · ยืนยันแล้ว", entry: { key: "b", kind: "rental", productCode: "", bookingStatus: "confirmed" } },
    { label: "เช่า · กำลังเช่า", entry: { key: "c", kind: "rental", productCode: "", bookingStatus: "active" } },
    { label: "เช่า · เสร็จสิ้น", entry: { key: "d", kind: "rental", productCode: "", bookingStatus: "completed" } },
    { label: "ส่งออก / ขากลับ", entry: { key: "e", kind: "outbound", productCode: "" } },
    { label: "ทำความสะอาด", entry: { key: "f", kind: "cleaning", productCode: "" } },
    { label: "บล็อก / ซ่อม", entry: { key: "g", kind: "manual", productCode: "" } },
  ];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className={`inline-block h-3 w-5 rounded border ${chipClass(i.entry)}`} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

type GridProps = {
  days: IsoDate[];
  entriesByDay: Map<IsoDate, CalendarEntry[]>;
  today: IsoDate;
  currentMonth?: string; // "YYYY-MM" ในมุมมองเดือน
  weekHref: (day: IsoDate) => string;
  pickHref: (day: IsoDate) => string; // กดวัน → หน้าต่างหาชุดว่าง
};

const MAX_IN_MONTH_CELL = 3;

// มุมมองเดือน: ตาราง 7 คอลัมน์บนคอม / รายการเฉพาะวันที่มีงานบนมือถือ
export function MonthView({ days, entriesByDay, today, currentMonth, weekHref, pickHref }: GridProps) {
  const daysWithEntries = days.filter((d) => d.startsWith(currentMonth ?? "") && (entriesByDay.get(d)?.length ?? 0) > 0);
  return (
    <>
      <div className="hidden md:block">
        <div className="grid grid-cols-7 border-l border-t text-xs">
          {THAI_WEEKDAYS.map((w) => (
            <div key={w} className="border-b border-r bg-black/[0.03] px-2 py-1 text-center font-medium">
              {w}
            </div>
          ))}
          {days.map((d) => {
            const entries = entriesByDay.get(d) ?? [];
            const outside = currentMonth && !d.startsWith(currentMonth);
            return (
              <div key={d} className={`min-h-28 border-b border-r p-1 ${outside ? "bg-black/[0.02] opacity-50" : ""}`}>
                <Link
                  href={pickHref(d)}
                  scroll={false}
                  title="หาชุดว่างเริ่มวันนี้"
                  className={`mb-1 block rounded text-right text-xs hover:bg-black/5 ${d === today ? "font-bold text-blue-700" : ""}`}
                >
                  {d === today ? `วันนี้ ${Number(d.slice(8))}` : Number(d.slice(8))}
                </Link>
                <div className="flex flex-col gap-0.5">
                  {entries.slice(0, MAX_IN_MONTH_CELL).map((e) => (
                    <Chip key={e.key} entry={e} />
                  ))}
                  {entries.length > MAX_IN_MONTH_CELL && (
                    <Link href={weekHref(d)} className="text-xs underline">
                      +{entries.length - MAX_IN_MONTH_CELL} รายการ
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="md:hidden">
        <DayList days={daysWithEntries} entriesByDay={entriesByDay} today={today} pickHref={pickHref} emptyText="ไม่มีรายการในเดือนนี้" />
      </div>
    </>
  );
}

// มุมมองสัปดาห์: 7 คอลัมน์บนคอม / เรียง 7 วันลงมาบนมือถือ
export function WeekView({ days, entriesByDay, today, pickHref }: GridProps) {
  return (
    <>
      <div className="hidden grid-cols-7 border-l border-t text-xs md:grid">
        {days.map((d) => (
          <div key={d} className="min-h-64 border-b border-r p-1">
            <Link
              href={pickHref(d)}
              scroll={false}
              title="หาชุดว่างเริ่มวันนี้"
              className={`mb-1 block border-b pb-1 text-center hover:bg-black/5 ${d === today ? "font-bold text-blue-700" : ""}`}
            >
              {THAI_WEEKDAYS[weekdayIndex(d)]} {Number(d.slice(8))}
              {d === today && " · วันนี้"}
            </Link>
            <div className="flex flex-col gap-0.5">
              {(entriesByDay.get(d) ?? []).map((e) => (
                <Chip key={e.key} entry={e} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="md:hidden">
        <DayList days={days} entriesByDay={entriesByDay} today={today} pickHref={pickHref} showEmptyDays />
      </div>
    </>
  );
}

function DayList({
  days,
  entriesByDay,
  today,
  showEmptyDays,
  emptyText,
  pickHref,
}: {
  pickHref: (day: IsoDate) => string;
  days: IsoDate[];
  entriesByDay: Map<IsoDate, CalendarEntry[]>;
  today: IsoDate;
  showEmptyDays?: boolean;
  emptyText?: string;
}) {
  if (days.length === 0) {
    return <p className="py-4 text-center text-sm opacity-70">{emptyText}</p>;
  }
  return (
    <ul className="divide-y border-y">
      {days.map((d) => {
        const entries = entriesByDay.get(d) ?? [];
        return (
          <li key={d} className="py-2">
            <Link
              href={pickHref(d)}
              scroll={false}
              className={`mb-1 block text-sm ${d === today ? "font-bold text-blue-700" : "font-medium"}`}
            >
              {thaiLongDate(d)}
              {d === today && " · วันนี้"} <span className="text-xs font-normal underline opacity-60">หาชุดว่าง</span>
            </Link>
            {entries.length === 0 && showEmptyDays ? (
              <p className="text-xs opacity-50">ว่าง</p>
            ) : (
              <div className="flex flex-col gap-1">
                {entries.map((e) => (
                  <Chip key={e.key} entry={e} />
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
