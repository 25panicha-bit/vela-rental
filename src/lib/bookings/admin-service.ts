import "server-only";
import { requireStaff, type CurrentStaff } from "@/lib/auth/staff";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addDays, type IsoDate } from "@/lib/calendar/dates";
import { rangeProblem, rentalDays, UNAVAILABLE_REASON_TEXT } from "@/lib/availability/rules";
import { checkPaymentAmount, type BookingDraft } from "./validation";
import { ADMIN_PAYMENT_SLIP_BUCKET, adminPaymentSlipObject, newPaymentSlip, preparePaymentSlip } from "./payment-slip";

// การจองโดยพนักงาน — ทุกฟังก์ชันตรวจสิทธิ์ก่อนเสมอ
// ฟังก์ชันการจอง/การเงินในฐานข้อมูลเรียกได้เฉพาะ service_role → ใช้ admin client หลัง requireStaff() เท่านั้น

// ---------------------------------------------------------------------
// Errors from the database → Thai messages
// ---------------------------------------------------------------------
const DB_ERRORS: Record<string, string> = {
  VELA_UNAVAILABLE: "ชุดนี้ไม่ว่างในช่วงที่เลือก (อาจเพิ่งถูกจองไป)",
  VELA_TOO_SOON: "เริ่มเร็วเกินไป ไม่ทันส่งชุดก่อนวันเริ่มเช่า",
  VELA_INVALID_DATES: "วันที่ไม่ถูกต้อง",
  VELA_INVALID_INPUT: "ข้อมูลไม่ถูกต้อง",
  VELA_INVALID_STATE: "สถานะของการจองไม่อนุญาตให้ทำรายการนี้",
  VELA_DEADLINE_PASSED: "เลยกำหนดชำระแล้ว ขยายเวลาก่อนบันทึกรับชำระ",
  VELA_NOT_FOUND: "ไม่พบข้อมูล",
  VELA_SECURITY_VALUE_MISSING: "ชุดนี้ยังไม่มีมูลค่าประกัน คิดมัดจำไม่ได้",
  VELA_DEPOSIT_OPTION_DISABLED: "ร้านปิดการวางมัดจำแทนการยืนยันตัวตน ลูกค้าต้องยืนยันตัวตนก่อน",
  VELA_VERIFICATION_CHOICE_REQUIRED: "ลูกค้ายังไม่ยืนยันตัวตน ต้องเลือกวิธีวางมัดจำ",
  VELA_FORBIDDEN: "เฉพาะแอดมินเท่านั้นที่ทำรายการนี้ได้",
  VELA_DEPOSIT_ON_HOLD: "มัดจำอยู่ระหว่างพักการคืน ต้องปลดการพักก่อน",
  VELA_PAYMENT_CHANGED: "ข้อมูลการชำระเปลี่ยนแล้ว กรุณารีเฟรชและตรวจยอดล่าสุดก่อนบันทึก",
  VELA_SLIP_ALREADY_ATTACHED: "รายการที่รอตรวจมีสลิปอยู่แล้ว กรุณาเอาไฟล์ที่เลือกออกเพื่อใช้สลิปเดิม",
  VELA_IDEMPOTENCY_MISMATCH:
    "รายการก่อนหน้าอาจบันทึกสำเร็จไปแล้วด้วยข้อมูลอื่น — ระบบไม่บันทึกซ้ำ กรุณารีเฟรชหน้าเพื่อตรวจยอดล่าสุดก่อนทำใหม่",
};

export function describeDbError(message: string) {
  const code = /^(VELA_[A-Z_]+)/.exec(message)?.[1];
  const detail = message.replace(/^VELA_[A-Z_]+:\s*/, "");
  return code ? `${DB_ERRORS[code] ?? "ทำรายการไม่สำเร็จ"} (${detail})` : `ทำรายการไม่สำเร็จ: ${message}`;
}

// ---------------------------------------------------------------------
// Customers (staff session → RLS "staff read/insert customers")
// ---------------------------------------------------------------------
export type CustomerSummary = {
  id: string;
  name: string;
  phone: string;
  instagram: string;
  line_display_name: string | null;
  identity_verification_status: string;
};

