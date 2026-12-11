import { Suspense } from "react";
import AuthShell from "@/components/admin/AuthShell";
import { redirect } from "next/navigation";
import ResetPasswordForm from "@/components/admin/ResetPasswordForm";
import { getStaffSession } from "@/lib/auth/staff";

export default function ResetPasswordPage() {
  return (
    <AuthShell title="ตั้งรหัสผ่านใหม่">
      <Suspense fallback={null}>
        <ResetGate />
      </Suspense>
    </AuthShell>
  );
}

// เข้าหน้านี้ได้เฉพาะหลังกดลิงก์ในอีเมล (ซึ่งทำให้มี session) — ไม่มี session → ขอลิงก์ใหม่
async function ResetGate() {
  const session = await getStaffSession();
  if (session.status === "signed_out") {
    redirect("/admin/forgot-password");
  }
  return <ResetPasswordForm />;
}
