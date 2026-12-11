import { Suspense } from "react";
import { notFound } from "next/navigation";
import ProductForm from "@/components/admin/ProductForm";
import ProductImageManager from "@/components/admin/ProductImageManager";
import { getProductForEdit, listCategoryCodes } from "@/lib/inventory/queries";
import type { ProductFormValues } from "@/lib/inventory/product-form";
import { productPresentation } from "@/lib/website/wix-catalog";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function EditProductPage({ params, searchParams }: PageProps<"/admin/inventory/[id]">) {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-6">
      <h1 className="mb-6 text-2xl font-semibold">แก้ไขข้อมูลชุด</h1>
      <Suspense fallback={<p className="text-sm opacity-70">กำลังโหลด…</p>}>
        <EditProduct params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const NOTICES: Record<string, { tone: "success" | "error"; text: string }> = {
  created: { tone: "success", text: "เพิ่มชุดใหม่เรียบร้อยแล้ว" },
  costs_failed: {
    tone: "error",
    text: "เพิ่มชุดแล้ว แต่บันทึกราคาทุน/มูลค่าประกันไม่สำเร็จ กรุณากรอกแล้วกดบันทึกอีกครั้ง",
  },
  images_partial: {
    tone: "error",
    text: "เพิ่มชุดแล้ว แต่มีบางรูปอัปโหลดไม่สำเร็จ กรุณาเลือกรูปที่ขาดแล้วกดบันทึกอีกครั้ง",
  },
  image_deleted: { tone: "success", text: "ลบรูปออกจากสินค้าแล้ว" },
  image_delete_failed: { tone: "error", text: "ลบรูปไม่สำเร็จ กรุณาลองอีกครั้ง" },
};

async function EditProduct({ params, searchParams }: Pick<PageProps<"/admin/inventory/[id]">, "params" | "searchParams">) {
  const { id } = await params;
  const { saved } = await searchParams;
  if (!UUID.test(id)) {
    notFound();
  }
  // getProductForEdit ตรวจสิทธิ์แอดมินเอง
  const [result, categories] = await Promise.all([getProductForEdit(id), listCategoryCodes()]);
  if (!result) {
    notFound();
  }
  const { product, costs, images } = result;
  const galleryRows = images.filter((image) => image.sort_order >= 0);
  const hiddenImages = images.filter((image) => image.sort_order < 0).map((image) => image.image_url);
  const currentImages = productPresentation(
    product.product_code,
    product.product_name,
    product.main_image_url,
    galleryRows.map((image) => image.image_url),
    hiddenImages,
  ).images;
  const text = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

  const values: ProductFormValues = {
    product_code: product.product_code,
    product_name: product.product_name,
    brand: product.brand,
    size: product.size,
    colour: product.colour,
    measurements: product.measurements,
    description: product.description,
    condition: product.condition,
    rental_1_day: text(product.rental_1_day),
    rental_3_day: text(product.rental_3_day),
    rental_5_day: text(product.rental_5_day),
    buffer_days: text(product.buffer_days),
    status: product.status,
    cost_price: text(costs?.cost_price),
    security_value: text(costs?.security_value),
  };

  return (
    <>
      <ProductImageManager
        productId={product.id}
        images={currentImages.map((url, index) => ({
          url,
          imageId: galleryRows.find((image) => image.image_url === url)?.id ?? null,
          isMain: index === 0,
        }))}
      />
      <ProductForm
        productId={product.id}
        initialValues={values}
        categories={categories}
        currentImages={currentImages}
        notice={typeof saved === "string" ? NOTICES[saved] : undefined}
      />
      <p className="mt-6 text-xs opacity-60">
        แก้ไขล่าสุด {new Date(product.updated_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}
      </p>
    </>
  );
}
