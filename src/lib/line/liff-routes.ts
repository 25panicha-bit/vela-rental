import { safeLiffDestination } from "./liff";

// หน้าที่ต้องรู้ว่าเป็นลูกค้าคนไหน (ผูกการจอง/ดูประวัติ) — หน้าอื่นดูชุด/เช็กวันได้เลยโดยไม่ต้องรอล็อกอิน
const LOGIN_REQUIRED_PATHS = ["/booking", "/my-bookings", "/my-vela", "/link"];

export function liffNeedsLogin(destination: string) {
  const path = safeLiffDestination(destination).split(/[?#]/)[0];
  return LOGIN_REQUIRED_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}

// ทางสำรองเมื่อ LIFF ไม่ตอบ: ล็อกอิน LINE แบบปกติผ่านเซิร์ฟเวอร์ แล้วกลับมาหน้าเดิม
export function lineLoginFallbackUrl(destination: string) {
  return `/auth/line/start?next=${encodeURIComponent(safeLiffDestination(destination))}`;
}
