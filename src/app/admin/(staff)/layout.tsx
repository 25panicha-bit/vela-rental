import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import AdminNav from "@/components/admin/AdminNav";
import StaffMenu from "@/components/admin/StaffMenu";
import { getStaffSession } from "@/lib/auth/staff";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <div className="vela-admin">
    <div className="admin-brand-bar">VELABKK · STORE MANAGEMENT</div>
    <header className="admin-header">
      <div className="admin-header-row">
        <Link href="/admin" aria-label="Vela หลังบ้าน"><Image src="/wix/logo.png" alt="Vela Wardrobe" width={170} height={50} className="admin-logo" priority /></Link>
        <div className="admin-account"><Link href="/" className="admin-shop-link">ดูหน้าร้าน ↗</Link><Suspense fallback={null}><StaffMenu /></Suspense></div>
      </div>
      <div className="admin-nav-wrap"><Suspense fallback={<div className="h-12" />}><StaffNavigation /></Suspense></div>
    </header>
    <main className="admin-main">{children}</main>
    <footer className="admin-footer">VELABKK ♡ · พื้นที่จัดการร้านสำหรับบัญชีที่ได้รับสิทธิ์</footer>
  </div>;
}
async function StaffNavigation() {
  const session = await getStaffSession();
  return <AdminNav isAdmin={session.status === "staff" && session.staff.role === "admin"} />;
}
