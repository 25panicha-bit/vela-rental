-- =====================================================================
-- Refunds: deposit refunds (A) and rent/delivery refunds (B), duplicate-safe
-- =====================================================================
-- ระบบนี้ "บันทึก" การโอนคืนที่แอดมินโอนเองแล้วเท่านั้น ไม่โอนเงินเอง
-- ทุกฟังก์ชัน: แอดมินเท่านั้น (ตรวจในฐานข้อมูล), ล็อกใบจองระหว่างทำ, มีรหัสกันซ้ำ
--   รหัสเดิม + ข้อมูลตรงกัน → คืนผลรายการเดิม (ไม่บันทึกซ้ำ)
--   รหัสเดิม + ใบจอง/ยอด/ประเภทต่างกัน → ปฏิเสธ
--
-- สูตรแยกเงิน (กันคืนซ้ำ):
--   รับมา (R)            = รายการรับชำระที่อนุมัติแล้วทั้งหมด (ไม่แก้ย้อนหลัง)
--   มัดจำที่เก็บ (Dc)      = ยอด "collected" ในสมุดมัดจำ (เก็บเมื่อชำระครบเท่านั้น ตามกฎเดิม)
--   มัดจำคงเหลือ (Db)     = Dc − คืนมัดจำแล้ว − หักเป็นค่าเสียหาย/ริบ
--   คืนค่าเช่า/ค่าส่งแล้ว (Nr) = รายการ payment_type 'refund'
--   คืนค่าเช่า/ค่าส่งได้อีก  = R − Dc − Nr        (ส่วน B — ไม่รวมมัดจำเด็ดขาด)
--   คืนมัดจำได้อีก        = Db                    (ส่วน A — ต้องไม่อยู่ระหว่างพักคืน)

-- ---------------------------------------------------------------------
-- 1) Columns (if not exists: ถ้าเคยถอยด้วยสคริปต์ rollback ซึ่งเก็บคอลัมน์ไว้ ก็ push ซ้ำได้)
-- ---------------------------------------------------------------------
alter table public.payments
  add column if not exists reference text,          -- เลขอ้างอิงการโอน
  add column if not exists idempotency_key text;    -- รหัสกันบันทึกซ้ำ
create unique index if not exists payments_idempotency_key on public.payments (idempotency_key)
  where idempotency_key is not null;

alter table public.deposit_transactions
  add column if not exists idempotency_key text;
create unique index if not exists deposit_transactions_idempotency_key on public.deposit_transactions (idempotency_key)
  where idempotency_key is not null;

insert into public.notification_templates (notification_type) values ('payment_refunded')
on conflict (notification_type) do nothing;

-- ---------------------------------------------------------------------
-- 2) Money summary (single source for the refund screen and the checks below)
-- ---------------------------------------------------------------------
create or replace function public.booking_money_summary(p_booking_id uuid)
returns table (
  booking_status public.booking_status,
  received numeric,
  deposit_collected numeric,
  deposit_refunded numeric,
  deposit_applied numeric,
  deposit_balance numeric,
  deposit_on_hold boolean,
  deposit_hold_reason text,
  other_refunded numeric,
  refundable_other numeric,
  owed_to_customer numeric
)
language sql
stable
set search_path = ''
as $$
  with p as (
    select
      coalesce(sum(amount) filter (where payment_type = 'customer_payment' and status = 'approved'), 0) as received,
      coalesce(sum(amount) filter (where payment_type = 'refund' and status = 'approved'), 0) as other_refunded
    from public.payments where booking_id = p_booking_id
  ),
  d as (
    select
      coalesce(sum(amount) filter (where entry_type = 'collected'), 0) as collected,
      coalesce(sum(amount) filter (where entry_type = 'refunded'), 0) as refunded,
      coalesce(sum(amount) filter (where entry_type in ('applied_to_charge', 'forfeited')), 0) as applied
    from public.deposit_transactions where booking_id = p_booking_id
  )
  select
    b.status,
    p.received,
    d.collected,
    d.refunded,
    d.applied,
    d.collected - d.refunded - d.applied,
    b.deposit_hold_reason is not null,
    b.deposit_hold_reason,
    p.other_refunded,
    greatest(p.received - d.collected - p.other_refunded, 0),
    -- ยกเลิกแล้ว: ต้องคืนทั้งค่าเช่า/ค่าส่งที่เหลือ + มัดจำคงเหลือ, กรณีอื่น: เฉพาะมัดจำคงเหลือ
    case when b.status = 'cancelled'
         then greatest(p.received - d.collected - p.other_refunded, 0) + (d.collected - d.refunded - d.applied)
         else d.collected - d.refunded - d.applied end
  from public.bookings b cross join p cross join d
  where b.id = p_booking_id;
