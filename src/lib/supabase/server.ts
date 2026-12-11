import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/types/database";
import { getSupabasePublicEnv } from "./env";

// client ฝั่งเซิร์ฟเวอร์ที่ทำงาน "ในนามผู้ใช้ที่ล็อกอินอยู่" (ใช้ publishable key → RLS บังคับใช้เสมอ)
// ต้องสร้างใหม่ทุก request ห้ามแชร์ข้าม request
export async function createSupabaseServerClient() {
  const { url, publishableKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Server Component เขียน cookie ไม่ได้ — proxy.ts เป็นคนต่ออายุ session ให้แทน
        }
      },
    },
  });
}
