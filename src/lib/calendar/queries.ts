import "server-only";
import { requireStaff } from "@/lib/auth/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { addDays, type IsoDate } from "./dates";

export type BookingStatus = Database["public"]["Enums"]["booking_status"];

export const BOOKING_STATUSES: { value: BookingStatus; label: string }[] = [
  { value: "pending_payment", label: "รอชำระเงิน" },
  { value: "confirmed", label: "ยืนยันแล้ว" },
  { value: "active", label: "กำลังเช่า" },
  { value: "completed", label: "เสร็จสิ้น" },
  { value: "cancelled", label: "ยกเลิก" },
];

export function bookingStatusLabel(status: BookingStatus) {
  return BOOKING_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export type CalendarFilters = { from: IsoDate; to: IsoDate; productCode?: string; status?: BookingStatus };

// อ่านด้วย session ของพนักงาน (RLS "staff read ..." อนุญาตอยู่แล้ว ไม่ใช้ secret key)
export async function getCalendarEntries({ from, to, productCode, status }: CalendarFilters) {
  await requireStaff();
  const supabase = await createSupabaseServerClient();

  // ชุดในใบจองที่ช่วง ส่งออก→ทำความสะอาด ทับกับช่วงที่ดูอยู่
  let items = supabase
    .from("booking_items")
    .select(
      `id, rental_start, rental_end, ship_by_date, back_date, available_again_date, expected_back_date,
       received_back_date, outbound_days, return_transit_days, buffer_days, status,
       products!inner ( product_code, product_name ),
       bookings!inner ( id, booking_number, status, payment_status, delivery_method,
                        customers ( name, line_display_name ) )`,
    )
    .lte("ship_by_date", to)
    .gt("available_again_date", from)
    .order("rental_start");
  if (productCode) items = items.eq("products.product_code", productCode);
  items = status ? items.eq("bookings.status", status) : items.neq("bookings.status", "cancelled");

  // วันที่แอดมินบล็อกเอง / ส่งซ่อม (ไม่ใช่การจอง จึงไม่แสดงเมื่อกรองตามสถานะการจอง)
  let blocks = supabase
    .from("availability_blocks")
    .select("id, block_type, during, note, products!inner ( product_code, product_name )")
    .in("block_type", ["manual", "repair"])
    .overlaps("during", `[${from},${addDays(to, 1)})`);
  if (productCode) blocks = blocks.eq("products.product_code", productCode);

  const [itemsResult, blocksResult] = await Promise.all([items, status ? Promise.resolve(null) : blocks]);
  if (itemsResult.error) throw new Error(`Could not load bookings: ${itemsResult.error.message}`);
  if (blocksResult?.error) throw new Error(`Could not load blocked dates: ${blocksResult.error.message}`);

  return { items: itemsResult.data, blocks: blocksResult?.data ?? [] };
}

export async function listProductCodes() {
  await requireStaff();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("products").select("product_code, product_name").order("product_code");
  if (error) throw new Error(`Could not load products: ${error.message}`);
  return data;
}

// รายละเอียดใบจองหนึ่งใบ (อ่านอย่างเดียว) — ไม่ดึงข้อมูลเอกสารยืนยันตัวตน
export async function getBookingDetail(id: string) {
  await requireStaff();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(
      `id, booking_number, status, payment_status, delivery_method, payment_deadline, created_at, notes,
       rental_fee, discount, deposit_amount, deposit_status, delivery_fee, reward_coverage, late_fee, damage_fee, total_due,
       verification_method_at_booking,
       customers ( name, line_display_name, phone, instagram ),
       booking_items ( id, rental_start, rental_end, ship_by_date, back_date, available_again_date, received_back_date,
                       outbound_days, return_transit_days, buffer_days, rental_price, status,
                       products ( product_code, product_name ) ),
       cancelled_at, cancel_reason,
       payments ( id, payment_type, amount, status, uploaded_at, verified_at ),
       booking_events ( id, event_type, actor_type, created_at )`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load booking: ${error.message}`);
  return data;
}
