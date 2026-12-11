import "server-only";
import { buildLiffUrl, isLiffId, safeLiffDestination } from "./liff";

export function getLiffId(env: Record<string, string | undefined> = process.env) {
  const value = env.NEXT_PUBLIC_LINE_LIFF_ID?.trim();
  return isLiffId(value) ? value : null;
}

// LIFF เป็นทางหลักสำหรับลูกค้าจาก OA; OAuth เดิมเป็น fallback จนกว่าจะตั้ง LIFF เสร็จ
export function customerLoginUrl(next: string) {
  const destination = safeLiffDestination(next, "/shop");
  const liffId = getLiffId();
  return liffId
    ? buildLiffUrl(liffId, destination)
    : `/auth/line/start?next=${encodeURIComponent(destination)}`;
}
