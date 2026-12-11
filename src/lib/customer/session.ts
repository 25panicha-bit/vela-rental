import "server-only";
import { cookies } from "next/headers";
import { signValue, verifySignedValue } from "./signed";

// session ลูกค้า (แยกจากพนักงานโดยสิ้นเชิง: พนักงานใช้ Supabase Auth คุกกี้ sb-*, ลูกค้าใช้คุกกี้นี้)
// เก็บแค่ customer id + LINE user id ที่ตรวจแล้ว · httpOnly (JS อ่านไม่ได้) · secure บน HTTPS · SameSite=Lax

export const CUSTOMER_COOKIE = "vela_customer";
export const LOGIN_FLOW_COOKIE = "vela_line_login"; // state/nonce/PKCE ระหว่างล็อกอิน (10 นาที)
export const PENDING_LINK_COOKIE = "vela_line_link"; // ผลล็อกอินที่รอลูกค้ายืนยันการผูก (10 นาที)
export const SESSION_TTL = 14 * 24 * 3600;
export const FLOW_TTL = 10 * 60;

export type CustomerSession = { cid: string; lid: string };
export type LoginFlow = { state: string; nonce: string; verifier: string; link?: string; next?: string };
export type PendingLink = { lid: string; name: string | null; picture: string | null; link: string };

export function sessionSecret(env: Record<string, string | undefined> = process.env) {
  const s = env.CUSTOMER_SESSION_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

export function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export async function getCustomerSession(): Promise<CustomerSession | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const jar = await cookies();
  const data = verifySignedValue<CustomerSession>(jar.get(CUSTOMER_COOKIE)?.value, secret);
  return data && typeof data.cid === "string" && typeof data.lid === "string" ? { cid: data.cid, lid: data.lid } : null;
}

export function encodeSession(s: CustomerSession, secret: string) {
  return signValue(s, secret, SESSION_TTL);
}

// ป้องกัน open redirect: รับเฉพาะ path ภายในเว็บ
export function safeNextPath(next: string | null | undefined, fallback = "/my-bookings") {
  if (!next || !next.startsWith("/") || /[\\\u0000-\u0020\u007f]/.test(next)) return fallback;
  const base = "https://vela.invalid";
  try {
    const url = new URL(next, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch {
    return fallback;
  }
}
