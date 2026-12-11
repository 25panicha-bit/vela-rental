"use client";

import Image from "next/image";
import { useActionState, useState } from "react";
import Link from "next/link";
import { saveProduct, type SaveProductState } from "@/app/admin/(staff)/inventory/actions";
import { PRODUCT_STATUSES, type ProductFormValues } from "@/lib/inventory/product-form";

type Props = {
  productId?: string;
  initialValues: ProductFormValues;
  categories: { code: string; name_th: string }[];
  notice?: { tone: "success" | "error"; text: string };
  currentImages?: string[];
};

const inputClass = "w-full rounded border px-3 py-2 text-base";
const MAX_IMAGE_BYTES = 1024 * 1024;

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

async function compressProductImage(file: File): Promise<File> {
  if (file.size <= MAX_IMAGE_BYTES) return file;

  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new window.Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("decode_failed"));
      element.src = sourceUrl;
    });

    let scale = Math.min(1, 2200 / Math.max(image.naturalWidth, image.naturalHeight));
    const qualities = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46];
    let best: Blob | null = null;

    for (let attempt = 0; attempt < qualities.length; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("canvas_failed");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await canvasBlob(canvas, "image/webp", qualities[attempt]);
      if (!blob) throw new Error("compress_failed");
      best = blob;
      if (blob.size <= MAX_IMAGE_BYTES) break;
      scale *= 0.82;
    }

    if (!best || best.size > MAX_IMAGE_BYTES) throw new Error("too_large");
    const baseName = file.name.replace(/\.[^.]+$/, "") || "product-image";
    return new File([best], `${baseName}.webp`, { type: "image/webp", lastModified: Date.now() });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

// ช่องกรอกหนึ่งช่อง: ป้ายชื่อ + คำอธิบาย + ข้อความ error ของช่องนั้น
function Field({
  name,
  label,
  hint,
  error,
  defaultValue,
  children,
}: {
  name: keyof ProductFormValues;
  label: string;
  hint?: string;
  error?: string;
  defaultValue?: string;
  children?: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      {children ?? <input name={name} defaultValue={defaultValue} className={inputClass} />}
      {hint && <span className="text-xs opacity-60">{hint}</span>}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </label>
  );
}

