import fs from "node:fs/promises";
import path from "node:path";
import envPkg from "@next/env";
import { createClient } from "@supabase/supabase-js";

envPkg.loadEnvConfig(process.cwd());

const manifestPath = process.argv[2];
const apply = process.argv.includes("--apply");
if (!manifestPath) {
  throw new Error("usage: sync-missing-product-images.mjs MANIFEST.json [--apply]");
}

const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
const sheetImages = new Map((manifest.images ?? []).map((image) => [image.product_code, image]));
const wixCatalog = JSON.parse(await fs.readFile(new URL("../src/lib/website/wix-products.json", import.meta.url), "utf8"));

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const [{ data: products, error: productsError }, { data: gallery, error: galleryError }] = await Promise.all([
  db.from("products").select("id,product_code,product_name,main_image_url,status").order("product_code"),
  db.from("product_images").select("product_id,image_url"),
]);
if (productsError || galleryError) throw productsError ?? galleryError;

const galleryProductIds = new Set(gallery.map((image) => image.product_id));
const visiblyMissing = products.filter((product) => {
  const legacyImages = wixCatalog[product.product_code]?.images ?? [];
  return !product.main_image_url && !galleryProductIds.has(product.id) && legacyImages.length === 0;
});
const ready = visiblyMissing.filter((product) => sheetImages.has(product.product_code));
const missingFromSheet = visiblyMissing
  .filter((product) => !sheetImages.has(product.product_code))
  .map((product) => ({ product_code: product.product_code, product_name: product.product_name }));

console.log(JSON.stringify({
  mode: apply ? "apply" : "dry-run",
  websiteProducts: products.length,
  sheetImages: sheetImages.size,
  visiblyMissing: visiblyMissing.length,
  readyToUpload: ready.length,
  missingFromSheet,
  uploadCodes: ready.map((product) => product.product_code),
}, null, 2));

if (!apply) process.exit(0);

const bucket = db.storage.from("product-images");
const uploaded = [];
for (const product of ready) {
  const source = sheetImages.get(product.product_code);
  const bytes = await fs.readFile(source.file);
  if (bytes.length > 1024 * 1024) throw new Error(`image exceeds 1 MB: ${product.product_code}`);
  if (path.extname(source.file).toLowerCase() !== ".webp") throw new Error(`unexpected image format: ${product.product_code}`);

  const objectPath = `sheet-import/2026-11-09/${product.product_code}.webp`;
  const { error: uploadError } = await bucket.upload(objectPath, bytes, {
    contentType: "image/webp",
    upsert: true,
  });
  if (uploadError) throw uploadError;

  const imageUrl = bucket.getPublicUrl(objectPath).data.publicUrl;
  const { error: imageRowError } = await db.from("product_images").insert({
    product_id: product.id,
    image_url: imageUrl,
    sort_order: 0,
  });
  if (imageRowError) throw imageRowError;

  const { error: productError } = await db
    .from("products")
    .update({ main_image_url: imageUrl })
    .eq("id", product.id)
    .is("main_image_url", null);
  if (productError) throw productError;
  uploaded.push(product.product_code);
}

console.log(JSON.stringify({ uploaded: uploaded.length, uploadedCodes: uploaded }));