const CUSTOMER_COLUMNS = "id, name, phone, instagram, line_display_name, identity_verification_status";

export async function searchCustomers(q: string): Promise<CustomerSummary[]> {
  await requireStaff();
  const supabase = await createSupabaseServerClient();
  const term = q.replace(/[,()*%\\]/g, " ").trim();
  let query = supabase.from("customers").select(CUSTOMER_COLUMNS).order("created_at", { ascending: false }).limit(20);
  if (term) {
    const p = `%${term}%`;
    query = query.or(`name.ilike.${p},phone.ilike.${p},instagram.ilike.${p},line_display_name.ilike.${p}`);
  }
  const { data, error } = await query;
  if (error) throw new Error(`Could not search customers: ${error.message}`);
  return data;
}

export async function getCustomer(id: string): Promise<CustomerSummary | null> {
  await requireStaff();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("customers").select(CUSTOMER_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load customer: ${error.message}`);
  return data;
}

export async function recordLineIdentityReview(customerId: string): Promise<ActionResult> {
  const staff = await requireStaff();
  if (staff.role !== "admin" || !staff.canViewIdentityDocuments) {
    return { ok: false, message: "เฉพาะแอดมินที่มีสิทธิ์ตรวจบัตรเท่านั้นที่บันทึกผลได้" };
  }
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("record_line_identity_review", { p_customer_id: customerId, p_staff_id: staff.userId });
  if (error) {
    return {
      ok: false,
      message: error.message.startsWith("VELA_INVALID_STATE:")
        ? "มีเอกสารในระบบที่รอตรวจอยู่แล้ว กรุณาตรวจเอกสารนั้นในระบบ"
        : describeDbError(error.message),
    };
  }
  return { ok: true, message: "บันทึกผลตรวจบัตรแล้ว" };
}

// เพิ่มลูกค้าใหม่ — ถ้าเบอร์หรือ IG ซ้ำคนเดิม ให้คืนรายชื่อซ้ำก่อน (ยกเว้นยืนยันว่าเป็นคนละคน)
export async function createCustomer(input: {
  name: string;
  phone: string;
  instagram: string;
  notes: string;
  allowDuplicate: boolean;
}): Promise<{ customer: CustomerSummary } | { duplicates: CustomerSummary[] } | { error: string }> {
  await requireStaff();
  const name = input.name.trim();
  const phone = input.phone.replace(/[^\d+]/g, "");
  const instagram = input.instagram.trim().replace(/^@/, "");
  if (!name) return { error: "กรุณากรอกชื่อลูกค้า" };
  if (!phone && !instagram) return { error: "กรอกเบอร์โทรหรือ Instagram อย่างน้อย 1 อย่าง เพื่อติดต่อลูกค้า" };

  const supabase = await createSupabaseServerClient();
  if (!input.allowDuplicate) {
    const checks = [phone && `phone.eq.${phone}`, instagram && `instagram.ilike.${instagram.replace(/[,()*%\\]/g, "")}`]
      .filter(Boolean)
      .join(",");
    const { data: dupes, error } = await supabase.from("customers").select(CUSTOMER_COLUMNS).or(checks).limit(5);
    if (error) throw new Error(`Could not check duplicates: ${error.message}`);
    if (dupes.length > 0) return { duplicates: dupes };
  }
  const { data, error } = await supabase
    .from("customers")
    .insert({ name, phone, instagram, notes: input.notes.trim().slice(0, 1000) })
    .select(CUSTOMER_COLUMNS)
    .single();
  if (error) return { error: `เพิ่มลูกค้าไม่สำเร็จ: ${error.message}` };
  return { customer: data };
}

// ---------------------------------------------------------------------
// Preview: price, availability, deposit — computed by the database's own functions
// ---------------------------------------------------------------------
export type PreviewLine = {
  productId: string;
  code: string;
  name: string;
  size: string;
  imageUrl: string | null;
  price: number | null;
  problem: string | null; // ข้อความภาษาไทย ถ้าจองไม่ได้
};

export type BookingPreview = {
  customer: CustomerSummary;
  lines: PreviewLine[];
  days: number;
  rentalFee: number;
  discount: number;
  deliveryFee: number;
  deposit: number;
  depositRule: string;
  totalDue: number;
  verificationChoice: "national_id" | null;
  transit: { outboundDays: number; returnTransitDays: number };
  blocking: string[]; // เหตุผลที่ยังบันทึกไม่ได้
};

export async function previewBooking(draft: BookingDraft): Promise<BookingPreview> {
  await requireStaff();
  const db = createSupabaseAdminClient();
  const customer = await getCustomer(draft.customerId);
  if (!customer) throw new Error("ไม่พบลูกค้า");
  const days = rentalDays(draft.start, draft.end);

  const [{ data: settings, error: sErr }, { data: products, error: pErr }, transitRes] = await Promise.all([
    db
      .from("settings")
      .select("require_first_time_verification")
      .single(),
    db
      .from("products")
      .select("id, product_code, product_name, size, main_image_url, status")
      .in("id", draft.productIds),
    db.rpc("default_transit_days", { p_method: draft.delivery }),
  ]);
  if (sErr || pErr || transitRes.error) throw new Error((sErr ?? pErr ?? transitRes.error)!.message);
  const t = (Array.isArray(transitRes.data) ? transitRes.data[0] : transitRes.data) as Record<string, unknown>;
  const transit = {
    outboundDays: Number(t.outbound_days) + (draft.delivery === "messenger" ? draft.messengerOutboundDays : 0),
    returnTransitDays: Number(t.return_transit_days) + (draft.delivery === "messenger" ? draft.messengerReturnDays : 0),
  };
  const extraTransit = draft.delivery === "messenger" && (draft.messengerOutboundDays > 0 || draft.messengerReturnDays > 0);

  const lines: PreviewLine[] = [];
  for (const id of draft.productIds) {
    const p = products.find((x) => x.id === id);
    if (!p) {
      lines.push({ productId: id, code: "?", name: "ไม่พบชุด", size: "", imageUrl: null, price: null, problem: "ไม่พบชุด" });
      continue;
    }
    // 1) กฎเดียวกับตอนบันทึก (สถานะชุด, การจอง/hold ที่กันคิว, ขนส่งตามค่าเริ่มต้น, ทำความสะอาด, ยังไม่คืน, ยังซักไม่เสร็จ)
    const [{ data: reason, error: rErr }, { data: price, error: prErr }] = await Promise.all([
      db.rpc("product_unavailable_reason", { p_product_id: id, p_start: draft.start, p_end: draft.end, p_method: draft.delivery }),
      db.rpc("calculate_rental_price", { p_product_id: id, p_rental_days: days }),
    ]);
    if (rErr || prErr) throw new Error((rErr ?? prErr)!.message);
    let problem = reason ? (UNAVAILABLE_REASON_TEXT[reason] ?? reason) : null;

    // 2) เมสเซนเจอร์ +1 วัน: กันชุดกว้างขึ้น → ตรวจช่วงที่กว้างขึ้นกับปฏิทินจริงของชุด (กฎเดียวกับฐานข้อมูล)
    if (!problem && extraTransit) {
      const buffer = await db.rpc("product_buffer_days", { p_product_id: id });
      const cal = await db.rpc("get_product_calendar", {
        p_product_id: id,
        p_from: addDays(draft.start, -2),
        p_to: addDays(draft.end, 5),
      });
      if (buffer.error || cal.error) throw new Error((buffer.error ?? cal.error)!.message);
      const unavailable = new Set((cal.data ?? []).filter((d) => d.state !== "available").map((d) => d.day));
      const { data: today } = await db.rpc("vela_today");
      const extra = rangeProblem(
        draft.start,
        draft.end,
        { today: today as IsoDate, bufferDays: buffer.data as number, ...transit },
        unavailable,
      );
      if (extra) problem = `${UNAVAILABLE_REASON_TEXT[extra] ?? extra} (เมื่อรวมวันขนส่งเมสเซนเจอร์ที่เพิ่ม)`;
    }
    lines.push({
      productId: id,
      code: p.product_code,
      name: p.product_name,
      size: p.size,
      imageUrl: p.main_image_url,
      price: Number(price),
      problem,
    });
  }

  // ใบจองหลังบ้านใช้การยืนยันตัวตน โดยไม่มีเงินมัดจำ
  const blocking = lines.filter((l) => l.problem).map((l) => `${l.code}: ${l.problem}`);
  let depositRule: string;
  let verificationChoice: "national_id" | null = null;
  if (!settings.require_first_time_verification) {
    depositRule = "ร้านปิดระบบยืนยันตัวตน → ไม่มีมัดจำ";
  } else if (customer.identity_verification_status === "verified") {
    depositRule = "ลูกค้ายืนยันตัวตนแล้ว → ไม่มีมัดจำ";
  } else if (customer.identity_verification_status === "pending") {
    verificationChoice = "national_id";
    depositRule = "ส่งเอกสารแล้ว · ยืนยันการจองได้หลังตรวจบัตรผ่าน";
  } else {
    depositRule = "รอยืนยันตัวตน";
    blocking.push("กรุณาตรวจบัตรและบันทึกผลยืนยันตัวตนก่อนสร้างการจอง");
  }

  const rentalFee = lines.reduce((sum, l) => sum + (l.price ?? 0), 0);
  if (draft.discount > rentalFee) blocking.push("ส่วนลดมากกว่าค่าเช่า");
  return {
    customer,
    lines,
    days,
    rentalFee,
    discount: draft.discount,
    deliveryFee: draft.deliveryFee,
    deposit: 0,
    depositRule,
    totalDue: rentalFee - draft.discount + draft.deliveryFee,
    verificationChoice,
    transit,
    blocking,
  };
}

// ---------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------
export type CreateResult =
  | { ok: true; bookingId: string; bookingNumber: string; totalDue: number }
  | { ok: false; message: string; existing?: { id: string; bookingNumber: string } };

export async function createBookingAsStaff(draft: BookingDraft): Promise<CreateResult> {
  const staff = await requireStaff();
  // ตรวจซ้ำทั้งหมดก่อนบันทึก (ไม่เชื่อผลพรีวิวบนหน้าจอ)
  const preview = await previewBooking(draft);
  if (preview.blocking.length > 0) {
    const existing = await findRecentBooking(draft, staff);
    return { ok: false, message: preview.blocking.join(" · "), existing: existing ?? undefined };
  }

  const db = createSupabaseAdminClient();
  const items = draft.productIds.map((id) => ({
    product_id: id,
    rental_start: draft.start,
    rental_end: draft.end,
    ...(draft.delivery === "messenger"
      ? { outbound_days: preview.transit.outboundDays, return_transit_days: preview.transit.returnTransitDays }
      : {}),
  }));
  const { data, error } = await db.rpc("create_booking", {
    p_customer_id: draft.customerId,
    p_method: draft.delivery,
    p_items: items,
    p_delivery_fee: draft.deliveryFee,
    p_discount: draft.discount,
    p_notes: draft.notes,
    p_source: "admin",
    p_created_by: staff.userId,
    ...(preview.verificationChoice ? { p_verification_choice: preview.verificationChoice } : {}),
  });
  if (error) {
    // อาจบันทึกสำเร็จไปแล้วในการกดครั้งก่อน (การตอบกลับขาดหาย) → หาการจองเดิมให้ก่อน
    const existing = await findRecentBooking(draft, staff);
    return { ok: false, message: describeDbError(error.message), existing: existing ?? undefined };
  }
  const result = data as { booking_id: string; booking_number: string; total_due: number };
  return { ok: true, bookingId: result.booking_id, bookingNumber: result.booking_number, totalDue: Number(result.total_due) };
}

// การจองที่พนักงานคนนี้เพิ่งสร้าง (30 นาที) ให้ลูกค้าคนเดียวกัน ชุดและวันเดียวกัน — ใช้กันบันทึกซ้ำเมื่อการตอบกลับขาดหาย
export async function findRecentBooking(draft: BookingDraft, staff?: CurrentStaff) {
  const me = staff ?? (await requireStaff());
  const supabase = await createSupabaseServerClient();
  const since = new Date(Date.now() - 30 * 60_000).toISOString();
  const { data, error } = await supabase
    .from("bookings")
    .select("id, booking_number, status, booking_items ( product_id, rental_start, rental_end )")
    .eq("customer_id", draft.customerId)
    .eq("created_by", me.userId)
    .eq("source", "admin")
    .neq("status", "cancelled")
    .gte("created_at", since)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not look up recent bookings: ${error.message}`);
  const wanted = [...draft.productIds].sort().join(",");
  const match = data.find(
    (b) =>
      b.booking_items.map((i) => i.product_id).sort().join(",") === wanted &&
      b.booking_items.every((i) => i.rental_start === draft.start && i.rental_end === draft.end),
  );
  return match ? { id: match.id, bookingNumber: match.booking_number } : null;
}

