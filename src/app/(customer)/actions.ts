"use server";

import { isIsoDate, type IsoDate } from "@/lib/calendar/dates";
import { isDeliveryMethod, UNAVAILABLE_REASON_TEXT } from "@/lib/availability/rules";
import {
  getPublicProduct,
  quoteRental,
  suggestAlternatives,
  type Alternatives,
} from "@/lib/availability/service";

export type QuoteResult =
  | { status: "available"; days: number; price: number }
  | { status: "unavailable"; days: number; message: string; alternatives: Alternatives }
  | { status: "error"; message: string };

// เช็กความว่าง + ราคาเช่าของชุดหนึ่งสำหรับช่วงที่ลูกค้าเลือก (ฝั่งเซิร์ฟเวอร์ทุกครั้ง ไม่เชื่อผลจากหน้าจอ)
// ไม่บันทึกอะไรลงฐานข้อมูล และไม่ส่งข้อมูลลูกค้าคนอื่นกลับไป
export async function quoteForProduct(
  productCode: string,
  start: IsoDate,
  end: IsoDate,
  delivery: string,
): Promise<QuoteResult> {
  if (!isIsoDate(start) || !isIsoDate(end) || !isDeliveryMethod(delivery)) {
    return { status: "error", message: "ข้อมูลวันที่หรือวิธีรับชุดไม่ถูกต้อง" };
  }
  const product = await getPublicProduct(productCode);
  if (!product) {
    return { status: "error", message: "ไม่พบชุดนี้" };
  }
  const quote = await quoteRental(product.id, start, end, delivery);
  if (quote.ok) {
    return { status: "available", days: quote.days, price: quote.price };
  }
  const alternatives = await suggestAlternatives(product, start, end, delivery);
  return {
    status: "unavailable",
    days: quote.days,
    message: UNAVAILABLE_REASON_TEXT[quote.reason] ?? "ช่วงวันนี้ชุดไม่ว่าง",
    alternatives,
  };
}
