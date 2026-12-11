"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/staff";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendDeliveryQuoteNotification } from "@/lib/line/delivery-quote-notification";
import { getIdentityAttachmentState, recordIdentityAttachment } from "@/lib/bookings/identity-attachment";
import {
  cancelBookingAsStaff,
  createBookingAsStaff,
  createCustomerLink,
  createCustomer,
  extendDeadline,
  findRecentBooking,
  previewBooking,
  recordLineIdentityReview,
  recordPayment,
  searchCustomers,
  type ActionResult,
  type BookingPreview,
  type CreateResult,
  type CustomerSummary,
} from "@/lib/bookings/admin-service";
import {
  applyDepositAsAdmin,
  holdDepositAsAdmin,
  recordRentRefund,
  refundDepositAsAdmin,
  releaseDepositHoldAsAdmin,
} from "@/lib/bookings/refund-service";
import {
  isUuid,
  parseBaht,
  parseBookingDraft,
  parseDepositCharge,
  parseRefundInput,
  type DraftInput,
} from "@/lib/bookings/validation";

// ทุก action ตรวจสิทธิ์พนักงานในชั้น service และตรวจข้อมูลซ้ำที่นี่ (ไม่เชื่อค่าจากหน้าจอ)

function failure(e: unknown) {
  return e instanceof Error ? e.message : "เกิดข้อผิดพลาด กรุณาลองใหม่";
}

export async function quoteDeliveryRequestAction(form: FormData) {
  const staff = await requireStaff();
  if (staff.role !== "admin") redirect("/admin/bookings?shipping=forbidden");
  const requestId = form.get("requestId");
  const fee = parseBaht(form.get("fee"), { required: true });
  if (!isUuid(requestId) || fee === null || !Number.isFinite(fee) || fee > 99999999.99) {
    redirect("/admin/bookings?shipping=invalid#delivery-requests");
  }
  const db = createSupabaseAdminClient();
  const { data: notificationId, error } = await db.rpc("quote_delivery_request_and_notify", {
    p_request_id: requestId, p_staff_id: staff.userId, p_fee: fee,
  });
  if (error || !notificationId) redirect("/admin/bookings?shipping=error#delivery-requests");
  const sent = await sendDeliveryQuoteNotification(db, notificationId).catch(() => false);
  redirect(`/admin/bookings?shipping=${sent ? "sent" : "saved"}#delivery-requests`);
}

export async function searchCustomersAction(q: string): Promise<CustomerSummary[]> {
  return searchCustomers(String(q ?? "").slice(0, 100));
}

export async function recordLineIdentityReviewAction(customerId: string, reviewedWithConsent: boolean, attachment?: FormData): Promise<ActionResult> {
  if (!isUuid(customerId)) return { ok: false, message: "ไม่พบลูกค้า" };
  if (reviewedWithConsent !== true) return { ok: false, message: "กรุณายืนยันว่าตรวจบัตรแล้วและลูกค้ายินยอม" };
  try {
    const file = attachment?.get("document");
    if (file instanceof File) return await recordIdentityAttachment(customerId, file);
    if (typeof file === "string") return { ok: false, message: "กรุณาเลือกไฟล์รูปหน้าบัตร" };
    return await recordLineIdentityReview(customerId);
  } catch (e) {
    return { ok: false, message: failure(e) };
  }
}

export async function identityAttachmentStateAction(customerId: string) {
  if (!isUuid(customerId)) return { ok: false as const };
  try {
    return { ok: true as const, state: await getIdentityAttachmentState(customerId) };
  } catch {
    return { ok: false as const };
  }
}

export async function createCustomerAction(input: {
  name: string;
  phone: string;
  instagram: string;
  notes: string;
  allowDuplicate: boolean;
}) {
  try {
    return await createCustomer({
      name: String(input.name ?? ""),
      phone: String(input.phone ?? ""),
      instagram: String(input.instagram ?? ""),
      notes: String(input.notes ?? ""),
      allowDuplicate: input.allowDuplicate === true,
    });
  } catch (e) {
    return { error: failure(e) };
  }
}

export async function previewBookingAction(
  input: DraftInput,
): Promise<{ preview: BookingPreview } | { errors: string[] }> {
  const parsed = parseBookingDraft(input);
  if (!parsed.ok) return { errors: parsed.errors };
  try {
    return { preview: await previewBooking(parsed.draft) };
  } catch (e) {
    return { errors: [failure(e)] };
  }
}

export async function createBookingAction(input: DraftInput): Promise<CreateResult> {
  const parsed = parseBookingDraft(input);
  if (!parsed.ok) return { ok: false, message: parsed.errors.join(" · ") };
  try {
    return await createBookingAsStaff(parsed.draft);
  } catch (e) {
    return { ok: false, message: failure(e) };
  }
}

