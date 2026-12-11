import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// ค่าที่เซ็นด้วย HMAC-SHA256 สำหรับเก็บในคุกกี้ httpOnly (แก้ไขแล้วลายเซ็นไม่ผ่าน, มีวันหมดอายุในตัว)
// รูปแบบ: base64url(JSON) + "." + base64url(HMAC)

export function signValue(payload: Record<string, unknown>, secret: string, ttlSeconds: number, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(now / 1000) + ttlSeconds })).toString("base64url");
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verifySignedValue<T extends Record<string, unknown>>(
  value: string | undefined,
  secret: string,
  now = Date.now(),
): T | null {
  if (!value || !secret) return null;
  const dot = value.indexOf(".");
  if (dot <= 0) return null;
  const body = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1), "base64url");
  const expected = createHmac("sha256", secret).update(body).digest();
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & { exp?: unknown };
    if (typeof data.exp !== "number" || data.exp * 1000 <= now) return null;
    return data;
  } catch {
    return null;
  }
}
