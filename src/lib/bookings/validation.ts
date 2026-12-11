// ตรวจข้อมูลการจองโดยแอดมิน (ฟังก์ชันล้วน ทดสอบได้ไม่ต้องใช้ฐานข้อมูล)
// เซิร์ฟเวอร์เรียกซ้ำทุกครั้ง — ไม่เชื่อค่าจากหน้าจอ
import { isIsoDate, type IsoDate } from "../calendar/dates.ts";
import { isDeliveryMethod, type DeliveryMethod } from "../availability/rules.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

// เงินบาท: "1,200" / "1200.50" / "" (= 0 เมื่อไม่บังคับ) ห้ามติดลบ ทศนิยมไม่เกิน 2 ตำแหน่ง
export function parseBaht(raw: unknown, { required = false } = {}): number | null {
  const s = String(raw ?? "").replace(/,/g, "").trim();
  if (s === "") return required ? null : 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}

export type BookingDraft = {
  customerId: string;
  delivery: DeliveryMethod;
  start: IsoDate;
  end: IsoDate;
  productIds: string[];
  deliveryFee: number;
  discount: number;
  // เมสเซนเจอร์เท่านั้น: เพิ่มวันขนส่ง 0/1 วัน (ไม่คิดค่าเช่า แต่กันชุดเพิ่ม)
  messengerOutboundDays: 0 | 1;
  messengerReturnDays: 0 | 1;
  notes: string;
};

export type DraftInput = {
  customerId?: unknown;
  delivery?: unknown;
  start?: unknown;
  end?: unknown;
  productIds?: unknown;
  deliveryFee?: unknown;
  discount?: unknown;
  messengerOutboundDays?: unknown;
  messengerReturnDays?: unknown;
  notes?: unknown;
};

export function parseBookingDraft(input: DraftInput): { ok: true; draft: BookingDraft } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!isUuid(input.customerId)) errors.push("กรุณาเลือกลูกค้า");
  if (!isDeliveryMethod(input.delivery)) errors.push("กรุณาเลือกวิธีรับชุด");
  if (!isIsoDate(input.start) || !isIsoDate(input.end)) errors.push("กรุณาเลือกวันรับและวันคืน");
  else if (input.end < input.start) errors.push("วันคืนต้องไม่ก่อนวันรับ");

  const ids = Array.isArray(input.productIds) ? input.productIds : [];
  if (ids.length === 0) errors.push("กรุณาเลือกชุดอย่างน้อย 1 ชุด");
  if (ids.length > 10) errors.push("เลือกได้ไม่เกิน 10 ชุดต่อใบจอง");
  if (!ids.every(isUuid)) errors.push("รายการชุดไม่ถูกต้อง");
  if (new Set(ids).size !== ids.length) errors.push("เลือกชุดซ้ำในใบจองเดียวกัน");

  const deliveryFee = parseBaht(input.deliveryFee);
  const discount = parseBaht(input.discount);
  if (deliveryFee === null) errors.push("ค่าส่งต้องเป็นตัวเลข 0 ขึ้นไป");
  if (discount === null) errors.push("ส่วนลดต้องเป็นตัวเลข 0 ขึ้นไป");

  const out = Number(input.messengerOutboundDays ?? 0);
  const ret = Number(input.messengerReturnDays ?? 0);
  if (![0, 1].includes(out) || ![0, 1].includes(ret)) errors.push("วันขนส่งเมสเซนเจอร์เลือกได้ 0 หรือ 1 วัน");
  if (input.delivery !== "messenger" && (out !== 0 || ret !== 0)) errors.push("ปรับวันขนส่งได้เฉพาะเมสเซนเจอร์");

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    draft: {
      customerId: input.customerId as string,
      delivery: input.delivery as DeliveryMethod,
      start: input.start as IsoDate,
      end: input.end as IsoDate,
      productIds: ids as string[],
      deliveryFee: deliveryFee!,
      discount: discount!,
      messengerOutboundDays: out as 0 | 1,
      messengerReturnDays: ret as 0 | 1,
      notes: String(input.notes ?? "").trim().slice(0, 1000),
    },
  };
}

