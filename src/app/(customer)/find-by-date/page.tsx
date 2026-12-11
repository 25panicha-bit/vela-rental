import { Suspense } from "react";
import { connection } from "next/server";
import FindByDateForm from "@/components/booking/FindByDateForm";
import ProductCard from "@/components/booking/ProductCard";
import { withDates } from "@/components/booking/booking-links";
import { VelaHeading } from "@/components/vela/VelaChrome";
import { addDays, bangkokToday, isIsoDate, type IsoDate } from "@/lib/calendar/dates";
import { isDeliveryMethod, rangeProblem, UNAVAILABLE_REASON_TEXT, type DeliveryMethod } from "@/lib/availability/rules";
import { BOOKING_WINDOW_DAYS, findAvailableProducts, getTransitByMethod } from "@/lib/availability/service";
import { occasions } from "@/lib/website/occasions";

export default function FindByDatePage({ searchParams }: PageProps<"/find-by-date">) {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8">
      <VelaHeading script="find by date" title="เช็กวันว่าง" note="เลือกวิธีรับและวันที่ใช้ชุด แล้วดูเฉพาะชุดที่ว่างช่วงนั้น" />
      <Suspense fallback={<p className="mt-6 text-sm text-muted">กำลังเปิดปฏิทิน…</p>}>
        <FindByDate searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function FindByDate({ searchParams }: Pick<PageProps<"/find-by-date">, "searchParams">) {
  await connection(); // "วันนี้" ตามเวลาไทย ต้องคำนวณตอนมี request
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const today = bangkokToday();
  const lastSelectableDay = addDays(today, BOOKING_WINDOW_DAYS);
  const delivery: DeliveryMethod = isDeliveryMethod(one(sp.delivery)) ? (one(sp.delivery) as DeliveryMethod) : "pickup";
  const start = isIsoDate(one(sp.start)) ? (one(sp.start) as IsoDate) : undefined;
  const end = isIsoDate(one(sp.end)) ? (one(sp.end) as IsoDate) : undefined;
  const transit = await getTransitByMethod();

  // ตรวจช่วงวันฝั่งเซิร์ฟเวอร์ (ไม่เชื่อค่าใน URL)
  const problem =
    start && end
      ? end > lastSelectableDay
        ? "เลือกได้ล่วงหน้าไม่เกิน 6 เดือน"
        : rangeProblem(start, end, { today, bufferDays: 0, ...transit[delivery] }, new Set())
      : null;
  const validLook = one(sp.look) && occasions[one(sp.look)!] ? one(sp.look)! : undefined;
  const lookCodes = validLook ? occasions[validLook].codes : null;
  const lookTitle = validLook ? occasions[validLook].title : null;
  const found = start && end && !problem ? await findAvailableProducts(start, end, delivery) : null;
  const results = found && lookCodes ? found.filter((p) => lookCodes.includes(p.product_code)) : found;

  return (
    <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,30rem)_1fr]">
      <FindByDateForm
        today={today}
        lastSelectableDay={lastSelectableDay}
        transit={transit}
        initial={{ start, end, delivery }}
        basePath="/find-by-date"
        collapsed={Boolean(results)}
        look={validLook}
      />

      <div>
        {!start || !end ? (
          <p className="hidden rounded-xl border-2 border-dashed border-line px-4 py-12 text-center text-muted lg:block">
            เลือกวันที่ใช้ชุด แล้วชุดที่ว่างจะขึ้นตรงนี้
          </p>
        ) : problem ? (
          <p role="alert" className="vela-card rounded-xl px-4 py-6 text-center text-cherry">
            {UNAVAILABLE_REASON_TEXT[problem] ?? problem} — ลองเลือกวันใหม่นะคะ
          </p>
        ) : (
          <>
            <h2 className="vela-step-title">
              <span className="vela-step-no">3</span>เลือกชุดที่ว่าง{lookTitle ? <span className="font-normal text-muted">· {lookTitle}</span> : null}
              <span className="ml-auto text-sm font-normal text-muted">{results!.length} ชุด</span>
            </h2>
            {results!.length === 0 ? (
              <p className="vela-card rounded-xl px-4 py-10 text-center text-muted">
                ช่วงนี้ยังไม่มีชุดว่าง ลองเลื่อนวันหรือเปลี่ยนวิธีรับชุดนะคะ
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3">
                {results!.map((p) => (
                  <ProductCard
                    key={p.id}
                    href={withDates(`/product/${p.product_code}`, start, end, delivery)}
                    code={p.product_code}
                    name={p.product_name}
                    brand={p.brand}
                    size={p.size}
                    imageUrl={p.main_image_url}
                    price={p.rental_price}
                    days={p.rental_days}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
