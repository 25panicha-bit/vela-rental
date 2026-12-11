import { Suspense } from "react";
import { connection } from "next/server";
import RefundPanel from "@/components/admin/RefundPanel";
import { requireAdmin } from "@/lib/auth/staff";
import type { MoneySummary, RefundHistoryRow } from "@/lib/bookings/refund-service";

// ตัวอย่างหน้าคืนเงินด้วย "ข้อมูลจำลอง" (ไม่อ่าน/ไม่เขียนฐานข้อมูล) — ใช้ตรวจหน้าตาก่อนมีรายการจริง
// เฉพาะแอดมิน · ปุ่มทุกปุ่มอยู่ในโหมด mockPreview จึงไม่เรียก Server Action

const BLANK: MoneySummary = {
  received: 0,
  depositCollected: 0,
  depositRefunded: 0,
  depositApplied: 0,
  depositBalance: 0,
  depositOnHold: false,
  depositHoldReason: null,
  otherRefunded: 0,
  refundableOther: 0,
  owedToCustomer: 0,
};
const ADMIN = "แอดมินตัวอย่าง";
const at = (iso: string) => `${iso}T10:30:00+07:00`;
const row = (r: Omit<RefundHistoryRow, "by">): RefundHistoryRow => ({ ...r, by: ADMIN });

type Scenario = {
  title: string;
  note: string;
  status: string;
  ready: boolean;
  summary: MoneySummary;
  history: RefundHistoryRow[];
};

const SCENARIOS: Scenario[] = [
  {
    title: "1 · ยกเลิกหลังชำระครบ คืนค่าเช่าไปบางส่วนแล้ว",
    note: "รับ ฿900 (ค่าเช่า 600 + มัดจำ 300) · คืนค่าเช่าไป 400 → ค่าเช่าคืนได้อีก 200 + มัดจำ 300 = ค้างคืน 500",
    status: "cancelled",
    ready: true,
    summary: { ...BLANK, received: 900, depositCollected: 300, depositBalance: 300, otherRefunded: 400, refundableOther: 200, owedToCustomer: 500 },
    history: [row({ id: "h1", kind: "rent_refund", amount: 400, reference: "KBANK-111", detail: "ส่วนแรก", at: at("2026-10-12") })],
  },
  {
    title: "2 · ยกเลิกหลังชำระบางส่วน (ยังไม่เคยเก็บมัดจำ)",
    note: "รับ ฿400 · มัดจำเก็บเมื่อชำระครบเท่านั้น → คืนทั้งหมดผ่านส่วน B",
    status: "cancelled",
    ready: true,
    summary: { ...BLANK, received: 400, refundableOther: 400, owedToCustomer: 400 },
    history: [],
  },
  {
    title: "3 · คืนชุดแล้ว หักค่าเสียหายจากมัดจำไปแล้ว",
    note: "มัดจำ 400 · หักค่าเสียหาย 150 → คืนมัดจำได้อีก 250",
    status: "completed",
    ready: true,
    summary: { ...BLANK, received: 1600, depositCollected: 400, depositApplied: 150, depositBalance: 250, owedToCustomer: 250 },
    history: [
      row({ id: "h2", kind: "deposit_applied", amount: 150, reference: null, detail: "ค่าเสียหาย · ขอบกระโปรงขาด", at: at("2026-10-12") }),
    ],
  },
  {
    title: "4 · พักการคืนมัดจำ",
    note: "คืน/หักมัดจำไม่ได้จนกว่าจะปลดการพัก (ปลดต้องระบุเหตุผล และไม่ถือว่าคืนเงินแล้ว)",
    status: "completed",
    ready: true,
    summary: {
      ...BLANK,
      received: 1600,
      depositCollected: 400,
      depositBalance: 400,
      depositOnHold: true,
      depositHoldReason: "รอประเมินรอยเปื้อนที่ชายกระโปรง",
      owedToCustomer: 400,
    },
    history: [],
  },
  {
    title: "5 · ชุดยังไม่คืน/ยังตรวจไม่ครบ",
    note: "ยังคืนหรือหักมัดจำไม่ได้ แต่พักการคืนได้",
    status: "active",
    ready: false,
    summary: { ...BLANK, received: 1600, depositCollected: 400, depositBalance: 400, owedToCustomer: 400 },
    history: [],
  },
  {
    title: "6 · ยกเลิกและคืนครบแล้ว",
    note: "คืนค่าเช่า 600 + คืนมัดจำ 300 → ค้างคืน 0 (ไม่มีฟอร์มให้บันทึกเพิ่ม)",
    status: "cancelled",
    ready: true,
    summary: {
      ...BLANK,
      received: 900,
      depositCollected: 300,
      depositRefunded: 300,
      otherRefunded: 600,
    },
    history: [
      row({ id: "h3", kind: "rent_refund", amount: 400, reference: "KBANK-111", detail: "", at: at("2026-10-12") }),
      row({ id: "h4", kind: "deposit_refund", amount: 300, reference: "SCB-222", detail: "", at: at("2026-10-12") }),
      row({ id: "h5", kind: "rent_refund", amount: 200, reference: "KBANK-444", detail: "", at: at("2026-10-13") }),
    ],
  },
];

export default function RefundPreviewPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-6">
      <Suspense fallback={<p className="text-sm opacity-70">กำลังโหลด…</p>}>
        <RefundPreview />
      </Suspense>
    </section>
  );
}

async function RefundPreview() {
  await connection();
  await requireAdmin();
  return (
    <>
      <div role="note" className="rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-semibold">ตัวอย่างด้วยข้อมูลจำลอง — ไม่ใช่ข้อมูลจริง</p>
        <p className="mt-1">
          หน้านี้ไม่อ่านและไม่เขียนฐานข้อมูล ปุ่มบันทึกทุกปุ่มไม่ส่งข้อมูลไปเซิร์ฟเวอร์ · การตรวจด้วยรายการจริงยังรออยู่
          (ยังไม่มีการจองจริงในระบบ)
        </p>
      </div>
      {SCENARIOS.map((s) => (
        <article key={s.title} className="mt-10">
          <h2 className="text-lg font-semibold">{s.title}</h2>
          <p className="mt-1 text-sm opacity-70">{s.note}</p>
          <RefundPanel
            mockPreview
            state="ready"
            bookingId="00000000-0000-0000-0000-000000000000"
            bookingStatus={s.status}
            summary={s.summary}
            readyForSettlement={s.ready}
            history={s.history}
          />
        </article>
      ))}
      <article className="mt-10">
        <h2 className="text-lg font-semibold">7 · ฐานข้อมูลยังไม่รองรับ (ปิดการบันทึก)</h2>
        <RefundPanel mockPreview state="migration_pending" bookingId="00000000-0000-0000-0000-000000000000" />
      </article>
    </>
  );
}
