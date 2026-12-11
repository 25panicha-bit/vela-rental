import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { quoteForProduct } from "@/app/(customer)/actions";
import { withDates } from "@/components/booking/booking-links";
import { isIsoDate, thaiLongDate, type IsoDate } from "@/lib/calendar/dates";
import { DELIVERY_OPTIONS, isDeliveryMethod, type DeliveryMethod } from "@/lib/availability/rules";
import { getPublicProduct } from "@/lib/availability/service";
import { productPresentation } from "@/lib/website/wix-catalog";
import { LINE_OA_ADD_URL, LINE_OA_BASIC_ID } from "@/lib/line/public";
import { VelaHeading } from "@/components/vela/VelaChrome";
import { getCustomerSession } from "@/lib/customer/session";
import { getLoginConfig } from "@/lib/line/config";
import { deliveryFeeFor, getStripeConfig } from "@/lib/payments/stripe";
import { StripeCheckoutButton } from "@/components/booking/StripeCheckoutButton";
import { customerLoginUrl } from "@/lib/line/customer-login";
import { bookingSummaryPath, getDeliveryRequest, isQuotedDelivery, mayQuoteDelivery, mayResumeDelivery } from "@/lib/bookings/delivery-requests";

const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

const CHECKOUT_MESSAGE: Record<string, string> = {
  cancelled: "ยกเลิกการชำระเงินแล้ว ชุดยังไม่ถูกยืนยันค่ะ",
  unavailable: "มีคนจองช่วงวันนี้ไปก่อนแล้ว กรุณาเลือกวันใหม่ค่ะ",
  delivery_fee: "วิธีจัดส่งนี้ยังไม่ได้ตั้งค่าส่งออนไลน์ กรุณาทักร้านก่อนชำระค่ะ",
  delivery_request_invalid: "ระบุเขต อำเภอ หรือรหัสไปรษณีย์ได้ไม่เกิน 200 ตัวอักษรค่ะ",
  delivery_request_error: "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่ค่ะ",
  delivery_quote_changed: "ค่าส่งยังไม่พร้อมหรือมีการอัปเดต กรุณาตรวจยอดล่าสุดก่อนชำระค่ะ",
  delivery_checkout_pending: "ระบบกำลังเปิดหน้าชำระเงิน กรุณารอสักครู่แล้วลองอีกครั้งค่ะ",
  delivery_booking_exists: "รายการนี้มีใบจองแล้ว ดูสถานะได้ที่การจองของฉันค่ะ",
  deposit_unavailable: "ชุดนี้ยังตั้งค่าเงินประกันไม่ครบ กรุณาทักร้านค่ะ",
  verification: "ยังยืนยันตัวตนสำหรับการจองนี้ไม่ได้ กรุณาทักร้านค่ะ",
  disabled: "ระบบชำระเงินออนไลน์ยังไม่เปิดใช้งานค่ะ",
  invalid: "ข้อมูลการจองไม่ถูกต้อง กรุณาเลือกวันใหม่ค่ะ",
  error: "เปิดหน้าชำระเงินไม่สำเร็จ กรุณาลองอีกครั้งหรือทักร้านค่ะ",
};

