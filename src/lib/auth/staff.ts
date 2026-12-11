import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type StaffRole = "staff" | "admin";

export type CurrentStaff = {
  userId: string;
  email: string | null;
  displayName: string;
  role: StaffRole;
  canViewIdentityDocuments: boolean;
  canAdjustMembershipTier: boolean;
};

export type StaffSession =
  | { status: "signed_out" }
  | { status: "not_staff"; email: string | null }
  | { status: "staff"; staff: CurrentStaff };

// ตรวจว่าใครล็อกอินอยู่ และเป็นพนักงานของ Vela หรือไม่ (ทำครั้งเดียวต่อ request)
//   • ตัวตน: ตรวจลายเซ็น JWT ด้วย getClaims() — ไม่เชื่อข้อมูลใน cookie ตรง ๆ
//   • สิทธิ์: อ่าน staff_profiles ด้วย session ของผู้ใช้เอง → RLS ให้เห็นแถวได้เฉพาะพนักงาน
export const getStaffSession = cache(async (): Promise<StaffSession> => {
  // การตรวจ token ใช้เวลาปัจจุบัน (หมดอายุหรือยัง) → ต้องทำตอนมี request จริงเท่านั้น ห้าม prerender
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) {
    return { status: "signed_out" };
  }

  const { data: profile, error } = await supabase
    .from("staff_profiles")
    .select("role, display_name, can_view_identity_documents, can_adjust_membership_tier")
    .eq("user_id", claims.sub)
    .maybeSingle();
  if (error) {
    throw new Error(`Could not load staff profile: ${error.message}`);
  }

  const email = typeof claims.email === "string" ? claims.email : null;
  if (!profile) {
    return { status: "not_staff", email };
  }

  return {
    status: "staff",
    staff: {
      userId: claims.sub,
      email,
      displayName: profile.display_name,
      role: profile.role,
      canViewIdentityDocuments: profile.can_view_identity_documents,
      canAdjustMembershipTier: profile.can_adjust_membership_tier,
    },
  };
});

// ใช้ในทุกหน้า /admin และทุก Server Action ฝั่งแอดมิน
//   ยังไม่ล็อกอิน → หน้าเข้าสู่ระบบ, ล็อกอินแล้วแต่ไม่ใช่พนักงาน → หน้าเข้าสู่ระบบพร้อมข้อความ "ไม่มีสิทธิ์"
export async function requireStaff(): Promise<CurrentStaff> {
  const session = await getStaffSession();
  if (session.status !== "staff") {
    redirect("/admin/login");
  }
  return session.staff;
}

// งานที่แก้ข้อมูลร้าน (สินค้า, ตั้งค่า, มัดจำ, แต้ม) ต้องเป็นแอดมิน — ตรงกับ RLS "admin manages ..." ในฐานข้อมูล
export async function requireAdmin(): Promise<CurrentStaff> {
  const staff = await requireStaff();
  if (staff.role !== "admin") {
    redirect("/admin");
  }
  return staff;
}
