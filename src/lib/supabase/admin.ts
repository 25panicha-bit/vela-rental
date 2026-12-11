import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

// client สิทธิ์สูงสุด (secret key = Postgres service_role, ข้าม RLS)
// ใช้เฉพาะโค้ดฝั่งเซิร์ฟเวอร์ที่เรียกฟังก์ชันจอง/ชำระเงิน/ยืนยันตัวตน/สมาชิก หลังตรวจสิทธิ์ผู้เรียกแล้วเท่านั้น
// "server-only" ทำให้ build ล้มทันทีถ้ามีโค้ดฝั่งเบราว์เซอร์ import ไฟล์นี้
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local.");
  }
  return createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