export default function BookingPage({ searchParams }: PageProps<"/booking">) {
  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8">
      <VelaHeading script="your booking" title="สรุปการจอง" />
      <Suspense fallback={<p className="mt-6 text-sm text-muted">กำลังเช็กว่าชุดว่างไหม…</p>}>
        <BookingSummary searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function BookingSummary({ searchParams }: Pick<PageProps<"/booking">, "searchParams">) {
  await connection();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const code = one(sp.product);
  const start = one(sp.start);
  const end = one(sp.end);
  const delivery = one(sp.delivery);
  const checkoutNote = one(sp.checkout);
  const product = code ? await getPublicProduct(code) : null;

  if (!product || !isIsoDate(start) || !isIsoDate(end) || !isDeliveryMethod(delivery)) {
    return (
      <p className="vela-card mt-6 px-4 py-8 text-center text-muted">
        ยังไม่ได้เลือกชุดหรือวันที่ —{" "}
        <Link href="/find-by-date" className="text-cherry underline">
          หาชุดตามวัน
        </Link>
      </p>
    );
  }

  // ตรวจซ้ำฝั่งเซิร์ฟเวอร์อีกครั้ง (อาจมีคนจองไปแล้วระหว่างที่ลูกค้าเลือก)
  const quote = await quoteForProduct(product.product_code, start as IsoDate, end as IsoDate, delivery);
  const deliveryLabel = DELIVERY_OPTIONS.find((o) => o.value === delivery)?.label;
  const backHref = withDates(`/product/${product.product_code}`, start, end, delivery as DeliveryMethod);
  const bookingHref = bookingSummaryPath(product.product_code, start, end, delivery);
  const [customerSession, loginReady] = await Promise.all([getCustomerSession(), Promise.resolve(getLoginConfig() !== null)]);
  const stripeConfig = getStripeConfig();
  const needsQuote = isQuotedDelivery(delivery);
  const request = customerSession && needsQuote
    ? await getDeliveryRequest({ customerId: customerSession.cid, productId: product.id, start, end, delivery }) : null;
  const deliveryFee = needsQuote ? request?.delivery_fee ?? null : deliveryFeeFor(delivery);
  const resume = mayResumeDelivery(request?.bookings ?? null);
  const canStart = quote.status === "available" && mayQuoteDelivery(request?.bookings ?? null);
  const gallery = [...(product.product_images ?? [])].filter((i) => i.sort_order >= 0).sort((a, b) => a.sort_order - b.sort_order).map((i) => i.image_url);
  const hidden = [...(product.product_images ?? [])].filter((i) => i.sort_order < 0).map((i) => i.image_url);
  const shown = productPresentation(product.product_code, product.product_name, product.main_image_url, gallery, hidden);
  const coverImage = shown.images[0] ?? null;
  const canPay = Boolean(customerSession && (canStart || resume) && stripeConfig.checkoutEnabled && stripeConfig.secretKey && deliveryFee !== null);

  return (
    <div className="mt-6 flex flex-col gap-5">
      <div className="vela-card relative flex gap-4 p-4">
        <div className="relative h-32 w-[6.5rem] shrink-0 overflow-hidden rounded-lg bg-paper">
          <div className="relative h-full w-full bg-cream">
          {coverImage ? (
            <Image src={coverImage} alt={shown.name} fill sizes="96px" className="object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted">ยังไม่มีรูป</div>
          )}
          </div>
        </div>
        <div className="text-sm">
          <p className="text-lg font-semibold leading-snug">{product.product_name}</p>
          <p className="text-xs text-muted">
            {product.product_code} · ไซซ์ {product.size || "—"}
          </p>
          <p className="mt-2">
            รับ {thaiLongDate(start)}
            <br />
            คืน {thaiLongDate(end)}
          </p>
          <p className="mt-1 inline-block rounded-md bg-cream px-2 py-0.5 text-xs font-medium">{deliveryLabel}</p>
        </div>
      </div>

      {quote.status === "available" ? (
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 border-y border-line py-4 text-sm">
          <dt>ค่าเช่า {quote.days} วัน</dt>
          <dd className="text-right text-2xl font-semibold">฿{baht.format(quote.price)}</dd>
          <dt className="text-xs text-muted">ค่าส่ง</dt>
          <dd className="text-right text-xs text-muted">
              {deliveryFee === null ? "แอดมินแจ้งตามจริงก่อนชำระ" : deliveryFee === 0 ? "ฟรี" : `฿${deliveryFee.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`}
          </dd>
          <dt className="text-xs text-muted">เงินประกันคืนได้ (ถ้ามี)</dt>
          <dd className="text-right text-xs text-muted">แสดงยอดแน่นอนก่อนชำระ</dd>
        </dl>
      ) : resume ? (
        <p role="status" className="text-sm text-muted">รายการนี้รอชำระเงิน ค่าส่งที่แจ้ง ฿{deliveryFee?.toLocaleString("th-TH")} ค่ะ</p>
      ) : (
        <p role="alert" className="font-medium text-cherry">
          {quote.message} —{" "}
          <Link href={backHref} className="underline">
            กลับไปเลือกวันใหม่
          </Link>
        </p>
      )}

      {checkoutNote && CHECKOUT_MESSAGE[checkoutNote] && (
        <p role="alert" className="rounded-xl border border-cherry/30 bg-blush/40 px-4 py-3 text-cherry-deep">
          {CHECKOUT_MESSAGE[checkoutNote]}
        </p>
      )}

      {quote.status === "available" && !customerSession && (
        <div role="status" className="rounded-xl border border-line bg-cream px-4 py-4 text-sm">
          <p className="font-semibold text-ink">เข้าสู่ระบบด้วย LINE ก่อนจอง</p>
          <p className="mt-1 leading-6">เพื่อผูกการจองกับบัญชีของคุณและส่งข้อความยืนยันหลังชำระเงิน</p>
        </div>
      )}

      {canPay ? (
        <form action="/api/stripe/checkout" method="post" className="flex flex-col gap-2">
          <input type="hidden" name="product" value={product.product_code} />
          <input type="hidden" name="start" value={start} />
          <input type="hidden" name="end" value={end} />
          <input type="hidden" name="delivery" value={delivery} />
          {request && needsQuote && <>
            <input type="hidden" name="deliveryRequest" value={request.id} />
            <input type="hidden" name="quotedFee" value={deliveryFee ?? ""} />
          </>}
          <StripeCheckoutButton label={resume ? "กลับไปชำระเงิน" : undefined} />
          <p className="text-center text-xs text-muted">
            จ่ายผ่าน Stripe ด้วย PromptPay หรือบัตร{stripeConfig.testMode ? " · โหมดทดสอบ" : ""}
          </p>
        </form>
      ) : quote.status === "available" && !customerSession && loginReady ? (
        <a
          href={customerLoginUrl(bookingHref)}
          className="vela-focus rounded-xl bg-[#06c755] px-6 py-3.5 text-center font-medium text-white"
        >
          เปิดผ่าน LINE เพื่อจองต่อ
        </a>
      ) : null}

      {customerSession && needsQuote && canStart && !request && (
        <form action="/api/booking/delivery-request" method="post" className="vela-card flex flex-col gap-3 rounded-sm p-4 text-sm">
          <input type="hidden" name="product" value={product.product_code} />
          <input type="hidden" name="start" value={start} />
          <input type="hidden" name="end" value={end} />
          <input type="hidden" name="delivery" value={delivery} />
          <label className="flex flex-col gap-1">
            เขต/อำเภอ หรือรหัสไปรษณีย์ (ไม่บังคับ)
            <input name="area" maxLength={200} className="rounded border border-line bg-paper px-3 py-2 text-base" />
          </label>
          <p className="text-muted">ส่งคำขอไว้ให้แอดมินแจ้งค่าส่งก่อนค่ะ ตอนนี้ยังไม่ต้องชำระและยังไม่ได้กันคิวชุด</p>
          <StripeCheckoutButton label="ส่งคำขอจอง" pendingLabel="กำลังส่งคำขอ…" />
        </form>
      )}
      {customerSession && needsQuote && request && (deliveryFee === null || !mayQuoteDelivery(request.bookings)) && !resume && (
        <Link href="/my-bookings" className="text-center text-sm text-cherry underline">
          {deliveryFee === null ? "ส่งคำขอแล้ว · ดูสถานะค่าส่งในการจองของฉัน" : "ดูสถานะในการจองของฉัน"}
        </Link>
      )}
      {customerSession && (canStart || resume) && deliveryFee !== null && !canPay && (
        <p className="text-center text-sm text-muted">ระบบชำระเงินออนไลน์ยังไม่เปิดใช้งานค่ะ กรุณาทักร้านเพื่อดำเนินการต่อ</p>
      )}

      <a
        href={LINE_OA_ADD_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="vela-focus vela-btn-ghost text-center"
      >
        ทัก Vela ทาง LINE ({LINE_OA_BASIC_ID})
      </a>
      <Link href={backHref} className="text-center text-sm text-cherry underline">
        ← กลับไปหน้าชุด
      </Link>
    </div>
  );
}
