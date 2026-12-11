import "server-only";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { addDays, bangkokToday, type IsoDate } from "@/lib/calendar/dates";
import { rentalDays, type DeliveryMethod, type RangeRules } from "./rules";

// ความว่างของชุด — ใช้ร่วมกันทั้งหน้าลูกค้าและแอดมิน
// เรียกฟังก์ชันในฐานข้อมูลโดยตรง (กฎเดียวกับตอนบันทึกการจองจริง) ไม่มีข้อมูลลูกค้าคนอื่นปน

export const BOOKING_WINDOW_DAYS = 180; // เปิดให้เลือกวันล่วงหน้า 6 เดือน

const PRODUCT_CODE = /^[A-Z]{2}-[A-Z]{2,3}-\d{3,}$/;

export type AvailableProduct = {
  id: string;
  product_code: string;
  product_name: string;
  brand: string;
  category: string;
  size: string;
  colour: string;
  main_image_url: string | null;
  rental_days: number;
  rental_price: number;
};

// ชุดที่ว่างตลอดช่วง start–end (รวมวันขนส่งและวันทำความสะอาดของแต่ละชุด)
export async function findAvailableProducts(
  start: IsoDate,
  end: IsoDate,
  delivery: DeliveryMethod,
  category?: string,
): Promise<AvailableProduct[]> {
  const supabase = createSupabasePublicClient();
  const { data, error } = await supabase.rpc("get_available_products", {
    p_start: start,
    p_end: end,
    p_method: delivery,
    ...(category ? { p_category: category } : {}),
  });
  if (error) throw new Error(`Could not search availability: ${error.message}`);
  return (data ?? []).sort((a, b) => a.product_code.localeCompare(b.product_code));
}

// ข้อมูลชุดสำหรับหน้าสินค้า (เฉพาะคอลัมน์ที่เปิดเผยได้ — ไม่มีราคาทุน)
export async function getPublicProduct(code: string) {
  if (!PRODUCT_CODE.test(code)) return null;
  const supabase = createSupabasePublicClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, product_code, product_name, brand, category, size, colour, measurements, description, condition, rental_1_day, rental_3_day, rental_5_day, status, main_image_url, product_images ( image_url, sort_order )",
    )
    .eq("product_code", code)
    .maybeSingle();
  if (error) throw new Error(`Could not load product: ${error.message}`);
  return data;
}

export type TransitByMethod = Record<DeliveryMethod, { outboundDays: number; returnTransitDays: number }>;

// วันขนส่งตามวิธีส่ง (ตั้งค่าในฐานข้อมูล ไม่ฮาร์ดโค้ด)
export async function getTransitByMethod(): Promise<TransitByMethod> {
  const supabase = createSupabasePublicClient();
  const methods: DeliveryMethod[] = ["pickup", "messenger", "parcel"];
  const results = await Promise.all(methods.map((m) => supabase.rpc("default_transit_days", { p_method: m })));
  const out = {} as TransitByMethod;
  methods.forEach((m, i) => {
    const { data, error } = results[i];
    if (error) throw new Error(`Could not load delivery rules: ${error.message}`);
    // ฟังก์ชันนี้คืนค่าแบบ OUT parameter (ชนิดที่ generate ได้เป็น Record) → อ่านแบบตรวจชนิดเอง
    const t = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
    const outboundDays = Number(t?.outbound_days);
    const returnTransitDays = Number(t?.return_transit_days);
    if (!Number.isInteger(outboundDays) || !Number.isInteger(returnTransitDays)) {
      throw new Error("Unexpected delivery rules from the database");
    }
    out[m] = { outboundDays, returnTransitDays };
  });
  return out;
}

export function rulesFor(transit: TransitByMethod, delivery: DeliveryMethod, bufferDays: number, today: IsoDate): RangeRules {
  return { today, bufferDays, ...transit[delivery] };
}

// วันที่ไม่ว่างของชุดนี้ + วันทำความสะอาดของชุด (ใช้ปิดวันในปฏิทินเลือกวัน)
export async function getProductAvailability(productId: string) {
  const supabase = createSupabasePublicClient();
  const today = bangkokToday();
  const lastSelectableDay = addDays(today, BOOKING_WINDOW_DAYS);
  const [buffer, calendar, transit] = await Promise.all([
    supabase.rpc("product_buffer_days", { p_product_id: productId }),
    // เผื่อดูย้อนหลัง/ล่วงหน้าเท่าวันขนส่ง เพื่อให้ตรวจวันส่งออก/ขากลับได้ครบ
    supabase.rpc("get_product_calendar", { p_product_id: productId, p_from: today, p_to: addDays(lastSelectableDay, 10) }),
    getTransitByMethod(),
  ]);
  if (buffer.error || calendar.error) {
    throw new Error(`Could not load availability: ${(buffer.error ?? calendar.error)?.message}`);
  }
  if (typeof buffer.data !== "number") throw new Error("Unexpected cleaning days from the database");
  // ลูกค้าเห็นแค่ "ไม่ว่าง" — ไม่บอกว่าเป็นการจอง ค้างชำระ หรือซ่อม
  const unavailableDays = (calendar.data ?? []).filter((d) => d.state !== "available").map((d) => d.day);
  return { today, bufferDays: buffer.data, transit, unavailableDays, lastSelectableDay };
}

