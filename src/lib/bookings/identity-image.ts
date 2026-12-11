import "server-only";
import { IDENTITY_IMAGE_MAX_BYTES, IDENTITY_IMAGE_MAX_SIDE, IDENTITY_IMAGE_MIN_SHORT_SIDE } from "./identity-image-limits";

type ImageResult = { ok: true; bytes: Buffer } | { ok: false; message: string };

export async function prepareIdentityImage(file: File): Promise<ImageResult> {
  if (file.type !== "image/jpeg" || !file.size || file.size > IDENTITY_IMAGE_MAX_BYTES) {
    return { ok: false, message: "ไฟล์ที่เตรียมไว้ต้องเป็น JPG และขนาดไม่เกิน 1.5 MB" };
  }
  try {
    const sharp = (await import("sharp")).default;
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000, failOn: "warning", sequentialRead: true });
    const info = await image.metadata();
    if (info.format !== "jpeg") return { ok: false, message: "ไฟล์นี้ไม่ใช่รูป JPG ที่เปิดได้" };
    const scale = Math.min(1, IDENTITY_IMAGE_MAX_SIDE / Math.max(info.width, info.height));
    if (Math.min(info.width, info.height) * scale < IDENTITY_IMAGE_MIN_SHORT_SIDE) {
      return { ok: false, message: "รูปเล็กเกินไป กรุณาเลือกรูปที่เห็นตัวหนังสือชัดเจน" };
    }

    // Decode and encode again to discard GPS/EXIF and ensure the stored object is a JPEG.
    const bytes = await image.autoOrient().resize({
      width: IDENTITY_IMAGE_MAX_SIDE,
      height: IDENTITY_IMAGE_MAX_SIDE,
      fit: "inside",
      withoutEnlargement: true,
    }).jpeg({ quality: 87, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
    if (bytes.length > IDENTITY_IMAGE_MAX_BYTES) {
      return { ok: false, message: "รูปที่ย่อแล้วยังใหญ่เกิน 1.5 MB กรุณาครอปให้เห็นเฉพาะหน้าบัตรแล้วลองใหม่" };
    }
    return { ok: true, bytes };
  } catch {
    return { ok: false, message: "เปิดหรือย่อรูปนี้ไม่ได้ กรุณาลองใช้รูป JPG หรือ PNG อื่น" };
  }
}
