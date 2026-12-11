import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabasePublicEnv } from "./env";

// client สำหรับหน้าลูกค้าที่ยังไม่ล็อกอิน (publishable key, ไม่มี session)
// อ่านได้เฉพาะสิ่งที่ RLS เปิดให้สาธารณะ: แคตตาล็อก + ฟังก์ชันความว่าง (ไม่มีข้อมูลลูกค้าคนอื่น)
export function createSupabasePublicClient() {
  const { url, publishableKey } = getSupabasePublicEnv();
  return createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
