import fs from "node:fs/promises";
import envPkg from "@next/env";
import { createClient } from "@supabase/supabase-js";

envPkg.loadEnvConfig(process.cwd());

const sourcePath = process.argv[2];
const apply = process.argv.includes("--apply");
if (!sourcePath) throw new Error("usage: import-inventory-from-json.mjs FILE.json [--apply]");

const source = JSON.parse(await fs.readFile(sourcePath, "utf8"));
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: existing, error: existingError } = await db.from("products").select("id,product_code");
if (existingError) throw existingError;
const existingByCode = new Map(existing.map((row) => [row.product_code, row.id]));
const missing = source.products.filter((product) => !existingByCode.has(product.product_code));

console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", sheetProducts: source.products.length, existing: existing.length, missing: missing.length, missingCodes: missing.map((p) => p.product_code) }));
if (!apply || missing.length === 0) process.exit(0);

const productRows = missing.map(({ cost_price, security_value, source_inventory_row, source_price_row, price_matched_by, ...product }) => product);
const { data: inserted, error: insertError } = await db.from("products").insert(productRows).select("id,product_code");
if (insertError) throw insertError;

const sourceByCode = new Map(missing.map((product) => [product.product_code, product]));
const costRows = inserted.map((product) => {
  const sourceProduct = sourceByCode.get(product.product_code);
  return { product_id: product.id, cost_price: sourceProduct.cost_price, security_value: sourceProduct.security_value };
});
const { error: costsError } = await db.from("product_costs").upsert(costRows);
if (costsError) throw costsError;

console.log(JSON.stringify({ inserted: inserted.length, insertedCodes: inserted.map((p) => p.product_code) }));
