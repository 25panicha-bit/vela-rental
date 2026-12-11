import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import BookingActions from "@/components/admin/BookingActions";
import RefundPanel from "@/components/admin/RefundPanel";
import CustomerLinePanel from "@/components/admin/CustomerLinePanel";
import { customerLineStatus, getAdminPaymentSlipIds } from "@/lib/bookings/admin-service";
import { getRefundPanel } from "@/lib/bookings/refund-service";
import { SEGMENT_LABELS, itemSegments, thaiLongDate, thaiShortDate } from "@/lib/calendar/dates";
import { bookingStatusLabel, getBookingDetail } from "@/lib/calendar/queries";
import { getStaffSession } from "@/lib/auth/staff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });

const DELIVERY = { pickup: "รับเอง", messenger: "เมสเซนเจอร์", parcel: "ส่งพัสดุ" } as const;
const PAYMENT = {
  unpaid: "ยังไม่ชำระ",
  waiting_verification: "รอตรวจสลิป",
  partially_paid: "ชำระบางส่วน",
  paid: "ชำระแล้ว",
  refunded: "คืนเงินแล้ว",
} as const;

export default function BookingDetailPage({ params }: PageProps<"/admin/bookings/[id]">) {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-6">
      <div className="flex gap-4 text-sm">
        <Link href="/admin/bookings" className="underline">
          ‹ รายการจอง
        </Link>
        <Link href="/admin/calendar" className="underline">
          ปฏิทิน
        </Link>
      </div>
      <Suspense fallback={<p className="mt-6 text-sm opacity-70">กำลังโหลด…</p>}>
        <BookingDetail params={params} />
      </Suspense>
    </section>
  );
}

