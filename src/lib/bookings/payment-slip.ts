import "server-only";
import { randomUUID } from "node:crypto";
import { isUuid } from "./validation";
import { PAYMENT_SLIP_MAX_BYTES, PAYMENT_SLIP_MAX_SIDE, PAYMENT_SLIP_TYPES } from "./payment-slip-limits";

export const ADMIN_PAYMENT_SLIP_BUCKET = "admin-payment-slips";

export function adminPaymentSlipObject(reference: string | null, bookingId: string): string | null {
  if (!reference) return null;
  const [bucket, owner, file, ...extra] = reference.split("/");
  if (bucket !== ADMIN_PAYMENT_SLIP_BUCKET || owner !== bookingId || extra.length || !file?.endsWith(".jpg") || !isUuid(file.slice(0, -4))) return null;
  return `${owner}/${file}`;
}

export function newPaymentSlip(bookingId: string) {
  const id = randomUUID();
  const object = `${bookingId}/${id}.jpg`;
  return { id, object, reference: `${ADMIN_PAYMENT_SLIP_BUCKET}/${object}` };
}

export async function preparePaymentSlip(file: File) {
  if (!PAYMENT_SLIP_TYPES.includes(file.type) || !file.size || file.size > PAYMENT_SLIP_MAX_BYTES) {
    return { ok: false as const, message: "กรุณาเลือกสลิปเป็นรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 3 MB" };
  }
  try {
    const sharp = (await import("sharp")).default;
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 24_000_000, failOn: "warning" });
    const info = await image.metadata();
    if (info.format !== "jpeg" && info.format !== "png" && info.format !== "webp") {
      return { ok: false as const, message: "ไฟล์นี้ไม่ใช่รูปสลิปที่ระบบรองรับ" };
    }
    const bytes = await image.autoOrient()
      .resize(PAYMENT_SLIP_MAX_SIDE, PAYMENT_SLIP_MAX_SIDE, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#fff" })
      .jpeg({ quality: 89, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
    if (bytes.length <= PAYMENT_SLIP_MAX_BYTES) return { ok: true as const, bytes };
  } catch {
    return { ok: false as const, message: "เปิดรูปสลิปไม่ได้ กรุณาลองใช้รูป JPG หรือ PNG อื่น" };
  }
  return { ok: false as const, message: "รูปสลิปใหญ่เกินไป กรุณาครอปเฉพาะสลิปแล้วลองใหม่" };
}
