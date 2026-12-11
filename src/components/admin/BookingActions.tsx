"use client";

import { useRef, useState, useTransition } from "react";
import { cancelBookingAction, extendDeadlineAction, recordPaymentAction } from "@/app/admin/(staff)/bookings/actions";
import { checkPaymentAmount, parseBaht } from "@/lib/bookings/validation";
import { PAYMENT_SLIP_MAX_BYTES, PAYMENT_SLIP_MAX_SIDE, PAYMENT_SLIP_TYPES } from "@/lib/bookings/payment-slip-limits";

const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

type Money = {
  rentalFee: number;
  discount: number;
  deliveryFee: number;
  rewardCoverage: number;
  deposit: number;
  lateFee: number;
  damageFee: number;
  totalDue: number;
  paid: number;
};

type Props = {
  isAdmin: boolean;
  bookingId: string;
  status: string;
  paymentDeadline: string | null;
  money: Money;
};

function Result({ r }: { r?: { ok: boolean; message: string } }) {
  if (!r) return null;
  return (
    <p role="status" className={`mt-2 text-sm ${r.ok ? "text-green-700" : "text-red-700"}`}>
      {r.message}
    </p>
  );
}

async function prepareSlipUpload(file: File) {
  if (!PAYMENT_SLIP_TYPES.includes(file.type)) throw new Error("กรุณาเลือกรูป JPG, PNG หรือ WebP");
  if (file.size <= PAYMENT_SLIP_MAX_BYTES) return file;
  if (file.size > 16 * 1024 * 1024) throw new Error("รูปใหญ่เกิน 16 MB กรุณาครอปเฉพาะสลิปแล้วลองใหม่ค่ะ");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, PAYMENT_SLIP_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("ย่อรูปไม่สำเร็จ");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!jpeg || jpeg.size > PAYMENT_SLIP_MAX_BYTES) throw new Error("รูปยังใหญ่เกินไป");
    return new File([jpeg], "slip.jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}

// ปุ่มจัดการการจอง: บันทึกรับชำระ / ขยายเวลาชำระ / ยกเลิก (เซิร์ฟเวอร์ตรวจสิทธิ์และสถานะซ้ำทุกครั้ง)
export default function BookingActions({ isAdmin, bookingId, status, paymentDeadline, money }: Props) {
  const outstanding = Math.round((money.totalDue - money.paid) * 100) / 100;
  const [amount, setAmount] = useState(outstanding > 0 ? String(outstanding) : "");
  const [verified, setVerified] = useState(false);
  const [slip, setSlip] = useState<File | null>(null);
  const slipInput = useRef<HTMLInputElement>(null);
  const [reason, setReason] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [results, setResults] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [pending, startTransition] = useTransition();
  const check = checkPaymentAmount(parseBaht(amount, { required: true }), outstanding);
  const canPay = status === "pending_payment";
  const canCancel = status === "pending_payment" || status === "confirmed";

  function run(key: string, fn: () => Promise<{ ok: boolean; message: string }>) {
    startTransition(async () => {
      try {
        setResults((r) => ({ ...r, [key]: undefined as never }));
        const res = await fn();
        setResults((r) => ({ ...r, [key]: res }));
      } catch {
        setResults((r) => ({
          ...r,
          [key]: { ok: false, message: "ไม่ได้รับคำตอบจากเซิร์ฟเวอร์ — รีเฟรชหน้าเพื่อตรวจสถานะล่าสุดก่อนทำซ้ำ" },
        }));
      }
    });
  }

  function submitPayment() {
    run("pay", async () => {
      let attachment: FormData | undefined;
      if (slip) {
        try {
          attachment = new FormData();
          attachment.append("slip", await prepareSlipUpload(slip), "slip");
        } catch {
          return { ok: false, message: "เตรียมรูปสลิปไม่สำเร็จ กรุณาเลือกรูป JPG, PNG หรือ WebP ที่เล็กลงค่ะ" };
        }
      }
      const result = await recordPaymentAction(bookingId, amount, verified, attachment, Math.round(money.paid * 100) / 100);
      if (result.ok) {
        setVerified(false);
        clearSlip();
      }
      return result;
    });
  }

  function clearSlip() {
    if (slipInput.current) slipInput.current.value = "";
    setSlip(null);
  }

  if (!canPay && !canCancel) return null;

  // ปุ่มเงิน/ยกเลิกเป็นของแอดมิน (เซิร์ฟเวอร์ตรวจซ้ำอยู่แล้ว ตรงนี้แค่ไม่ให้พนักงานงงกับปุ่มที่กดไม่ได้)
  if (!isAdmin) {
    return (
      <p className="mt-8 rounded-lg border px-4 py-3 text-sm opacity-80">
        บันทึกรับชำระ ขยายเวลาชำระ และยกเลิกการจอง ทำได้เฉพาะแอดมิน
      </p>
    );
  }

  return (
    <div className="mt-8 flex flex-col gap-4">
      {canPay && (
        <section className="rounded-lg border p-4">
          <h2 className="text-lg font-semibold">บันทึกรับชำระ</h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
            <dt>ค่าเช่า</dt>
            <dd className="text-right">{baht(money.rentalFee)}</dd>
            {money.discount > 0 && (
              <>
                <dt>ส่วนลดค่าเช่า</dt>
                <dd className="text-right">−{baht(money.discount)}</dd>
              </>
            )}
            <dt>ค่าส่ง</dt>
            <dd className="text-right">{baht(money.deliveryFee)}</dd>
            {money.rewardCoverage > 0 && (
              <>
                <dt>รางวัลจ่ายค่าส่ง</dt>
                <dd className="text-right">−{baht(money.rewardCoverage)}</dd>
              </>
            )}
            <dt>มัดจำ (คืนได้)</dt>
            <dd className="text-right">{baht(money.deposit)}</dd>
            <dt className="border-t pt-1 font-semibold">รวมที่ต้องชำระ</dt>
            <dd className="border-t pt-1 text-right font-semibold">{baht(money.totalDue)}</dd>
            <dt>รับแล้ว</dt>
            <dd className="text-right">{baht(money.paid)}</dd>
            <dt className="font-semibold">ค้างชำระ</dt>
            <dd className="text-right text-lg font-semibold">{baht(outstanding)}</dd>
          </dl>

          <label className="mt-3 flex flex-col gap-1 text-sm">
            ยอดที่ได้รับจริง (บาท)
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              className="rounded border px-3 py-2 text-base"
            />
          </label>
          {check.kind === "partial" && (
            <p className="mt-1 text-sm text-amber-700">
              ขาดอีก {baht(check.shortBy)} — ระบบจะบันทึกเป็น “ชำระบางส่วน” และเริ่มเวลาชำระส่วนที่เหลือใหม่ตามกฎเดิม
            </p>
          )}
          {check.kind === "over" && (
            <p className="mt-1 text-sm text-red-700">
              เกินยอดค้าง {baht(check.overBy)} — ระบบยังไม่มีกฎจัดการเงินเกิน จึงบันทึกไม่ได้ กรุณาตรวจยอดกับลูกค้าก่อน
            </p>
          )}
          {check.kind === "invalid" && amount !== "" && <p className="mt-1 text-sm text-red-700">{check.message}</p>}
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-col gap-1 text-sm">
              แนบรูปสลิป (ไม่บังคับ)
              <input ref={slipInput} type="file" accept={PAYMENT_SLIP_TYPES.join(",")} disabled={pending} className="max-w-full text-sm"
                onChange={(event) => setSlip(event.currentTarget.files?.[0] ?? null)} />
              <span className="text-xs opacity-70">JPG, PNG หรือ WebP · เก็บให้แอดมินเปิดดูเท่านั้น</span>
            </label>
            {slip && (
              <button type="button" className="text-sm underline" disabled={pending} onClick={clearSlip}>เอาสลิปออก</button>
            )}
          </div>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} className="mt-1" />
            ฉันตรวจแล้วว่าเงินจำนวนนี้เข้าบัญชีร้านจริง (ดูจากบัญชีธนาคาร ไม่ใช่ดูจากสลิปอย่างเดียว)
          </label>
          <button
            type="button"
            disabled={pending || !verified || (check.kind !== "exact" && check.kind !== "partial")}
            onClick={submitPayment}
            className="mt-3 rounded-full bg-black px-5 py-2 text-sm text-white disabled:opacity-30"
          >
            {pending ? "กำลังบันทึก…" : "ยืนยันรับชำระ"}
          </button>
          <Result r={results.pay} />
        </section>
      )}

      {canPay && paymentDeadline && (
        <section className="rounded-lg border p-4">
          <h2 className="text-lg font-semibold">ขยายเวลาชำระ</h2>
          <p className="mt-1 text-sm opacity-70">
            ครบกำหนดเดิม {new Date(paymentDeadline).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })} · ชุดยังถูกกันไว้ถึงเวลาใหม่
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[1, 3, 24].map((h) => (
              <button
                key={h}
                type="button"
                disabled={pending}
                onClick={() =>
                  run("extend", () => extendDeadlineAction(bookingId, new Date(Date.now() + h * 3_600_000).toISOString()))
                }
                className="rounded-full border px-4 py-1.5 text-sm disabled:opacity-30"
              >
                อีก {h} ชม. นับจากตอนนี้
              </button>
            ))}
          </div>
          <Result r={results.extend} />
        </section>
      )}

      {canCancel && (
        <section className="rounded-lg border border-red-200 p-4">
          <h2 className="text-lg font-semibold">ยกเลิกการจอง</h2>
          <p className="mt-1 text-sm opacity-70">ยกเลิกแล้วชุดจะว่างทันที ประวัติการจองยังเก็บไว้</p>
          {money.paid > 0 && (
            <p className="mt-1 text-sm text-red-700">มีเงินที่รับแล้ว {baht(money.paid)} ต้องคืนลูกค้า (ระบบจะบันทึกในไทม์ไลน์)</p>
          )}
          <label className="mt-2 flex flex-col gap-1 text-sm">
            เหตุผล *
            <input value={reason} onChange={(e) => setReason(e.target.value)} className="rounded border px-3 py-2 text-base" />
          </label>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={confirmCancel} onChange={(e) => setConfirmCancel(e.target.checked)} />
            ยืนยันยกเลิกการจองนี้
          </label>
          <button
            type="button"
            disabled={pending || !confirmCancel || !reason.trim()}
            onClick={() => run("cancel", () => cancelBookingAction(bookingId, reason))}
            className="mt-3 rounded-full border border-red-600 px-5 py-2 text-sm text-red-700 disabled:opacity-30"
          >
            ยกเลิกการจอง
          </button>
          <Result r={results.cancel} />
        </section>
      )}
    </div>
  );
}
