import { thaiShortDate, type IsoDate } from "@/lib/calendar/dates";
import { upcomingEvents } from "@/lib/calendar/th-events";

// วันสำคัญ 60 วันข้างหน้า พร้อมไอเดียแคมเปญ เพื่อเตรียมโพสต์และสต็อกชุดล่วงหน้า
export default function CampaignPanel({ today }: { today: IsoDate }) {
  const events = upcomingEvents(today, 60);
  return (
    <section className="ad-campaign">
      <header className="ad-campaign-head">
        <h2>เทศกาลและวันสำคัญ 60 วันข้างหน้า</h2>
        <span className="ad-muted">เตรียมแคมเปญและสต็อกชุดให้ทัน</span>
      </header>
      {events.length === 0 ? (
        <p className="ad-empty">ไม่มีวันสำคัญใน 60 วันนี้</p>
      ) : (
        <ul className="ad-campaign-list">
          {events.map((e) => (
            <li key={`${e.date}-${e.name}`} className={`ad-camp ad-camp-${e.kind}`}>
              <span className="ad-camp-date">{thaiShortDate(e.date)}</span>
              <div>
                <p className="ad-camp-name">{e.name}</p>
                <p className="ad-camp-idea">{e.idea}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
