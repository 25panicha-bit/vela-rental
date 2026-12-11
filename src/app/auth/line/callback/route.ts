import { NextResponse, type NextRequest } from "next/server";
import { getLoginConfig } from "@/lib/line/config";
import { handleCallback } from "@/lib/customer/login-flow";
import { customerForLineUser } from "@/lib/customer/service";
import { signValue } from "@/lib/customer/signed";
import {
  cookieOptions,
  CUSTOMER_COOKIE,
  encodeSession,
  FLOW_TTL,
  LOGIN_FLOW_COOKIE,
  PENDING_LINK_COOKIE,
  SESSION_TTL,
  sessionSecret,
} from "@/lib/customer/session";

// Callback URL ที่ต้องลงทะเบียนใน LINE Login channel: https://<โดเมน>/auth/line/callback
export async function GET(request: NextRequest) {
  const config = getLoginConfig();
  const secret = sessionSecret();
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));
  if (!config || !secret) return go("/my-bookings?login=unavailable");

  const outcome = await handleCallback({
    params: request.nextUrl.searchParams,
    flowCookie: request.cookies.get(LOGIN_FLOW_COOKIE)?.value,
    config,
    secret,
    customerForLineUser,
  });

  let res: NextResponse;
  if (outcome.kind === "signed_in") {
    res = go(outcome.next);
    res.cookies.set(CUSTOMER_COOKIE, encodeSession({ cid: outcome.customerId, lid: outcome.lineUserId }, secret), cookieOptions(SESSION_TTL));
  } else if (outcome.kind === "confirm_link") {
    res = go("/link/confirm");
    res.cookies.set(PENDING_LINK_COOKIE, signValue(outcome.pending, secret, FLOW_TTL), cookieOptions(FLOW_TTL));
  } else {
    // บันทึกเฉพาะเหตุผล (ไม่มี code/token/userId)
    console.warn("[line-login] callback rejected:", outcome.reason);
    res = go(`/my-bookings?login=${outcome.reason}`);
  }
  res.cookies.delete(LOGIN_FLOW_COOKIE); // ใช้ state/nonce ได้ครั้งเดียว
  return res;
}
