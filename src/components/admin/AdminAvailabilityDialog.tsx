"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DateRangePicker from "@/components/booking/DateRangePicker";
import { withDates } from "@/components/booking/booking-links";
import { findAvailableForStaff } from "@/app/admin/(staff)/calendar/actions";
import { DELIVERY_OPTIONS, rangeProblem, UNAVAILABLE_REASON_TEXT, type DeliveryMethod } from "@/lib/availability/rules";
import type { AvailableProduct, TransitByMethod } from "@/lib/availability/service";
import { thaiShortDate, type IsoDate } from "@/lib/calendar/dates";

const baht = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

type Props = {
  initialStart: IsoDate;
  today: IsoDate;
  lastSelectableDay: IsoDate;
  transit: TransitByMethod;
  closeHref: string;
};

// กดวันในปฏิทินแอดมิน → เลือกวันรับ–คืน → ดูชุดที่ว่างตลอดช่วง
export default function AdminAvailabilityDialog({ initialStart, today, lastSelectableDay, transit, closeHref }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [delivery, setDelivery] = useState<DeliveryMethod>("pickup");
  const rules = { today, bufferDays: 0, ...transit[delivery] };
  const startProblem = rangeProblem(initialStart, initialStart, rules, new Set());
  const [start, setStart] = useState<IsoDate | undefined>(startProblem ? undefined : initialStart);
  const [end, setEnd] = useState<IsoDate>();
  const [result, setResult] = useState<{ products: AvailableProduct[] } | { error: string }>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  useEffect(() => {
    if (!start || !end) return;
    startTransition(async () => setResult(await findAvailableForStaff(start, end, delivery)));
  }, [start, end, delivery]);

  return (
    <dialog
      ref={ref}
      onClose={() => router.push(closeHref, { scroll: false })}
      className="m-auto w-[min(56rem,96vw)] max-w-none rounded-lg p-0 backdrop:bg-black/50"
    >
      <div className="flex max-h-[90vh] flex-col overflow-y-auto p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">หาชุดว่างตามช่วงวัน</h2>
          <button type="button" onClick={() => ref.current?.close()} className="rounded px-3 py-1 text-sm underline">
            ปิด
          </button>
        </div>
        {startProblem && (
          <p className="mb-2 text-sm text-red-700">
            วันที่กด ({thaiShortDate(initialStart)}) เริ่มเช่าไม่ได้: {UNAVAILABLE_REASON_TEXT[startProblem]} — เลือกวันใหม่ด้านล่าง
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-[minmax(0,24rem)_1fr]">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {DELIVERY_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    setDelivery(o.value);
                    setResult(undefined);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-sm ${delivery === o.value ? "bg-black text-white" : ""}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <DateRangePicker
              rules={rules}
              lastSelectableDay={lastSelectableDay}
              start={start}
              end={end}
              onChange={(s, e) => {
                setStart(s);
                setEnd(e);
                setResult(undefined);
              }}
            />
          </div>
          <div aria-live="polite">
            {!start || !end ? (
              <p className="text-sm opacity-70">เลือกวันรับและวันคืน</p>
            ) : pending || !result ? (
              <p className="text-sm opacity-70">กำลังค้นหา…</p>
            ) : "error" in result ? (
              <p className="text-sm text-red-700">{result.error}</p>
            ) : (
              <>
                <p className="mb-2 text-sm font-medium">
                  ว่าง {thaiShortDate(start)} – {thaiShortDate(end)}: {result.products.length} ชุด
                </p>
                {result.products.length === 0 ? (
                  <p className="text-sm opacity-70">ไม่มีชุดว่างตลอดช่วงนี้</p>
                ) : (
                  <ul className="divide-y border-y">
                    {result.products.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded border bg-black/[0.03]">
                          {p.main_image_url ? (
                            <Image src={p.main_image_url} alt={p.product_name} fill sizes="56px" className="object-contain" />
                          ) : (
                            <span className="flex h-full items-center justify-center text-[10px] opacity-50">ไม่มีรูป</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate">
                            <span className="font-mono font-semibold">{p.product_code}</span> · {p.product_name}
                          </div>
                          <div className="text-xs opacity-70">
                            ไซซ์ {p.size || "—"} · ฿{baht.format(p.rental_price)} / {p.rental_days} วัน
                          </div>
                        </div>
                        <Link
                          href={withDates(`/product/${p.product_code}`, start, end, delivery)}
                          className="shrink-0 text-xs underline"
                        >
                          หน้าลูกค้า
                        </Link>
                        <Link href={`/admin/inventory/${p.id}`} className="shrink-0 text-xs underline">
                          แก้ไข
                        </Link>
                        <Link
                          href={`/admin/bookings/new?products=${p.product_code}&start=${start}&end=${end}&delivery=${delivery}`}
                          className="shrink-0 rounded bg-black px-2 py-1 text-xs text-white"
                        >
                          จองชุดนี้
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
