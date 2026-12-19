import { addDays, type IsoDate } from "@/lib/calendar/dates";
import type { CalendarItemRow } from "@/lib/calendar/entries";

// ไทม์ไลน์เช่าชุดแบบแถบยาว (Gantt): แต่ละแถวคือชุดหนึ่งชิ้น แถบแสดงช่วงเช่าของลูกค้า
const WEEKDAY = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const N = 14;

function dayIndex(from: IsoDate, day: IsoDate) {
  return Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export default function CalendarTimeline({ items, start, today }: { items: CalendarItemRow[]; start: IsoDate; today: IsoDate }) {
  const days = Array.from({ length: N }, (_, i) => addDays(start, i));
  const end = days[N - 1];
  const rows = items.filter((it) => it.rental_end >= start && it.rental_start <= end);
  const todayIdx = dayIndex(start, today);

  return (
    <section className="ad-timeline">
      <header className="ad-timeline-head">
        <div>
          <h2>ไทม์ไลน์การเช่า</h2>
          <p className="ad-muted">{N} วัน · เริ่มจาก 2 วันก่อนวันนี้</p>
        </div>
        <ul className="ad-tl-legend">
          <li><i className="ad-dot ad-tl-pending_payment" />รอชำระ</li>
          <li><i className="ad-dot ad-tl-confirmed" />ยืนยันแล้ว</li>
          <li><i className="ad-dot ad-tl-active" />กำลังเช่า</li>
          <li><i className="ad-dot ad-tl-completed" />เสร็จสิ้น</li>
        </ul>
      </header>

      <div className="ad-gantt" style={{ gridTemplateColumns: `180px repeat(${N}, minmax(48px,1fr))` }}>
        <div className="ad-gantt-corner">ชุด</div>
        {days.map((d) => {
          const dt = new Date(`${d}T00:00:00Z`);
          return (
            <div key={d} className={`ad-gantt-day ${d === today ? "ad-gantt-today" : ""}`}>
              <span>{WEEKDAY[dt.getUTCDay()]}</span>
              <b>{Number(d.slice(8))}</b>
            </div>
          );
        })}

        {rows.length === 0 && <p className="ad-empty ad-gantt-empty">ไม่มีการเช่าในช่วงนี้</p>}

        {rows.map((it) => {
          const s = Math.max(0, dayIndex(start, it.rental_start));
          const e = Math.min(N - 1, dayIndex(start, it.rental_end));
          const who = it.bookings.customers?.name || it.bookings.customers?.line_display_name || "ลูกค้า";
          return (
            <div key={`${it.bookings.id}-${it.products.product_code}-${it.rental_start}`} className="ad-gantt-row" style={{ display: "contents" }}>
              <div className="ad-gantt-name">
                <b>{it.products.product_code}</b>
                <span>{who}</span>
              </div>
              <div className="ad-gantt-track" style={{ gridColumn: `2 / span ${N}` }}>
                {todayIdx >= 0 && todayIdx < N && <span className="ad-gantt-line" style={{ left: `${((todayIdx + 0.5) / N) * 100}%` }} />}
                <div
                  className={`ad-gantt-bar ad-tl-${it.bookings.status}`}
                  style={{ left: `${(s / N) * 100}%`, width: `${((e - s + 1) / N) * 100}%` }}
                  title={it.bookings.booking_number}
                >
                  <span>{who}</span>
                  <em>{it.bookings.booking_number}</em>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
