import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { listBookings } from "@/lib/bookings/admin-service";
import { BOOKING_STATUSES, bookingStatusLabel, type BookingStatus } from "@/lib/calendar/queries";
import { thaiShortDate } from "@/lib/calendar/dates";
import { listAdminDeliveryRequests } from "@/lib/bookings/delivery-requests";
import { DELIVERY_QUOTE_NOTIFICATION, renderNotification } from "@/lib/line/messages";
import { quoteDeliveryRequestAction } from "./actions";
import { PageHeader, Panel, StatusPill } from "@/components/admin/ui";

const SHIPPING_FEEDBACK: Record<string, string> = {
  sent: "บันทึกค่าส่งและส่งแจ้งทาง LINE แล้วค่ะ",
  saved: "บันทึกค่าส่งแล้ว แต่ยังส่ง LINE ไม่สำเร็จ ลูกค้ายังเห็นยอดในการจองของฉันค่ะ",
  invalid: "กรุณาระบุค่าส่งจริงเป็นตัวเลข ใช้ 0 ได้ถ้าส่งฟรี",
  error: "บันทึกไม่สำเร็จ คำขอนี้อาจเริ่มชำระแล้วหรือพ้นวันรับชุด",
  forbidden: "เฉพาะแอดมินที่แจ้งค่าส่งได้",
};

const PAYMENT: Record<string, string> = {
  unpaid: "ยังไม่ชำระ",
  waiting_verification: "รอตรวจ",
  partially_paid: "ชำระบางส่วน",
  paid: "ชำระแล้ว",
  refunded: "คืนเงินแล้ว",
};

