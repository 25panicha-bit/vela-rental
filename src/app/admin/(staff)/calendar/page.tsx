import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Legend, MonthView, WeekView } from "@/components/admin/CalendarViews";
import AdminAvailabilityDialog from "@/components/admin/AdminAvailabilityDialog";
import CalendarTimeline from "@/components/admin/CalendarTimeline";
import CampaignPanel from "@/components/admin/CampaignPanel";
import { PageHeader } from "@/components/admin/ui";
import { BOOKING_WINDOW_DAYS, getTransitByMethod } from "@/lib/availability/service";
import { buildCalendarEntries } from "@/lib/calendar/entries";
import {
  addDays,
  addMonths,
  bangkokToday,
  calendarRange,
  daysBetween,
  isIsoDate,
  thaiMonthYear,
  thaiShortDate,
  type IsoDate,
} from "@/lib/calendar/dates";
import {
  BOOKING_STATUSES,
  getCalendarEntries,
  listProductCodes,
  type BookingStatus,
} from "@/lib/calendar/queries";

export default function CalendarPage({ searchParams }: PageProps<"/admin/calendar">) {
  return (
    <>
      <PageHeader title="ปฏิทินการเช่า" subtitle="ดูว่าชุดไหนว่าง และงานส่ง/รับคืนของแต่ละวัน" />
      <div className="ad-glass">
        <Suspense fallback={<p className="mt-6 text-sm opacity-70">กำลังโหลด…</p>}>
          <Calendar searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

type Params = { view: "month" | "week"; date: IsoDate; product?: string; status?: BookingStatus; pick?: IsoDate };

function href(p: Params, change: Partial<Params> = {}) {
  const next = { ...p, ...change };
  const q = new URLSearchParams({ view: next.view, date: next.date });
  if (next.product) q.set("product", next.product);
  if (next.status) q.set("status", next.status);
  if (next.pick) q.set("pick", next.pick);
  return `/admin/calendar?${q.toString()}`;
}

async function Calendar({ searchParams }: Pick<PageProps<"/admin/calendar">, "searchParams">) {
  // "วันนี้" อ่านจากเวลาปัจจุบัน → ต้องคำนวณตอนมี request จริงเท่านั้น ห้าม prerender
  await connection();
  const sp = await searchParams;
  const today = bangkokToday();
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const statusParam = one(sp.status);
  const params: Params = {
    view: one(sp.view) === "week" ? "week" : "month",
    date: isIsoDate(one(sp.date)) ? (one(sp.date) as IsoDate) : today,
    product: one(sp.product) || undefined,
    status: BOOKING_STATUSES.some((s) => s.value === statusParam) ? (statusParam as BookingStatus) : undefined,
  };
  const pick = isIsoDate(one(sp.pick)) ? (one(sp.pick) as IsoDate) : undefined;

  const { from, to } = calendarRange(params.view, params.date);
  // ตรวจสิทธิ์พนักงานอยู่ใน getCalendarEntries / listProductCodes
  const [{ items, blocks }, products, transit] = await Promise.all([
    getCalendarEntries({ from, to, productCode: params.product, status: params.status }),
    listProductCodes(),
    getTransitByMethod(),
  ]);

  // แตกแต่ละการจองเป็นช่วง ส่งออก / เช่า / ขากลับ / ทำความสะอาด แล้ววางลงทีละวัน
  const entriesByDay = buildCalendarEntries(items, blocks, from, to);

  const days = daysBetween(from, to);
  const hasFilters = Boolean(params.product || params.status);
  const isEmpty = items.length === 0 && blocks.length === 0;
  const step = (n: number) => (params.view === "month" ? addMonths(params.date, n) : addDays(params.date, 7 * n));
  const title = params.view === "month" ? thaiMonthYear(params.date) : `${thaiShortDate(from)} – ${thaiShortDate(to)}`;

  // ไทม์ไลน์ 14 วัน (เริ่มจากวันนี้ −2) ดึงแยกต่างหากเพื่อให้เห็นช่วงนี้เสมอ
  const tlStart = addDays(today, -2);
  const timelineData = await getCalendarEntries({ from: tlStart, to: addDays(tlStart, 13) });

  const statusChips = [{ value: undefined, label: "ทั้งหมด" }, ...BOOKING_STATUSES.filter((s) => s.value !== "cancelled")];

  return (
    <>
      {/* ชิปกรองตามสถานะ (กดได้ทันที) */}
      <div className="ad-chips">
        {statusChips.map((c) => (
          <Link
            key={c.label}
            href={href(params, { status: c.value as BookingStatus | undefined })}
            className={`ad-chip ${params.status === c.value || (!params.status && !c.value) ? "ad-chip-on" : ""}`}
          >
            {c.label}
          </Link>
        ))}
      </div>

      <CampaignPanel today={today} />

      <CalendarTimeline items={timelineData.items} start={tlStart} today={today} />

      {/* แถบนำทาง: เลื่อนเดือน/สัปดาห์ และสลับมุมมอง */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={href(params, { date: step(-1) })} className="rounded border px-3 py-1.5 text-sm" aria-label="ก่อนหน้า">
            ‹
          </Link>
          <Link href={href(params, { date: today })} className="rounded border px-3 py-1.5 text-sm">
            วันนี้
          </Link>
          <Link href={href(params, { date: step(1) })} className="rounded border px-3 py-1.5 text-sm" aria-label="ถัดไป">
            ›
          </Link>
          <h2 className="ml-2 text-lg font-semibold">{title}</h2>
        </div>
        <div className="flex overflow-hidden rounded border text-sm">
          {(["month", "week"] as const).map((v) => (
            <Link
              key={v}
              href={href(params, { view: v })}
              className={`px-4 py-1.5 ${params.view === v ? "bg-black text-white" : ""}`}
            >
              {v === "month" ? "เดือน" : "สัปดาห์"}
            </Link>
          ))}
        </div>
      </div>

      {/* ตัวกรอง (ผ่าน URL ใช้ได้แม้ JavaScript ยังไม่โหลด) */}
      <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
        <input type="hidden" name="view" value={params.view} />
        <input type="hidden" name="date" value={params.date} />
        <label className="flex flex-col gap-1 text-sm">
          ชุด
          <select name="product" defaultValue={params.product ?? ""} className="rounded border px-3 py-2 text-base">
            <option value="">ทุกชุด</option>
            {products.map((p) => (
              <option key={p.product_code} value={p.product_code}>
                {p.product_code} · {p.product_name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          สถานะการจอง
          <select name="status" defaultValue={params.status ?? ""} className="rounded border px-3 py-2 text-base">
            <option value="">ทุกสถานะ (ยกเว้นยกเลิก)</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded border px-4 py-2 text-sm">
          กรอง
        </button>
        {hasFilters && (
          <Link href={href({ view: params.view, date: params.date })} className="px-2 py-2 text-sm underline">
            ล้างตัวกรอง
          </Link>
        )}
      </form>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Legend />
        <span className="text-xs opacity-60">กดที่วันที่เพื่อหาชุดว่าง</span>
      </div>

      {pick && (
        <AdminAvailabilityDialog
          key={pick}
          initialStart={pick}
          today={today}
          lastSelectableDay={addDays(today, BOOKING_WINDOW_DAYS)}
          transit={transit}
          closeHref={href(params)}
        />
      )}

      {isEmpty && (
        <p role="status" className="mt-4 rounded border border-dashed px-4 py-4 text-center text-sm">
          {hasFilters ? "ไม่พบการจองที่ตรงกับตัวกรองในช่วงนี้" : "ยังไม่มีการจองในช่วงนี้"}
          <span className="mt-1 block text-xs opacity-70">
            การจองจะขึ้นที่นี่อัตโนมัติเมื่อมีการสร้างการจองในระบบ (ช่วงเช่า ส่งออก/ขากลับ และวันทำความสะอาดตามกฎของร้าน)
          </span>
        </p>
      )}

      <div className="mt-4">
        {params.view === "month" ? (
          <MonthView
            days={days}
            entriesByDay={entriesByDay}
            today={today}
            currentMonth={params.date.slice(0, 7)}
            weekHref={(d) => href(params, { view: "week", date: d })}
            pickHref={(d) => href(params, { pick: d })}
          />
        ) : (
          <WeekView
            days={days}
            entriesByDay={entriesByDay}
            today={today}
            weekHref={(d) => href(params, { date: d })}
            pickHref={(d) => href(params, { pick: d })}
          />
        )}
      </div>
    </>
  );
}
