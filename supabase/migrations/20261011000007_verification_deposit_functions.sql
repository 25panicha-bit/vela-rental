-- =====================================================================
-- Vela Rental: 7/10 identity verification + security deposit functions
-- =====================================================================
-- service_role เท่านั้น (ไฟล์ 9) เซิร์ฟเวอร์ส่ง staff_id ของคนที่ล็อกอินมา
-- ฟังก์ชันตรวจสิทธิ์ซ้ำจาก staff_profiles อีกชั้น (ป้องกันโค้ดฝั่งเซิร์ฟเวอร์เช็กพลาด)
-- ห้ามใส่ path เอกสาร หรือข้อมูลบัตร ลงใน booking_events / notifications เด็ดขาด

-- ---------------------------------------------------------------------
-- Staff permission check
-- ---------------------------------------------------------------------
-- p_permission: 'staff' | 'admin' | 'view_identity' | 'adjust_tier'
create or replace function public.assert_staff_permission(p_staff_id uuid, p_permission text)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v public.staff_profiles;
begin
  select * into v from public.staff_profiles where user_id = p_staff_id;
  if not found
     or (p_permission = 'admin' and v.role <> 'admin')
     or (p_permission = 'view_identity' and not (v.role = 'admin' and v.can_view_identity_documents))
     or (p_permission = 'adjust_tier' and not (v.role = 'admin' and v.can_adjust_membership_tier)) then
    raise exception 'VELA_FORBIDDEN: % permission required', p_permission;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Identity verification (Option A: verify once, no deposit)
-- ---------------------------------------------------------------------

