import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { listBookings } from "@/lib/bookings/admin-service";
import { addDays, bangkokToday } from "@/lib/calendar/dates";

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
    <section className="mx-auto w-full max-w-6xl px-4 py-6">
      <Suspense fallback={<p className="text-sm text-muted">กำลังโหลด…</p>}>
        <Dashboard />
      </Suspense>
    </section>
  );
}

type Row = Awaited<ReturnType<typeof listBookings>>[number];

function productCodes(b: Row) {
  return [...new Set(b.booking_items.map((i) => i.products?.product_code).filter(Boolean))].join(", ");
}

function customerName(b: Row) {
  return b.customers?.name || b.customers?.line_display_name || "ไม่ระบุชื่อ";
}

// แถวงานหนึ่งรายการ: กดเข้าไปดูการจองได้เลย
function TaskRow({ b, note }: { b: Row; note?: string }) {
  return (
    <Link
      href={`/admin/bookings/${b.id}`}
      className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-cream"
    >
      <div className="min-w-0">
        <p className="truncate font-medium">
          {customerName(b)} <span className="font-normal text-muted">· {b.booking_number}</span>
        </p>
        <p className="truncate text-sm text-muted">
          {productCodes(b) || "ไม่มีชุด"} · {DELIVERY_LABEL[b.delivery_method] ?? b.delivery_method}
        </p>
      </div>
      <div className="shrink-0 text-right text-sm">
        {note ? <p className="font-medium text-cherry">{note}</p> : <p className="text-muted">{STATUS_LABEL[b.status] ?? b.status}</p>}
        <p className="text-xs text-muted">เปิดดู →</p>
      </div>
    </Link>
  );
}

function Section({ title, count, empty, children }: { title: string; count: number; empty: string; children: ReactNode }) {
  return (
    <section className="mt-6 rounded-xl border border-line bg-paper">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-sm text-muted">{count} รายการ</span>
      </header>
      {count === 0 ? <p className="px-4 py-6 text-center text-sm text-muted">{empty}</p> : <div>{children}</div>}
    </section>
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

  const cards: { label: string; value: number; href: string; alert?: boolean }[] = [
    { label: "รอชำระเงิน", value: waitingPayment.length, href: "/admin/bookings?status=pending_payment" },
    { label: "ส่งชุดวันนี้", value: startsToday.length, href: "#ส่งวันนี้" },
    { label: "รับคืนวันนี้", value: endsToday.length, href: "#รับคืนวันนี้" },
    { label: "เกินกำหนดคืน / ต้องคืนเงิน", value: overdue.length + refundOwed.length, href: "#ต้องจัดการ", alert: true },
  ];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">วันนี้</h1>
          <p className="text-sm text-muted">
            สวัสดี {staff.displayName} · {today}
          </p>
        </div>
        <Link href="/admin/bookings/new" className="rounded-full bg-cherry px-5 py-2.5 text-sm font-medium text-paper">
          + สร้างการจอง
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (
          <a
            key={c.label}
            href={c.href}
            className={`rounded-xl border bg-paper px-4 py-4 hover:border-chambray ${c.alert && c.value > 0 ? "border-cherry/50" : "border-line"}`}
          >
            <p className="text-sm text-muted">{c.label}</p>
            <p className={`mt-1 text-3xl font-semibold ${c.alert && c.value > 0 ? "text-cherry" : ""}`}>{c.value}</p>
          </a>
        ))}
      </div>

      <div id="ส่งวันนี้">
        <Section title="ส่งชุดวันนี้" count={startsToday.length} empty="วันนี้ไม่มีชุดที่ต้องส่งออก">
          {startsToday.map((b) => (
            <TaskRow key={b.id} b={b} />
          ))}
        </Section>
      </div>

      <div id="รับคืนวันนี้">
        <Section title="รับคืนวันนี้" count={endsToday.length} empty="วันนี้ไม่มีชุดที่ต้องรับคืน">
          {endsToday.map((b) => (
            <TaskRow key={b.id} b={b} />
          ))}
        </Section>
      </div>

      <div id="ต้องจัดการ">
        <Section
          title="เกินกำหนดคืนและต้องคืนเงิน"
          count={overdue.length + refundOwed.length}
          empty="ไม่มีรายการค้าง"
        >
          {overdue.map((b) => (
            <TaskRow key={`o-${b.id}`} b={b} note="เกินกำหนดคืน" />
          ))}
          {refundOwed.map((b) => (
            <TaskRow key={`r-${b.id}`} b={b} note={`ต้องคืนเงิน ${b.refund_owed.toLocaleString("th-TH")} บาท`} />
          ))}
        </Section>
      </div>

      <div id="รอชำระ">
        <Section title="รอชำระเงิน" count={waitingPayment.length} empty="ไม่มีการจองที่รอชำระ">
          {waitingPayment.map((b) => (
            <TaskRow
              key={b.id}
              b={b}
              note={b.minutes_left == null ? undefined : b.minutes_left > 0 ? `เหลือ ${b.minutes_left} นาที` : "เกินเวลาชำระ"}
            />
          ))}
        </Section>
      </div>

      <Section title="ส่งชุดพรุ่งนี้" count={startsTomorrow.length} empty="พรุ่งนี้ยังไม่มีการส่งชุด">
        {startsTomorrow.map((b) => (
          <TaskRow key={b.id} b={b} />
        ))}
      </Section>

      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {[
          { href: "/admin/bookings", title: "การจองทั้งหมด", note: "ค้นหา รับชำระ ยกเลิก คืนเงิน" },
          { href: "/admin/calendar", title: "ปฏิทิน", note: "ดูว่าชุดไหนว่างวันไหน" },
          { href: "/admin/inventory", title: "ชุดทั้งหมด", note: "เพิ่มชุด แก้ราคา รูป และสถานะ" },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="rounded-xl border border-line bg-paper px-4 py-3 hover:border-chambray">
            <p className="font-medium">{l.title} →</p>
            <p className="text-sm text-muted">{l.note}</p>
          </Link>
        ))}
      </div>
    </>
  );
}
