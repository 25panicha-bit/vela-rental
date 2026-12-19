import { addDays, type IsoDate } from "@/lib/calendar/dates";
import type { CalendarItemRow } from "@/lib/calendar/entries";

// แถบไทม์ไลน์ 14 วัน: ชุดแต่ละชิ้นเป็นแถบยาวตามช่วงเช่า (ช่วงที่ไม่อยู่ในกรอบถูกตัดออก)
const WEEKDAY = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

function dayIndex(from: IsoDate, day: IsoDate) {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export default function CalendarTimeline({ items, start, today }: { items: CalendarItemRow[]; start: IsoDate; today: IsoDate }) {
  const N = 14;
  const days = Array.from({ length: N }, (_, i) => addDays(start, i));
  const end = days[N - 1];
  const rows = items.filter((it) => it.rental_end >= start && it.rental_start <= end);

  return (
    <section className="ad-timeline">
      <header className="ad-timeline-head">
        <h2>ไทม์ไลน์ 14 วัน</h2>
        <span className="ad-muted">{days[0].slice(8)}–{days[N - 1].slice(8)} · เริ่มจากวันนี้ −2 วัน</span>
      </header>
      <div className="ad-tl-grid" style={{ gridTemplateColumns: `200px repeat(${N}, minmax(0,1fr))` }}>
        <div className="ad-tl-corner" />
        {days.map((d) => {
          const dt = new Date(`${d}T00:00:00Z`);
          return (
            <div key={d} className={`ad-tl-day ${d === today ? "ad-tl-today" : ""}`}>
              <span>{WEEKDAY[dt.getUTCDay()]}</span>
              <b>{Number(d.slice(8))}</b>
            </div>
          );
        })}
        {rows.length === 0 && <p className="ad-empty" style={{ gridColumn: "1 / -1" }}>ไม่มีการเช่าในช่วงนี้</p>}
        {rows.map((it) => {
          const s = Math.max(0, dayIndex(start, it.rental_start));
          const e = Math.min(N - 1, dayIndex(start, it.rental_end));
          return (
            <div key={`${it.bookings.id}-${it.products.product_code}-${it.rental_start}`} className="ad-tl-row" style={{ display: "contents" }}>
              <div className="ad-tl-name">
                <b>{it.products.product_code}</b>
                <span className="ad-muted">{it.bookings.customers?.name || it.bookings.customers?.line_display_name || "ลูกค้า"}</span>
              </div>
              <div className="ad-tl-track" style={{ gridColumn: `2 / span ${N}` }}>
                <div
                  className={`ad-tl-bar ad-tl-${it.bookings.status}`}
                  style={{ left: `${(s / N) * 100}%`, width: `${((e - s + 1) / N) * 100}%` }}
                  title={`${it.bookings.booking_number}`}
                >
                  {it.bookings.booking_number}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
