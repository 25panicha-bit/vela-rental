import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { LoginConfig } from "@/lib/line/config";
import { buildAuthorizeUrl, exchangeCodeForIdToken, newLoginSecrets, verifyLineIdToken, type VerifiedLineUser } from "@/lib/line/login";
import { signValue, verifySignedValue } from "./signed";
import { FLOW_TTL, safeNextPath, type LoginFlow, type PendingLink } from "./session";

// ขั้นตอนล็อกอิน LINE (แยกจาก route เพื่อทดสอบได้โดยไม่ต้องมีเซิร์ฟเวอร์/LINE จริง)

export function startLogin(input: { config: LoginConfig; secret: string; link?: string | null; next?: string | null }) {
  const s = newLoginSecrets();
  const link = input.link && /^[0-9a-f]{64}$/.test(input.link) ? input.link : undefined;
  const flow: LoginFlow = { state: s.state, nonce: s.nonce, verifier: s.codeVerifier, link, next: safeNextPath(input.next) };
  return {
    redirectUrl: buildAuthorizeUrl(input.config, s),
    flowCookie: signValue(flow, input.secret, FLOW_TTL),
  };
}

const sameString = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export type CallbackOutcome =
  | { kind: "signed_in"; customerId: string; lineUserId: string; next: string }
  | { kind: "confirm_link"; pending: PendingLink }
  | { kind: "error"; reason: "cancelled" | "expired_flow" | "state_mismatch" | "exchange_failed" | "invalid_token" };

export async function handleCallback(input: {
  params: URLSearchParams;
  flowCookie: string | undefined;
  config: LoginConfig;
  secret: string;
  customerForLineUser: (user: VerifiedLineUser) => Promise<string>;
  fetchImpl?: typeof fetch;
}): Promise<CallbackOutcome> {
  const flow = verifySignedValue<LoginFlow>(input.flowCookie, input.secret);
  if (input.params.get("error")) return { kind: "error", reason: "cancelled" };
  if (!flow) return { kind: "error", reason: "expired_flow" };
  // CSRF: state ที่ LINE ส่งกลับต้องตรงกับที่เราสร้างไว้ในคุกกี้ของเบราว์เซอร์นี้ ก่อนแลก code
  const state = input.params.get("state") ?? "";
  if (!sameString(state, flow.state)) return { kind: "error", reason: "state_mismatch" };
  const code = input.params.get("code");
  if (!code) return { kind: "error", reason: "exchange_failed" };

  const token = await exchangeCodeForIdToken({ code, codeVerifier: flow.verifier, config: input.config }, input.fetchImpl);
  if (!token.ok) return { kind: "error", reason: "exchange_failed" };
  const verified = await verifyLineIdToken(
    { idToken: token.idToken, nonce: flow.nonce, channelId: input.config.channelId },
    input.fetchImpl,
  );
  if (!verified.ok) return { kind: "error", reason: "invalid_token" };

  // มีลิงก์ผูกบัญชี → ยังไม่ผูก ให้ลูกค้ายืนยันก่อน (+ เลขท้ายเบอร์ ถ้าร้านมีเบอร์)
  if (flow.link) {
    return {
      kind: "confirm_link",
      pending: { lid: verified.user.userId, name: verified.user.displayName, picture: verified.user.pictureUrl, link: flow.link },
    };
  }
  const customerId = await input.customerForLineUser(verified.user);
  return { kind: "signed_in", customerId, lineUserId: verified.user.userId, next: safeNextPath(flow.next) };
}
