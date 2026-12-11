"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DESIGN_SLUG, parseDesign, textFields, type WebsiteDesign } from "@/lib/website/design";
import { colorFields, fontChoices, fontFields, patterns } from "@/lib/website/options";
export type DesignSaveState = { ok?: boolean; message?: string; design?: WebsiteDesign };
export async function saveWebsite(_previous: DesignSaveState, form: FormData): Promise<DesignSaveState> {
  await requireAdmin();
  const input = Object.fromEntries(form);
  for (const [key, label, max] of textFields) {
    if (typeof input[key] !== "string" || !input[key].trim() || input[key].length > max) return { message: `กรุณากรอก${label} ไม่เกิน ${max} ตัวอักษร` };
  }
  for (const key of colorFields) {
    if (typeof input[key] !== "string" || !/^#[0-9a-f]{6}$/i.test(input[key])) return { message: "กรุณาเลือกสีให้ถูกต้อง" };
  }
  for (const key of fontFields) {
    if (input[key] !== undefined && !fontChoices.some(f => f.id === input[key])) return { message: "กรุณาเลือกฟอนต์ที่มีในรายการ" };
  }
  if (input.pattern !== undefined && !patterns.some(p => p.id === input.pattern)) return { message: "กรุณาเลือกลายพื้นหลังในรายการ" };
  const design = parseDesign(input);
  const db = await createSupabaseServerClient();
  const image = form.get("image");
  if (image instanceof File && image.size > 0) {
    const types: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
    if (!types[image.type] || image.size > 1024 * 1024) return { message: "เลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 1 MB" };
    const bytes = new Uint8Array(await image.arrayBuffer());
    const valid = image.type === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : image.type === "image/png" ? [137,80,78,71,13,10,26,10].every((n,i) => bytes[i] === n)
      : String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
    if (!valid) return { message: "ไฟล์นี้ไม่ใช่รูปภาพที่รองรับ" };
    const path = `website/${crypto.randomUUID()}.${types[image.type]}`;
    const { error } = await db.storage.from("product-images").upload(path, bytes, { contentType: image.type });
    if (error) return { message: "อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่" };
    design.heroImage = db.storage.from("product-images").getPublicUrl(path).data.publicUrl;
  }
  const { error } = await db.from("content_pages").upsert({ slug: DESIGN_SLUG, title: "การตกแต่งหน้าเว็บ", body: JSON.stringify(design), updated_at: new Date().toISOString() });
  if (error) return { message: "บันทึกไม่สำเร็จ กรุณาตรวจสิทธิ์แอดมินแล้วลองใหม่" };
  revalidatePath("/", "layout");
  return { ok: true, design, message: "บันทึกและเผยแพร่แล้ว เปิดหน้าเว็บเพื่อดูผลได้เลย" };
}