// ---------------------------------------------------------------------
// List
// ---------------------------------------------------------------------
export async function listBookings({ q, status }: { q?: string; status?: string }) {
  await requireStaff();
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("bookings")
    .select(
      `id, booking_number, status, payment_status, payment_deadline, delivery_method, total_due, created_at, cancel_reason,
       customers ( name, line_display_name, phone ),
       booking_items ( rental_start, rental_end, products ( product_code ) ),
       payments ( payment_type, amount, status )`,
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (status) query = query.eq("status", status as "pending_payment");
  const { data, error } = await query;
  if (error) throw new Error(`Could not load bookings: ${error.message}`);
  // นาทีที่เหลือก่อนครบกำหนดชำระ (null = หยุดนับเวลา เช่น กำลังตรวจการชำระ)
  const now = Date.now();
  const rows = data.map((b) => ({
    ...b,
    minutes_left: b.payment_deadline ? Math.round((Date.parse(b.payment_deadline) - now) / 60_000) : null,
    // ยกเลิกแล้วแต่ยังมีเงินที่รับไว้และยังไม่ได้บันทึกการคืนจริง
    refund_owed:
      b.status === "cancelled"
        ? Math.max(
            b.payments.filter((p) => p.payment_type === "customer_payment" && p.status === "approved").reduce((s, p) => s + Number(p.amount), 0) -
              b.payments.filter((p) => p.payment_type !== "customer_payment" && p.status === "approved").reduce((s, p) => s + Number(p.amount), 0),
            0,
          )
        : 0,
  }));
  const term = q?.trim().toLowerCase();
  return term
    ? rows.filter(
        (b) =>
          b.booking_number.toLowerCase().includes(term) ||
          (b.customers?.name ?? "").toLowerCase().includes(term) ||
          (b.customers?.line_display_name ?? "").toLowerCase().includes(term) ||
          (b.customers?.phone ?? "").includes(term),
      )
    : rows;
}

// ---------------------------------------------------------------------
// Payment, deadline, cancel
// ---------------------------------------------------------------------
async function loadMoney(bookingId: string) {
  const db = createSupabaseAdminClient();
  const [{ data: b, error }, { data: pays, error: pErr }] = await Promise.all([
    db
      .from("bookings")
      .select("id, status, total_due")
      .eq("id", bookingId)
      .maybeSingle(),
    db.from("payments").select("amount, status, payment_type").eq("booking_id", bookingId),
  ]);
  if (error || pErr) throw new Error((error ?? pErr)!.message);
  if (!b) return null;
  const paid = pays
    .filter((p) => p.payment_type === "customer_payment" && p.status === "approved")
    .reduce((s, p) => s + Number(p.amount), 0);
  return { booking: b, paid, outstanding: Number(b.total_due ?? 0) - paid };
}

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

export const ADMIN_ONLY: ActionResult = { ok: false, message: "เฉพาะแอดมินเท่านั้นที่ทำรายการนี้ได้" };

// รับชำระ / ขยายเวลาชำระ / ยกเลิก: เฉพาะแอดมิน (ตรวจฝั่งเซิร์ฟเวอร์ทุกครั้ง ไม่ใช่แค่ซ่อนปุ่ม)
// พนักงานทั่วไปสร้างการจองได้ แต่จัดการเงินและยกเลิกไม่ได้
export async function requireAdminForAction(): Promise<CurrentStaff | null> {
  const staff = await requireStaff();
  return staff.role === "admin" ? staff : null;
}

// บันทึกรับชำระ: พนักงานต้องยืนยันว่าตรวจเงินเข้าบัญชีจริงแล้ว (ไม่ใช่ดูจากสลิปอย่างเดียว)
export async function recordPayment(
  bookingId: string, amount: number | null, verifiedInBank: boolean, slipFile?: File, expectedPaid?: number,
): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  if (!verifiedInBank) return { ok: false, message: "ต้องยืนยันว่าตรวจเงินเข้าบัญชีร้านแล้วก่อนบันทึก" };
  const money = await loadMoney(bookingId);
  if (!money) return { ok: false, message: "ไม่พบการจอง" };
  if (money.booking.status !== "pending_payment") return { ok: false, message: "การจองนี้ไม่ได้อยู่ในสถานะรอชำระ" };
  const paid = Math.round(money.paid * 100) / 100;
  if (expectedPaid !== undefined && expectedPaid !== paid) {
    return { ok: false, message: DB_ERRORS.VELA_PAYMENT_CHANGED };
  }

  const check = checkPaymentAmount(amount, money.outstanding);
  if (check.kind === "invalid") return { ok: false, message: check.message };
  if (check.kind === "over") {
    return {
      ok: false,
      message: `ยอดเกินยอดค้าง ฿${check.overBy.toLocaleString("th-TH")} — ระบบยังไม่มีกฎจัดการเงินเกิน จึงยังไม่บันทึก กรุณาตรวจยอดกับลูกค้าก่อน`,
    };
  }

  const db = createSupabaseAdminClient();
  const slip = slipFile ? newPaymentSlip(bookingId) : null;
  if (slip && slipFile) {
    const prepared = await preparePaymentSlip(slipFile);
    if (!prepared.ok) return prepared;
    const upload = await db.storage.from(ADMIN_PAYMENT_SLIP_BUCKET).upload(slip.object, prepared.bytes, {
      contentType: "image/jpeg", cacheControl: "0", upsert: false,
    });
    if (upload.error) return { ok: false, message: "แนบสลิปไม่สำเร็จ กรุณาลองใหม่ค่ะ" };
  }

  const { error } = await db.rpc("record_staff_booking_payment", {
    p_booking_id: bookingId, p_staff_id: staff.userId, p_amount: amount!, p_expected_paid: paid,
    ...(slip ? { p_slip_id: slip.id } : {}),
  });
  if (error) {
    const rolledBack = ["P0001", "55P03", "40P01", "PGRST202"].includes(error.code);
    if (rolledBack) {
      if (slip) await db.storage.from(ADMIN_PAYMENT_SLIP_BUCKET).remove([slip.object]).catch(() => undefined);
      const code = /^(VELA_[A-Z_]+)/.exec(error.message)?.[1];
      return { ok: false, message: (code && DB_ERRORS[code]) || DB_ERRORS.VELA_PAYMENT_CHANGED };
    }
    // A connection failure can hide a successful commit. Keep any potentially linked file.
    const saved = slip && await db.from("payments").select("id").eq("booking_id", bookingId)
      .eq("slip_image_path", slip.reference).eq("status", "approved").maybeSingle();
    if (!saved || !saved.data || saved.error) return { ok: false, message: DB_ERRORS.VELA_PAYMENT_CHANGED };
  }
  return check.kind === "exact"
    ? { ok: true, message: "บันทึกรับชำระครบแล้ว การจองได้รับการยืนยัน" }
    : {
        ok: true,
        message: `บันทึกรับชำระบางส่วนแล้ว ยังขาด ฿${check.shortBy.toLocaleString("th-TH")} — ระบบเริ่มเวลาชำระส่วนที่เหลือใหม่ตามกฎเดิม`,
      };
}

