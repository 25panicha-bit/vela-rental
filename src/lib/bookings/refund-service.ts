import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ADMIN_ONLY, describeDbError, requireAdminForAction, type ActionResult } from "./admin-service";
import type { DepositChargeType, RefundInput } from "./validation";

// คืนเงิน / มัดจำ: เฉพาะแอดมิน (ตรวจที่นี่ และตรวจซ้ำในฐานข้อมูล)
// ระบบนี้ "บันทึก" การโอนคืนที่แอดมินโอนเองแล้วเท่านั้น ไม่โอนเงินเอง
// ทุกรายการเงินส่งรหัสกันซ้ำ: รหัสเดิม + ข้อมูลเดิม → ได้ผลรายการเดิม, ข้อมูลต่าง → ฐานข้อมูลปฏิเสธ

export type MoneySummary = {
  received: number;
  depositCollected: number;
  depositRefunded: number;
  depositApplied: number;
  depositBalance: number;
  depositOnHold: boolean;
  depositHoldReason: string | null;
  otherRefunded: number;
  refundableOther: number;
  owedToCustomer: number;
};

export type RefundHistoryRow = {
  id: string;
  kind: "rent_refund" | "deposit_refund" | "deposit_applied" | "deposit_forfeited";
  amount: number;
  reference: string | null;
  detail: string;
  at: string;
  by: string;
};

export type RefundPanel =
  | { state: "migration_pending" }
  | {
      state: "ready";
      bookingStatus: string;
      summary: MoneySummary;
      readyForSettlement: boolean;
      history: RefundHistoryRow[];
    };

// ฐานข้อมูลยังไม่มีฟังก์ชันชุดใหม่ (migration ยังไม่ได้อนุมัติ/push) → ปิดหน้าจอคืนเงินไว้ ไม่เรียกเวอร์ชันเก่า
const MIGRATION_PENDING: ActionResult = {
  ok: false,
  message: "ฐานข้อมูลยังไม่ได้ปรับเพื่อรองรับการคืนเงินแบบกันซ้ำ (รออนุมัติ) — ยังไม่ได้บันทึกอะไร",
};
const LINE_NOT_SENT = "ข้อความแจ้งลูกค้าเข้าคิวแล้ว แต่ LINE ยังไม่ได้ส่งจริง (ยังไม่ได้เชื่อมระบบส่ง LINE)";

function isMissingFunction(error: { code?: string; message: string }) {
  return error.code === "PGRST202" || /could not find the function/i.test(error.message);
}

export const CHARGE_LABELS: Record<DepositChargeType, string> = {
  damage: "ค่าเสียหาย",
  lost: "ชุดหาย",
  late_fee: "ค่าปรับคืนช้า",
  other: "อื่น ๆ",
};

const thb = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

