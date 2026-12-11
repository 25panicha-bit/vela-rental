import { Suspense } from "react";
import AuthShell from "@/components/admin/AuthShell";
import Link from "next/link";
import { redirect } from "next/navigation";
import LoginForm from "@/components/admin/LoginForm";
import { signOut } from "@/app/admin/actions";
import { getStaffSession } from "@/lib/auth/staff";

export default function AdminLoginPage() {
  return (
    <AuthShell title="เข้าสู่ระบบ" note="สำหรับเจ้าของร้านและพนักงาน">
      <Suspense fallback={null}>
        <LoginGate />
      </Suspense>
      <p className="mt-6 text-sm">
        <Link href="/admin/forgot-password" className="text-chambray-deep underline">
          ลืมรหัสผ่าน?
        </Link>
      </p>
    </AuthShell>
  );
}

// ล็อกอินเป็นพนักงานอยู่แล้ว → ไปหน้าแอดมิน, ล็อกอินแต่ไม่ใช่พนักงาน → แจ้งว่าไม่มีสิทธิ์
async function LoginGate() {
  const session = await getStaffSession();
  if (session.status === "staff") {
    redirect("/admin");
  }
  if (session.status === "not_staff") {
    return (
      <div className="mt-6 flex flex-col gap-3 text-sm">
        <p>บัญชีนี้ไม่มีสิทธิ์เข้าใช้งานหน้าแอดมิน</p>
        <form action={signOut}>
          <button type="submit" className="text-chambray-deep underline">
            ออกจากระบบ
          </button>
        </form>
      </div>
    );
  }
  return <LoginForm />;
}
