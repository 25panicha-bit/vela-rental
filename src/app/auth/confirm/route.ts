import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// ปลายทางของลิงก์รีเซ็ตรหัสผ่านแบบ token_hash: ใช้ได้ในเบราว์เซอร์ไหนก็ได้ (ไม่ต้องพึ่งคุกกี้ตอนขอลิงก์)
// อนุญาตให้ไปต่อได้เฉพาะหน้าใต้ /admin เท่านั้น
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = (searchParams.get("type") ?? "recovery") as EmailOtpType;
  const nextParam = searchParams.get("next") ?? "/admin/reset-password";
  const next = nextParam.startsWith("/admin") && !nextParam.startsWith("//") ? nextParam : "/admin/reset-password";

  if (tokenHash) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }
  return NextResponse.redirect(new URL("/admin/forgot-password?error=link", origin));
}