// ใช้เมื่อการบันทึกครั้งก่อนไม่ได้รับคำตอบ: หาการจองเดิมก่อนให้กดบันทึกซ้ำ
export async function findRecentBookingAction(input: DraftInput) {
  const parsed = parseBookingDraft(input);
  if (!parsed.ok) return null;
  return findRecentBooking(parsed.draft);
}

export async function recordPaymentAction(
  bookingId: string, amount: string, verifiedInBank: boolean, attachment?: FormData, expectedPaid?: number,
): Promise<ActionResult> {
  if (!isUuid(bookingId)) return { ok: false, message: "ไม่พบการจอง" };
  try {
    const file = attachment?.get("slip");
    if (typeof file === "string") return { ok: false, message: "กรุณาเลือกไฟล์รูปสลิป" };
    const result = await recordPayment(bookingId, parseBaht(amount, { required: true }), verifiedInBank === true, file ?? undefined, expectedPaid);
    if (result.ok) refresh();
    return result;
  } catch (e) {
    return { ok: false, message: failure(e) };
  }
}

export async function extendDeadlineAction(bookingId: string, newDeadlineIso: string): Promise<ActionResult> {
  if (!isUuid(bookingId)) return { ok: false, message: "ไม่พบการจอง" };
  try {
    const result = await extendDeadline(bookingId, String(newDeadlineIso));
    if (result.ok) refresh();
    return result;
  } catch (e) {
    return { ok: false, message: failure(e) };
  }
}

export async function cancelBookingAction(bookingId: string, reason: string): Promise<ActionResult> {
  if (!isUuid(bookingId)) return { ok: false, message: "ไม่พบการจอง" };
  try {
    const result = await cancelBookingAsStaff(bookingId, String(reason ?? "").slice(0, 500));
    if (result.ok) refresh();
    return result;
  } catch (e) {
    return { ok: false, message: failure(e) };
  }
}

// ---------------------------------------------------------------------
// Refunds (admin only — checked in the service and again in the database)
// ---------------------------------------------------------------------
export type RefundFormInput = {
  amount?: unknown;
  reference?: unknown;
  idempotencyKey?: unknown;
  note?: unknown;
  transferred?: unknown;
};

async function runMoney(bookingId: string, fn: () => Promise<ActionResult>): Promise<ActionResult> {
  if (!isUuid(bookingId)) return { ok: false, message: "ไม่พบการจอง" };
  try {
    const result = await fn();
    if (result.ok) refresh();
    return result;
  } catch (e) {
    return { ok: false, message: failure(e) };
  }
}

export async function recordRentRefundAction(bookingId: string, input: RefundFormInput): Promise<ActionResult> {
  return runMoney(bookingId, async () => {
    const parsed = parseRefundInput(input ?? {});
    return parsed.ok ? recordRentRefund(bookingId, parsed.value) : { ok: false, message: parsed.message };
  });
}

export async function refundDepositAction(bookingId: string, input: RefundFormInput): Promise<ActionResult> {
  return runMoney(bookingId, async () => {
    const parsed = parseRefundInput(input ?? {});
    return parsed.ok ? refundDepositAsAdmin(bookingId, parsed.value) : { ok: false, message: parsed.message };
  });
}

export async function applyDepositAction(
  bookingId: string,
  input: { amount?: unknown; chargeType?: unknown; reason?: unknown; idempotencyKey?: unknown },
): Promise<ActionResult> {
  return runMoney(bookingId, async () => {
    const parsed = parseDepositCharge(input ?? {});
    return parsed.ok ? applyDepositAsAdmin(bookingId, parsed.value) : { ok: false, message: parsed.message };
  });
}

export async function holdDepositAction(bookingId: string, reason: string): Promise<ActionResult> {
  return runMoney(bookingId, () => holdDepositAsAdmin(bookingId, String(reason ?? "").slice(0, 500)));
}

export async function releaseDepositHoldAction(bookingId: string, reason: string): Promise<ActionResult> {
  return runMoney(bookingId, () => releaseDepositHoldAsAdmin(bookingId, String(reason ?? "").slice(0, 500)));
}

// ลิงก์ผูก LINE: พนักงานทุกคนสร้างได้ (ไม่ใช่งานเงิน) — ตรวจสิทธิ์พนักงานใน service + ในฐานข้อมูล
export async function createCustomerLinkAction(
  bookingId: string,
): Promise<{ ok: true; url: string; expiresAt: string } | { ok: false; message: string }> {
  if (!isUuid(bookingId)) return { ok: false, message: "ไม่พบการจอง" };
  try {
    const r = await createCustomerLink(bookingId);
    if (!r.ok) return r;
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    const base = process.env.APP_BASE_URL?.trim() || `${proto}://${host}`;
    return { ok: true, url: `${base}/link?token=${r.token}`, expiresAt: r.expiresAt };
  } catch (e) {
    return { ok: false, message: failure(e) };
  }
}
