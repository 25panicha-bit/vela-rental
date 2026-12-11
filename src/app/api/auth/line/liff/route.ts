import { NextResponse, type NextRequest } from "next/server";
import { getLoginConfig } from "@/lib/line/config";
import { verifyLineLiffIdToken } from "@/lib/line/login";
import { customerForLineUser } from "@/lib/customer/service";
import {
  cookieOptions,
  CUSTOMER_COOKIE,
  encodeSession,
  SESSION_TTL,
  sessionSecret,
} from "@/lib/customer/session";

function sameOrigin(request: NextRequest) {
  return request.headers.get("origin") === request.nextUrl.origin;
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return Response.json({ ok: false }, { status: 403 });

  const config = getLoginConfig();
  const secret = sessionSecret();
  if (!config || !secret) return Response.json({ ok: false, reason: "unavailable" }, { status: 503 });

  const body = (await request.json().catch(() => null)) as { idToken?: unknown } | null;
  const idToken = typeof body?.idToken === "string" && body.idToken.length <= 4096 ? body.idToken : "";
  if (!idToken) return Response.json({ ok: false, reason: "invalid_token" }, { status: 400 });

  // รับ raw ID token เท่านั้น ไม่รับ userId/name จาก browser และไม่ log token
  const verified = await verifyLineLiffIdToken({ idToken, channelId: config.channelId });
  if (!verified.ok) return Response.json({ ok: false, reason: "invalid_token" }, { status: 401 });

  try {
    const customerId = await customerForLineUser(verified.user);
    const response = NextResponse.json({ ok: true });
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(
      CUSTOMER_COOKIE,
      encodeSession({ cid: customerId, lid: verified.user.userId }, secret),
      cookieOptions(SESSION_TTL),
    );
    return response;
  } catch {
    return Response.json({ ok: false, reason: "customer_session" }, { status: 503 });
  }
}
