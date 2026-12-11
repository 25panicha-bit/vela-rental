import type { NextConfig } from "next";

// รูปสินค้าอนุญาตเฉพาะ bucket สาธารณะ product-images ของโปรเจกต์ Supabase นี้เท่านั้น
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const nextConfig: NextConfig = {
  cacheComponents: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
    ] }];
  },
  // สินค้าหนึ่งโพสต์เพิ่มรูปพร้อมกันได้หลายรูป (ตรวจซ้ำว่ารูปละไม่เกิน 1 MB)
  experimental: { serverActions: { bodySizeLimit: "22mb" } },
  images: {
    remotePatterns: supabaseUrl
      ? [new URL(`${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/product-images/**`)]
      : [],
  },
  partialPrefetching: true,
  // ลิงก์ตัวอย่างดีไซน์เดิม → หน้าสินค้าจริง (query วันที่ติดไปด้วยอัตโนมัติ)
  async redirects() {
    return [{ source: "/preview/product/:code", destination: "/product/:code", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
