import fs from "node:fs/promises";
import envPkg from "@next/env";
import { createClient } from "@supabase/supabase-js";

envPkg.loadEnvConfig(process.cwd());

const apply = process.argv.includes("--apply");
const wixCatalog = JSON.parse(
  await fs.readFile(new URL("../src/lib/website/wix-products.json", import.meta.url), "utf8"),
);
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const [productsResult, imagesResult, bookingItemsResult] = await Promise.all([
  db.from("products").select("id,product_code,product_name,main_image_url,status").order("product_code"),
  db.from("product_images").select("product_id,image_url,sort_order"),
  db.from("booking_items").select("product_id"),
]);
if (productsResult.error || imagesResult.error || bookingItemsResult.error) {
  throw productsResult.error ?? imagesResult.error ?? bookingItemsResult.error;
}

const imagesByProduct = new Map();
for (const image of imagesResult.data) {
  const current = imagesByProduct.get(image.product_id) ?? [];
  current.push(image);
  imagesByProduct.set(image.product_id, current);
}
const bookingCounts = new Map();
for (const item of bookingItemsResult.data) {
  bookingCounts.set(item.product_id, (bookingCounts.get(item.product_id) ?? 0) + 1);
}

const withoutImages = productsResult.data.filter((product) => {
  const rows = imagesByProduct.get(product.id) ?? [];
  const hidden = new Set(rows.filter((row) => row.sort_order < 0).map((row) => row.image_url));
  const gallery = rows.filter((row) => row.sort_order >= 0).map((row) => row.image_url);
  const legacy = wixCatalog[product.product_code]?.images ?? [];
  const visible = [product.main_image_url, ...gallery, ...legacy].filter(
    (url) => typeof url === "string" && url.length > 0 && !hidden.has(url),
  );
  return visible.length === 0;
});

const targets = withoutImages.map((product) => ({
  id: product.id,
  product_code: product.product_code,
  product_name: product.product_name,
  status: product.status,
  booking_items: bookingCounts.get(product.id) ?? 0,
}));

console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", targets }, null, 2));
if (!apply) process.exit(0);

const referenced = targets.filter((target) => target.booking_items > 0);
if (referenced.length > 0) {
  throw new Error(`refusing to delete products with booking history: ${referenced.map((target) => target.product_code).join(", ")}`);
}

const deleted = [];
for (const target of targets) {
  const { data, error } = await db
    .from("products")
    .delete()
    .eq("id", target.id)
    .eq("product_code", target.product_code)
    .select("product_code");
  if (error) throw error;
  if (data.length !== 1) throw new Error(`product was not deleted: ${target.product_code}`);
  deleted.push(target.product_code);
}

console.log(JSON.stringify({ deleted: deleted.length, deletedCodes: deleted }));
