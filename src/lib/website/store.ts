import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { defaults, DESIGN_SLUG, parseDesign } from "./design";
export const getWebsiteDesign = cache(async () => {
  await connection();
  const { data, error } = await createSupabasePublicClient().from("content_pages").select("body").eq("slug", DESIGN_SLUG).maybeSingle();
  if (error) throw new Error("ไม่สามารถโหลดการตั้งค่าหน้าเว็บได้ กรุณาลองใหม่");
  if (!data) return { ...defaults };
  try { return parseDesign(JSON.parse(data.body)); } catch { return { ...defaults }; }
});
