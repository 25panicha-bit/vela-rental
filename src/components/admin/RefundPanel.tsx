"use client";

import { useState, useTransition } from "react";
import {
  applyDepositAction,
  holdDepositAction,
  recordRentRefundAction,
  refundDepositAction,
  releaseDepositHoldAction,
} from "@/app/admin/(staff)/bookings/actions";
import type { MoneySummary, RefundHistoryRow } from "@/lib/bookings/refund-service";
import { DEPOSIT_CHARGE_TYPES, parseBaht, type DepositChargeType } from "@/lib/bookings/validation";

// (n || 0) กัน "฿-0" เมื่อแสดงยอดติดลบที่เป็นศูนย์
const baht = (n: number) => `฿${(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
type Result = { ok: boolean; message: string };

const CHARGE_TEXT: Record<DepositChargeType, string> = {
  damage: "ค่าเสียหาย",
  lost: "ชุดหาย",
  late_fee: "ค่าปรับคืนช้า",
  other: "อื่น ๆ",
};
const HISTORY_TEXT: Record<RefundHistoryRow["kind"], string> = {
  rent_refund: "คืนค่าเช่า/ค่าส่ง",
  deposit_refund: "คืนมัดจำ",
  deposit_applied: "หักมัดจำ",
  deposit_forfeited: "ริบมัดจำ",
};

// mockPreview: หน้าตัวอย่างข้อมูลจำลอง — ปุ่มทุกปุ่มไม่เรียกเซิร์ฟเวอร์และไม่บันทึกอะไร
type Props = { mockPreview?: boolean } & (
  | { state: "migration_pending"; bookingId: string }
  | {
      state: "ready";
      bookingId: string;
      bookingStatus: string;
      summary: MoneySummary;
      readyForSettlement: boolean;
      history: RefundHistoryRow[];
    }
);

function Message({ r }: { r?: Result }) {
  if (!r) return null;
  return (
    <p role="status" className={`mt-2 text-sm ${r.ok ? "text-green-700" : "text-red-700"}`}>
      {r.message}
    </p>
  );
}

// ใช้ร่วมกันทุกฟอร์ม: กันกดซ้ำระหว่างรอ + แสดง "สำเร็จ" เฉพาะเมื่อเซิร์ฟเวอร์ตอบว่าบันทึกแล้ว
function useRunner(mockPreview: boolean) {
  const [results, setResults] = useState<Record<string, Result | undefined>>({});
  const [pending, startTransition] = useTransition();
  function run(key: string, fn: () => Promise<Result>, onOk?: () => void) {
    if (mockPreview) {
      setResults((r) => ({
        ...r,
        [key]: { ok: false, message: "ข้อมูลจำลอง — ไม่ได้ส่งไปเซิร์ฟเวอร์และไม่ได้บันทึกอะไร" },
      }));
      return;
    }
    startTransition(async () => {
      setResults((r) => ({ ...r, [key]: undefined }));
      try {
        const res = await fn();
        setResults((r) => ({ ...r, [key]: res }));
        if (res.ok) onOk?.();
      } catch {
        setResults((r) => ({
          ...r,
          [key]: {
            ok: false,
            message: "ไม่ได้รับคำตอบจากเซิร์ฟเวอร์ — ยังไม่ทราบว่าบันทึกหรือไม่ รีเฟรชหน้าเพื่อตรวจยอดล่าสุดก่อนทำซ้ำ",
          },
        }));
      }
    });
  }
  return { results, pending, run };
}

// ฟอร์มบันทึกการโอนคืน: ยอด + เลขอ้างอิง + ยืนยันว่าโอนจริงแล้ว
// รหัสกันซ้ำคงเดิมจนกว่าจะบันทึกสำเร็จ (กดซ้ำ/คำตอบหาย → ไม่บันทึกซ้ำ)
function TransferForm({
  title,
  max,
  submitLabel,
  pending,
  onSubmit,
  result,
}: {
  title: string;
  max: number;
  submitLabel: string;
  pending: boolean;
  onSubmit: (v: { amount: string; reference: string; note: string; transferred: boolean; idempotencyKey: string }, done: () => void) => void;
  result?: Result;
}) {
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [transferred, setTransferred] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const value = parseBaht(amount, { required: true });
  const tooMuch = value !== null && value > max;
  const ready = value !== null && value > 0 && !tooMuch && reference.trim() !== "" && transferred;

  return (
    <div className="mt-3 rounded border p-3">
      <h4 className="font-medium">{title}</h4>
      <p className="mt-1 text-xs opacity-70">กรอกยอดที่โอนคืนจริง (ไม่เกิน {baht(max)}) — ระบบไม่คำนวณค่ายกเลิกให้</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          ยอดที่โอนคืน (บาท)
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 w-full rounded border px-2 py-1"
          />
        </label>
        <label className="text-sm">
          เลขอ้างอิงการโอน
          <input value={reference} onChange={(e) => setReference(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" />
        </label>
      </div>
      <label className="mt-2 block text-sm">
        หมายเหตุ (ไม่บังคับ)
        <input value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" />
      </label>
      {tooMuch && <p className="mt-1 text-sm text-red-700">เกินยอดที่คืนได้ {baht(max)}</p>}
      <label className="mt-2 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={transferred} onChange={(e) => setTransferred(e.target.checked)} className="mt-1" />
        <span>ฉันโอนคืนให้ลูกค้าแล้วจริง (ระบบนี้แค่บันทึก ไม่ได้โอนเงินเอง)</span>
      </label>
      <button
        type="button"
        disabled={!ready || pending}
        onClick={() =>
          onSubmit({ amount, reference, note, transferred, idempotencyKey: key }, () => {
            setAmount("");
            setReference("");
            setNote("");
            setTransferred(false);
            setKey(crypto.randomUUID());
          })
        }
        className="mt-3 rounded bg-black px-3 py-1.5 text-sm text-white disabled:opacity-40"
      >
        {pending ? "กำลังบันทึก…" : `${submitLabel}${value && !tooMuch ? ` ${baht(value)}` : ""}`}
      </button>
      <Message r={result} />
    </div>
  );
}

function ReasonForm({
  label,
  button,
  pending,
  onSubmit,
  result,
}: {
  label: string;
  button: string;
  pending: boolean;
  onSubmit: (reason: string, done: () => void) => void;
  result?: Result;
}) {
  const [reason, setReason] = useState("");
  return (
    <div className="mt-3 rounded border p-3">
      <label className="block text-sm">
        {label}
        <input value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" />
      </label>
      <button
        type="button"
        disabled={!reason.trim() || pending}
        onClick={() => onSubmit(reason, () => setReason(""))}
        className="mt-2 rounded border px-3 py-1.5 text-sm disabled:opacity-40"
      >
        {pending ? "กำลังบันทึก…" : button}
      </button>
      <Message r={result} />
    </div>
  );
}

function DeductForm({
  max,
  pending,
  onSubmit,
  result,
}: {
  max: number;
  pending: boolean;
  onSubmit: (v: { amount: string; chargeType: DepositChargeType; reason: string; idempotencyKey: string }, done: () => void) => void;
  result?: Result;
}) {
  const [amount, setAmount] = useState("");
  const [chargeType, setChargeType] = useState<DepositChargeType>("damage");
  const [reason, setReason] = useState("");
  const [key, setKey] = useState(() => crypto.randomUUID());
  const value = parseBaht(amount, { required: true });
  const tooMuch = value !== null && value > max;
  const ready = value !== null && value > 0 && !tooMuch && reason.trim() !== "";
  return (
    <div className="mt-3 rounded border p-3">
      <h4 className="font-medium">หักมัดจำ</h4>
      <p className="mt-1 text-xs opacity-70">บันทึกในสมุดมัดจำเท่านั้น ไม่มีการโอนเงิน (ไม่เกิน {baht(max)})</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          ยอดที่หัก (บาท)
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 w-full rounded border px-2 py-1"
          />
        </label>
        <label className="text-sm">
          ประเภท
          <select
            value={chargeType}
            onChange={(e) => setChargeType(e.target.value as DepositChargeType)}
            className="mt-1 w-full rounded border px-2 py-1"
          >
            {DEPOSIT_CHARGE_TYPES.map((t) => (
              <option key={t} value={t}>
                {CHARGE_TEXT[t]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-2 block text-sm">
        เหตุผล (ลูกค้าจะเห็นยอดนี้ จึงต้องระบุให้ชัด)
        <input value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded border px-2 py-1" />
      </label>
      {tooMuch && <p className="mt-1 text-sm text-red-700">เกินมัดจำคงเหลือ {baht(max)}</p>}
      <button
        type="button"
        disabled={!ready || pending}
        onClick={() =>
          onSubmit({ amount, chargeType, reason, idempotencyKey: key }, () => {
            setAmount("");
            setReason("");
            setKey(crypto.randomUUID());
          })
        }
        className="mt-3 rounded border px-3 py-1.5 text-sm disabled:opacity-40"
      >
        {pending ? "กำลังบันทึก…" : `บันทึกหักมัดจำ${value && !tooMuch ? ` ${baht(value)}` : ""}`}
      </button>
      <Message r={result} />
    </div>
  );
}

// แผงคืนเงิน (เฉพาะแอดมิน): ส่วน A มัดจำ, ส่วน B ค่าเช่า/ค่าส่งของใบจองที่ยกเลิก
export default function RefundPanel(props: Props) {
  const { results, pending, run } = useRunner(props.mockPreview === true);

  if (props.state === "migration_pending") {
    return (
      <section className="mt-8 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
        <h3 className="font-semibold">คืนเงิน / มัดจำ — รออนุมัติปรับฐานข้อมูล</h3>
        <p className="mt-1">
          ยังปิดการบันทึกคืนเงินไว้ เพราะฐานข้อมูลจริงยังไม่มีระบบกันบันทึกซ้ำ ยอดค้างคืนด้านบนยังเป็นยอดจริง ไม่มีอะไรถูกบันทึกว่าคืนแล้ว
        </p>
      </section>
    );
  }

  const { bookingId, bookingStatus, summary: s, readyForSettlement, history } = props;
  const cancelled = bookingStatus === "cancelled";
  const depositRows: [string, number][] = [
    ["มัดจำที่เก็บไว้", s.depositCollected],
    ["หักเป็นค่าเสียหาย/ริบ", -s.depositApplied],
    ["คืนมัดจำแล้ว", -s.depositRefunded],
  ];

  return (
    <section className="mt-8 rounded-lg border p-4">
      <h3 className="text-lg font-semibold">คืนเงิน / มัดจำ</h3>
      <p className="mt-1 text-xs opacity-70">
        บันทึกการโอนคืนที่แอดมินโอนเองแล้วเท่านั้น · รายการรับเงินเดิมไม่ถูกแก้ไข · ทุกรายการเก็บเลขอ้างอิง เวลา ยอด และแอดมินผู้บันทึก
      </p>

      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
        <dt>รับเงินจากลูกค้าแล้ว</dt>
        <dd className="text-right">{baht(s.received)}</dd>
        {depositRows.map(([label, v]) => (
          <div key={label} className="contents">
            <dt className="pl-3 opacity-80">{label}</dt>
            <dd className="text-right opacity-80">{baht(v)}</dd>
          </div>
        ))}
        <dt className="pl-3 font-medium">มัดจำคงเหลือ (ส่วน A)</dt>
        <dd className="text-right font-medium">{baht(s.depositBalance)}</dd>
        {cancelled && (
          <>
            <dt className="pl-3 opacity-80">ค่าเช่า/ค่าส่งที่รับ (รับทั้งหมด − มัดจำที่เก็บ)</dt>
            <dd className="text-right opacity-80">{baht(s.received - s.depositCollected)}</dd>
            <dt className="pl-3 opacity-80">คืนค่าเช่า/ค่าส่งแล้ว</dt>
            <dd className="text-right opacity-80">{baht(-s.otherRefunded)}</dd>
            <dt className="pl-3 font-medium">ค่าเช่า/ค่าส่งคืนได้อีก (ส่วน B)</dt>
            <dd className="text-right font-medium">{baht(s.refundableOther)}</dd>
          </>
        )}
        <dt className="border-t pt-1 font-semibold">ยอดค้างคืนลูกค้า</dt>
        <dd className="border-t pt-1 text-right font-semibold">{baht(s.owedToCustomer)}</dd>
      </dl>
      {cancelled && s.received > 0 && s.depositCollected === 0 && (
        <p className="mt-2 text-xs opacity-70">
          ยังไม่เคยเก็บมัดจำ (มัดจำเก็บเมื่อชำระครบเท่านั้น) — เงินที่รับมาทั้งหมดคืนผ่านส่วน B
        </p>
      )}

      {cancelled && s.refundableOther > 0 && (
        <TransferForm
          title="ส่วน B · บันทึกคืนค่าเช่า/ค่าส่ง (ใบจองยกเลิก)"
          max={s.refundableOther}
          submitLabel="บันทึกว่าโอนคืนแล้ว"
          pending={pending}
          result={results.rent}
          onSubmit={(v, done) => run("rent", () => recordRentRefundAction(bookingId, v), done)}
        />
      )}

      {s.depositBalance > 0 && (
        <div className="mt-4">
          <h4 className="font-medium">ส่วน A · มัดจำคงเหลือ {baht(s.depositBalance)}</h4>
          {s.depositOnHold ? (
            <>
              <p className="mt-1 rounded border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                พักการคืนมัดจำอยู่: {s.depositHoldReason} — คืนหรือหักมัดจำไม่ได้จนกว่าจะปลดการพัก
              </p>
              <ReasonForm
                label="เหตุผลที่ปลดการพัก"
                button="ปลดการพัก"
                pending={pending}
                result={results.release}
                onSubmit={(reason, done) => run("release", () => releaseDepositHoldAction(bookingId, reason), done)}
              />
            </>
          ) : (
            <>
              {readyForSettlement ? (
                <>
                  <TransferForm
                    title="บันทึกคืนมัดจำ"
                    max={s.depositBalance}
                    submitLabel="บันทึกว่าคืนมัดจำแล้ว"
                    pending={pending}
                    result={results.deposit}
                    onSubmit={(v, done) => run("deposit", () => refundDepositAction(bookingId, v), done)}
                  />
                  <DeductForm
                    max={s.depositBalance}
                    pending={pending}
                    result={results.deduct}
                    onSubmit={(v, done) => run("deduct", () => applyDepositAction(bookingId, v), done)}
                  />
                </>
              ) : (
                <p className="mt-1 text-sm opacity-80">คืน/หักมัดจำได้เมื่อรับชุดคืนและตรวจสภาพครบทุกตัวแล้ว</p>
              )}
              <ReasonForm
                label="พักการคืนมัดจำ (เช่น รอประเมินความเสียหาย) — เหตุผล"
                button="พักการคืนมัดจำ"
                pending={pending}
                result={results.hold}
                onSubmit={(reason, done) => run("hold", () => holdDepositAction(bookingId, reason), done)}
              />
            </>
          )}
        </div>
      )}

      {history.length > 0 && (
        <>
          <h4 className="mt-4 font-medium">ประวัติคืน/หักเงิน</h4>
          <ul className="mt-1 divide-y border-y text-sm">
            {history.map((h) => (
              <li key={h.id} className="flex justify-between gap-3 py-2">
                <span>
                  {HISTORY_TEXT[h.kind]}
                  {h.reference && <> · อ้างอิง {h.reference}</>}
                  {h.detail && <span className="block text-xs opacity-70">{h.detail}</span>}
                  <span className="block text-xs opacity-60">
                    {h.at ? new Date(h.at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }) : "—"} · โดย {h.by}
                  </span>
                </span>
                <span>{baht(h.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
