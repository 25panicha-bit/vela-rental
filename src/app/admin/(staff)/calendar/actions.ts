"use server";

import { requireStaff } from "@/lib/auth/staff";
import { isIsoDate } from "@/lib/calendar/dates";
import { isDeliveryMethod } from "@/lib/availability/rules";
import { findAvailableProducts, type AvailableProduct } from "@/lib/availability/service";

// แอดมินเลือกช่วงวันในปฏิทิน → ชุดที่ว่างตลอดช่วง (ฟังก์ชันเดียวกับหน้าลูกค้า)
export async function findAvailableForStaff(
  start: string,
  end: string,
  delivery: string,
): Promise<{ products: AvailableProduct[] } | { error: string }> {
  await requireStaff();
  if (!isIsoDate(start) || !isIsoDate(end) || end < start || !isDeliveryMethod(delivery)) {
    return { error: "ช่วงวันที่หรือวิธีรับชุดไม่ถูกต้อง" };
  }
  return { products: await findAvailableProducts(start, end, delivery) };
}