export default function ProductForm({ productId, initialValues, categories, notice, currentImages = [] }: Props) {
  const [state, formAction, pending] = useActionState<SaveProductState, FormData>(saveProduct, {});
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [imageHint, setImageHint] = useState("");
  const [compressing, setCompressing] = useState(false);
  const values = state.values ?? initialValues;
  const errors = state.errors ?? {};
  const message = state.message
    ? { tone: state.ok ? "success" : "error", text: state.message }
    : notice;
  const previewUrl = previewUrls[0] ?? currentImages[0] ?? "";

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {productId && <input type="hidden" name="id" value={productId} />}

      {message && (
        <p
          role="status"
          className={`rounded border px-3 py-2 text-sm ${
            message.tone === "success" ? "border-green-600 text-green-700" : "border-red-600 text-red-700"
          }`}
        >
          {message.text}
        </p>
      )}

      <fieldset className="grid gap-4">
        <legend className="mb-2 text-base font-semibold">รูปสินค้า</legend>
        <div className="grid gap-4 rounded border border-dashed p-4 sm:grid-cols-[160px_1fr] sm:items-center">
          <div className="relative aspect-[4/5] w-full max-w-40 overflow-hidden rounded bg-black/5">
            {previewUrl ? (
              <Image
                src={previewUrl}
                alt="ตัวอย่างรูปสินค้า"
                fill
                unoptimized={previewUrl.startsWith("blob:")}
                sizes="160px"
                className="object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center px-3 text-center text-xs opacity-55">ยังไม่ได้เลือกรูป</div>
            )}
          </div>
          <label className="flex flex-col gap-2 text-sm">
            <span className="font-medium">เลือกรูปของชุด</span>
            <input
              name="images"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="block w-full rounded border p-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-black file:px-3 file:py-2 file:text-white"
              onChange={async (event) => {
                const input = event.currentTarget;
                const files = [...(input.files ?? [])];
                setImageHint("");
                if (!files.length) {
                  previewUrls.forEach((url) => URL.revokeObjectURL(url));
                  setPreviewUrls([]);
                  return;
                }
                if (files.length > 20) {
                  input.value = "";
                  setImageHint("เลือกเพิ่มได้ครั้งละไม่เกิน 20 รูปต่อชุด");
                  return;
                }
                if (files.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 1024 * 1024)) {
                  const unsupported = files.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type));
                  if (unsupported) {
                    input.value = "";
                    setImageHint("รองรับเฉพาะรูป JPG, PNG หรือ WebP");
                    return;
                  }
                }
                setCompressing(true);
                setImageHint(files.some((file) => file.size > MAX_IMAGE_BYTES) ? "กำลังย่อรูปขนาดใหญ่ให้อัตโนมัติ…" : "");
                try {
                  const processed: File[] = [];
                  for (const file of files) processed.push(await compressProductImage(file));
                  const transfer = new DataTransfer();
                  processed.forEach((file) => transfer.items.add(file));
                  input.files = transfer.files;
                  previewUrls.forEach((url) => URL.revokeObjectURL(url));
                  setPreviewUrls(processed.map((file) => URL.createObjectURL(file)));
                  const reduced = files.filter((file) => file.size > MAX_IMAGE_BYTES).length;
                  setImageHint(reduced ? `ย่อรูปให้อัตโนมัติแล้ว ${reduced} รูป · พร้อมบันทึก` : "");
                } catch {
                  input.value = "";
                  setImageHint("ย่อรูปนี้ไม่สำเร็จ กรุณาใช้รูป JPG, PNG หรือ WebP อื่น");
                } finally {
                  setCompressing(false);
                }
              }}
            />
            <span className={imageHint ? "text-xs text-red-600" : "text-xs opacity-60"}>
              {imageHint || `เลือกพร้อมกันได้หลายรูป · JPG, PNG หรือ WebP · รูปใหญ่จะถูกย่ออัตโนมัติ${currentImages.length ? ` · ตอนนี้มี ${currentImages.length} รูป` : ""}${previewUrls.length ? ` · เลือกเพิ่ม ${previewUrls.length} รูป` : ""}`}
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-base font-semibold">ข้อมูลชุด</legend>
        <Field
          name="product_code"
          error={errors.product_code}
          label="รหัสชุด *"
          hint={`ประเทศ-หมวด-เลข เช่น TH-DR-001 · หมวด: ${categories.map((c) => `${c.code} ${c.name_th}`).join(", ")}`}
        >
          <input
            name="product_code"
            defaultValue={values.product_code}
            required
            autoCapitalize="characters"
            className={`${inputClass} uppercase`}
          />
        </Field>
        <Field name="product_name" error={errors.product_name} label="ชื่อชุด *">
          <input name="product_name" defaultValue={values.product_name} required className={inputClass} />
        </Field>
        <Field name="brand" error={errors.brand} label="แบรนด์" defaultValue={values.brand} />
        <Field name="size" error={errors.size} label="ไซซ์" defaultValue={values.size} />
        <Field name="colour" error={errors.colour} label="สี" defaultValue={values.colour} />
        <Field name="condition" error={errors.condition} label="สภาพ" defaultValue={values.condition} />
        <Field name="measurements" error={errors.measurements} label="สัดส่วน" hint="เช่น อก 34 / เอว 26 / ยาว 90 ซม." defaultValue={values.measurements} />
        <Field name="status" error={errors.status} label="สถานะ *">
          <select name="status" defaultValue={values.status} className={inputClass}>
            {PRODUCT_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field name="description" error={errors.description} label="รายละเอียด">
            <textarea name="description" defaultValue={values.description} rows={3} className={inputClass} />
          </Field>
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-base font-semibold">ราคาเช่า (บาท)</legend>
        <Field name="rental_1_day" error={errors.rental_1_day} label="เช่า 1 วัน *">
          <input name="rental_1_day" defaultValue={values.rental_1_day} inputMode="decimal" required className={inputClass} />
        </Field>
        <Field name="rental_3_day" error={errors.rental_3_day} label="เช่า 3 วัน *" hint="ใช้กับการเช่า 2–3 วัน">
          <input name="rental_3_day" defaultValue={values.rental_3_day} inputMode="decimal" required className={inputClass} />
        </Field>
        <Field name="rental_5_day" error={errors.rental_5_day} label="เช่า 5 วัน *" hint="ใช้กับการเช่า 4–5 วัน">
          <input name="rental_5_day" defaultValue={values.rental_5_day} inputMode="decimal" required className={inputClass} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-base font-semibold">ต้นทุนและการดูแล (แอดมินเท่านั้น)</legend>
        <Field name="cost_price" error={errors.cost_price} label="ราคาทุน (บาท)">
          <input name="cost_price" defaultValue={values.cost_price} inputMode="decimal" className={inputClass} />
        </Field>
        <Field name="security_value" error={errors.security_value} label="มูลค่าประกัน (บาท)" hint="เว้นว่าง = ใช้ราคาทุน · ใช้คิดมัดจำ 20%">
          <input name="security_value" defaultValue={values.security_value} inputMode="decimal" className={inputClass} />
        </Field>
        <Field name="buffer_days" error={errors.buffer_days} label="วันทำความสะอาดหลังคืน">
          <select name="buffer_days" defaultValue={values.buffer_days} className={inputClass}>
            <option value="">ค่าเริ่มต้นของร้าน</option>
            <option value="0">0 วัน</option>
            <option value="1">1 วัน</option>
            <option value="2">2 วัน</option>
          </select>
        </Field>
      </fieldset>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Link href="/admin/inventory" className="rounded border px-4 py-2 text-center text-sm">
          กลับไปรายการ
        </Link>
        <button
          type="submit"
          disabled={pending || compressing}
          className="rounded border border-current bg-black px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {compressing ? "กำลังย่อรูป…" : pending ? "กำลังบันทึก…" : productId ? "บันทึกการแก้ไข" : "เพิ่มชุด"}
        </button>
      </div>
    </form>
  );
}
