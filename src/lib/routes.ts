export const customerRoutes = [
  { href: "/shop", label: "ชุดทั้งหมด" },
  { href: "/find-by-date", label: "เลือกตามวัน" },
  { href: "/my-bookings", label: "การจองของฉัน" },
] as const;

export const adminRoutes = [
  { href: "/admin", label: "วันนี้" },
  { href: "/admin/bookings", label: "การจอง" },
  { href: "/admin/calendar", label: "ปฏิทิน" },
  { href: "/admin/inventory", label: "ชุดทั้งหมด" },
] as const;
