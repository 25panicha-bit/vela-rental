"use client";

import Image from "next/image";
import { useState } from "react";
import Link from "next/link";
import VelaCalendar from "./VelaCalendar";
import VelaDeliveryPicker from "./VelaDeliveryPicker";
import { withDates } from "@/components/booking/booking-links";
import { useProductQuote } from "@/components/booking/useProductQuote";
import type { QuoteResult } from "@/app/(customer)/actions";
import {
  rentalDays,
  type DeliveryMethod,
} from "@/lib/availability/rules";
import type { TransitByMethod } from "@/lib/availability/service";
import { thaiShortDate, type IsoDate } from "@/lib/calendar/dates";

const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

type Props = {
  productCode: string;
  prices: { oneDay: number; threeDay: number; fiveDay: number };
  today: IsoDate;
  lastSelectableDay: IsoDate;
  bufferDays: number;
  transit: TransitByMethod;
  unavailableDays: IsoDate[];
  initial: { start?: IsoDate; end?: IsoDate; delivery: DeliveryMethod };
  initialQuote?: QuoteResult;
};

// ราคาขั้นไหนตรงกับจำนวนวันที่เลือก (ไฮไลต์อย่างเดียว ราคาจริงมาจากเซิร์ฟเวอร์)
function tierFor(days?: number) {
  if (!days) return -1;
  if (days === 1) return 0;
  if (days <= 3) return 1;
  return 2;
}

