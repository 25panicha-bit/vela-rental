import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireStaff } from "@/lib/auth/staff";
import { listBookings } from "@/lib/bookings/admin-service";
import { bangkokToday } from "@/lib/calendar/dates";

export const metadata = { title: "ภาพรวม · Admin" };

export default function AdminDashboardPage() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6">
      <Suspense fallback={<p className="text-sm text-muted">กำลังโหลด…</p>}>
        <Dashboard />
      </Suspense>
    </section>
  );
}

// ภาพรวมงานวันนี้ (อ่านอย่างเดียว ตามสิทธิ์ RLS ของพนักงาน)
async function Dashboard() {
  await connection();
  const staff = await requireStaff();
  const today = bangkokToday();
  const bookings = await listBookings({});
  const waitingPayment = bookings.filter((b) => b.status === "pending_payment");
  const refundOwed = bookings.filter((b) => b.refund_owed > 0);
  const startsToday = bookings.filter(
    (b) => b.status !== "cancelled" && b.booking_items.some((i) => i.rental_start === today),
  );
  const endsToday = bookings.filter(
    (b) => b.status !== "cancelled" && b.booking_items.some((i) => i.rental_end === today),
  );

  const cards: { label: string; value: number; href: string; tone?: "alert" }[] = [
    { label: "รอชำระเงิน", value: waitingPayment.length, href: "/admin/bookings?status=pending_payment" },
    { label: "ต้องส่งชุดวันนี้", value: startsToday.length, href: "/admin/calendar" },
    { label: "ต้องรับคืนวันนี้", value: endsToday.length, href: "/admin/calendar" },
    { label: "ต้องคืนเงินลูกค้า", value: refundOwed.length, href: "/admin/bookings?status=cancelled", tone: "alert" },
  ];

  return (
    <>
      <div className="admin-welcome flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="admin-welcome-kicker">YOUR STORE, YOUR SPACE.</p><h1 className="text-2xl font-semibold">สวัสดี {staff.displayName}</h1>
          <p className="text-sm text-muted">ภาพรวมงานของร้านวันนี้</p>
        </div>
        <Link href="/admin/bookings/new" className="rounded-full bg-cherry px-5 py-2.5 text-sm font-medium text-paper">
          + สร้างการจอง
        </Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {cards.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className={`admin-stat rounded-xl border bg-paper px-4 py-4 hover:border-chambray ${
              c.tone === "alert" && c.value > 0 ? "border-cherry/50" : ""
            }`}
          >
            <p className="text-sm text-muted">{c.label}</p>
            <p className={`mt-1 text-3xl font-semibold ${c.tone === "alert" && c.value > 0 ? "text-cherry" : ""}`}>
              {c.value}
            </p>
          </Link>
        ))}
      </div>

      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {[
          { href: "/admin/bookings", title: "การจอง", note: "ค้นหา รับชำระ ยกเลิก คืนเงิน" },
          { href: "/admin/calendar", title: "ปฏิทิน", note: "ชุดไหนออก/กลับวันไหน" },
          { href: "/admin/inventory", title: "สินค้าและสต็อก", note: "เพิ่มชุด แก้ราคา รูป และสถานะ" },
          ...(staff.role === "admin" ? [{ href: "/admin/inventory/new", title: "+ เพิ่มสินค้าใหม่", note: "เพิ่มรูป ไซซ์ และราคาเช่าด้วยตัวเอง" }, { href: "/admin/website", title: "แต่งหน้าเว็บ", note: "เปลี่ยนข้อความ สี และฟอนต์หน้าร้าน" }] : []),
          { href: "/", title: "ดูหน้าร้าน ↗", note: "ตรวจหน้าที่ลูกค้าเห็น" },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="admin-quick-link border">
            <p className="font-medium">{l.title} →</p>
            <p className="text-sm text-muted">{l.note}</p>
          </Link>
        ))}
      </div>

      <p className="mt-8 text-xs text-muted">
        สิทธิ์ของคุณ: {staff.role === "admin" ? "แอดมิน" : "พนักงาน"} · ดูเอกสารยืนยันตัวตน:{" "}
        {staff.canViewIdentityDocuments ? "ได้" : "ไม่ได้"} · ปรับระดับสมาชิก: {staff.canAdjustMembershipTier ? "ได้" : "ไม่ได้"}
      </p>
    </>
  );
}
