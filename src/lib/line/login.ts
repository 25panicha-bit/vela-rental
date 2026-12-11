import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { LoginConfig } from "./config";

// LINE Login (คนละ channel กับ Messaging API) — OpenID Connect + PKCE
//   1) /auth/line/start สร้าง state (กัน CSRF), nonce (กันใช้ token ซ้ำ), code_verifier (PKCE) เก็บในคุกกี้ที่เซ็นแล้ว
//   2) LINE ส่งกลับมาที่ callback พร้อม code + state → ตรวจ state ก่อนแลก code
//   3) แลก code เป็น token ฝั่งเซิร์ฟเวอร์ (มี channel secret) → ตรวจ ID token กับ LINE + ตรวจ iss/aud/exp/nonce เอง
// ใช้ userId (sub) ที่ตรวจแล้วเท่านั้นในการระบุลูกค้า — ห้ามใช้ชื่อ LINE
// ต้องอยู่ provider เดียวกับ Messaging API channel (Pani) ไม่งั้น userId จะไม่ตรงกับที่ OA ใช้ส่งข้อความ
// เอกสาร: developers.line.biz/en/docs/line-login/integrate-line-login/ , /verify-id-token/

export const LINE_AUTHORIZE_URL = "https://access.line.me/oauth2/v2.1/authorize";
export const LINE_TOKEN_URL = "https://api.line.me/oauth2/v2.1/token";
export const LINE_VERIFY_URL = "https://api.line.me/oauth2/v2.1/verify";

const b64url = (buf: Buffer) => buf.toString("base64url");

export function newLoginSecrets() {
  const codeVerifier = b64url(randomBytes(48)); // 64 ตัว (PKCE กำหนด 43–128)
  return {
    state: randomBytes(24).toString("hex"),
    nonce: randomBytes(24).toString("hex"),
    codeVerifier,
    codeChallenge: b64url(createHash("sha256").update(codeVerifier).digest()),
  };
}

// openid + profile เท่านั้น (ไม่ขอ email) · bot_prompt=aggressive ชวนเพิ่มเพื่อน OA ที่ผูกกับ channel ไว้
export function buildAuthorizeUrl(config: LoginConfig, s: { state: string; nonce: string; codeChallenge: string }) {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: config.channelId,
    redirect_uri: config.redirectUri,
    state: s.state,
    scope: "openid profile",
    nonce: s.nonce,
    bot_prompt: "aggressive",
    code_challenge: s.codeChallenge,
    code_challenge_method: "S256",
    ui_locales: "th-TH",
  });
  return `${LINE_AUTHORIZE_URL}?${q.toString()}`;
}

export async function exchangeCodeForIdToken(
  input: { code: string; codeVerifier: string; config: LoginConfig },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; idToken: string } | { ok: false; reason: string }> {
  let res: Response;
  try {
    res = await fetchImpl(LINE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: input.code,
        redirect_uri: input.config.redirectUri,
        client_id: input.config.channelId,
        client_secret: input.config.channelSecret,
        code_verifier: input.codeVerifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, reason: "network error" };
  }
  if (!res.ok) return { ok: false, reason: `token exchange failed (HTTP ${res.status})` };
  const body = (await res.json().catch(() => null)) as { id_token?: unknown } | null;
  if (!body || typeof body.id_token !== "string") return { ok: false, reason: "no id_token (is openid scope enabled?)" };
  // access_token / refresh_token ไม่ได้ใช้และไม่เก็บ
  return { ok: true, idToken: body.id_token };
}

export type VerifiedLineUser = { userId: string; displayName: string | null; pictureUrl: string | null };

async function verifyIdTokenClaims(
  input: { idToken: string; channelId: string; nonce?: string },
  fetchImpl: typeof fetch = fetch,
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
): Promise<{ ok: true; user: VerifiedLineUser } | { ok: false; reason: string }> {
  if (!input.idToken) return { ok: false, reason: "missing token" };
  let res: Response;
  try {
    const body = new URLSearchParams({ id_token: input.idToken, client_id: input.channelId });
    if (input.nonce) body.set("nonce", input.nonce);
    res = await fetchImpl(LINE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, reason: "network error" };
  }
  if (!res.ok) return { ok: false, reason: `verify failed (HTTP ${res.status})` };
  const claims = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!claims) return { ok: false, reason: "invalid response" };
  if (claims.iss !== "https://access.line.me") return { ok: false, reason: "wrong issuer" };
  if (claims.aud !== input.channelId) return { ok: false, reason: "wrong audience" };
  if (typeof claims.exp !== "number" || claims.exp <= nowSeconds()) return { ok: false, reason: "expired" };
  if (input.nonce && claims.nonce !== input.nonce) return { ok: false, reason: "nonce mismatch" };
  if (typeof claims.sub !== "string" || !/^U[0-9a-f]{32}$/.test(claims.sub)) return { ok: false, reason: "invalid user id" };
  return {
    ok: true,
    user: {
      userId: claims.sub,
      // ชื่อ/รูปใช้แสดงผลเท่านั้น ไม่ใช้ระบุตัวตน
      displayName: typeof claims.name === "string" ? claims.name.slice(0, 100) : null,
      pictureUrl: typeof claims.picture === "string" && claims.picture.startsWith("https://") ? claims.picture : null,
    },
  };
}

export async function verifyLineIdToken(
  input: { idToken: string; nonce: string; channelId: string },
  fetchImpl: typeof fetch = fetch,
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
) {
  if (!input.nonce) return { ok: false as const, reason: "missing token or nonce" };
  return verifyIdTokenClaims(input, fetchImpl, nowSeconds);
}

// LIFF SDK จัดการ login flow ให้แล้ว; server ยังตรวจ raw ID token กับ LINE และตรวจ channel/issuer/expiry/sub ซ้ำ
export function verifyLineLiffIdToken(
  input: { idToken: string; channelId: string },
  fetchImpl: typeof fetch = fetch,
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
) {
  return verifyIdTokenClaims(input, fetchImpl, nowSeconds);
}
