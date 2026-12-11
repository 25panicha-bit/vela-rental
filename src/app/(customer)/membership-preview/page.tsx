import Link from "next/link";
import { getCustomerSession } from "@/lib/customer/session";
import { getCustomerLineName, getMemberSummary } from "@/lib/customer/service";
import { getLoginConfig } from "@/lib/line/config";
import MembershipRewards from "@/components/vela/MembershipRewards";
import { customerLoginUrl } from "@/lib/line/customer-login";

export const metadata = {
  title: "My Vela Membership",
  robots: { index: false, follow: false },
};

const tiers = [
  {
    name: "MEMBER",
    spend: "เริ่มต้น",
    multiplier: "รับดาวปกติ",
    benefit: "สะสมดาวและดูประวัติการจองได้ใน My Vela",
  },
  {
    name: "MUSE",
    spend: "ยอดเช่าสะสม ฿5,000",
    multiplier: "แผนสิทธิ์รับดาว x1.25",
    benefit: "แผนสิทธิ์ดูชุดเข้าใหม่ก่อน 24 ชั่วโมง",
  },
  {
    name: "ICON",
    spend: "ยอดเช่าสะสม ฿15,000",
    multiplier: "แผนสิทธิ์รับดาว x1.5",
    benefit: "แผนส่วนลดวันเกิด 15% และ Priority support",
  },
];

