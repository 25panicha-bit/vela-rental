// ข้อความแจ้งลูกค้าทาง LINE จาก notification queue
// ใช้แม่แบบในตาราง notification_templates ถ้าร้านกรอกไว้ ({ชื่อคีย์} = ค่าจาก payload) ไม่งั้นใช้ข้อความมาตรฐานด้านล่าง
// ห้ามใส่ข้อมูลบัตรประชาชน/เหตุผลภายในของร้านในข้อความ

import { LINE_TEXT_MAX } from "./client-limits";
import { buildLiffUrl, isLiffId } from "./liff";
import { bookingSummaryPath } from "../bookings/booking-urls";
import { formatLineMessage } from "./message-format";

export const DELIVERY_QUOTE_NOTIFICATION = "delivery_quote_ready";

type Payload = Record<string, unknown>;

const baht = (v: unknown) => {
  if ((typeof v !== "number" && typeof v !== "string") || v === "") return "";
  const n = Number(v);
  return Number.isFinite(n) ? `${n.toLocaleString("th-TH", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })} บาท` : "";
};

const bangkokTime = (v: unknown) => {
  if (typeof v !== "string" || Number.isNaN(Date.parse(v))) return "";
  return new Date(v).toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const bangkokDate = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
    ? new Date(`${v}T00:00:00Z`).toLocaleDateString("th-TH", { timeZone: "UTC", day: "numeric", month: "short" })
    : "";

type Lines = readonly (string | null | undefined)[];

function notice(title: string, details: Lines = [], next: Lines = []): string {
  return formatLineMessage(["VELA RENTAL 🤍", title], details, next);
}

function customerLink(path: string) {
  const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID?.trim();
  return liffId && isLiffId(liffId) ? buildLiffUrl(liffId, path) : new URL(path, "https://vela-rental-dev.vercel.app").href;
}

const ref = (p: Payload) => p.booking_number ? `เลขจอง ${p.booking_number}` : undefined;
const line = (label: string, value: string) => value ? `${label} ${value}` : undefined;
const myBookings = () => ["ดูการจองของฉัน", customerLink("/my-bookings")];

function deliveryQuoteMessage(p: Payload) {
  const { delivery_fee, product_code, product_name, delivery_method, rental_start, rental_end } = p;
  if (typeof delivery_fee !== "number" || !Number.isFinite(delivery_fee) || delivery_fee < 0 ||
    typeof product_code !== "string" || !product_code || typeof rental_start !== "string" ||
    typeof rental_end !== "string" || (delivery_method !== "messenger" && delivery_method !== "parcel")) return "";
  const path = bookingSummaryPath(product_code, rental_start, rental_end, delivery_method);
  const label = delivery_method === "messenger" ? "เมสเซนเจอร์" : "ส่งพัสดุ";
  const item = typeof product_name === "string" && product_name.trim() ? product_name.trim() : product_code;
  return formatLineMessage(
    ["VELA RENTAL 🤍", "แจ้งค่าส่งสำหรับชุดที่คุณเลือกค่ะ"],
    [`ชุด ${item}`, line("วันรับ", bangkokDate(rental_start)), line("วันคืน", bangkokDate(rental_end)), `วิธีส่ง ${label}`],
    delivery_fee === 0 ? "ค่าส่งฟรี" : `ค่าส่ง ${baht(delivery_fee)}`,
    ["ดูยอดรวมและจองต่อได้เลยค่ะ", customerLink(path)],
  );
}

// ข้อความมาตรฐาน (ภาษาไทย น้ำเสียงแบรนด์ Vela) — คืน null = ประเภทนี้ยังไม่มีข้อความ (ไม่ส่ง)
const DEFAULTS: Record<string, (p: Payload) => string> = {
  [DELIVERY_QUOTE_NOTIFICATION]: deliveryQuoteMessage,
  booking_created: (p) =>
    notice("ได้รับรายการจองแล้วค่ะ", [ref(p), line("ยอดที่ต้องชำระ", baht(p.total_due)),
      line("ชำระภายใน", bangkokTime(p.payment_deadline))], myBookings()),
  payment_slip_received: (p) =>
    notice("ได้รับสลิปแล้วค่ะ", [ref(p)], ["แอดมินกำลังตรวจยอด และจะแจ้งผลทางแชทนี้นะคะ"]),
  payment_confirmed: (p) =>
    notice("ยืนยันการชำระเงินแล้วค่ะ", [ref(p)], myBookings()),
  payment_rejected: (p) =>
    notice("สลิปยังตรวจสอบไม่ผ่านค่ะ", [ref(p), line("เหตุผล", typeof p.reason === "string" ? p.reason.trim().slice(0, 200) : "")],
      [line("ส่งสลิปใหม่ได้ภายใน", bangkokTime(p.payment_deadline)) ?? "ทักแอดมินทางแชทนี้ได้เลยค่ะ"]),
  booking_cancelled: (p) =>
    notice("ยกเลิกรายการจองแล้วค่ะ", [ref(p), p.reason === "payment_timeout" ? "รายการนี้เลยเวลาชำระเงินแล้วค่ะ" : undefined],
      ["สอบถามเพิ่มเติมได้ทางแชทนี้นะคะ"]),
  deposit_required: (p) =>
    notice("แจ้งเงินมัดจำค่ะ", [ref(p), line("ยอดมัดจำ", baht(p.deposit_amount ?? p.amount)),
      line("ชำระภายใน", bangkokTime(p.payment_deadline))], ["ร้านคืนมัดจำหลังได้รับชุดคืนและตรวจสภาพเรียบร้อยค่ะ"]),
  ready_for_pickup: (p) => notice("ชุดของคุณพร้อมแล้วค่ะ", [ref(p)], myBookings()),
  rental_started: (p) => notice("เริ่มช่วงเช่าแล้วค่ะ", [ref(p)], ["ขอให้สนุกกับชุดจาก Vela นะคะ"]),
  overdue: (p) =>
    notice("เลยกำหนดคืนชุดแล้วค่ะ", [ref(p), line("กำหนดคืน", bangkokDate(p.rental_end))],
      ["ทักแอดมินทางแชทนี้เพื่อนัดคืนชุดนะคะ"]),
  returned: (p) => notice("ได้รับชุดคืนแล้วค่ะ", [ref(p)], ["ขอบคุณที่เช่ากับ Vela นะคะ"]),
  deposit_returned: (p) => notice("โอนคืนมัดจำแล้วค่ะ", [ref(p), line("ยอดที่คืน", baht(p.amount))]),
  payment_refunded: (p) => notice("โอนเงินคืนแล้วค่ะ", [ref(p), line("ยอดที่คืน", baht(p.amount))]),
  identity_verified: () => notice("ยืนยันตัวตนเรียบร้อยแล้วค่ะ", ["ครั้งต่อไปจองได้โดยไม่ต้องวางมัดจำค่ะ"]),
  identity_rejected: () => notice("การยืนยันตัวตนยังไม่ผ่านค่ะ", [], ["ทักแอดมินทางแชทนี้เพื่อดูรายละเอียดได้เลยนะคะ"]),
  points_earned: (p) => notice("ได้รับแต้ม Vela แล้วค่ะ", [ref(p), `แต้มที่ได้รับ ${Number(p.points) || 0} แต้ม`,
    `แต้มปัจจุบัน ${Number(p.available_points) || 0} แต้ม`]),
  reward_ready: () => notice("รางวัลพร้อมใช้แล้วค่ะ", ["ใช้รางวัลได้ในการจองครั้งถัดไปนะคะ"]),
  tier_nearby: (p) => notice("ใกล้เลื่อนระดับสมาชิกแล้วค่ะ", [line("ระดับถัดไป", String(p.next_tier ?? "")),
    line("ยอดเช่าที่เหลือ", baht(p.amount_remaining))]),
  tier_upgraded: (p) => notice("เลื่อนระดับสมาชิกแล้วค่ะ", [line("ระดับใหม่", String(p.tier ?? ""))]),
};

// แม่แบบที่ร้านกรอกเอง: แทน {key} ด้วยค่าจาก payload (เฉพาะค่าตัวอักษร/ตัวเลข)
function fillTemplate(template: string, p: Payload) {
  return template.replace(/\{([a-z_]+)\}/g, (_, key: string) => {
    const v = p[key];
    return typeof v === "string" || typeof v === "number" ? String(v) : "";
  });
}

export function renderNotification(type: string, payload: Payload, template?: string | null): string | null {
  const text = template?.trim() ? fillTemplate(template, payload) : DEFAULTS[type]?.(payload);
  if (!text?.trim()) return null;
  return text.length > LINE_TEXT_MAX ? `${text.slice(0, LINE_TEXT_MAX - 1)}…` : text;
}