// ยอดรับชำระเทียบกับยอดคงค้าง
//   ครบพอดี → ยืนยันการจอง
//   ขาด → กฎเดิม: บันทึกเป็นชำระบางส่วน และเริ่มเวลาชำระส่วนที่เหลือใหม่ (approve_payment)
//   เกิน → ระบบยังไม่มีกฎจัดการเงินเกิน: ไม่บันทึก แจ้งให้ตรวจก่อน
export type PaymentCheck =
  | { kind: "exact" }
  | { kind: "partial"; shortBy: number }
  | { kind: "over"; overBy: number }
  | { kind: "invalid"; message: string };

export function checkPaymentAmount(amount: number | null, outstanding: number): PaymentCheck {
  if (amount === null || amount <= 0) return { kind: "invalid", message: "กรอกยอดเงินที่ได้รับ (มากกว่า 0)" };
  if (outstanding <= 0) return { kind: "invalid", message: "การจองนี้ไม่มียอดค้างชำระ" };
  const diff = Math.round((amount - outstanding) * 100) / 100;
  if (diff === 0) return { kind: "exact" };
  return diff < 0 ? { kind: "partial", shortBy: -diff } : { kind: "over", overBy: diff };
}

// ---------------------------------------------------------------------
// Refunds: ระบบบันทึกการโอนคืนที่แอดมินโอนเองแล้วเท่านั้น (ไม่โอนเงินเอง)
// ---------------------------------------------------------------------
export type RefundInput = { amount: number; reference: string; idempotencyKey: string; note: string };

// ยอด ≤ ยอดที่คืนได้ ตรวจซ้ำในฐานข้อมูลอีกชั้นเสมอ (ที่นี่แค่ปฏิเสธข้อมูลผิดรูปแบบก่อนเรียก)
export function parseRefundInput(input: {
  amount?: unknown;
  reference?: unknown;
  idempotencyKey?: unknown;
  note?: unknown;
  transferred?: unknown;
}): { ok: true; value: RefundInput } | { ok: false; message: string } {
  if (input.transferred !== true) {
    return { ok: false, message: "ต้องยืนยันว่าโอนคืนให้ลูกค้าแล้วจริงก่อนบันทึก (ระบบไม่ได้โอนเงินเอง)" };
  }
  const amount = parseBaht(input.amount, { required: true });
  if (amount === null || amount <= 0) return { ok: false, message: "กรุณากรอกยอดคืนเป็นตัวเลขมากกว่า 0" };
  const reference = String(input.reference ?? "").trim();
  if (!reference) return { ok: false, message: "กรุณากรอกเลขอ้างอิงการโอน" };
  if (reference.length > 100) return { ok: false, message: "เลขอ้างอิงยาวเกินไป" };
  if (!isUuid(input.idempotencyKey)) return { ok: false, message: "รหัสกันบันทึกซ้ำไม่ถูกต้อง กรุณารีเฟรชหน้า" };
  return {
    ok: true,
    value: { amount, reference, idempotencyKey: input.idempotencyKey, note: String(input.note ?? "").trim().slice(0, 500) },
  };
}

export const DEPOSIT_CHARGE_TYPES = ["damage", "lost", "late_fee", "other"] as const;
export type DepositChargeType = (typeof DEPOSIT_CHARGE_TYPES)[number];

export function parseDepositCharge(input: {
  amount?: unknown;
  chargeType?: unknown;
  reason?: unknown;
  idempotencyKey?: unknown;
}):
  | { ok: true; value: { amount: number; chargeType: DepositChargeType; reason: string; idempotencyKey: string } }
  | { ok: false; message: string } {
  const amount = parseBaht(input.amount, { required: true });
  if (amount === null || amount <= 0) return { ok: false, message: "กรุณากรอกยอดหักเป็นตัวเลขมากกว่า 0" };
  if (!DEPOSIT_CHARGE_TYPES.includes(input.chargeType as DepositChargeType)) {
    return { ok: false, message: "กรุณาเลือกประเภทการหัก" };
  }
  const reason = String(input.reason ?? "").trim().slice(0, 500);
  if (!reason) return { ok: false, message: "กรุณาระบุเหตุผลการหักมัดจำ" };
  if (!isUuid(input.idempotencyKey)) return { ok: false, message: "รหัสกันบันทึกซ้ำไม่ถูกต้อง กรุณารีเฟรชหน้า" };
  return {
    ok: true,
    value: { amount, chargeType: input.chargeType as DepositChargeType, reason, idempotencyKey: input.idempotencyKey },
  };
}