export async function getAdminPaymentSlipIds(bookingId: string): Promise<Set<string>> {
  if (!(await requireAdminForAction())) return new Set();
  const { data, error } = await createSupabaseAdminClient().from("payments")
    .select("id, slip_image_path").eq("booking_id", bookingId).eq("payment_type", "customer_payment")
    .like("slip_image_path", `${ADMIN_PAYMENT_SLIP_BUCKET}/%`);
  if (error) throw new Error("ตรวจสลิปของรายการนี้ไม่สำเร็จ");
  return new Set(data.filter((payment) => adminPaymentSlipObject(payment.slip_image_path, bookingId)).map((payment) => payment.id));
}

export async function extendDeadline(bookingId: string, newDeadlineIso: string): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  const when = new Date(newDeadlineIso);
  if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
    return { ok: false, message: "เวลาใหม่ต้องอยู่ในอนาคต" };
  }
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("extend_payment_deadline", {
    p_booking_id: bookingId,
    p_new_deadline: when.toISOString(),
    p_staff_id: staff.userId,
  });
  if (error) return { ok: false, message: describeDbError(error.message) };
  return { ok: true, message: "ขยายเวลาชำระแล้ว" };
}

export async function cancelBookingAsStaff(bookingId: string, reason: string): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  const why = reason.trim();
  if (!why) return { ok: false, message: "กรุณาระบุเหตุผลที่ยกเลิก" };
  const money = await loadMoney(bookingId);
  if (!money) return { ok: false, message: "ไม่พบการจอง" };
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("cancel_booking", { p_booking_id: bookingId, p_staff_id: staff.userId, p_reason: why });
  if (error) return { ok: false, message: describeDbError(error.message) };
  return {
    ok: true,
    message:
      money.paid > 0
        ? `ยกเลิกแล้ว ปลดวันให้ชุดว่าง — มีเงินที่รับแล้ว ฿${money.paid.toLocaleString("th-TH")} ต้องคืนลูกค้า (บันทึกไว้ในไทม์ไลน์)`
        : "ยกเลิกแล้ว ปลดวันให้ชุดว่าง",
  };
}