export default function BookingsPage({ searchParams }: PageProps<"/admin/bookings">) {
  return (
    <section className="w-full">
      <PageHeader
        title="การจอง"
        subtitle="ค้นหา ดูสถานะ รับชำระ และจัดการการจองทั้งหมด"
        actions={<Link href="/admin/bookings/new" className="ad-btn-primary">+ สร้างการจอง</Link>}
      />
      <Suspense fallback={<p className="ad-empty">กำลังโหลด…</p>}>
        <Bookings searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

function deadlineText(mins: number | null) {
  if (mins === null) return "หยุดนับเวลา (รอตรวจ)";
  if (mins <= 0) return "เลยกำหนดชำระ — รอระบบยกเลิกอัตโนมัติ";
  return mins >= 60 ? `เหลือ ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที` : `เหลือ ${mins} นาที`;
}

async function Bookings({ searchParams }: Pick<PageProps<"/admin/bookings">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const statusParam = typeof sp.status === "string" ? sp.status : "";
  const status = BOOKING_STATUSES.some((s) => s.value === statusParam) ? (statusParam as BookingStatus) : undefined;
  const [bookings, requests] = await Promise.all([listBookings({ q, status }), listAdminDeliveryRequests()]);
  const notice = typeof sp.shipping === "string" ? SHIPPING_FEEDBACK[sp.shipping] : undefined;

  return (
    <>
      {(requests.length > 0 || notice) && <section id="delivery-requests" className="ad-panel mb-4"><div className="ad-panel-head"><h2>คำขอจัดส่งจากเว็บ</h2><span className="ad-count ad-count-on">{requests.length}</span></div><div className="p-4">
        {notice && <p role="status" className="mt-1 text-sm">{notice}</p>}
        <ul className="mt-2 divide-y">
          {requests.map((r) => <li key={r.id} className="py-3 text-sm">
            <p className="font-medium">{r.products?.product_name} · {r.products?.product_code}</p>
            <p>{r.customers?.line_display_name || r.customers?.name || "ลูกค้า Vela"} · {r.delivery_method === "messenger" ? "เมสเซนเจอร์" : "ส่งพัสดุ"} · {thaiShortDate(r.rental_start)} – {thaiShortDate(r.rental_end)}</p>
            {r.area && <p className="break-words">พื้นที่จัดส่ง {r.area}</p>}
            <form action={quoteDeliveryRequestAction} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="requestId" value={r.id} />
              <label className="flex flex-col gap-1">ค่าส่งจริง (บาท)
                <input name="fee" inputMode="decimal" defaultValue={r.delivery_fee ?? ""} required className="w-32 rounded border px-2 py-1.5" />
              </label>
              <button className="rounded border px-3 py-1.5" type="submit">บันทึกและแจ้ง LINE</button>
            </form>
            {r.notifications?.status === "sent" && <p className="mt-2 text-xs">ส่งแจ้ง LINE แล้ว</p>}
            {r.delivery_fee !== null && r.notifications?.status !== "sent" && r.products && <details className="mt-2">
              <summary className="cursor-pointer underline">ข้อความสำรองสำหรับแจ้งลูกค้า</summary>
              <textarea readOnly rows={3} className="mt-1 w-full rounded border p-2 text-sm" aria-label="ข้อความแจ้งลูกค้า"
                value={renderNotification(DELIVERY_QUOTE_NOTIFICATION, {
                  delivery_fee: r.delivery_fee, product_code: r.products.product_code, product_name: r.products.product_name,
                  delivery_method: r.delivery_method, rental_start: r.rental_start, rental_end: r.rental_end,
                }) ?? ""} />
            </details>}
          </li>)}
        </ul>
      </div></section>}
      <form className="ad-filter">
        <label className="ad-field ad-field-grow">
          <span>ค้นหา</span>
          <input name="q" defaultValue={q} placeholder="เลขการจอง ชื่อ หรือเบอร์โทร" className="ad-input" />
        </label>
        <label className="ad-field">
          <span>สถานะ</span>
          <select name="status" defaultValue={status ?? ""} className="ad-input">
            <option value="">ทุกสถานะ</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <div className="ad-filter-actions">
          <button type="submit" className="ad-btn-primary">ค้นหา</button>
          {(q || status) && (
            <Link href="/admin/bookings" className="ad-btn-ghost">ล้างตัวกรอง</Link>
          )}
        </div>
      </form>

      <p className="ad-sub mb-2 mt-4">ทั้งหมด {bookings.length} รายการ</p>
      {bookings.length === 0 ? (
        <div className="ad-panel"><p className="ad-empty">
          {q || status ? "ไม่พบการจองที่ตรงกับการค้นหา" : "ยังไม่มีการจอง กด “+ สร้างการจอง” หรือเลือกวันในปฏิทิน"}
        </p></div>
      ) : (
        <div className="ad-panel">
          <div className="ad-thead" aria-hidden="true">
            <span>เลขการจอง</span><span>ลูกค้า / ชุด</span><span>วันเช่า</span><span>สถานะ</span><span>ชำระเงิน</span>
          </div>
          <ul className="ad-list">
            {bookings.map((b) => {
              const first = b.booking_items[0];
              return (
                <li key={b.id}>
                  <Link href={`/admin/bookings/${b.id}`} className="ad-brow">
                    <span className="ad-brow-no">{b.booking_number}</span>
                    <span className="ad-brow-cust">
                      <strong>{b.customers?.name || b.customers?.line_display_name || "—"}</strong>
                      <span className="ad-muted">{b.booking_items.map((i) => i.products?.product_code).join(", ")}</span>
                    </span>
                    <span className="ad-brow-date">
                      {first ? `${thaiShortDate(first.rental_start)} – ${thaiShortDate(first.rental_end)}` : "—"}
                    </span>
                    <span className="ad-brow-status">
                      <StatusPill status={b.status} label={bookingStatusLabel(b.status)} />
                      {b.status === "cancelled" && b.cancel_reason === "payment_timeout" && <span className="ad-muted">หมดเวลาชำระ</span>}
                      {b.refund_owed > 0 && <span className="ad-tone-alert ad-small">ต้องคืนเงิน ฿{b.refund_owed.toLocaleString("th-TH")}</span>}
                      {b.status === "pending_payment" && <span className="ad-tone-warn ad-small">{deadlineText(b.minutes_left)}</span>}
                    </span>
                    <span className="ad-brow-pay">
                      <span>{PAYMENT[b.payment_status] ?? b.payment_status}</span>
                      <span className="ad-muted">฿{Number(b.total_due ?? 0).toLocaleString("th-TH")}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