export default function VelaBookingPanel(props: Props) {
  const {
    productCode,
    prices,
    today,
    lastSelectableDay,
    bufferDays,
    transit,
    unavailableDays,
    initial,
  } = props;
  const pagePath = `/product/${productCode}`;
  const q = useProductQuote({
    productCode,
    initial,
    initialQuote: props.initialQuote,
    pagePath,
  });
  const { delivery, start, end, quote, pending } = q;
  const rules = { today, bufferDays, ...transit[delivery] };
  const days = start && end ? rentalDays(start, end) : undefined;
  const tier = tierFor(days);
  const ready = quote?.status === "available" && !pending;
  const [editDates, setEditDates] = useState(!(initial.start && initial.end));

  const tiers = [
    { label: "1 วัน", price: prices.oneDay },
    { label: "2–3 วัน", price: prices.threeDay },
    { label: "4–5 วัน", price: prices.fiveDay },
  ];

  return (
    <div className="flex flex-col gap-6 pb-28 md:pb-0">
      {/* ---- 1 วิธีรับชุด ---- */}
      <VelaDeliveryPicker step={1} value={delivery} onChange={q.setDelivery} transit={transit} />

      {/* ---- 2 วันที่ใช้ชุด (มีวันจากหน้าเช็กวันแล้ว → ย่อเป็นแถบสรุป) ---- */}
      <section aria-labelledby="dates-heading" id="pick-dates">
        <h2 id="dates-heading" className="vela-step-title">
          <span className="vela-step-no">2</span>ใช้ชุดวันไหน
        </h2>
        <p className="mb-3 text-[13px] text-muted">
          {tiers.map((t, i) => (
            <span key={t.label} className={tier === i ? "font-semibold text-cherry-deep" : ""}>
              {i > 0 ? " · " : ""}
              {t.label} ฿{baht.format(t.price)}
            </span>
          ))}
          {days && days > 5 ? ` · เลือกไว้ ${days} วัน คิดเพิ่มตามกฎร้าน` : ""}
        </p>
        {editDates || !start || !end ? (
          <VelaCalendar
            rules={rules}
            lastSelectableDay={lastSelectableDay}
            unavailableDays={unavailableDays}
            start={start}
            end={end}
            onChange={q.setRange}
          />
        ) : (
          <div className="vela-card flex items-center justify-between gap-3 rounded-xl px-4 py-3">
            <p className="font-semibold">
              {thaiShortDate(start)} – {thaiShortDate(end)} <span className="font-normal text-muted">· {days} วัน</span>
            </p>
            <button type="button" onClick={() => setEditDates(true)} className="vela-btn-ghost shrink-0 !min-h-[40px] !px-4 text-sm">
              เปลี่ยนวัน
            </button>
          </div>
        )}
      </section>

      {/* ---- สรุป: ใบเสร็จกระดาษฉีก ---- */}
      <div className="relative">
        <section
          aria-live="polite"
          className="vela-card relative px-5 py-5"
        >
          {!start || !end ? (
            <p className="text-center text-sm text-muted">
              เลือกวันรับและวันคืน แล้วจะแสดงค่าเช่าตรงนี้
            </p>
          ) : pending || !quote ? (
            <p className="text-center text-sm text-muted">
              กำลังเช็กว่าชุดว่างไหม…
            </p>
          ) : quote.status === "available" ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm font-semibold">สรุปค่าเช่า</p>
              <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
                <dt>รับชุด</dt>
                <dd className="text-right">{thaiShortDate(start)}</dd>
                <dt>คืนชุด</dt>
                <dd className="text-right">{thaiShortDate(end)}</dd>
                <dt>จำนวนวัน</dt>
                <dd className="text-right">{quote.days} วัน</dd>
                <dt className="border-t border-line pt-2 font-semibold">
                  ค่าเช่า
                </dt>
                <dd className="border-t border-line pt-1 text-right text-2xl font-semibold">
                  ฿{baht.format(quote.price)}
                </dd>
              </dl>
              <p className="text-[12px] text-muted">
                {delivery === "pickup" ? "รับเองไม่มีค่าส่ง" : "ค่าส่งแอดมินแจ้งตามจริงก่อนชำระ"} · เงินประกัน (ถ้ามี) แจ้งก่อนชำระ
              </p>
              <Link
                href={q.bookingHref!}
                className="vela-focus vela-btn hidden md:flex"
              >
                จองชุดนี้
              </Link>
            </div>
          ) : quote.status === "unavailable" ? (
            <div className="flex flex-col gap-4">
              <p role="alert" className="font-medium text-cherry">
                {quote.message}
              </p>
              {quote.alternatives.nearbyRanges.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium">
                    ช่วงใกล้เคียงที่ชุดนี้ว่าง ({quote.days} วันเท่าเดิม)
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {quote.alternatives.nearbyRanges.map((r, i) => (
                      <button
                        key={r.start}
                        type="button"
                        onClick={() => q.setRange(r.start, r.end)}
                        className="vela-focus rounded-xl border border-line bg-paper px-3 py-2 text-left text-sm hover:border-cherry"
                      >
                        <span className="block">
                          {thaiShortDate(r.start)} – {thaiShortDate(r.end)}
                        </span>
                        <span className="text-base font-semibold">
                          ฿{baht.format(r.price)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {quote.alternatives.otherProducts.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium">
                    ชุดอื่นที่ว่างช่วงเดิม
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {quote.alternatives.otherProducts.map((p, i) => (
                      <Link
                        key={p.id}
                        href={withDates(
                          `/product/${p.product_code}`,
                          start,
                          end,
                          delivery,
                        )}
                        className="vela-focus rounded-xl border border-line bg-paper p-1.5 pb-2"
                      >
                        <div className="relative aspect-[4/5] bg-cream">
                          {p.main_image_url && (
                            <Image
                              src={p.main_image_url}
                              alt={p.product_name}
                              fill
                              sizes="160px"
                              className="object-contain"
                            />
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs">
                          {p.product_name}
                        </p>
                        <p className="text-sm font-semibold">
                          ฿{baht.format(p.rental_price)}
                        </p>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
              {quote.alternatives.nearbyRanges.length === 0 &&
                quote.alternatives.otherProducts.length === 0 && (
                  <p className="text-sm text-muted">
                    ยังไม่พบช่วงใกล้เคียงหรือชุดอื่นที่ว่าง ลองเลือกวันอื่น
                  </p>
                )}
            </div>
          ) : (
            <p role="alert" className="text-cherry">
              {quote.message}
            </p>
          )}
        </section>
      </div>

      {/* ---- แถบจองติดล่างจอ (มือถือ) ---- */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-paper/95 px-4 py-3 shadow-[0_-8px_20px_-12px_rgb(0_0_0/0.35)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3">
          {ready && quote?.status === "available" ? (
            <>
              <div className="leading-tight">
                <p className="text-[11px] text-muted">
                  {thaiShortDate(start!)} – {thaiShortDate(end!)} · {quote.days}{" "}
                  วัน
                </p>
                <p className="text-xl font-semibold">
                  ฿{baht.format(quote.price)}
                </p>
              </div>
              <Link
                href={q.bookingHref!}
                className="vela-focus vela-btn !min-h-[48px] !px-6"
              >
                จองชุดนี้
              </Link>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                {pending
                  ? "กำลังเช็กว่าชุดว่างไหม…"
                  : start && !end
                    ? "แตะวันคืนในปฏิทิน"
                    : quote?.status === "unavailable"
                      ? "ช่วงนี้ไม่ว่าง ลองวันอื่นได้เลย"
                      : quote?.status === "error"
                        ? "เช็กวันไม่สำเร็จ ลองใหม่อีกครั้ง"
                        : "เลือกวันรับ–คืนก่อน"}
              </p>
              <a
                href="#pick-dates"
                onClick={() => setEditDates(true)}
                className="vela-focus vela-btn-ghost !min-h-[44px] text-sm"
              >
                เลือกวัน
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
