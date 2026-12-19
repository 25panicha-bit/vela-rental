import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import AdminNav from "@/components/admin/AdminNav";
import StaffMenu from "@/components/admin/StaffMenu";
import { getStaffSession } from "@/lib/auth/staff";
import "@/app/admin-shell.css";

// โครงหลังบ้านใหม่: แถบซ้ายบนจอคอม / แถบล่างบนมือถือ · พื้นที่ทำงานอยู่ตรงกลาง
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="ad-shell vela-admin">
      <Suspense fallback={null}>
        <StaffNavigation />
      </Suspense>
      <div className="ad-body">
        <header className="ad-topbar">
          <Link href="/admin" aria-label="หน้าหลังบ้าน" className="ad-brand">
            <Image src="/wix/logo.png" alt="Vela Wardrobe" width={150} height={44} priority />
          </Link>
          <div className="ad-topbar-actions">
            <Link href="/admin/bookings/new" className="ad-btn-primary">+ สร้างการจอง</Link>
          </div>
        </header>
        <main className="ad-main">{children}</main>
      </div>
    </div>
  );
}

async function StaffNavigation() {
  const session = await getStaffSession();
  const isAdmin = session.status === "staff" && session.staff.role === "admin";
  return (
    <>
      <aside className="ad-side">
        <Link href="/admin" aria-label="หน้าหลังบ้าน" className="ad-brand">
          <Image src="/wix/logo.png" alt="Vela Wardrobe" width={160} height={47} priority />
        </Link>
        <AdminNav isAdmin={isAdmin} variant="side" />
        <div className="ad-side-foot">
          <Suspense fallback={null}>
            <StaffMenu />
          </Suspense>
          <Link href="/" className="ad-side-link">ดูหน้าร้าน ↗</Link>
        </div>
      </aside>
      <AdminNav isAdmin={isAdmin} variant="tab" />
    </>
  );
}
