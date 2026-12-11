import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { liffCallbackUrl } from "@/lib/line/liff";

// Proxy (Next.js 16 เปลี่ยนชื่อจาก Middleware) ทำ 2 อย่างกับทุกหน้า /admin:
//   1) ต่ออายุ session ของ Supabase และเขียน cookie ใหม่กลับไป
//   2) ด่านแรกแบบเร็ว: ยังไม่ล็อกอิน → ส่งไปหน้า /admin/login
// การตรวจสิทธิ์จริง (เป็นพนักงานหรือไม่) ทำในแต่ละหน้าและ Server Action ผ่าน src/lib/auth/staff.ts
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/") {
    const target = liffCallbackUrl(new URL(request.url));
    return target
      ? NextResponse.redirect(target, { headers: { "Cache-Control": "no-store" } })
      : NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const { url, publishableKey } = getSupabasePublicEnv();

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        // คำตอบที่มี cookie ล็อกอินห้ามถูก cache (กันส่ง session ของคนหนึ่งให้อีกคน)
        Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // ตรวจลายเซ็น token และต่ออายุถ้าใกล้หมด (ห้ามมีโค้ดอื่นคั่นระหว่างสร้าง client กับบรรทัดนี้)
  const { data } = await supabase.auth.getClaims();

  // หน้าที่เปิดได้โดยยังไม่ล็อกอิน
  const isPublicAdminPage = ["/admin/login", "/admin/forgot-password"].includes(request.nextUrl.pathname);
  if (!data?.claims && !isPublicAdminPage) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/admin/login";
    loginUrl.search = "";
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  matcher: [
    "/admin",
    "/admin/:path*",
    { source: "/", has: [{ type: "query", key: "liffRedirectUri" }] },
  ],
};