-- ลูกค้าส่งสำเนาบัตร (เซิร์ฟเวอร์ลบ EXIF/GPS และอัปโหลดไฟล์ไปที่ path นี้ก่อนเรียก)
-- p_verification_id: เซิร์ฟเวอร์สร้าง UUID ไว้ก่อน เพื่อใช้ตั้งชื่อไฟล์ {customer_id}/{verification_id}.jpg
create or replace function public.submit_identity_verification(
  p_verification_id uuid,
  p_customer_id uuid,
  p_storage_path text,
  p_consent_version text,
  p_document_type text default 'thai_national_id_front'
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_settings public.settings;
  v_status public.identity_verification_status;
  v_booking_id uuid;
begin
  select * into v_settings from public.settings;
  select identity_verification_status into v_status from public.customers where id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: customer %', p_customer_id; end if;
  if v_status = 'verified' then
    raise exception 'VELA_INVALID_STATE: customer is already verified';
  end if;
  if v_status = 'pending' then
    raise exception 'VELA_INVALID_STATE: a document is already waiting for review';
  end if;
  -- ต้องติ๊กยินยอมเวอร์ชันปัจจุบันจริง ๆ
  if p_consent_version is distinct from v_settings.verification_consent_version then
    raise exception 'VELA_CONSENT_REQUIRED: consent % must be accepted', v_settings.verification_consent_version;
  end if;
  if not (p_document_type = any (v_settings.allowed_verification_document_types)) then
    raise exception 'VELA_INVALID_INPUT: document type % is not accepted', p_document_type;
  end if;
  if p_storage_path is null or p_storage_path not like p_customer_id::text || '/%' then
    raise exception 'VELA_INVALID_INPUT: document must be stored under the customer folder';
  end if;

  insert into public.customer_verifications (id, customer_id, verification_type, status, document_type,
                                             document_storage_path, consent_version, consent_at)
  values (p_verification_id, p_customer_id, 'national_id', 'pending', p_document_type,
          p_storage_path, p_consent_version, now());

  update public.customers set identity_verification_status = 'pending' where id = p_customer_id;

  -- ใบจองที่จ่ายครบแล้วแต่รอบัตร (เช่น ส่งบัตรใหม่หลังถูกปฏิเสธ) → หยุดนับเวลาระหว่างรอตรวจ
  for v_booking_id in
    select id from public.bookings
    where customer_id = p_customer_id and status = 'pending_payment'
      and verification_method_at_booking = 'national_id_pending' and payment_status = 'paid'
  loop
    perform public.pause_payment_clock(v_booking_id);
  end loop;

  return p_verification_id;
end;
$$;

-- แอดมิน (ต้องมีสิทธิ์ดูบัตร) ขอดูเอกสาร → คืน path ให้เซิร์ฟเวอร์สร้าง signed URL อายุ 60 วินาที
-- ทุกครั้งที่ดูถูกบันทึกใน identity_access_log
create or replace function public.get_identity_document_for_review(p_verification_id uuid, p_staff_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v public.customer_verifications;
begin
  perform public.assert_staff_permission(p_staff_id, 'view_identity');
  select * into v from public.customer_verifications where id = p_verification_id;
  if not found or v.document_storage_path is null then
    raise exception 'VELA_NOT_FOUND: document is not available';
  end if;
  insert into public.identity_access_log (verification_id, customer_id, staff_id, action)
  values (v.id, v.customer_id, p_staff_id, 'view_document');
  return v.document_storage_path;
end;
$$;

-- อนุมัติ → ลูกค้า VERIFIED (ใบจองถัดไปไม่ต้องวางมัดจำ) + ยืนยันใบจองที่จ่ายครบและรอบัตรอยู่
create or replace function public.approve_identity_verification(p_verification_id uuid, p_staff_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.customer_verifications;
  v_booking public.bookings;
begin
  perform public.assert_staff_permission(p_staff_id, 'view_identity');
  select * into v from public.customer_verifications where id = p_verification_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: verification %', p_verification_id; end if;
  if v.status <> 'pending' then
    raise exception 'VELA_INVALID_STATE: verification is %', v.status;
  end if;

  update public.customer_verifications
  set status = 'verified', verified_at = now(), verified_by = p_staff_id
  where id = p_verification_id;
  update public.customers
  set identity_verification_status = 'verified', verified_at = now()
  where id = v.customer_id;
  insert into public.identity_access_log (verification_id, customer_id, staff_id, action)
  values (v.id, v.customer_id, p_staff_id, 'approve');
  perform public.queue_customer_notification(v.customer_id, 'identity_verified');

  for v_booking in
    select * from public.bookings
    where customer_id = v.customer_id and status = 'pending_payment'
      and verification_method_at_booking = 'national_id_pending'
    for update
  loop
    update public.bookings set verification_method_at_booking = 'verified' where id = v_booking.id;
    perform public.log_booking_event(v_booking.id, 'identity_verified', '{}'::jsonb, 'staff', p_staff_id);
    if v_booking.payment_status = 'paid' then
      perform public.confirm_booking_internal(v_booking.id, 'staff', p_staff_id);
    end if;
  end loop;
end;
$$;

-- ปฏิเสธ → ลูกค้าส่งบัตรใหม่ หรือเปลี่ยนเป็นวางมัดจำ ภายในเวลาใหม่ 2 ชม. (วันยังถูกบล็อก)
create or replace function public.reject_identity_verification(
  p_verification_id uuid,
  p_staff_id uuid,
  p_reason text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.customer_verifications;
  v_booking public.bookings;
begin
  perform public.assert_staff_permission(p_staff_id, 'view_identity');
  select * into v from public.customer_verifications where id = p_verification_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: verification %', p_verification_id; end if;
  if v.status <> 'pending' then
    raise exception 'VELA_INVALID_STATE: verification is %', v.status;
  end if;

  update public.customer_verifications
  set status = 'rejected', rejected_at = now(), rejection_reason = p_reason
  where id = p_verification_id;
  update public.customers set identity_verification_status = 'rejected' where id = v.customer_id;
  insert into public.identity_access_log (verification_id, customer_id, staff_id, action)
  values (v.id, v.customer_id, p_staff_id, 'reject');
  perform public.queue_customer_notification(v.customer_id, 'identity_rejected',
    jsonb_build_object('reason', p_reason));

  for v_booking in
    select * from public.bookings
    where customer_id = v.customer_id and status = 'pending_payment'
      and verification_method_at_booking = 'national_id_pending'
    for update
  loop
    perform public.log_booking_event(v_booking.id, 'identity_rejected', '{}'::jsonb, 'staff', p_staff_id);
    if v_booking.payment_status <> 'waiting_verification' then
      perform public.restart_payment_clock(v_booking.id);
    end if;
  end loop;
end;
$$;

-- เพิกถอนการยืนยันตัวตน → ใบจองถัดไปต้องวางมัดจำหรือยืนยันใหม่ (ใบจองเดิมใช้กติกาเดิม)
create or replace function public.revoke_identity_verification(
  p_customer_id uuid,
  p_staff_id uuid,
  p_reason text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.assert_staff_permission(p_staff_id, 'view_identity');
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  select id into v_id from public.customer_verifications
  where customer_id = p_customer_id and status = 'verified'
  order by verified_at desc limit 1
  for update;
  if v_id is null then
    raise exception 'VELA_INVALID_STATE: customer has no active verification';
  end if;

  update public.customer_verifications
  set status = 'revoked', revoked_at = now(), revoked_by = p_staff_id, revoke_reason = p_reason
  where id = v_id;
  update public.customers
  set identity_verification_status = 'revoked', verified_at = null
  where id = p_customer_id;
  insert into public.identity_access_log (verification_id, customer_id, staff_id, action)
  values (v_id, p_customer_id, p_staff_id, 'revoke');
  return v_id;
end;
$$;

-- เอกสารที่ถึงกำหนดลบตามนโยบายเก็บรักษา (เซิร์ฟเวอร์ลบไฟล์ใน Storage แล้วเรียก mark_identity_document_deleted)
create or replace function public.identity_documents_due_for_deletion()
returns table (verification_id uuid, document_storage_path text)
language sql
stable
set search_path = ''
as $$
  select v.id, v.document_storage_path
  from public.customer_verifications v cross join public.settings s
  where s.identity_document_retention_days is not null
    and v.document_storage_path is not null
    and v.status <> 'pending'
    and v.submitted_at < now() - make_interval(days => s.identity_document_retention_days);
$$;

-- บันทึกว่าลบไฟล์แล้ว (แถวประวัติยังอยู่ ไฟล์หายไป)
create or replace function public.mark_identity_document_deleted(
  p_verification_id uuid,
  p_staff_id uuid,           -- ว่าง = งานลบอัตโนมัติตามนโยบาย
  p_reason text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v public.customer_verifications;
begin
  if p_staff_id is not null then
    perform public.assert_staff_permission(p_staff_id, 'view_identity');
  end if;
  select * into v from public.customer_verifications where id = p_verification_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: verification %', p_verification_id; end if;
  update public.customer_verifications
  set document_storage_path = null, document_deleted_at = now(), document_deleted_reason = p_reason
  where id = p_verification_id;
  insert into public.identity_access_log (verification_id, customer_id, staff_id, action)
  values (v.id, v.customer_id, p_staff_id, 'delete_document');
end;
$$;

-- ---------------------------------------------------------------------
-- Option B: switch a booking to the security deposit
-- ---------------------------------------------------------------------

-- ลูกค้าที่เลือกยืนยันตัวตนไว้ แต่บัตรไม่ผ่าน/ไม่อยากรอ → เปลี่ยนเป็นวางมัดจำ 20%
-- ยอดที่ต้องจ่ายเพิ่ม = มัดจำ (ถ้าจ่ายค่าเช่าไปแล้ว จ่ายแค่ส่วนมัดจำ) ภายในเวลาใหม่ 2 ชม.
create or replace function public.switch_booking_to_deposit(p_customer_id uuid, p_booking_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_settings public.settings;
  v_b public.bookings;
  v_item record;
  v_security numeric;
  v_total numeric := 0;
  v_deposit numeric;
  v_has_approved boolean;
  v_deadline timestamptz;
  v_total_due numeric;
begin
  select * into v_settings from public.settings;
  select * into v_b from public.bookings where id = p_booking_id and customer_id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;
  if v_b.status <> 'pending_payment' or v_b.verification_method_at_booking <> 'national_id_pending' then
    raise exception 'VELA_INVALID_STATE: booking cannot switch to deposit';
  end if;
  if v_b.payment_status = 'waiting_verification' then
    raise exception 'VELA_INVALID_STATE: a payment is being reviewed, please wait';
  end if;
  if not v_settings.security_deposit_alternative_enabled then
    raise exception 'VELA_DEPOSIT_OPTION_DISABLED: identity verification is required';
  end if;

  for v_item in select bi.id, bi.product_id, p.product_code from public.booking_items bi
                join public.products p on p.id = bi.product_id
                where bi.booking_id = p_booking_id and bi.status <> 'cancelled'
  loop
    v_security := public.product_security_value(v_item.product_id);
    if coalesce(v_security, 0) <= 0 then
      raise exception 'VELA_SECURITY_VALUE_MISSING: % has no security value yet, please contact Vela', v_item.product_code;
    end if;
    update public.booking_items set security_value = v_security where id = v_item.id;
    v_total := v_total + v_security;
  end loop;
  v_deposit := public.calculate_security_deposit(v_total, v_settings.security_deposit_percent);

  select exists (select 1 from public.payments where booking_id = p_booking_id
                 and payment_type = 'customer_payment' and status = 'approved')
  into v_has_approved;

  update public.bookings
  set verification_method_at_booking = 'security_deposit',
      security_value_total = v_total,
      deposit_rate = v_settings.security_deposit_percent,
      deposit_calculated = v_deposit,
      deposit_amount = v_deposit,
      payment_status = case when v_has_approved then 'partially_paid'::public.payment_status
                            else 'unpaid'::public.payment_status end
  where id = p_booking_id
  returning total_due into v_total_due;

  perform public.refresh_deposit_status(p_booking_id);
  v_deadline := public.restart_payment_clock(p_booking_id);
  perform public.log_booking_event(p_booking_id, 'switched_to_deposit',
    jsonb_build_object('deposit_amount', v_deposit), 'customer', null);
  perform public.queue_notification(p_booking_id, 'deposit_required',
    jsonb_build_object('deposit_amount', v_deposit, 'payment_deadline', v_deadline));

  return jsonb_build_object('deposit_amount', v_deposit, 'total_due', v_total_due, 'payment_deadline', v_deadline);
end;
$$;

-- ---------------------------------------------------------------------
-- Deposit ledger actions (admin)
-- ---------------------------------------------------------------------

-- แอดมินแก้ยอดมัดจำ (ก่อนรับเงิน) ต้องระบุเหตุผล ยอดที่ระบบคำนวณยังเก็บไว้ใน deposit_calculated
create or replace function public.override_deposit(
  p_booking_id uuid,
  p_staff_id uuid,
  p_new_amount numeric,
  p_reason text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_b public.bookings;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  if p_new_amount is null or p_new_amount < 0 or coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: amount must be >= 0 and a reason is required';
  end if;
  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;
  if v_b.verification_method_at_booking <> 'security_deposit' then
    raise exception 'VELA_INVALID_STATE: this booking has no security deposit';
  end if;
  if v_b.status <> 'pending_payment' or v_b.payment_status = 'waiting_verification'
     or exists (select 1 from public.deposit_transactions where booking_id = p_booking_id) then
    raise exception 'VELA_INVALID_STATE: deposit can only be changed before payment';
  end if;

  update public.bookings
  set deposit_amount = p_new_amount, deposit_override_by = p_staff_id, deposit_override_reason = p_reason
  where id = p_booking_id;
  perform public.refresh_deposit_status(p_booking_id);
  perform public.log_booking_event(p_booking_id, 'deposit_overridden',
    jsonb_build_object('from', v_b.deposit_amount, 'to', p_new_amount, 'calculated', v_b.deposit_calculated,
                       'reason', p_reason), 'staff', p_staff_id);
end;
$$;

-- คืนมัดจำได้เมื่อทุกชิ้นกลับมาและตรวจแล้ว (หรือใบจองถูกยกเลิก)
create or replace function public.deposit_ready_for_settlement(p_booking_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select b.status in ('completed', 'cancelled')
         or not exists (
           select 1 from public.booking_items bi
           where bi.booking_id = b.id and bi.status <> 'cancelled'
             and not exists (select 1 from public.return_inspections ri where ri.booking_item_id = bi.id))
  from public.bookings b where b.id = p_booking_id;
$$;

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

-- พักการคืนมัดจำ (เช่น กำลังประเมินความเสียหาย)
create or replace function public.hold_deposit(p_booking_id uuid, p_staff_id uuid, p_reason text)
returns public.deposit_status
language plpgsql
set search_path = ''
as $$
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  if public.deposit_balance(p_booking_id) <= 0 then
    raise exception 'VELA_INVALID_STATE: no deposit balance to hold';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  update public.bookings set deposit_hold_reason = p_reason where id = p_booking_id;
  perform public.log_booking_event(p_booking_id, 'deposit_held', jsonb_build_object('reason', p_reason),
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
