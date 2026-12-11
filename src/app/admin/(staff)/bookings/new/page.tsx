import { Suspense } from "react";
import { connection } from "next/server";
import NewBookingForm from "@/components/admin/NewBookingForm";
import { requireStaff } from "@/lib/auth/staff";
import { addDays, bangkokToday, isIsoDate, type IsoDate } from "@/lib/calendar/dates";
import { isDeliveryMethod, type DeliveryMethod } from "@/lib/availability/rules";
import { BOOKING_WINDOW_DAYS, getTransitByMethod } from "@/lib/availability/service";

export default function NewBookingPage({ searchParams }: PageProps<"/admin/bookings/new">) {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-semibold">สร้างการจอง</h1>
      <Suspense fallback={<p className="text-sm opacity-70">กำลังโหลด…</p>}>
        <NewBooking searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function NewBooking({ searchParams }: Pick<PageProps<"/admin/bookings/new">, "searchParams">) {
  const staff = await requireStaff(); // พนักงานทุกคนสร้างการจองได้
  await connection();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);
  const today = bangkokToday();
  const delivery: DeliveryMethod = isDeliveryMethod(one(sp.delivery)) ? (one(sp.delivery) as DeliveryMethod) : "pickup";
  const productCodes = (one(sp.products) ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter((c) => /^[A-Z]{2}-[A-Z]{2,3}-\d{3,}$/.test(c))
    .slice(0, 10);
  const transit = await getTransitByMethod();
  return (
    <NewBookingForm
      today={today}
      lastSelectableDay={addDays(today, BOOKING_WINDOW_DAYS)}
      transit={transit}
      canReviewIdentity={staff.role === "admin" && staff.canViewIdentityDocuments}
      initial={{
        start: isIsoDate(one(sp.start)) ? (one(sp.start) as IsoDate) : undefined,
        end: isIsoDate(one(sp.end)) ? (one(sp.end) as IsoDate) : undefined,
        delivery,
        productCodes,
      }}
    />
  );
}
