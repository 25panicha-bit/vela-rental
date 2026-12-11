import fs from "node:fs/promises";
import envPkg from "@next/env";
import { createClient } from "@supabase/supabase-js";

envPkg.loadEnvConfig(process.cwd());

const sourcePath = process.argv[2];
const apply = process.argv.includes("--apply");
if (!sourcePath) {
  throw new Error("usage: sync-rental-prices-from-json.mjs FILE.json [--apply]");
}

const source = JSON.parse(await fs.readFile(sourcePath, "utf8"));
const products = Array.isArray(source.products) ? source.products : [];
const seenCodes = new Set();
const duplicateCodes = [];
for (const product of products) {
  if (seenCodes.has(product.product_code)) duplicateCodes.push(product.product_code);
  seenCodes.add(product.product_code);
}
if (duplicateCodes.length > 0) {
  throw new Error(`duplicate product codes in source: ${duplicateCodes.join(", ")}`);
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: existing, error: existingError } = await db
  .from("products")
  .select("id,product_code,product_name,rental_1_day,rental_3_day,rental_5_day");
if (existingError) throw existingError;

const existingByCode = new Map(existing.map((row) => [row.product_code, row]));
const missingInWebsite = products
  .filter((product) => !existingByCode.has(product.product_code))
  .map((product) => product.product_code);
const missingInSheet = existing
  .filter((product) => !seenCodes.has(product.product_code))
  .map((product) => product.product_code);

const numericPrice = (value, field, code) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) {
    throw new Error(`invalid ${field} for ${code}`);
  }
  return numeric;
};

const changes = products.flatMap((sourceProduct) => {
  const websiteProduct = existingByCode.get(sourceProduct.product_code);
  if (!websiteProduct) return [];
  const next = {
    rental_1_day: numericPrice(sourceProduct.rental_1_day, "rental_1_day", sourceProduct.product_code),
    rental_3_day: numericPrice(sourceProduct.rental_3_day, "rental_3_day", sourceProduct.product_code),
    rental_5_day: numericPrice(sourceProduct.rental_5_day, "rental_5_day", sourceProduct.product_code),
  };
  const previous = {
    rental_1_day: Number(websiteProduct.rental_1_day),
    rental_3_day: Number(websiteProduct.rental_3_day),
    rental_5_day: Number(websiteProduct.rental_5_day),
  };
  if (
    previous.rental_1_day === next.rental_1_day &&
    previous.rental_3_day === next.rental_3_day &&
    previous.rental_5_day === next.rental_5_day
  ) {
    return [];
  }
  return [{
    id: websiteProduct.id,
    product_code: sourceProduct.product_code,
    product_name: websiteProduct.product_name,
    previous,
    next,
  }];
});

console.log(JSON.stringify({
  mode: apply ? "apply" : "dry-run",
  sheetProducts: products.length,
  websiteProducts: existing.length,
  missingInWebsite,
  missingInSheet,
  changedProducts: changes.length,
  changes: changes.map(({ id, ...change }) => change),
}, null, 2));

if (!apply) process.exit(0);
if (missingInWebsite.length > 0 || missingInSheet.length > 0) {
  throw new Error("product coverage mismatch; refusing to update prices");
}

for (const change of changes) {
  const { error } = await db
    .from("products")
    .update(change.next)
    .eq("id", change.id)
    .eq("product_code", change.product_code);
  if (error) throw error;
}

console.log(JSON.stringify({ updatedProducts: changes.length }));