$$;

-- ใบจองที่ยกเลิกแล้วและคืนเงินครบทุกบาท → สถานะการชำระ "คืนเงินแล้ว"
create or replace function public.refresh_refund_status(p_booking_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.booking_money_summary(p_booking_id);
  if s.booking_status = 'cancelled' and s.received > 0 and s.owed_to_customer = 0
     and (s.other_refunded > 0 or s.deposit_refunded > 0) then
    update public.bookings set payment_status = 'refunded' where id = p_booking_id;
  end if;
end;
$$;

-- รหัสกันซ้ำ: ต้องมี และยาวพอ (หน้าจอส่ง UUID)
create or replace function public.require_idempotency_key(p_key text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_key is null or length(trim(p_key)) < 16 then
    raise exception 'VELA_INVALID_INPUT: idempotency key required';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3) Part A — deposit: refund / apply to charge / hold / release
-- ---------------------------------------------------------------------
-- เปลี่ยน signature (เพิ่มเลขอ้างอิง + รหัสกันซ้ำ, คืนค่าเป็น jsonb) จึงต้องลบเวอร์ชันเดิมก่อน
-- (ลบเฉพาะ "ฟังก์ชัน" ไม่มีข้อมูลหาย; แอปยังไม่เคยเรียกเวอร์ชันเดิม)
drop function if exists public.refund_deposit(uuid, uuid, numeric, text, text);
drop function if exists public.apply_deposit_to_charge(uuid, uuid, numeric, public.deposit_charge_type, text, boolean);

create or replace function public.refund_deposit(
  p_booking_id uuid,
  p_staff_id uuid,
  p_amount numeric,
  p_reference text,
  p_idempotency_key text,
  p_note text default ''
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.payments;
  v_payment_id uuid;
  v_balance numeric;
  v_on_hold boolean;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  perform public.require_idempotency_key(p_idempotency_key);
  perform 1 from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;

  -- กดซ้ำ / การตอบกลับขาดหาย: รหัสเดิม
  select * into v_existing from public.payments where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.booking_id = p_booking_id and v_existing.payment_type = 'deposit_refund' and v_existing.amount = p_amount
       and v_existing.reference is not distinct from trim(p_reference) then
      return jsonb_build_object('payment_id', v_existing.id, 'amount', v_existing.amount, 'replayed', true);
    end if;
    raise exception 'VELA_IDEMPOTENCY_MISMATCH: this request key was already used for a different refund';
  end if;

  if coalesce(trim(p_reference), '') = '' then
    raise exception 'VELA_INVALID_INPUT: transfer reference is required';
  end if;
  select deposit_balance, deposit_on_hold into v_balance, v_on_hold from public.booking_money_summary(p_booking_id);
  if v_on_hold then
    raise exception 'VELA_DEPOSIT_ON_HOLD: deposit refund is on hold, release the hold first';
  end if;
  if not public.deposit_ready_for_settlement(p_booking_id) then
    raise exception 'VELA_INVALID_STATE: all items must be returned and inspected first';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > v_balance then
    raise exception 'VELA_INVALID_INPUT: refund must be between 0 and the deposit balance (%)', v_balance;
  end if;

  insert into public.payments (booking_id, payment_type, amount, status, note, reference, idempotency_key,
                               verified_at, verified_by)
  values (p_booking_id, 'deposit_refund', p_amount, 'approved', coalesce(p_note, ''), trim(p_reference), p_idempotency_key,
          now(), p_staff_id)
  returning id into v_payment_id;
  insert into public.deposit_transactions (booking_id, entry_type, amount, payment_id, reason, created_by)
  values (p_booking_id, 'refunded', p_amount, v_payment_id, concat_ws(' · ', 'ref ' || trim(p_reference), nullif(p_note, '')), p_staff_id);

  perform public.log_booking_event(p_booking_id, 'deposit_refunded',
    jsonb_build_object('amount', p_amount, 'reference', trim(p_reference), 'payment_id', v_payment_id), 'staff', p_staff_id);
  perform public.queue_notification(p_booking_id, 'deposit_returned', jsonb_build_object('amount', p_amount));
  perform public.refresh_deposit_status(p_booking_id);
  perform public.refresh_refund_status(p_booking_id);
  return jsonb_build_object('payment_id', v_payment_id, 'amount', p_amount, 'replayed', false);
end;
$$;

create or replace function public.apply_deposit_to_charge(
  p_booking_id uuid,
  p_staff_id uuid,
  p_amount numeric,
  p_charge_type public.deposit_charge_type,
  p_reason text,
  p_idempotency_key text,
  p_forfeit boolean default false
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.deposit_transactions;
  v_entry public.deposit_entry_type := case when p_forfeit then 'forfeited'::public.deposit_entry_type
                                            else 'applied_to_charge'::public.deposit_entry_type end;
  v_id uuid;
  v_balance numeric;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  perform public.require_idempotency_key(p_idempotency_key);
  perform 1 from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;

  select * into v_existing from public.deposit_transactions where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.booking_id = p_booking_id and v_existing.amount = p_amount
       and v_existing.charge_type = p_charge_type and v_existing.entry_type = v_entry then
      return jsonb_build_object('transaction_id', v_existing.id, 'amount', v_existing.amount, 'replayed', true);
    end if;
    raise exception 'VELA_IDEMPOTENCY_MISMATCH: this request key was already used for a different deposit charge';
  end if;

  if not public.deposit_ready_for_settlement(p_booking_id) then
    raise exception 'VELA_INVALID_STATE: all items must be returned and inspected first';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  select deposit_balance into v_balance from public.booking_money_summary(p_booking_id);
  if p_amount is null or p_amount <= 0 or p_amount > v_balance then
    raise exception 'VELA_INVALID_INPUT: amount must be between 0 and the deposit balance (%)', v_balance;
  end if;

  insert into public.deposit_transactions (booking_id, entry_type, amount, charge_type, reason, created_by, idempotency_key)
  values (p_booking_id, v_entry, p_amount, p_charge_type, trim(p_reason), p_staff_id, p_idempotency_key)
  returning id into v_id;
  perform public.log_booking_event(p_booking_id, 'deposit_applied',
    jsonb_build_object('amount', p_amount, 'charge_type', p_charge_type, 'forfeit', p_forfeit, 'reason', trim(p_reason)),
    'staff', p_staff_id);
  perform public.refresh_deposit_status(p_booking_id);
  perform public.refresh_refund_status(p_booking_id);
  return jsonb_build_object('transaction_id', v_id, 'amount', p_amount, 'replayed', false);
end;
$$;

-- ปลดการพักคืนมัดจำ (การพักคืนจะกันการคืนไว้จนกว่าแอดมินจะปลด)
create or replace function public.release_deposit_hold(p_booking_id uuid, p_staff_id uuid, p_reason text)
returns public.deposit_status
language plpgsql
set search_path = ''
as $$
declare
  v_reason text;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  select deposit_hold_reason into v_reason from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;
  if v_reason is null then
    raise exception 'VELA_INVALID_STATE: deposit is not on hold';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  update public.bookings set deposit_hold_reason = null where id = p_booking_id;
  perform public.log_booking_event(p_booking_id, 'deposit_hold_released',
    jsonb_build_object('previous_reason', v_reason, 'reason', trim(p_reason)), 'staff', p_staff_id);
  return public.refresh_deposit_status(p_booking_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 4) Part B — rent / delivery refunds for cancelled bookings
-- ---------------------------------------------------------------------
-- คืนได้เฉพาะใบจองที่ยกเลิกแล้ว ยอดไม่เกิน "คืนค่าเช่า/ค่าส่งได้อีก" (ไม่รวมมัดจำ)
-- แอดมินกรอกยอดเอง ระบบไม่คำนวณค่ายกเลิก และไม่มีการปิดยอดโดยไม่คืน (รอกติกาของร้าน)
create or replace function public.record_refund(
  p_booking_id uuid,
  p_staff_id uuid,
  p_amount numeric,
  p_reference text,
  p_idempotency_key text,
  p_note text default ''
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_existing public.payments;
  v_payment_id uuid;
  s record;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  perform public.require_idempotency_key(p_idempotency_key);
  perform 1 from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;

  select * into v_existing from public.payments where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.booking_id = p_booking_id and v_existing.payment_type = 'refund' and v_existing.amount = p_amount
       and v_existing.reference is not distinct from trim(p_reference) then
      return jsonb_build_object('payment_id', v_existing.id, 'amount', v_existing.amount, 'replayed', true);
    end if;
    raise exception 'VELA_IDEMPOTENCY_MISMATCH: this request key was already used for a different refund';
  end if;

  select * into s from public.booking_money_summary(p_booking_id);
  if s.booking_status <> 'cancelled' then
    raise exception 'VELA_INVALID_STATE: rent/delivery refunds are only for cancelled bookings';
  end if;
  if coalesce(trim(p_reference), '') = '' then
    raise exception 'VELA_INVALID_INPUT: transfer reference is required';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > s.refundable_other then
    raise exception 'VELA_INVALID_INPUT: refund must be between 0 and the refundable rent/delivery amount (%)', s.refundable_other;
  end if;

  insert into public.payments (booking_id, payment_type, amount, status, note, reference, idempotency_key,
                               verified_at, verified_by)
  values (p_booking_id, 'refund', p_amount, 'approved', coalesce(p_note, ''), trim(p_reference), p_idempotency_key,
          now(), p_staff_id)
  returning id into v_payment_id;
  perform public.log_booking_event(p_booking_id, 'payment_refunded',
    jsonb_build_object('amount', p_amount, 'reference', trim(p_reference), 'payment_id', v_payment_id), 'staff', p_staff_id);
  perform public.queue_notification(p_booking_id, 'payment_refunded', jsonb_build_object('amount', p_amount));
  perform public.refresh_refund_status(p_booking_id);
  return jsonb_build_object('payment_id', v_payment_id, 'amount', p_amount, 'replayed', false);
end;
$$;

-- ---------------------------------------------------------------------
-- 5) Permissions: server only (service_role). Default privileges already revoke from
--    anon/authenticated for new functions; stated explicitly here for clarity.
-- ---------------------------------------------------------------------
revoke execute on function
  public.booking_money_summary(uuid),
  public.refresh_refund_status(uuid),
  public.require_idempotency_key(text),
  public.refund_deposit(uuid, uuid, numeric, text, text, text),
  public.apply_deposit_to_charge(uuid, uuid, numeric, public.deposit_charge_type, text, text, boolean),
  public.release_deposit_hold(uuid, uuid, text),
  public.record_refund(uuid, uuid, numeric, text, text, text)
from public, anon, authenticated;
grant execute on function
  public.booking_money_summary(uuid),
  public.refresh_refund_status(uuid),
  public.require_idempotency_key(text),
  public.refund_deposit(uuid, uuid, numeric, text, text, text),
  public.apply_deposit_to_charge(uuid, uuid, numeric, public.deposit_charge_type, text, text, boolean),
  public.release_deposit_hold(uuid, uuid, text),
  public.record_refund(uuid, uuid, numeric, text, text, text)
to service_role;
