import { NextResponse, type NextRequest } from "next/server";
import { CUSTOMER_COOKIE, PENDING_LINK_COOKIE } from "@/lib/customer/session";

// ออกจากระบบฝั่งลูกค้า (POST เท่านั้น กันลิงก์หลอกให้ออกจากระบบ) — ไม่กระทบ session พนักงาน
export async function POST(request: NextRequest) {
  const res = NextResponse.redirect(new URL("/my-bookings", request.url), 303);
  res.cookies.delete(CUSTOMER_COOKIE);
  res.cookies.delete(PENDING_LINK_COOKIE);
  return res;
}
