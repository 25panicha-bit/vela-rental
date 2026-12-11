import Link from "next/link";
import { connection } from "next/server";
import { VelaHeading } from "@/components/vela/VelaChrome";
import { PaymentStatusRefresh } from "@/components/booking/PaymentStatusRefresh";
import { getCustomerSession } from "@/lib/customer/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { customerLoginUrl } from "@/lib/line/customer-login";

export const metadata = { title: "ผลการชำระเงิน", robots: { index: false, follow: false } };

export default async function BookingSuccessPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const sp = await searchParams;
  const sessionId = typeof sp.session_id === "string" ? sp.session_id : "";
  const customer = await getCustomerSession();

  let checkout: { status: string; amount_minor: number; booking_id: string } | null = null;
  let booking: { booking_number: string; status: string; payment_status: string } | null = null;
  if (customer && /^cs_(test_|live_)/.test(sessionId)) {
    const db = createSupabaseAdminClient();
    const { data } = await db
      .from("stripe_checkout_sessions")
      .select("status, amount_minor, booking_id")
      .eq("stripe_checkout_session_id", sessionId)
      .eq("customer_id", customer.cid)
      .maybeSingle();
    checkout = data;
    if (checkout) {
      const result = await db
        .from("bookings")
        .select("booking_number, status, payment_status")
        .eq("id", checkout.booking_id)
        .eq("customer_id", customer.cid)
        .maybeSingle();
      booking = result.data;
    }
  }

  const paid = checkout?.status === "paid" && booking?.payment_status === "paid";
  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8">
      <VelaHeading script={paid ? "thank you" : "one moment"} title={paid ? "จองสำเร็จแล้ว ♡" : "กำลังยืนยันการชำระเงิน"} />
      <PaymentStatusRefresh active={Boolean(checkout && !paid)} />

      {!customer ? (
        <div className="vela-card mt-6 rounded-sm p-5 text-center">
          <p>กรุณาเข้าสู่ระบบด้วย LINE เดิมเพื่อดูผลการจองค่ะ</p>
          <a href={customerLoginUrl(`/booking/success?session_id=${encodeURIComponent(sessionId)}`)} className="mt-4 inline-block text-cherry underline">
            เข้าสู่ระบบด้วย LINE
          </a>
        </div>
      ) : !checkout || !booking ? (
        <p role="alert" className="vela-card mt-6 rounded-sm p-5 text-center">ไม่พบรายการชำระเงินของบัญชีนี้ กรุณาตรวจใน “การจองของฉัน” หรือทักร้านค่ะ</p>
      ) : paid ? (
        <div className="vela-card vela-lined relative mt-6 rounded-sm py-6 pl-10 pr-5">
          <span aria-hidden className="vela-tape -top-3 left-10 rotate-[-4deg]" />
          <p className="vela-display text-2xl italic">{booking.booking_number}</p>
          <p className="mt-2 leading-7">ได้รับเงินและกันชุดให้คุณเรียบร้อยแล้วค่ะ ดูรายละเอียดวันรับ–คืนได้ในหน้าการจองของฉัน</p>
        </div>
      ) : (
        <div className="vela-card mt-6 rounded-sm p-5 text-center">
          <p className="leading-7">Stripe ส่งผลการชำระเงินกลับมาแล้ว ระบบกำลังยืนยันการจองอัตโนมัติ หน้านี้จะอัปเดตให้เองค่ะ</p>
          <p className="mt-2 text-xs text-muted">อย่าชำระซ้ำ หากผ่านไปสักครู่แล้วยังไม่เปลี่ยน กรุณาทักร้านพร้อมเลข {booking.booking_number}</p>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-3 text-center">
        <Link href="/my-bookings" className="vela-focus rounded-full bg-cherry px-6 py-3 font-medium text-paper">ดูการจองของฉัน</Link>
        <Link href="/shop" className="vela-hand text-cherry underline">กลับไปดูชุด</Link>
      </div>
    </section>
  );
}
