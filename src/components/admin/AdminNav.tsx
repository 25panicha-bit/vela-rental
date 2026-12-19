"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// เมนูแอดมิน 2 แบบ: แถบซ้าย (จอคอม) และแถบล่าง (มือถือ) ใช้ชุดเมนูเดียวกัน
const workItems = [
  { href: "/admin", label: "วันนี้", short: "วันนี้" },
  { href: "/admin/bookings", label: "การจอง", short: "จอง" },
  { href: "/admin/calendar", label: "ปฏิทิน", short: "ปฏิทิน" },
  { href: "/admin/inventory", label: "ชุดทั้งหมด", short: "ชุด" },
  { href: "/admin/customers", label: "ลูกค้า", short: "ลูกค้า" },
  { href: "/admin/finance", label: "การเงิน", short: "การเงิน" },
  { href: "/admin/marketing", label: "Marketing", short: "Marketing" },
  { href: "/admin/content", label: "Content Planner", short: "คอนเทนต์" },
];
const primaryTabs = workItems.slice(0, 4);

// ไอคอนเส้นบาง (ไม่ใช้อีโมจิ) สำหรับแถบล่างบนมือถือ
const SV = (p: string) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: p }} />
);
const TAB_ICON: Record<string, React.ReactNode> = {
  "/admin": SV('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  "/admin/calendar": SV('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  "/admin/bookings": SV('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  "/admin/inventory": SV('<path d="M12 4a2 2 0 1 1 2 2v1"/><path d="M12 9L3 15h18z"/>'),
  "/admin/customers": SV('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>'),
  "/admin/finance": SV('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>'),
  "/admin/reports": SV('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  "/admin/marketing": SV('<path d="M3 10v4h4l8 4V6L7 10z"/><path d="M19 9a3 3 0 0 1 0 6"/>'),
  "/admin/content": SV('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
  "/admin/settings": SV('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  "/admin/website": SV('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>'),
};
const moreItems = workItems.slice(4);
const adminItems = [
  { href: "/admin/reports", label: "รายงาน", short: "รายงาน" },
  { href: "/admin/website", label: "หน้าเว็บ", short: "เว็บ" },
  { href: "/admin/settings", label: "ตั้งค่า", short: "ตั้งค่า" },
];

export default function AdminNav({ isAdmin = false, variant = "side" }: { isAdmin?: boolean; variant?: "side" | "tab" }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  if (variant === "tab") {
    return (
      <nav aria-label="เมนูหลังบ้าน" className="ad-tabbar">
        {primaryTabs.map((item) => (
          <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined}>
            {TAB_ICON[item.href]}
            <span>{item.short}</span>
          </Link>
        ))}
        <details className="ad-more">
          <summary>{SV('<path d="M4 6h16M4 12h16M4 18h16"/>')}<span>เพิ่มเติม</span></summary>
          <div className="ad-more-list">
            {[...moreItems, ...(isAdmin ? adminItems : [])].map((item) => (
              <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined}>
                {item.label}
              </Link>
            ))}
          </div>
        </details>
      </nav>
    );
  }

  return (
    <nav aria-label="เมนูหลังบ้าน" className="ad-sidenav">
      <p className="ad-group">งานประจำวัน</p>
      {workItems.map((item) => (
        <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined}>
          {item.label}
        </Link>
      ))}
      {isAdmin && (
        <>
          <p className="ad-group">ระบบ</p>
          {adminItems.map((item) => (
            <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined}>
              {item.label}
            </Link>
          ))}
        </>
      )}
    </nav>
  );
}
