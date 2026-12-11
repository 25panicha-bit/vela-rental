import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { VelaHeading } from "@/components/vela/VelaChrome";
import { getCustomerSession } from "@/lib/customer/session";
import { getCustomerLineName, listMyBookings } from "@/lib/customer/service";
import { getLoginConfig } from "@/lib/line/config";
import { LINE_OA_ADD_URL, LINE_OA_BASIC_ID } from "@/lib/line/public";
import { thaiShortDate } from "@/lib/calendar/dates";
import { customerLoginUrl } from "@/lib/line/customer-login";
import { bookingSummaryPath, listCustomerDeliveryRequests, mayResumeDelivery } from "@/lib/bookings/delivery-requests";

export const metadata = { title: "การจองของฉัน", robots: { index: false, follow: false } };

const STATUS: Record<string, string> = {
  pending_payment: "รอชำระเงิน",
  confirmed: "ยืนยันแล้ว",
  active: "กำลังเช่า",
  completed: "เสร็จสิ้น",
  cancelled: "ยกเลิกแล้ว",
};
const PAYMENT: Record<string, string> = {
  unpaid: "ยังไม่ชำระ",
  waiting_verification: "รอตรวจสลิป",
  partially_paid: "ชำระบางส่วน",
  paid: "ชำระแล้ว",
  refunded: "คืนเงินแล้ว",
};
const LOGIN_MESSAGE: Record<string, string> = {
  unavailable: "ระบบเข้าสู่ระบบด้วย LINE ยังไม่เปิดใช้งาน",
  cancelled: "ยกเลิกการเข้าสู่ระบบแล้ว",
  expired_flow: "หมดเวลาเข้าสู่ระบบ กรุณาลองใหม่",
  state_mismatch: "การเข้าสู่ระบบไม่ถูกต้อง กรุณาลองใหม่",
  exchange_failed: "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่",
  invalid_token: "ยืนยันตัวตนกับ LINE ไม่สำเร็จ กรุณาลองใหม่",
};
const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

