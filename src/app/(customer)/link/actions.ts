"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { redeemLink } from "@/lib/customer/service";
import { verifySignedValue } from "@/lib/customer/signed";
import {
  cookieOptions,
  CUSTOMER_COOKIE,
  encodeSession,
  PENDING_LINK_COOKIE,
  SESSION_TTL,
  sessionSecret,
  type PendingLink,
} from "@/lib/customer/session";

export type ConfirmState = { message?: string; done?: boolean };

const REASON_TEXT: Record<string, string> = {
  phone_mismatch: "เลขท้ายเบอร์ไม่ตรงกับที่ร้านมี",
  locked: "กรอกผิดหลายครั้ง ลิงก์นี้ถูกยกเลิกแล้ว กรุณาขอลิงก์ใหม่จากร้าน",
  used: "ลิงก์นี้ถูกใช้ไปแล้ว",
  expired: "ลิงก์หมดอายุแล้ว กรุณาขอลิงก์ใหม่จากร้าน",
  invalid: "ลิงก์ใช้ไม่ได้ กรุณาขอลิงก์ใหม่จากร้าน",
  customer_already_linked: "ข้อมูลลูกค้านี้ผูกกับบัญชี LINE อื่นอยู่แล้ว กรุณาติดต่อร้าน",
  line_account_in_use: "บัญชี LINE นี้ผูกกับข้อมูลลูกค้าอื่นอยู่แล้ว ร้านจะไม่รวมให้อัตโนมัติ กรุณาติดต่อร้าน",
  unavailable: "ระบบผูกบัญชียังไม่เปิดใช้งาน",
};

// ยืนยันการผูก: userId มาจากคุกกี้ที่เซ็นแล้ว (ได้จาก ID token ที่ตรวจแล้ว) ไม่ใช่จากฟอร์ม
export async function confirmLinkAction(_prev: ConfirmState, formData: FormData): Promise<ConfirmState> {
  const secret = sessionSecret();
  const jar = await cookies();
  const pending = secret ? verifySignedValue<PendingLink>(jar.get(PENDING_LINK_COOKIE)?.value, secret) : null;
  if (!secret || !pending) return { message: "หมดเวลายืนยัน กรุณาเปิดลิงก์จากร้านแล้วเข้าสู่ระบบอีกครั้ง" };
  if (formData.get("confirm") !== "yes") return { message: "กรุณายืนยันว่าเป็นบัญชีของคุณ" };
  const last4Raw = String(formData.get("phoneLast4") ?? "").trim();
  const last4 = /^\d{4}$/.test(last4Raw) ? last4Raw : null;

  const result = await redeemLink(pending.link, { userId: pending.lid, displayName: pending.name, pictureUrl: pending.picture }, last4);
  if (!result.ok) {
    const left = result.reason === "phone_mismatch" && result.attemptsLeft !== undefined ? ` (เหลือ ${result.attemptsLeft} ครั้ง)` : "";
    if (result.reason !== "phone_mismatch") jar.delete(PENDING_LINK_COOKIE);
    return { message: `${REASON_TEXT[result.reason] ?? "ผูกบัญชีไม่สำเร็จ"}${left}` };
  }
  jar.delete(PENDING_LINK_COOKIE);
  jar.set(CUSTOMER_COOKIE, encodeSession({ cid: result.customerId, lid: pending.lid }, secret), cookieOptions(SESSION_TTL));
  redirect("/my-bookings?linked=1");
}
