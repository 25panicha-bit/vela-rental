"use client";

import Image from "next/image";
import { deleteProductImage } from "@/app/admin/(staff)/inventory/actions";

type ManagedImage = {
  url: string;
  imageId: string | null;
  isMain: boolean;
};

export default function ProductImageManager({
  productId,
  images,
}: {
  productId: string;
  images: ManagedImage[];
}) {
  if (!images.length) return null;

  return (
    <section className="mb-6 rounded border p-4">
      <h2 className="text-base font-semibold">รูปที่อยู่ในสินค้านี้</h2>
      <p className="mt-1 text-xs opacity-60">ลบได้ทีละรูป · ถ้าลบรูปหลัก รูปถัดไปจะขึ้นเป็นรูปหลักอัตโนมัติ</p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {images.map((image) => {
          const action = deleteProductImage.bind(null, productId, image.url, image.imageId);
          return (
            <div key={image.url} className="overflow-hidden rounded border bg-white">
              <div className="relative aspect-[4/5] bg-black/5">
                <Image src={image.url} alt="รูปสินค้า" fill sizes="(min-width: 640px) 220px, 45vw" className="object-cover" />
                {image.isMain && (
                  <span className="absolute left-2 top-2 rounded bg-black px-2 py-1 text-[11px] text-white">รูปหลัก</span>
                )}
              </div>
              <form
                action={action}
                onSubmit={(event) => {
                  if (!window.confirm("ลบรูปนี้ออกจากสินค้าใช่ไหม?")) event.preventDefault();
                }}
                className="p-2"
              >
                <button type="submit" className="w-full rounded border border-red-700 px-3 py-2 text-sm text-red-700">
                  ลบรูปนี้
                </button>
              </form>
            </div>
          );
        })}
      </div>
    </section>
  );
}