export default async function MembershipPreviewPage() {
  const session = await getCustomerSession();
  if (!session) {
    const loginReady = getLoginConfig() !== null;
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-10 sm:px-6 sm:py-16">
        <p className="vela-type text-xs uppercase tracking-[0.24em] text-cherry">my vela</p>
        <h1 className="mt-2 vela-display text-4xl italic">Profile & Membership</h1>
        <div className="vela-card mt-7 rounded-[22px] border border-line p-6 sm:p-8">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-blush text-cherry">
            <svg width="46" height="46" viewBox="0 0 28 28" fill="none" aria-hidden="true"><circle cx="14" cy="9" r="4.25" stroke="currentColor" strokeWidth="1.4"/><path d="M5.5 24c.7-5 3.6-7.5 8.5-7.5s7.8 2.5 8.5 7.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
          </div>
          <h2 className="mt-5 text-center text-2xl font-semibold">เข้าสู่ระบบด้วย LINE</h2>
          <p className="mt-2 text-center leading-7 text-muted">ดูดาว Tier รางวัล และการจองทั้งหมดของคุณในที่เดียว</p>
          {loginReady ? (
            <a href={customerLoginUrl("/my-vela")} className="mt-6 block rounded-full bg-[#06c755] px-6 py-3 text-center font-medium text-white">เข้าสู่ระบบด้วย LINE</a>
          ) : (
            <p className="mt-6 rounded-xl bg-blush p-4 text-center text-sm text-cherry">ระบบเข้าสู่ระบบกำลังเตรียมเปิดใช้งาน</p>
          )}
        </div>
      </main>
    );
  }

  const [name, member] = await Promise.all([getCustomerLineName(session.cid), getMemberSummary(session.cid)]);
  const currentStars = member.available_points;
  const pendingStars = member.pending_points;
  const nextReward = [20, 40, 80, 120, 160].find((stars) => currentStars < stars);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="vela-type text-xs uppercase tracking-[0.24em] text-cherry">my vela</p>
          <h1 className="vela-display text-3xl italic sm:text-4xl">My Vela Membership</h1>
        </div>
        <form action="/auth/line/logout" method="post"><button type="submit" className="text-sm text-cherry underline underline-offset-4">ออกจากระบบ</button></form>
      </div>

      <section className="relative overflow-hidden rounded-[28px] bg-cherry-deep px-5 py-7 text-paper shadow-xl sm:px-9 sm:py-9">
        <span aria-hidden className="absolute -right-12 -top-16 h-44 w-44 rounded-full bg-pink/20" />
        <span aria-hidden className="absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-chambray/20" />
        <div className="relative">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="vela-hand text-lg text-blush">Good morning, {name ?? "Vela member"} ♡</p>
              <p className="mt-1 vela-type text-xs uppercase tracking-[0.22em] text-paper/70">{member.tier.name}</p>
            </div>
            <span className="rounded-full border border-paper/40 px-3 py-1 text-xs">{member.tier.code}</span>
          </div>

          <div className="mt-10 flex items-end justify-between gap-4">
            <div>
              <p className="text-sm text-paper/70">ดาวที่ใช้ได้ตอนนี้</p>
              <p className="mt-1 text-5xl font-semibold tracking-tight sm:text-6xl">{currentStars}<span className="ml-2 text-3xl text-[#f2d88f]">★</span></p>
            </div>
            <p className="max-w-44 text-right text-xs leading-5 text-paper/70">{nextReward ? `อีก ${nextReward - currentStars} ดาว ถึงรางวัลถัดไป` : "ปลดล็อกรางวัลครบทุกระดับแล้ว"}</p>
          </div>
          <MembershipRewards currentStars={currentStars} />
        </div>
      </section>

      <section className="vela-card mt-5 rounded-[22px] border border-line px-5 py-5 sm:px-7">
        <div className="flex items-center justify-between gap-5">
          <div>
            <p className="vela-type text-xs uppercase tracking-[0.16em] text-muted">pending stars</p>
            <h2 className="mt-1 text-lg font-semibold">{pendingStars > 0 ? "ดาวจากการจองที่กำลังดำเนินการ" : "ยังไม่มีดาวที่กำลังรอรับ"}</h2>
            <p className="mt-1 text-sm text-muted">ดาวจะใช้ได้หลังร้านรับชุดคืนและตรวจเรียบร้อย</p>
          </div>
          <div className="shrink-0 rounded-2xl bg-blush px-4 py-3 text-center text-cherry-deep">
            <p className="text-2xl font-semibold">+{pendingStars}★</p>
            <p className="text-[11px]">กำลังได้รับ</p>
          </div>
        </div>
      </section>

      <section className="mt-12 rounded-[28px] bg-paper p-5 sm:p-8">
        <div className="max-w-2xl">
          <p className="vela-hand text-lg text-cherry">grow with vela</p>
          <h2 className="vela-display text-3xl italic">Membership tiers</h2>
          <p className="mt-2 text-sm leading-6 text-muted">ดาวเอาไว้แลกรางวัล ส่วนยอดเช่าสะสมเอาไว้เลื่อนระดับ — ใช้ดาวแล้ว Tier ไม่ลด</p>
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {tiers.map((tier) => {
            const isCurrent = tier.name === member.tier.code;
            return <article key={tier.name} className={`rounded-[20px] border p-5 ${isCurrent ? "border-cherry bg-blush/50" : "border-line bg-cream/70"}`}>
              <div className="flex items-center justify-between">
                <h3 className="vela-type text-lg font-bold tracking-[0.12em]">{tier.name}</h3>
                {isCurrent && <span className="rounded-full bg-cherry px-2.5 py-1 text-[10px] text-paper">คุณอยู่ตรงนี้</span>}
              </div>
              <p className="mt-4 text-sm font-semibold text-cherry">{tier.spend}</p>
              <p className="mt-2 text-sm">{tier.multiplier}</p>
              <p className="mt-1 text-sm leading-6 text-muted">{tier.benefit}</p>
            </article>;
          })}
        </div>
      </section>

      <section className="vela-lined mt-8 rounded-[22px] px-7 py-7 sm:px-10">
        <h2 className="vela-display text-2xl italic">กติกาฉบับร่าง</h2>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6">
          <li>อัตราการรับดาวและสิทธิ์แต่ละ Tier จะแสดงตามโปรแกรมที่ร้านเปิดใช้</li>
          <li>ดาวเข้าหลังคืนชุดครบและร้านตรวจรับเรียบร้อย เพื่อรองรับการยกเลิกหรือคืนเงิน</li>
          <li>ใช้ได้ 1 รางวัลต่อ 1 การจอง และไม่แลกเป็นเงินสด</li>
          <li>ดาวมีอายุ 12 เดือนนับจากวันที่ได้รับ ส่วน Tier คำนวณจากยอดเช่าสะสม</li>
        </ul>
      </section>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link href="/my-bookings" className="rounded-full bg-cherry px-6 py-3 text-center font-medium text-paper">ดูการจองของฉัน</Link>
        <Link href="/shop" className="rounded-full border border-cherry px-6 py-3 text-center font-medium text-cherry">กลับไปเลือกชุด</Link>
      </div>
    </main>
  );
}
