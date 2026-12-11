"use client";

import { useEffect, useState, useTransition } from "react";
import { identityAttachmentStateAction, recordLineIdentityReviewAction } from "@/app/admin/(staff)/bookings/actions";
import { IDENTITY_IMAGE_MAX_BYTES, IDENTITY_IMAGE_MAX_SIDE, IDENTITY_IMAGE_MIN_SHORT_SIDE } from "@/lib/bookings/identity-image-limits";

const formats = ["image/jpeg", "image/png", "image/webp"];

async function prepareDocument(file: File): Promise<File> {
  if (!formats.includes(file.type)) throw new Error("กรุณาเลือกรูป JPG, PNG หรือ WebP");
  if (file.size > 16 * 1024 * 1024) throw new Error("รูปต้นฉบับใหญ่เกิน 16 MB กรุณาครอปเฉพาะหน้าบัตรก่อนค่ะ");
  if (file.type === "image/jpeg" && file.size <= IDENTITY_IMAGE_MAX_BYTES) return file;

  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("เปิดรูปนี้ไม่ได้ กรุณาเปลี่ยนไฟล์"); });
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, IDENTITY_IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    if (Math.min(canvas.width, canvas.height) < IDENTITY_IMAGE_MIN_SHORT_SIDE) {
      throw new Error("รูปเล็กเกินไป กรุณาเลือกรูปหน้าบัตรที่เห็นตัวหนังสือชัด");
    }
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("ย่อรูปบนเครื่องนี้ไม่สำเร็จ");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.93, 0.88, 0.83]) {
      const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (jpeg && jpeg.size <= IDENTITY_IMAGE_MAX_BYTES) return new File([jpeg], "identity.jpg", { type: "image/jpeg" });
    }
    throw new Error("รูปยังใหญ่เกินไป กรุณาครอปให้เห็นเฉพาะหน้าบัตรแล้วลองใหม่");
  } finally {
    bitmap.close();
  }
}

export default function CustomerIdentityReview({ customerId, verified, onVerified }: {
  customerId: string;
  verified: boolean;
  onVerified: () => void;
}) {
  const [consent, setConsent] = useState(false);
  const [document, setDocument] = useState<File | null>(null);
  const [state, setState] = useState<"loading" | "none" | "attached" | "removed" | "unavailable">(verified ? "loading" : "none");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!verified) return;
    let cancelled = false;
    identityAttachmentStateAction(customerId)
      .then((result) => { if (!cancelled) setState(result.ok ? result.state : "unavailable"); })
      .catch(() => { if (!cancelled) setState("unavailable"); });
    return () => { cancelled = true; };
  }, [customerId, verified]);

  function save() {
    const file = document;
    setError("");
    startTransition(async () => {
      try {
        let attachment: FormData | undefined;
        if (file) {
          attachment = new FormData();
          attachment.append("document", await prepareDocument(file), "identity.jpg");
        }
        const result = await recordLineIdentityReviewAction(customerId, consent, attachment);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        if (file) setState("attached");
        setConsent(false);
        setDocument(null);
        onVerified();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่");
      }
    });
  }

  if (state === "attached") return (
    <a href={`/api/admin/customers/${encodeURIComponent(customerId)}/identity-document`}
      className="w-full text-sm underline" target="_blank" rel="noopener noreferrer">ดูรูปหน้าบัตรที่แนบไว้</a>
  );
  if (verified && state !== "none") {
    if (state === "loading") return <p className="w-full text-xs opacity-70">กำลังตรวจสถานะไฟล์…</p>;
    return <p className="w-full text-xs opacity-70">{state === "removed" ? "รูปหน้าบัตรถูกลบแล้ว" : "ตรวจสถานะไฟล์ไม่ได้ กรุณาโหลดหน้าใหม่"}</p>;
  }

  return (
    <div className="mt-2 flex w-full flex-col items-start gap-3 rounded border p-3">
      <label className="flex w-full flex-col gap-1">
        <span className="font-medium">แนบรูปหน้าบัตรประชาชน (ไม่บังคับ)</span>
        <input type="file" accept={formats.join(",")} disabled={pending} className="max-w-full"
          onChange={(event) => {
            setDocument(event.target.files?.[0] ?? null);
            setConsent(false);
            setError("");
          }} />
        <span className="text-xs opacity-70">JPG, PNG หรือ WebP · เลือกรูปที่อ่านชัด ระบบย่อและเก็บไว้ให้เฉพาะแอดมินที่มีสิทธิ์ดู</span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={pending} />
        <span>ตรวจบัตรประชาชนแล้วและลูกค้ายินยอมให้ใช้ยืนยันตัวตน{document ? "และเก็บรูปหน้าบัตร" : ""}</span>
      </label>
      <button type="button" className="rounded border px-3 py-1.5 disabled:opacity-40"
        disabled={pending || !consent || (verified && !document)} onClick={save}>
        {pending ? "กำลังบันทึก…" : verified ? "บันทึกรูปหน้าบัตร" : "บันทึกผลตรวจบัตร"}
      </button>
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
