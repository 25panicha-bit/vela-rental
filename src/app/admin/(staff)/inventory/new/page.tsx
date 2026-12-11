import { Suspense } from "react";
import ProductForm from "@/components/admin/ProductForm";
import { requireAdmin } from "@/lib/auth/staff";
import { listCategoryCodes } from "@/lib/inventory/queries";
import type { ProductFormValues } from "@/lib/inventory/product-form";

const EMPTY: ProductFormValues = {
  product_code: "",
  product_name: "",
  brand: "",
  size: "",
  colour: "",
  measurements: "",
  description: "",
  condition: "",
  rental_1_day: "",
  rental_3_day: "",
  rental_5_day: "",
  buffer_days: "",
  status: "active",
  cost_price: "",
  security_value: "",
};

export default function NewProductPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-6">
      <h1 className="mb-6 text-2xl font-semibold">เพิ่มชุดใหม่</h1>
      <Suspense fallback={<p className="text-sm opacity-70">กำลังโหลด…</p>}>
        <NewProduct />
      </Suspense>
    </section>
  );
}

async function NewProduct() {
  await requireAdmin();
  const categories = await listCategoryCodes();
  return <ProductForm initialValues={EMPTY} categories={categories} />;
}
