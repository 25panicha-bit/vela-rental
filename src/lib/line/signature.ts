import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// ตรวจลายเซ็น webhook ตามเอกสาร LINE: HMAC-SHA256(body ดิบ, channel secret) → base64 เทียบกับ x-line-signature
// ต้องใช้ body "ดิบ" ตามที่ได้รับ (ห้าม parse แล้ว stringify ใหม่)
export function verifyLineSignature(rawBody: string | Buffer, signature: string | null, channelSecret: string): boolean {
  if (!signature || !channelSecret) return false;
  const expected = createHmac("sha256", channelSecret).update(rawBody).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  // เทียบแบบเวลาคงที่ (กันเดาลายเซ็นจากเวลาตอบ)
  return given.length === expected.length && timingSafeEqual(given, expected);
}
