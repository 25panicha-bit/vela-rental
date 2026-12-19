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
];
const primaryTabs = workItems.slice(0, 4);
const moreItems = workItems.slice(4);
const adminItems = [
  { href: "/admin/reports", label: "รายงาน", short: "รายงาน" },
  { href: "/admin/website", label: "หน้าเว็บ", short: "เว็บ" },
];

export default function AdminNav({ isAdmin = false, variant = "side" }: { isAdmin?: boolean; variant?: "side" | "tab" }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  if (variant === "tab") {
    return (
      <nav aria-label="เมนูหลังบ้าน" className="ad-tabbar">
        {primaryTabs.map((item) => (
          <Link key={item.href} href={item.href} aria-current={isActive(item.href) ? "page" : undefined}>
            {item.short}
          </Link>
        ))}
        <details className="ad-more">
          <summary>☰ เพิ่มเติม</summary>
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
