"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/staff";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PILLARS = ["Sell", "Style", "Trust", "Engage", "Brand"];
const FORMATS = ["Reel", "Carousel", "Story", "Photo", "Try-on", "GRWM"];
const GOALS = ["Reach", "Engagement", "Save", "DM", "Booking", "Trust", "Brand Awareness"];

// เพิ่มโพสต์ในแผนคอนเทนต์ (ตรวจค่าทุกช่องก่อนบันทึก)
export async function addContentPostAction(formData: FormData) {
  const staff = await requireStaff();
  const postDate = String(formData.get("post_date") ?? "");
  const pillar = String(formData.get("pillar") ?? "");
  const format = String(formData.get("format") ?? "");
  const goal = String(formData.get("goal") ?? "");
  const idea = String(formData.get("idea") ?? "").trim();
  const hook = String(formData.get("hook") ?? "").trim();
  const productCode = String(formData.get("product_code") ?? "").trim().toUpperCase();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(postDate) || !PILLARS.includes(pillar) || !FORMATS.includes(format) || !GOALS.includes(goal) || !idea) {
    redirect("/admin/content");
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("content_posts").insert({
    post_date: postDate,
    pillar,
    format,
    goal,
    idea,
    hook,
    product_code: productCode,
    created_by: staff.userId,
  });
  if (error) throw new Error(`Could not save content post: ${error.message}`);
  revalidatePath("/admin/content");
  revalidatePath("/admin/marketing");
  redirect("/admin/content?saved=1");
}
