"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminRoutes } from "@/lib/routes";

// เมนูแอดมิน: เรียบ อ่านง่าย มือถือเลื่อนแนวนอนได้
export default function AdminNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="เมนูแอดมิน" className="-mx-1 flex items-center gap-1 overflow-x-auto whitespace-nowrap text-sm">
      {[...adminRoutes, ...(isAdmin ? [{ href: "/admin/reports", label: "รายงาน" }, { href: "/admin/website", label: "หน้าเว็บ" }] : [])].map((r) => {
        const active = r.href === "/admin" ? pathname === "/admin" : pathname.startsWith(r.href);
        return (
          <Link
            key={r.href}
            href={r.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 ${active ? "bg-paper font-medium text-ink" : "text-paper hover:bg-white/15"}`}
          >
            {r.label}
          </Link>
        );
      })}
      <Link href="/admin/bookings/new" className="ml-auto shrink-0 rounded-full bg-cherry px-3 py-1.5 font-medium text-paper">
        + สร้างการจอง
      </Link>
    </nav>
  );
}
