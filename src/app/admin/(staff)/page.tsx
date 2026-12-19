import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { listBookings } from "@/lib/bookings/admin-service";
import { addDays, bangkokToday } from "@/lib/calendar/dates";
import { PageHeader, Panel, StatCard } from "@/components/admin/ui";

export const metadata = { title: "วันนี้ · Admin" };

const DELIVERY_LABEL: Record<string, string> = { pickup: "รับเอง", messenger: "แมสเซนเจอร์", parcel: "พัสดุ" };
const STATUS_LABEL: Record<string, string> = {
  pending_payment: "รอชำระ",
  confirmed: "ยืนยันแล้ว",
  active: "กำลังเช่า",
  completed: "คืนแล้ว",
  cancelled: "ยกเลิก",
};

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<p className="ad-empty">กำลังโหลด…</p>}>
      <Dashboard />
    </Suspense>
  );
}

type Row = Awaited<ReturnType<typeof listBookings>>[number];

function productCodes(b: Row) {
  return [...new Set(b.booking_items.map((i) => i.products?.product_code).filter(Boolean))].join(", ");
}

function customerName(b: Row) {
  return b.customers?.name || b.customers?.line_display_name || "ไม่ระบุชื่อ";
}

// งานหนึ่งรายการ: ชื่อลูกค้า รหัสชุด วิธีรับ และสถานะ กดเพื่อเปิดการจอง
function TaskRow({ b, note, tone }: { b: Row; note?: string; tone?: "alert" | "warn" }) {
  return (
    <Link href={`/admin/bookings/${b.id}`} className="ad-row">
      <div className="ad-row-main">
        <p className="ad-row-title">
          {customerName(b)} <span className="ad-muted">{b.booking_number}</span>
        </p>
        <p className="ad-row-meta">
          {productCodes(b) || "ไม่มีชุด"} · {DELIVERY_LABEL[b.delivery_method] ?? b.delivery_method}
        </p>
      </div>
      <div className="ad-row-side">
        {note ? <span className={`ad-note ${tone === "alert" ? "ad-tone-alert" : "ad-tone-warn"}`}>{note}</span> : <span className="ad-muted">{STATUS_LABEL[b.status] ?? b.status}</span>}
      </div>
    </Link>
  );
}

function Quick({ href, title, note }: { href: string; title: string; note: string }): ReactNode {
  return (
    <Link href={href} className="ad-quick">
      <p className="ad-quick-title">{title}</p>
      <p className="ad-muted">{note}</p>
    </Link>
  );
}

