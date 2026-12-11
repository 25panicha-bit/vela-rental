// ค่าที่เปิดเผยได้ (ใช้ได้ทั้งเบราว์เซอร์และเซิร์ฟเวอร์) — secret key อยู่ใน admin.ts เท่านั้น
export function getSupabasePublicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copy .env.local.example to .env.local and fill it in.",
    );
  }
  return { url, publishableKey };
}