export async function getRefundPanel(bookingId: string): Promise<RefundPanel | null> {
  const staff = await requireAdminForAction();
  if (!staff) return null;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("booking_money_summary", { p_booking_id: bookingId });
  if (error) {
    if (isMissingFunction(error)) return { state: "migration_pending" };
    throw new Error(`Could not load refund summary: ${error.message}`);
  }
  const row = data?.[0];
  if (!row) return null;
  const [{ data: ready, error: rErr }, { data: pays, error: pErr }, { data: ledger, error: lErr }] = await Promise.all([
    db.rpc("deposit_ready_for_settlement", { p_booking_id: bookingId }),
    db
      .from("payments")
      .select("id, payment_type, amount, reference, note, verified_at, verified_by")
      .eq("booking_id", bookingId)
      .in("payment_type", ["refund", "deposit_refund"])
      .eq("status", "approved"),
    db
      .from("deposit_transactions")
      .select("id, entry_type, amount, charge_type, reason, created_at, created_by")
      .eq("booking_id", bookingId)
      .in("entry_type", ["applied_to_charge", "forfeited"]),
  ]);
  if (rErr || pErr || lErr) throw new Error(`Could not load refund details: ${(rErr ?? pErr ?? lErr)!.message}`);
  const staffIds = [...new Set([...pays.map((p) => p.verified_by), ...ledger.map((l) => l.created_by)].filter((x) => x !== null))];
  const { data: staffRows, error: sErr } = staffIds.length
    ? await db.from("staff_profiles").select("user_id, display_name").in("user_id", staffIds)
    : { data: [], error: null };
  if (sErr) throw new Error(`Could not load staff names: ${sErr.message}`);
  const who = (id: string | null) => staffRows.find((s) => s.user_id === id)?.display_name || "—";
  const history: RefundHistoryRow[] = [
    ...pays.map((p) => ({
      id: p.id,
      kind: p.payment_type === "refund" ? ("rent_refund" as const) : ("deposit_refund" as const),
      amount: Number(p.amount),
      reference: p.reference,
      detail: p.note,
      at: p.verified_at ?? "",
      by: who(p.verified_by),
    })),
    ...ledger.map((l) => ({
      id: l.id,
      kind: l.entry_type === "forfeited" ? ("deposit_forfeited" as const) : ("deposit_applied" as const),
      amount: Number(l.amount),
      reference: null,
      detail: `${CHARGE_LABELS[l.charge_type ?? "other"]} · ${l.reason}`,
      at: l.created_at,
      by: who(l.created_by),
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return {
    state: "ready",
    bookingStatus: row.booking_status,
    readyForSettlement: ready === true,
    history,
    summary: {
      received: Number(row.received),
      depositCollected: Number(row.deposit_collected),
      depositRefunded: Number(row.deposit_refunded),
      depositApplied: Number(row.deposit_applied),
      depositBalance: Number(row.deposit_balance),
      depositOnHold: row.deposit_on_hold,
      depositHoldReason: row.deposit_hold_reason,
      otherRefunded: Number(row.other_refunded),
      refundableOther: Number(row.refundable_other),
      owedToCustomer: Number(row.owed_to_customer),
    },
  };
}

type RecordResult = { amount: number; replayed: boolean };

function recorded(kind: string, input: RefundInput, r: RecordResult): ActionResult {
  if (r.replayed) {
    return { ok: true, message: `${kind} ${thb(r.amount)} (อ้างอิง ${input.reference}) ถูกบันทึกไว้แล้วก่อนหน้า — ไม่ได้บันทึกซ้ำ` };
  }
  return { ok: true, message: `บันทึก${kind} ${thb(r.amount)} แล้ว (อ้างอิง ${input.reference}) · ${LINE_NOT_SENT}` };
}

// ส่วน B: คืนค่าเช่า/ค่าส่ง ของใบจองที่ยกเลิกแล้ว (แอดมินกรอกยอดเอง ระบบไม่คำนวณค่ายกเลิก)
export async function recordRentRefund(bookingId: string, input: RefundInput): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("record_refund", {
    p_booking_id: bookingId,
    p_staff_id: staff.userId,
    p_amount: input.amount,
    p_reference: input.reference,
    p_idempotency_key: input.idempotencyKey,
    p_note: input.note,
  });
  if (error) return isMissingFunction(error) ? MIGRATION_PENDING : { ok: false, message: describeDbError(error.message) };
  return recorded("คืนค่าเช่า/ค่าส่ง", input, data as RecordResult);
}

// ส่วน A: คืนมัดจำ (ต้องไม่อยู่ระหว่างพักคืน และชุดคืน+ตรวจครบแล้ว หรือใบจองถูกยกเลิก)
export async function refundDepositAsAdmin(bookingId: string, input: RefundInput): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("refund_deposit", {
    p_booking_id: bookingId,
    p_staff_id: staff.userId,
    p_amount: input.amount,
    p_reference: input.reference,
    p_idempotency_key: input.idempotencyKey,
    p_note: input.note,
  });
  if (error) return isMissingFunction(error) ? MIGRATION_PENDING : { ok: false, message: describeDbError(error.message) };
  return recorded("คืนมัดจำ", input, data as RecordResult);
}

// ส่วน A: หักมัดจำเป็นค่าเสียหาย / ชุดหาย / ค่าปรับ (ไม่มีการโอนเงิน — บันทึกในสมุดมัดจำ)
export async function applyDepositAsAdmin(
  bookingId: string,
  input: { amount: number; chargeType: DepositChargeType; reason: string; idempotencyKey: string },
): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("apply_deposit_to_charge", {
    p_booking_id: bookingId,
    p_staff_id: staff.userId,
    p_amount: input.amount,
    p_charge_type: input.chargeType,
    p_reason: input.reason,
    p_idempotency_key: input.idempotencyKey,
  });
  if (error) return isMissingFunction(error) ? MIGRATION_PENDING : { ok: false, message: describeDbError(error.message) };
  const r = data as RecordResult;
  return r.replayed
    ? { ok: true, message: `หักมัดจำ ${thb(r.amount)} ถูกบันทึกไว้แล้วก่อนหน้า — ไม่ได้บันทึกซ้ำ` }
    : { ok: true, message: `บันทึกหักมัดจำ ${thb(r.amount)} แล้ว (${input.reason})` };
}

// พักการคืนมัดจำ: ฟังก์ชันนี้มีอยู่ในฐานข้อมูลเดิม แต่เปิดใช้พร้อมชุดใหม่เท่านั้น (คู่กับการปลดพัก)
export async function holdDepositAsAdmin(bookingId: string, reason: string): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  const why = reason.trim();
  if (!why) return { ok: false, message: "กรุณาระบุเหตุผลที่พักการคืนมัดจำ" };
  const panel = await getRefundPanel(bookingId);
  if (!panel) return { ok: false, message: "ไม่พบการจอง" };
  if (panel.state === "migration_pending") return MIGRATION_PENDING;
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("hold_deposit", { p_booking_id: bookingId, p_staff_id: staff.userId, p_reason: why });
  if (error) return { ok: false, message: describeDbError(error.message) };
  return { ok: true, message: "พักการคืนมัดจำแล้ว — คืนมัดจำไม่ได้จนกว่าจะปลดการพัก" };
}

export async function releaseDepositHoldAsAdmin(bookingId: string, reason: string): Promise<ActionResult> {
  const staff = await requireAdminForAction();
  if (!staff) return ADMIN_ONLY;
  const why = reason.trim();
  if (!why) return { ok: false, message: "กรุณาระบุเหตุผลที่ปลดการพัก" };
  const db = createSupabaseAdminClient();
  const { error } = await db.rpc("release_deposit_hold", { p_booking_id: bookingId, p_staff_id: staff.userId, p_reason: why });
  if (error) return isMissingFunction(error) ? MIGRATION_PENDING : { ok: false, message: describeDbError(error.message) };
  return { ok: true, message: "ปลดการพักแล้ว — ยังไม่ได้คืนเงิน ต้องบันทึกการคืนมัดจำแยกต่างหาก" };
}