// ---------------------------------------------------------------------
// LINE account link (one-time link for customers created by staff)
// ---------------------------------------------------------------------
export async function customerLineStatus(bookingId: string) {
  await requireStaff();
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("bookings")
    .select("customer_id, customers ( line_user_id, line_display_name )")
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw new Error(`Could not load customer: ${error.message}`);
  if (!data) return null;
  // ไม่ส่ง LINE user id ออกไปหน้าจอ — บอกแค่ว่าผูกแล้วหรือยัง + ชื่อที่แสดง
  return { linked: Boolean(data.customers?.line_user_id), lineName: data.customers?.line_display_name ?? null };
}

// พนักงานสร้างลิงก์ผูก LINE ให้ลูกค้าของการจองนี้ (คืนรหัสครั้งเดียว — ไม่เก็บรหัสจริงในฐานข้อมูล)
export async function createCustomerLink(bookingId: string): Promise<{ ok: true; token: string; expiresAt: string } | { ok: false; message: string }> {
  const staff = await requireStaff();
  const db = createSupabaseAdminClient();
  const { data: b, error: bErr } = await db.from("bookings").select("customer_id").eq("id", bookingId).maybeSingle();
  if (bErr) return { ok: false, message: describeDbError(bErr.message) };
  if (!b) return { ok: false, message: "ไม่พบการจอง" };
  const { data, error } = await db.rpc("create_customer_link_token", {
    p_customer_id: b.customer_id,
    p_staff_id: staff.userId,
    p_ttl_minutes: 1440,
  });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, message: "ระบบผูกบัญชียังไม่เปิดใช้งาน (รออนุมัติปรับฐานข้อมูล)" };
    return { ok: false, message: describeDbError(error.message) };
  }
  const d = data as { token: string; expires_at: string };
  return { ok: true, token: d.token, expiresAt: d.expires_at };
}
