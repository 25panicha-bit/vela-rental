import { Suspense } from "react";
import AuthShell from "@/components/admin/AuthShell";
import Link from "next/link";
import ForgotPasswordForm from "@/components/admin/ForgotPasswordForm";

export default function ForgotPasswordPage({ searchParams }: PageProps<"/admin/forgot-password">) {
  return (
    <AuthShell title="ลืมรหัสผ่าน" note="กรอกอีเมลของบัญชีแอดมิน แล้วเราจะส่งลิงก์ตั้งรหัสผ่านใหม่ให้">
      <Suspense fallback={null}>
        <LinkErrorNotice searchParams={searchParams} />
      </Suspense>
      <ForgotPasswordForm />
      <p className="mt-6 text-sm">
        <Link href="/admin/login" className="text-chambray-deep underline">
          กลับไปหน้าเข้าสู่ระบบ
        </Link>
      </p>
    </AuthShell>
  );
}

// มาจาก /auth/callback เพราะลิงก์ใช้ไม่ได้
async function LinkErrorNotice({ searchParams }: Pick<PageProps<"/admin/forgot-password">, "searchParams">) {
  const { error } = await searchParams;
  if (error !== "link") {
    return null;
  }
  return (
    <p className="mt-4 text-sm text-red-600">
      ลิงก์ตั้งรหัสผ่านหมดอายุ ถูกใช้ไปแล้ว หรือเปิดคนละเบราว์เซอร์กับที่ขอไว้ กรุณาขอลิงก์ใหม่
    </p>
  );
}
