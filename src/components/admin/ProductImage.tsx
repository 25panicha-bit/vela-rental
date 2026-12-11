"use client";

import { useRef } from "react";
import Image from "next/image";

type Props = {
  src: string | null;
  alt: string;
  // thumb = รูปย่อในหน้ารายการ, preview = รูปในหน้าแก้ไข
  variant: "thumb" | "preview";
};

const boxClass = {
  thumb: "h-16 w-16 shrink-0",
  preview: "h-64 w-full sm:h-80 sm:w-80",
};

// รูปสินค้า: แสดงเต็มภาพตามสัดส่วนเดิม (object-contain ไม่ครอป) กดเพื่อดูรูปต้นฉบับขนาดใหญ่
export default function ProductImage({ src, alt, variant }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  if (!src) {
    return (
      <div
        className={`${boxClass[variant]} flex items-center justify-center rounded border border-dashed bg-black/[0.03] text-center text-xs opacity-60`}
      >
        ยังไม่มีรูป
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        aria-label={`ดูรูปใหญ่: ${alt}`}
        className={`${boxClass[variant]} relative cursor-zoom-in overflow-hidden rounded border bg-black/[0.03]`}
      >
        <Image
          src={src}
          alt={alt}
          fill
          sizes={variant === "thumb" ? "64px" : "(min-width: 640px) 320px, 100vw"}
          className="object-contain"
        />
      </button>

      {/* รูปใหญ่: ไฟล์ต้นฉบับจริง (unoptimized) ไม่ย่อ ไม่ครอป กด Esc หรือปุ่มปิดเพื่อออก */}
      <dialog
        ref={dialogRef}
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current?.close();
        }}
        className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/80"
      >
        <div className="flex flex-col items-center gap-3 p-3">
          <div className="relative h-[80vh] w-[92vw] max-w-4xl">
            <Image src={src} alt={alt} fill unoptimized sizes="92vw" className="object-contain" />
          </div>
          <div className="flex gap-3">
            <a
              href={src}
              target="_blank"
              rel="noreferrer"
              className="rounded bg-white px-4 py-2 text-sm text-black"
            >
              เปิดไฟล์ต้นฉบับ
            </a>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded bg-white px-4 py-2 text-sm text-black"
            >
              ปิด
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
