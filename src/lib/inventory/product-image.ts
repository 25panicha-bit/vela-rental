export const PRODUCT_IMAGE_MAX_BYTES = 1024 * 1024;

const IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;

type ValidImage = {
  ok: true;
  bytes: Uint8Array;
  contentType: keyof typeof IMAGE_TYPES;
  extension: (typeof IMAGE_TYPES)[keyof typeof IMAGE_TYPES];
};

type InvalidImage = { ok: false; message: string };

export async function validateProductImage(file: File): Promise<ValidImage | InvalidImage> {
  const extension = IMAGE_TYPES[file.type as keyof typeof IMAGE_TYPES];
  if (!extension || file.size > PRODUCT_IMAGE_MAX_BYTES) {
    return { ok: false, message: "เลือกรูป JPG, PNG หรือ WebP ขนาดไม่เกิน 1 MB" };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg =
    file.type === "image/jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    file.type === "image/png" && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
  const isWebp =
    file.type === "image/webp" &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  if (!isJpeg && !isPng && !isWebp) {
    return { ok: false, message: "ไฟล์นี้ไม่ใช่รูปภาพที่รองรับ" };
  }

  return {
    ok: true,
    bytes,
    contentType: file.type as keyof typeof IMAGE_TYPES,
    extension,
  };
}
