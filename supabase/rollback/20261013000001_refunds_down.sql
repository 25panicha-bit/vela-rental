-- =====================================================================
-- ROLLBACK for 20261013000001_refunds.sql — NOT a migration (ไม่อยู่ในโฟลเดอร์ migrations, ไม่ถูก push อัตโนมัติ)
-- =====================================================================
-- ใช้เมื่อจำเป็นต้องถอยกลับเท่านั้น และต้องได้รับอนุมัติก่อนรัน
-- เก็บรายการเงินและประวัติไว้ครบ:
--   * ไม่ลบแถวใด ๆ ใน payments / deposit_transactions / booking_events / notifications
--   * ไม่ลบคอลัมน์ reference / idempotency_key และ unique index (ข้อมูลเลขอ้างอิงยังอยู่)
--   * ไม่ลบแม่แบบ payment_refunded
-- สิ่งที่ถอย: ลบฟังก์ชันชุดใหม่ แล้วคืนฟังก์ชัน refund_deposit / apply_deposit_to_charge เวอร์ชันเดิม
-- หลังถอย หน้าจอคืนเงินจะกลับเป็น "รออนุมัติปรับฐานข้อมูล" เองโดยอัตโนมัติ (ไม่เรียกเวอร์ชันเดิม)
begin;

drop function if exists public.record_refund(uuid, uuid, numeric, text, text, text);
drop function if exists public.release_deposit_hold(uuid, uuid, text);
drop function if exists public.refund_deposit(uuid, uuid, numeric, text, text, text);
drop function if exists public.apply_deposit_to_charge(uuid, uuid, numeric, public.deposit_charge_type, text, text, boolean);
drop function if exists public.refresh_refund_status(uuid);
drop function if exists public.booking_money_summary(uuid);
drop function if exists public.require_idempotency_key(text);

-- ---- original definitions, copied verbatim from 20261011000007 ----
-- หักมัดจำเป็นค่าเสียหาย/ค่าปรับ/ชุดหาย (บางส่วนหรือทั้งหมด) ทุกครั้งมีบันทึกในสมุดบัญชี
create or replace function public.apply_deposit_to_charge(
  p_booking_id uuid,
  p_staff_id uuid,
  p_amount numeric,
  p_charge_type public.deposit_charge_type,
  p_reason text,
  p_forfeit boolean default false
)
returns public.deposit_status
language plpgsql
set search_path = ''
as $$
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  perform 1 from public.bookings where id = p_booking_id for update;
  if not public.deposit_ready_for_settlement(p_booking_id) then
    raise exception 'VELA_INVALID_STATE: all items must be returned and inspected first';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > public.deposit_balance(p_booking_id) then
    raise exception 'VELA_INVALID_INPUT: amount must be between 0 and the deposit balance';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;

  insert into public.deposit_transactions (booking_id, entry_type, amount, charge_type, reason, created_by)
  values (p_booking_id, case when p_forfeit then 'forfeited'::public.deposit_entry_type
                             else 'applied_to_charge'::public.deposit_entry_type end,
          p_amount, p_charge_type, p_reason, p_staff_id);
  perform public.log_booking_event(p_booking_id, 'deposit_applied',
    jsonb_build_object('amount', p_amount, 'charge_type', p_charge_type, 'forfeit', p_forfeit, 'reason', p_reason),
    'staff', p_staff_id);
  return public.refresh_deposit_status(p_booking_id);
end;
$$;

-- คืนมัดจำ (ไม่ระบุยอด = คืนยอดคงเหลือทั้งหมด) + บันทึกการโอนคืนใน payments + แจ้ง LINE
create or replace function public.refund_deposit(
  p_booking_id uuid,
  p_staff_id uuid,
  p_amount numeric default null,
  p_transfer_slip_path text default null,
  p_note text default ''
)
returns public.deposit_status
language plpgsql
set search_path = ''
as $$
declare
  v_balance numeric;
  v_amount numeric;
  v_payment_id uuid;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  perform 1 from public.bookings where id = p_booking_id for update;
  if not public.deposit_ready_for_settlement(p_booking_id) then
    raise exception 'VELA_INVALID_STATE: all items must be returned and inspected first';
  end if;
  v_balance := public.deposit_balance(p_booking_id);
  v_amount := coalesce(p_amount, v_balance);
  if v_amount <= 0 or v_amount > v_balance then
    raise exception 'VELA_INVALID_INPUT: refund must be between 0 and the deposit balance (%)', v_balance;
  end if;

  insert into public.payments (booking_id, payment_type, amount, slip_image_path, status, note,
                               verified_at, verified_by)
  values (p_booking_id, 'deposit_refund', v_amount, p_transfer_slip_path, 'approved', coalesce(p_note, ''),
          now(), p_staff_id)
  returning id into v_payment_id;
  insert into public.deposit_transactions (booking_id, entry_type, amount, payment_id, reason, created_by)
  values (p_booking_id, 'refunded', v_amount, v_payment_id, coalesce(p_note, ''), p_staff_id);

  update public.bookings set deposit_hold_reason = null where id = p_booking_id;
  perform public.log_booking_event(p_booking_id, 'deposit_refunded', jsonb_build_object('amount', v_amount),
                                   'staff', p_staff_id);
  perform public.queue_notification(p_booking_id, 'deposit_returned', jsonb_build_object('amount', v_amount));
  return public.refresh_deposit_status(p_booking_id);
end;
$$;

revoke execute on function
  public.apply_deposit_to_charge(uuid, uuid, numeric, public.deposit_charge_type, text, boolean),
  public.refund_deposit(uuid, uuid, numeric, text, text)
from public, anon, authenticated;
grant execute on function
  public.apply_deposit_to_charge(uuid, uuid, numeric, public.deposit_charge_type, text, boolean),
  public.refund_deposit(uuid, uuid, numeric, text, text)
to service_role;

-- บอก CLI ว่า migration นี้ถูกถอยแล้ว (ถ้าจะ push ใหม่ภายหลัง)
delete from supabase_migrations.schema_migrations where version = '20261013000001';

commit;
