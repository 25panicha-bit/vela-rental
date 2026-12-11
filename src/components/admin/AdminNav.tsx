"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminRoutes } from "@/lib/routes";

// เมนูแอดมิน: เรียบ อ่านง่าย มือถือเลื่อนแนวนอนได้
export default function AdminNav({ isAdmin = false }: { isAdmin?: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="เมนูแอดมิน" className="-mx-1 flex gap-1 overflow-x-auto whitespace-nowrap text-sm">
      {[...adminRoutes, ...(isAdmin ? [{ href: "/admin/reports", label: "รายงานร้าน" }, { href: "/admin/website", label: "แต่งหน้าเว็บ" }] : [])].map((r) => {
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
    </nav>
  );
}