async function BookingDetail({ params }: Pick<PageProps<"/admin/bookings/[id]">, "params">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [b, session] = await Promise.all([getBookingDetail(id), getStaffSession()]); // ตรวจสิทธิ์พนักงานในนี้
  if (!b) notFound();
  const isAdmin = session.status === "staff" && session.staff.role === "admin";

  // เงินที่รับจริง vs ที่คืนจริงแล้ว (คืนสำเร็จต้องมีรายการคืนเงินที่บันทึกแล้วเท่านั้น)
  const received = b.payments
    .filter((p) => p.payment_type === "customer_payment" && p.status === "approved")
    .reduce((sum, p) => sum + p.amount, 0);
  const refunded = b.payments
    .filter((p) => p.payment_type !== "customer_payment" && p.status === "approved")
    .reduce((sum, p) => sum + p.amount, 0);
  const owedBack = b.status === "cancelled" ? Math.max(received - refunded, 0) : 0;
  // แผงคืนเงินเฉพาะแอดมิน (ตรวจสิทธิ์ซ้ำใน getRefundPanel) — แสดงเมื่อมีเงินให้คืน/มัดจำ/ประวัติ
  const [refundPanel, lineStatus, slipIds] = await Promise.all([
    isAdmin ? getRefundPanel(b.id) : null,
    customerLineStatus(b.id),
    isAdmin && b.payments.length ? getAdminPaymentSlipIds(b.id) : new Set<string>(),
  ]);
  const showRefundPanel =
    refundPanel !== null &&
    (refundPanel.state === "migration_pending"
      ? owedBack > 0 || b.deposit_amount > 0
      : refundPanel.summary.owedToCustomer > 0 || refundPanel.summary.depositOnHold || refundPanel.history.length > 0);

  const customer = b.customers?.name || b.customers?.line_display_name || "—";
  const money: [string, number][] = [
    ["ค่าเช่า", b.rental_fee],
    ["ส่วนลดค่าเช่า", -b.discount],
    ["ค่าส่ง", b.delivery_fee],
    ["รางวัลจ่ายค่าส่ง", -b.reward_coverage],
    ["มัดจำ (คืนได้)", b.deposit_amount],
    ["ค่าปรับคืนช้า", b.late_fee],
    ["ค่าเสียหาย", b.damage_fee],
  ];

  return (
    <>
      <h1 className="mt-4 text-2xl font-semibold">{b.booking_number}</h1>
      <p className="mt-1 text-sm">
        {bookingStatusLabel(b.status)} · {PAYMENT[b.payment_status]} · {DELIVERY[b.delivery_method]}
      </p>

      <dl className="mt-6 grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="opacity-70">ลูกค้า</dt>
        <dd>{customer}</dd>
        <dt className="opacity-70">โทร</dt>
        <dd>{b.customers?.phone || "—"}</dd>
        <dt className="opacity-70">Instagram</dt>
        <dd>{b.customers?.instagram || "—"}</dd>
        <dt className="opacity-70">สร้างเมื่อ</dt>
        <dd>{new Date(b.created_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}</dd>
        {b.payment_deadline && (
          <>
            <dt className="opacity-70">ต้องชำระภายใน</dt>
            <dd>{new Date(b.payment_deadline).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}</dd>
          </>
        )}
      </dl>

      <h2 className="mt-8 text-lg font-semibold">ชุดในใบจอง</h2>
      <ul className="mt-2 divide-y border-y">
        {b.booking_items.map((item) => (
          <li key={item.id} className="py-3 text-sm">
            <div className="font-medium">
              <span className="font-mono">{item.products?.product_code}</span> · {item.products?.product_name}
            </div>
            <div className="opacity-80">
              เช่า {thaiLongDate(item.rental_start)} – {thaiLongDate(item.rental_end)} · ฿{baht.format(item.rental_price)}
            </div>
            <ul className="mt-1 flex flex-wrap gap-2 text-xs">
              {itemSegments(item).map((s) => (
                <li key={s.kind} className="rounded border px-2 py-0.5">
                  {SEGMENT_LABELS[s.kind]} {thaiShortDate(s.start)}
                  {s.end !== s.start && ` – ${thaiShortDate(s.end)}`}
                </li>
              ))}
            </ul>
            {item.received_back_date && (
              <div className="mt-1 text-xs opacity-70">ร้านได้รับคืน {thaiLongDate(item.received_back_date)}</div>
            )}
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-lg font-semibold">ยอดเงิน</h2>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
        {money
          .filter(([, v]) => v !== 0)
          .map(([label, v]) => (
            <div key={label} className="contents">
              <dt>{label}</dt>
              <dd className="text-right">฿{baht.format(v)}</dd>
            </div>
          ))}
        <dt className="border-t pt-1 font-semibold">รวมที่ต้องชำระ</dt>
        <dd className="border-t pt-1 text-right font-semibold">฿{baht.format(b.total_due ?? 0)}</dd>
      </dl>

      {b.status === "cancelled" && (
        <p className="mt-6 rounded border border-red-200 px-3 py-2 text-sm">
          ยกเลิกเมื่อ {b.cancelled_at ? new Date(b.cancelled_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) : "—"}
          {" · "}
          {b.cancel_reason === "payment_timeout" ? "หมดเวลาชำระ (ระบบยกเลิกอัตโนมัติ)" : b.cancel_reason}
        </p>
      )}
      {owedBack > 0 && (
        <div role="alert" className="mt-3 rounded border border-red-400 bg-red-50 px-3 py-3 text-sm text-red-800">
          <p className="font-semibold">ต้องคืนเงินลูกค้า ฿{baht.format(owedBack)} — ยังไม่ได้คืน</p>
          <p className="mt-1">
            รับเงินแล้ว ฿{baht.format(received)} · คืนแล้ว ฿{baht.format(refunded)} · ระบบจะถือว่าคืนสำเร็จเมื่อมีการบันทึกการคืนเงินจริงเท่านั้น
          </p>
        </div>
      )}

      {b.payments.length > 0 && (
        <>
          <h2 className="mt-8 text-lg font-semibold">การรับ/คืนเงิน</h2>
          <ul className="mt-2 divide-y border-y text-sm">
            {b.payments.map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <span>
                  {p.payment_type === "customer_payment" ? "รับชำระ" : p.payment_type === "deposit_refund" ? "คืนมัดจำ" : "คืนเงิน"} ·{" "}
                  {p.status === "approved" ? "ยืนยันแล้ว" : p.status === "rejected" ? "ปฏิเสธ" : "รอตรวจ"}
                  <span className="block text-xs opacity-60">
                    {new Date(p.verified_at ?? p.uploaded_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}
                  </span>
                </span>
                <span className="text-right">
                  ฿{baht.format(p.amount)}
                  {slipIds.has(p.id) && (
                    <a href={`/api/admin/payments/${p.id}/slip`} target="_blank" rel="noopener noreferrer"
                      className="block text-xs underline">ดูรูปสลิป</a>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <BookingActions
        isAdmin={isAdmin}
        bookingId={b.id}
        status={b.status}
        paymentDeadline={b.payment_deadline}
        money={{
          rentalFee: b.rental_fee,
          discount: b.discount,
          deliveryFee: b.delivery_fee,
          rewardCoverage: b.reward_coverage,
          deposit: b.deposit_amount,
          lateFee: b.late_fee,
          damageFee: b.damage_fee,
          totalDue: b.total_due ?? 0,
          paid: received,
        }}
      />

      {showRefundPanel && refundPanel && <RefundPanel bookingId={b.id} {...refundPanel} />}

      {lineStatus && <CustomerLinePanel bookingId={b.id} linked={lineStatus.linked} lineName={lineStatus.lineName} />}

      {b.booking_events.length > 0 && (
        <>
          <h2 className="mt-8 text-lg font-semibold">ไทม์ไลน์</h2>
          <ol className="mt-2 flex flex-col gap-1 text-sm">
            {[...b.booking_events]
              .sort((x, y) => x.created_at.localeCompare(y.created_at))
              .map((e) => (
                <li key={e.id}>
                  <span className="opacity-60">
                    {new Date(e.created_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}
                  </span>{" "}
                  · {e.event_type}
                </li>
              ))}
          </ol>
        </>
      )}
    </>
  );
}
