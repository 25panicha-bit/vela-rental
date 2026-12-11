import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// ปลายทางของลิงก์ในอีเมล Supabase (รีเซ็ตรหัสผ่าน): แลก code เป็น session แล้วพาไปหน้าถัดไป
// อนุญาตให้ไปต่อได้เฉพาะหน้าในเว็บนี้ใต้ /admin เท่านั้น (กันการพาไปเว็บอื่น)
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/admin";
  const next = nextParam.startsWith("/admin") && !nextParam.startsWith("//") ? nextParam : "/admin";

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }
  // ลิงก์หมดอายุ / ใช้ไปแล้ว / เปิดคนละเบราว์เซอร์กับที่ขอ → ขอลิงก์ใหม่
  return NextResponse.redirect(new URL("/admin/forgot-password?error=link", origin));
}
