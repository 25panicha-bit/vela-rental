import { Suspense } from "react";
import ProductGallery from "@/components/vela/ProductGallery";
import { SaveToBag } from "@/components/vela/RentalBag";
import { productPresentation } from "@/lib/website/wix-catalog";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import VelaBookingPanel from "@/components/vela/VelaBookingPanel";
import { quoteForProduct } from "@/app/(customer)/actions";
import { isIsoDate, type IsoDate } from "@/lib/calendar/dates";
import {
  isDeliveryMethod,
  type DeliveryMethod,
} from "@/lib/availability/rules";
import {
  getProductAvailability,
  getPublicProduct,
} from "@/lib/availability/service";

// หน้าสินค้า (ดีไซน์ Vela Wardrobe): ราคา ความว่าง และลิงก์ไปขั้นตอนจอง มาจากระบบเดิมทั้งหมด


export default function ProductPage({
  params,
  searchParams,
}: PageProps<"/product/[id]">) {
  return (
    <Suspense
      fallback={
        <p className="px-4 py-16 text-center text-sm text-muted">
          กำลังโหลดชุด…
        </p>
      }
    >
      <ProductPreview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ProductPreview({
  params,
  searchParams,
}: Pick<PageProps<"/product/[id]">, "params" | "searchParams">) {
  await connection(); // ความว่างและ "วันนี้" ต้องอ่านตอนมี request จริง
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const product = await getPublicProduct(decodeURIComponent(id));
  if (!product) notFound();

  const one = (v: string | string[] | undefined) =>
    typeof v === "string" ? v : undefined;
  const delivery: DeliveryMethod = isDeliveryMethod(one(sp.delivery))
    ? (one(sp.delivery) as DeliveryMethod)
    : "pickup";
  const start = isIsoDate(one(sp.start))
    ? (one(sp.start) as IsoDate)
    : undefined;
  const end = isIsoDate(one(sp.end)) ? (one(sp.end) as IsoDate) : undefined;
  const gallery = [...(product.product_images ?? [])]
    .filter((image) => image.sort_order >= 0)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((image) => image.image_url);
  const hiddenImages = [...(product.product_images ?? [])]
    .filter((image) => image.sort_order < 0)
    .map((image) => image.image_url);
  const presentation = productPresentation(
    product.product_code,
    product.product_name,
    product.main_image_url,
    gallery,
    hiddenImages,
  );
  const bookable = product.status === "active";

  const [availability, initialQuote] = await Promise.all([
    getProductAvailability(product.id),
    bookable && start && end
      ? quoteForProduct(product.product_code, start, end, delivery)
      : Promise.resolve(undefined),
  ]);

  const details: [string, string][] = (
    [
      ["ไซซ์", product.size],
      ["สี", product.colour],
      ["สัดส่วน", product.measurements],
      ["สภาพ", product.condition],
    ] as [string, string | null][]
  ).filter((d): d is [string, string] => Boolean(d[1]));

  return (
    <section className="wix-product">
      <nav className="wix-breadcrumb"><Link href="/shop">ชุดทั้งหมด</Link> › {presentation.name}</nav>
      <div className="wix-product-inner">
        <ProductGallery images={presentation.images} name={presentation.name}/>
        <div className="wix-product-info">
          <h1>{presentation.name}</h1>
          <p className="wix-product-price"><span>เริ่ม</span> ฿{product.rental_1_day.toLocaleString("th-TH")} <span>/ 1 วัน</span></p>
          {bookable && <SaveToBag item={{code:product.product_code,name:presentation.name,image:presentation.images[0]||"",price:product.rental_1_day}}/>}
          <dl className="wix-product-details">{details.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {product.description&&<p className="wix-product-description">{product.description}</p>}
          {bookable ? (
            <VelaBookingPanel
              productCode={product.product_code}
              prices={{
                oneDay: product.rental_1_day,
                threeDay: product.rental_3_day,
                fiveDay: product.rental_5_day,
              }}
              today={availability.today}
              lastSelectableDay={availability.lastSelectableDay}
              bufferDays={availability.bufferDays}
              transit={availability.transit}
              unavailableDays={availability.unavailableDays}
              initial={{ start, end, delivery }}
              initialQuote={initialQuote}
            />
          ) : (
            <p className="vela-card px-4 py-4 text-muted">
              ชุดนี้ยังไม่เปิดให้เช่าในตอนนี้
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
