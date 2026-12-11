import { NextResponse, type NextRequest } from "next/server";
import { getLoginConfig } from "@/lib/line/config";
import { startLogin } from "@/lib/customer/login-flow";
import { cookieOptions, FLOW_TTL, LOGIN_FLOW_COOKIE, sessionSecret } from "@/lib/customer/session";

// เริ่มล็อกอิน LINE: /auth/line/start?next=/my-bookings  หรือ  ?link=<รหัสลิงก์ผูกบัญชี>
export async function GET(request: NextRequest) {
  const config = getLoginConfig();
  const secret = sessionSecret();
  if (!config || !secret) {
    return NextResponse.redirect(new URL("/my-bookings?login=unavailable", request.url));
  }
  const { redirectUrl, flowCookie } = startLogin({
    config,
    secret,
    link: request.nextUrl.searchParams.get("link"),
    next: request.nextUrl.searchParams.get("next"),
  });
  const res = NextResponse.redirect(redirectUrl);
  res.cookies.set(LOGIN_FLOW_COOKIE, flowCookie, cookieOptions(FLOW_TTL));
  return res;
}
