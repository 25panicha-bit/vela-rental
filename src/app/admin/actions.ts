"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SignInState = { error?: string };

// เข้าสู่ระบบแอดมิน: ต้องรหัสผ่านถูก "และ" เป็นพนักงานใน staff_profiles เท่านั้น
// ข้อความ error ไม่บอกว่าอีเมลมีอยู่หรือไม่ (กันการเดาบัญชี)
export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) {
    return { error: "กรุณากรอกอีเมลและรหัสผ่าน" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    return { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
  }

  // ล็อกอินได้แต่ไม่ใช่พนักงาน → ออกจากระบบทันที ไม่ปล่อยให้ค้าง session
  const { data: profile, error: profileError } = await supabase
    .from("staff_profiles")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (profileError || !profile) {
    await supabase.auth.signOut();
    return { error: "บัญชีนี้ไม่มีสิทธิ์เข้าใช้งานหน้าแอดมิน" };
  }

  redirect("/admin");
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

export type PasswordResetState = { error?: string; sent?: boolean };

// ขอลิงก์รีเซ็ตรหัสผ่านทางอีเมล
// ตอบข้อความเดียวกันเสมอ ไม่ว่าอีเมลจะมีบัญชีหรือไม่ (กันการเดาบัญชี)
// ลิงก์ในอีเมลจะพากลับมาที่ /auth/callback ของเว็บที่กดขอ (ต้องเปิดในเบราว์เซอร์เดียวกัน)
export async function requestPasswordReset(
  _prev: PasswordResetState,
  formData: FormData,
): Promise<PasswordResetState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) {
    return { error: "กรุณากรอกอีเมล" };
  }
  // Next.js ตรวจแล้วว่า Origin ของ Server Action ตรงกับเว็บนี้ (กัน CSRF)
  const origin = (await headers()).get("origin");
  if (!origin) {
    return { error: "ไม่สามารถสร้างลิงก์รีเซ็ตได้ กรุณาลองใหม่" };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/admin/reset-password`,
  });
  if (error?.status === 429) {
    return { error: "ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่" };
  }
  return { sent: true };
}

// ตั้งรหัสผ่านใหม่ (ต้องเข้ามาจากลิงก์ในอีเมล ซึ่งทำให้มี session แล้ว)
export async function updatePassword(_prev: PasswordResetState, formData: FormData): Promise<PasswordResetState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) {
    return { error: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร" };
  }
  if (password !== confirm) {
    return { error: "รหัสผ่านทั้งสองช่องไม่ตรงกัน" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) {
    return { error: "ลิงก์รีเซ็ตหมดอายุหรือไม่ถูกต้อง กรุณาขอลิงก์ใหม่" };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: `ตั้งรหัสผ่านใหม่ไม่สำเร็จ: ${error.message}` };
  }
  redirect("/admin");
}
