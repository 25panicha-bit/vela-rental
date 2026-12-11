import "server-only";
import { requireAdmin, requireStaff } from "@/lib/auth/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ProductStatus } from "./product-form";

// อ่านข้อมูลด้วย session ของพนักงานที่ล็อกอินอยู่ → RLS ในฐานข้อมูลตรวจสิทธิ์ซ้ำทุกครั้ง

export type InventoryFilters = { q?: string; status?: ProductStatus };

export async function listInventory({ q, status }: InventoryFilters) {
  await requireStaff();
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("products")
    .select(
      "id, product_code, product_name, brand, category, size, colour, rental_1_day, rental_3_day, rental_5_day, status, main_image_url",
    )
    .order("product_code")
    .limit(1000);

  if (status) {
    query = query.eq("status", status);
  }
  // ค้นหาจากรหัส ชื่อ หรือแบรนด์ (ตัดอักขระพิเศษของตัวกรองออกก่อน)
  const term = q?.replace(/[,()*%\\]/g, " ").trim();
  if (term) {
    const pattern = `%${term}%`;
    query = query.or(`product_code.ilike.${pattern},product_name.ilike.${pattern},brand.ilike.${pattern}`);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Could not load inventory: ${error.message}`);
  }
  return data;
}

export async function listCategoryCodes() {
  await requireStaff();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("categories").select("code, name_th").order("sort_order");
  if (error) {
    throw new Error(`Could not load categories: ${error.message}`);
  }
  return data;
}

// ราคาทุน / มูลค่าประกันอยู่ในตาราง product_costs ซึ่งเฉพาะแอดมินอ่านได้
export async function getProductForEdit(id: string) {
  await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const [
    { data: product, error },
    { data: costs, error: costsError },
    { data: images, error: imagesError },
  ] = await Promise.all([
    supabase.from("products").select("*").eq("id", id).maybeSingle(),
    supabase.from("product_costs").select("cost_price, security_value").eq("product_id", id).maybeSingle(),
    supabase.from("product_images").select("id, image_url, sort_order").eq("product_id", id).order("sort_order"),
  ]);
  if (error || costsError || imagesError) {
    throw new Error(`Could not load product: ${(error ?? costsError ?? imagesError)?.message}`);
  }
  return product ? { product, costs, images: images ?? [] } : null;
}