async function Dashboard() {
  await connection(); // "วันนี้" ตามเวลาไทย ต้องคำนวณตอนมี request
  const staff = await requireStaff();
  const today = bangkokToday();
  const tomorrow = addDays(today, 1);
  const bookings = await listBookings({});
  const live = bookings.filter((b) => b.status !== "cancelled" && b.status !== "completed");

  const waitingPayment = bookings.filter((b) => b.status === "pending_payment");
  const refundOwed = bookings.filter((b) => b.refund_owed > 0);

  // ส่งออกวันนี้ / พรุ่งนี้ และรับคืนวันนี้ (อิงวันในรายการชุด)
  const startsToday = live.filter((b) => b.booking_items.some((i) => i.rental_start === today));
  const startsTomorrow = live.filter((b) => b.booking_items.some((i) => i.rental_start === tomorrow));
  const endsToday = live.filter((b) => b.booking_items.some((i) => i.rental_end === today));
  const overdue = live.filter((b) => b.status === "active" && b.booking_items.some((i) => i.rental_end < today));
  const attention = overdue.length + refundOwed.length;

  // กราฟยอดจองรายวัน: นับจำนวนการจองที่มีชุดเริ่มเช่าในแต่ละวัน (ย้อนหลัง 6 วัน ถึงล่วงหน้า 7 วัน)
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 6));
  const dayCounts = days.map((day) => live.filter((b) => b.booking_items.some((i) => i.rental_start === day)).length);
  const maxCount = Math.max(1, ...dayCounts);

  const dateLabel = new Intl.DateTimeFormat("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" }).format(new Date());

  return (
    <>
      <PageHeader
        title="วันนี้"
        subtitle={`สวัสดี ${staff.displayName} · ${dateLabel}`}
      />

      <div className="ad-stats">
        <StatCard label="รอชำระเงิน" value={waitingPayment.length} href="/admin/bookings?status=pending_payment" tone={waitingPayment.length ? "alert" : "neutral"} hint="ต้องตามเงิน" />
        <StatCard label="ส่งชุดวันนี้" value={startsToday.length} href="#ส่งวันนี้" />
        <StatCard label="รับคืนวันนี้" value={endsToday.length} href="#รับคืนวันนี้" />
        <StatCard label="ต้องจัดการ" value={attention} href="#ต้องจัดการ" tone={attention ? "alert" : "ok"} hint="เกินกำหนด / ต้องคืนเงิน" />
      </div>

      <section className="ad-panel ad-chart">
        <header className="ad-panel-head"><h2>ยอดจองรายวัน 14 วัน</h2><span className="ad-muted">ช่วงรอบวันนี้ (แท่งเข้มคือวันนี้)</span></header>
        <div className="ad-bars">
          {days.map((day, i) => (
            <div key={day} className="ad-bar-col">
              <div className={`ad-bar ${day === today ? "ad-bar-today" : ""}`} style={{ height: `${(dayCounts[i] / maxCount) * 100}%` }} title={`${dayCounts[i]} การจอง`}>
                {dayCounts[i] > 0 && <span>{dayCounts[i]}</span>}
              </div>
              <span className="ad-bar-label">{Number(day.slice(8))}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="ad-grid-2">
        <Panel id="ส่งวันนี้" title="ส่งชุดวันนี้" count={startsToday.length} empty={startsToday.length === 0} emptyText="วันนี้ไม่มีชุดที่ต้องส่งออก">
          {startsToday.map((b) => <TaskRow key={b.id} b={b} />)}
        </Panel>
        <Panel id="รับคืนวันนี้" title="รับคืนวันนี้" count={endsToday.length} empty={endsToday.length === 0} emptyText="วันนี้ไม่มีชุดที่ต้องรับคืน">
          {endsToday.map((b) => <TaskRow key={b.id} b={b} />)}
        </Panel>
      </div>

      <Panel id="ต้องจัดการ" title="ต้องจัดการ" count={attention} empty={attention === 0} emptyText="ไม่มีรายการค้าง">
        {overdue.map((b) => <TaskRow key={`o-${b.id}`} b={b} note="เกินกำหนดคืน" tone="alert" />)}
        {refundOwed.map((b) => <TaskRow key={`r-${b.id}`} b={b} note={`ต้องคืนเงิน ${b.refund_owed.toLocaleString("th-TH")} บาท`} tone="alert" />)}
      </Panel>

      <div className="ad-grid-2">
        <Panel id="รอชำระ" title="รอชำระเงิน" count={waitingPayment.length} empty={waitingPayment.length === 0} emptyText="ไม่มีการจองที่รอชำระ">
          {waitingPayment.map((b) => (
            <TaskRow
              key={b.id}
              b={b}
              tone="warn"
              note={b.minutes_left == null ? undefined : b.minutes_left > 0 ? `เหลือ ${b.minutes_left} นาที` : "เกินเวลาชำระ"}
            />
          ))}
        </Panel>
        <Panel id="พรุ่งนี้" title="ส่งชุดพรุ่งนี้" count={startsTomorrow.length} empty={startsTomorrow.length === 0} emptyText="พรุ่งนี้ยังไม่มีการส่งชุด">
          {startsTomorrow.map((b) => <TaskRow key={b.id} b={b} />)}
        </Panel>
      </div>

      <Link href="/admin/bookings/new" className="ad-fab">+ เพิ่มการจอง</Link>

      <div className="ad-quick-grid">
        <Quick href="/admin/bookings" title="การจองทั้งหมด" note="ค้นหา รับชำระ ยกเลิก คืนเงิน" />
        <Quick href="/admin/calendar" title="ปฏิทิน" note="ดูว่าชุดไหนว่างวันไหน" />
        <Quick href="/admin/inventory" title="ชุดทั้งหมด" note="เพิ่มชุด แก้ราคา รูป และสถานะ" />
      </div>
    </>
  );
}
