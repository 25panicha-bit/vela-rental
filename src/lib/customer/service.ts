import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { VerifiedLineUser } from "@/lib/line/login";

// งานฝั่งลูกค้าที่ต้องใช้สิทธิ์เซิร์ฟเวอร์ (service role) — ทุกฟังก์ชันรับ customer id จาก session ที่เซ็นแล้วเท่านั้น
// ไม่รับ customer id จากฟอร์ม/URL

function isMissingFunction(error: { code?: string; message: string }) {
  return error.code === "PGRST202" || /could not find the function/i.test(error.message);
}

export type LinkPreview =
  | { status: "valid"; maskedName: string; needsPhoneCheck: boolean; expiresAt: string }
  | { status: "invalid" | "used" | "expired" | "unavailable" };

export async function previewLink(token: string): Promise<LinkPreview> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { status: "invalid" };
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("preview_customer_link_token", { p_token: token });
  if (error) {
    if (isMissingFunction(error)) return { status: "unavailable" }; // migration ยังไม่ได้ push → ปิดไว้
    throw new Error(`Could not check link: ${error.message}`);
  }
  const d = data as { status: string; masked_name?: string; needs_phone_check?: boolean; expires_at?: string };
  if (d.status === "valid") {
    return { status: "valid", maskedName: d.masked_name ?? "", needsPhoneCheck: Boolean(d.needs_phone_check), expiresAt: d.expires_at ?? "" };
  }
  return { status: d.status === "used" || d.status === "expired" ? d.status : "invalid" };
}

export type RedeemResult =
  | { ok: true; customerId: string }
  | {
      ok: false;
      reason:
        | "invalid"
        | "used"
        | "expired"
        | "phone_mismatch"
        | "locked"
        | "customer_already_linked"
        | "line_account_in_use"
        | "unavailable";
      attemptsLeft?: number;
    };

// lineUserId มาจาก ID token ที่ตรวจแล้ว (เก็บในคุกกี้ที่เซ็นแล้ว) — ไม่ใช่จากฟอร์ม
export async function redeemLink(token: string, user: VerifiedLineUser, phoneLast4: string | null): Promise<RedeemResult> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("redeem_customer_link_token", {
    p_token: token,
    p_line_user_id: user.userId,
    p_display_name: user.displayName ?? "",
    p_picture_url: user.pictureUrl ?? undefined,
    p_phone_last4: phoneLast4 ?? undefined,
  });
  if (error) {
    if (isMissingFunction(error)) return { ok: false, reason: "unavailable" };
    throw new Error(`Could not link account: ${error.message}`);
  }
  const d = data as { ok: boolean; customer_id?: string; reason?: string; attempts_left?: number };
  if (d.ok && d.customer_id) return { ok: true, customerId: d.customer_id };
  return { ok: false, reason: (d.reason ?? "invalid") as Exclude<RedeemResult, { ok: true }>["reason"], attemptsLeft: d.attempts_left };
}

// ล็อกอินครั้งแรกโดยไม่มีลิงก์ → สร้างลูกค้าใหม่จาก userId ที่ตรวจแล้ว (ไม่จับคู่จากชื่อ/เบอร์)
export async function customerForLineUser(user: VerifiedLineUser): Promise<string> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("upsert_line_customer", {
    p_line_user_id: user.userId,
    p_display_name: user.displayName ?? "",
    p_picture_url: user.pictureUrl ?? undefined,
  });
  if (error) throw new Error(`Could not sign in: ${error.message}`);
  return data as string;
}

export type MyBooking = {
  id: string;
  booking_number: string;
  status: string;
  payment_status: string;
  payment_deadline: string | null;
  total_due: number | null;
  delivery_method: string;
  booking_items: { rental_start: string; rental_end: string; products: { product_code: string; product_name: string; main_image_url: string | null } | null }[];
};

// การจองของลูกค้าคนที่ล็อกอินอยู่เท่านั้น (กรองด้วย customer id จาก session)
// คืนเฉพาะคอลัมน์ที่ลูกค้าควรเห็น (ไม่มีโน้ตภายใน/ข้อมูลยืนยันตัวตน)
export async function listMyBookings(customerId: string): Promise<MyBooking[]> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("bookings")
    .select(
      "id, booking_number, status, payment_status, payment_deadline, total_due, delivery_method, booking_items ( rental_start, rental_end, products ( product_code, product_name, main_image_url ) )",
    )
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`Could not load bookings: ${error.message}`);
  return data as MyBooking[];
}

export async function getCustomerLineName(customerId: string): Promise<string | null> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.from("customers").select("line_display_name, name").eq("id", customerId).maybeSingle();
  if (error) throw new Error(`Could not load profile: ${error.message}`);
  return data ? data.line_display_name || data.name || null : null;
}

export type MemberSummary = {
  tier: { code: string; name: string };
  available_points: number;
  pending_points: number;
  lifetime_eligible_spend: number;
  next_tier: { code: string; name: string; minimum_lifetime_spend: number; amount_remaining: number } | null;
};

export async function getMemberSummary(customerId: string): Promise<MemberSummary> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("get_member_summary", { p_customer_id: customerId });
  if (error || !data) {
    // ลูกค้าเก่าที่สร้างก่อนเปิด Membership ยังเข้าหน้าโปรไฟล์ได้โดยไม่ทำให้หน้าเว็บล่ม
    return {
      tier: { code: "MEMBER", name: "VELA MEMBER" },
      available_points: 0,
      pending_points: 0,
      lifetime_eligible_spend: 0,
      next_tier: { code: "MUSE", name: "VELA MUSE", minimum_lifetime_spend: 5000, amount_remaining: 5000 },
    };
  }
  const summary = data as unknown as MemberSummary;
  return {
    ...summary,
    available_points: Number(summary.available_points) || 0,
    pending_points: Number(summary.pending_points) || 0,
    lifetime_eligible_spend: Number(summary.lifetime_eligible_spend) || 0,
  };
}