export type RentalQuote =
  | { ok: true; days: number; price: number }
  | { ok: false; reason: string; days: number };

// ตรวจซ้ำฝั่งเซิร์ฟเวอร์ด้วยฟังก์ชันเดียวกับตอนบันทึกการจอง + ราคาตามกฎของระบบ (ไม่คำนวณเอง)
export async function quoteRental(
  productId: string,
  start: IsoDate,
  end: IsoDate,
  delivery: DeliveryMethod,
): Promise<RentalQuote> {
  const supabase = createSupabasePublicClient();
  const days = rentalDays(start, end);
  const { data: reason, error } = await supabase.rpc("product_unavailable_reason", {
    p_product_id: productId,
    p_start: start,
    p_end: end,
    p_method: delivery,
  });
  if (error) throw new Error(`Could not check availability: ${error.message}`);
  if (reason) return { ok: false, reason, days };
  const { data: price, error: priceError } = await supabase.rpc("calculate_rental_price", {
    p_product_id: productId,
    p_rental_days: days,
  });
  if (priceError) throw new Error(`Could not calculate price: ${priceError.message}`);
  return { ok: true, days, price: Number(price) };
}

export type Alternatives = {
  nearbyRanges: { start: IsoDate; end: IsoDate; price: number }[];
  otherProducts: AvailableProduct[];
};

// ช่วงไม่ว่าง → เสนอช่วงใกล้เคียง (จำนวนวันเท่าเดิม) และชุดอื่นที่ว่างช่วงเดิม — ตรวจจากฐานข้อมูลจริงทุกตัว
export async function suggestAlternatives(
  product: { id: string; product_code: string; category: string },
  start: IsoDate,
  end: IsoDate,
  delivery: DeliveryMethod,
): Promise<Alternatives> {
  const length = rentalDays(start, end) - 1;
  const shifts = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 10, -10, 14, -14];
  const today = bangkokToday();
  const candidates = shifts
    .map((s) => ({ start: addDays(start, s), end: addDays(start, s + length) }))
    .filter((c) => c.start >= today && c.end <= addDays(today, BOOKING_WINDOW_DAYS));

  const quotes = await Promise.all(candidates.map((c) => quoteRental(product.id, c.start, c.end, delivery)));
  const nearbyRanges = candidates
    .map((c, i) => ({ ...c, quote: quotes[i] }))
    .filter((c) => c.quote.ok)
    .slice(0, 3)
    .map((c) => ({ start: c.start, end: c.end, price: (c.quote as { price: number }).price }));

  const sameCategory = await findAvailableProducts(start, end, delivery, product.category);
  const others =
    sameCategory.length >= 4 ? sameCategory : [...sameCategory, ...(await findAvailableProducts(start, end, delivery))];
  const seen = new Set<string>([product.id]);
  const otherProducts = others.filter((p) => !seen.has(p.id) && seen.add(p.id)).slice(0, 6);

  return { nearbyRanges, otherProducts };
}

export type CatalogProduct = {
  id: string;
  product_code: string;
  product_name: string;
  brand: string;
  category: string;
  size: string;
  main_image_url: string | null;
  rental_1_day: number;
  product_images: { image_url: string; sort_order: number }[];
};

// แคตตาล็อกหน้า "ชุดทั้งหมด": เฉพาะชุดที่เปิดให้เช่า (ไม่มีราคาทุน) + หมวดที่มีชุดอยู่จริง
export async function listCatalog() {
  const supabase = createSupabasePublicClient();
  const [{ data, error }, { data: cats, error: cErr }] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, product_code, product_name, brand, category, size, main_image_url, rental_1_day, product_images ( image_url, sort_order )",
      )
      .eq("status", "active")
      .order("product_code"),
    supabase.from("categories").select("code, name_th, name_en, sort_order").order("sort_order"),
  ]);
  if (error || cErr) throw new Error(`Could not load catalog: ${(error ?? cErr)!.message}`);
  return { products: data as CatalogProduct[], categories: cats };
}