export default function MyBookingsPage({ searchParams }: PageProps<"/my-bookings">) {
  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8">
      <VelaHeading script="my bookings" title="การจองของฉัน" />
      <Suspense fallback={<p className="vela-hand mt-6 text-muted">กำลังโหลด…</p>}>
        <MyBookings searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function MyBookings({ searchParams }: Pick<PageProps<"/my-bookings">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const session = await getCustomerSession();
  const loginNote = typeof sp.login === "string" ? LOGIN_MESSAGE[sp.login] : undefined;

  // ยังไม่ล็อกอิน → ไม่แสดงข้อมูลการจองใด ๆ
  if (!session) {
    const loginReady = getLoginConfig() !== null;
    return (
      <>
        {loginNote && <p role="status" className="vela-hand mt-4 text-cherry">{loginNote}</p>}
        <div className="vela-card vela-lined relative mt-6 rounded-sm py-6 pl-10 pr-5">
          <span aria-hidden className="vela-tape -top-3 left-10 rotate-[-4deg]" />
          <p className="leading-7">เข้าสู่ระบบด้วย LINE เพื่อดูการจอง สถานะชำระเงิน และวันรับ–คืนของคุณ</p>
          {!loginReady && <p className="mt-2 text-sm text-muted">ยังไม่เปิดใช้งาน — ระหว่างนี้สอบถามการจองได้ทาง LINE ของร้าน</p>}
        </div>
        <div className="mt-6 flex flex-col gap-3">
          {loginReady && (
            <a href={customerLoginUrl("/my-bookings")} className="vela-focus rounded-full bg-[#06c755] px-6 py-3 text-center font-medium text-white">
              เข้าสู่ระบบด้วย LINE
            </a>
          )}
          <a
            href={LINE_OA_ADD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="vela-focus rounded-full border-2 border-cherry px-6 py-2.5 text-center font-medium text-cherry"
          >
            ทัก Vela ทาง LINE ({LINE_OA_BASIC_ID})
          </a>
        </div>
      </>
    );
  }

  const [bookings, name, requests] = await Promise.all([
    listMyBookings(session.cid), getCustomerLineName(session.cid), listCustomerDeliveryRequests(session.cid),
  ]);
  return (
    <>
      {sp.linked === "1" && <p role="status" className="vela-hand mt-4 text-lg text-cherry">ผูกบัญชี LINE เรียบร้อยแล้ว ♡</p>}
      {sp.delivery === "requested" && <p role="status" className="vela-card mt-4 rounded-sm p-4 text-sm">ส่งคำขอแล้วค่ะ แอดมินจะแจ้งค่าส่งก่อนชำระ สามารถกลับมาดูได้ที่หน้านี้</p>}
      <div className="mt-4 flex items-center justify-between gap-3 text-sm">
        <span className="text-muted">เข้าสู่ระบบเป็น {name ?? "ลูกค้า Vela"}</span>
        <form action="/auth/line/logout" method="post">
          <button type="submit" className="vela-focus text-cherry underline">
            ออกจากระบบ
          </button>
        </form>
      </div>
      {requests.length > 0 && (
        <section className="mt-6">
          <h2 className="text-lg font-semibold">คำขอจัดส่ง</h2>
          <ul className="mt-2 space-y-3">
            {requests.map((r) => <li key={r.id} className="vela-card rounded-sm p-4 text-sm">
              <p className="font-semibold">{r.products?.product_name ?? "ชุดที่เลือก"}</p>
              <p>{thaiShortDate(r.rental_start)} – {thaiShortDate(r.rental_end)} · {r.delivery_method === "messenger" ? "เมสเซนเจอร์" : "ส่งพัสดุ"}</p>
              {r.delivery_fee === null ? <p className="mt-1 text-muted">รอแอดมินแจ้งค่าส่ง · ยังไม่ได้กันชุด</p> : <>
                <p className="mt-1">ค่าส่ง ฿{r.delivery_fee.toLocaleString("th-TH", { maximumFractionDigits: 2 })}</p>
                {r.products && <Link className="mt-1 inline-block text-cherry underline"
                  href={bookingSummaryPath(r.products.product_code, r.rental_start, r.rental_end, r.delivery_method)}>
                  {mayResumeDelivery(r.bookings) ? "กลับไปชำระเงิน" : "ดูยอดและจองต่อ"}
                </Link>}
              </>}
            </li>)}
          </ul>
        </section>
      )}
      {bookings.length === 0 && requests.length === 0 ? (
        <div className="vela-card mt-6 rounded-sm px-5 py-8 text-center">
          <p className="vela-hand text-lg text-muted">ยังไม่มีการจองในบัญชีนี้</p>
          <p className="mt-2 text-sm text-muted">ถ้าเคยจองกับร้านทางแชต ขอ “ลิงก์ผูกบัญชี” จากร้านเพื่อดูการจองนั้นที่นี่</p>
          <Link href="/shop" className="vela-focus mt-4 inline-block text-cherry underline">
            ไปดูชุด →
          </Link>
        </div>
      ) : bookings.length > 0 && (
        <ul className="mt-6 flex flex-col gap-5">
          {bookings.map((b, i) => {
            const first = b.booking_items[0];
            return (
              <li key={b.id} className={`vela-card rounded-sm p-4 ${i % 2 ? "rotate-[0.4deg]" : "rotate-[-0.4deg]"}`}>
                <div className="flex gap-4">
                  <div className="relative h-24 w-20 shrink-0 bg-cream">
                    {first?.products?.main_image_url && (
                      <Image src={first.products.main_image_url} alt={first.products.product_name} fill sizes="80px" className="object-contain" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="vela-type text-xs text-muted">{b.booking_number}</p>
                    <p className="vela-display truncate text-lg italic">
                      {b.booking_items.map((it) => it.products?.product_name).filter(Boolean).join(", ")}
                    </p>
                    {first && (
                      <p>
                        {thaiShortDate(first.rental_start)} – {thaiShortDate(first.rental_end)}
                      </p>
                    )}
                    <p className="mt-1 flex flex-wrap gap-2">
                      <span className="rounded-full bg-sky px-2 py-0.5 text-xs text-chambray-deep">{STATUS[b.status] ?? b.status}</span>
                      <span className="rounded-full bg-blush px-2 py-0.5 text-xs text-cherry-deep">
                        {PAYMENT[b.payment_status] ?? b.payment_status}
                      </span>
                      {b.total_due !== null && <span className="text-xs text-muted">ยอดรวม ฿{baht.format(b.total_due)}</span>}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
