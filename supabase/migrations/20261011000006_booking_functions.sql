-- =====================================================================
-- Vela Rental: 6/10 booking, payment and operations (write functions)
-- =====================================================================
-- ทุกฟังก์ชันในไฟล์นี้เรียกได้จากเซิร์ฟเวอร์ (service_role) เท่านั้น
-- (ดูสิทธิ์ในไฟล์ 9) เซิร์ฟเวอร์ต้องเช็กก่อนว่าใครเป็นคนเรียก:
--   ลูกค้า → ยืนยันตัวตนผ่าน LINE แล้วส่ง customer_id ของคนนั้นเท่านั้น
--   พนักงาน → ล็อกอิน Supabase Auth และมีแถวใน staff_profiles
--
-- รหัส error ที่หน้าเว็บแปลงเป็นข้อความภาษาไทย:
--   VELA_UNAVAILABLE, VELA_NOT_FOUND, VELA_INVALID_DATES, VELA_TOO_SOON,
--   VELA_INVALID_STATE, VELA_DEADLINE_PASSED, VELA_INVALID_INPUT,
--   VELA_VERIFICATION_CHOICE_REQUIRED, VELA_VERIFICATION_REQUIRED, VELA_VERIFICATION_PENDING,
--   VELA_DEPOSIT_OPTION_DISABLED, VELA_SECURITY_VALUE_MISSING, VELA_REWARD_NOT_APPLICABLE

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------

create or replace function public.log_booking_event(
  p_booking_id uuid,
  p_event_type text,
  p_detail jsonb default '{}'::jsonb,
  p_actor_type text default 'system',
  p_actor_id uuid default null
)
returns void
language sql
set search_path = ''
as $$
  insert into public.booking_events (booking_id, event_type, detail, actor_type, actor_id)
  values (p_booking_id, p_event_type, coalesce(p_detail, '{}'::jsonb), p_actor_type, p_actor_id);
$$;

-- ใส่ข้อความ LINE เข้าคิว (worker ฝั่งเซิร์ฟเวอร์จะส่งจริง)
-- ห้ามใส่ข้อมูลบัตรประชาชนใน payload เด็ดขาด
create or replace function public.queue_notification(
  p_booking_id uuid,
  p_type text,
  p_payload jsonb default '{}'::jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.notifications (customer_id, booking_id, notification_type, payload)
  select b.customer_id, b.id, p_type,
         jsonb_build_object('booking_number', b.booking_number) || coalesce(p_payload, '{}'::jsonb)
  from public.bookings b where b.id = p_booking_id;
$$;

create or replace function public.queue_customer_notification(
  p_customer_id uuid,
  p_type text,
  p_payload jsonb default '{}'::jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.notifications (customer_id, notification_type, payload)
  values (p_customer_id, p_type, coalesce(p_payload, '{}'::jsonb));
$$;

-- ลบ hold ที่หมดเวลาแล้ว (block ของ hold ถูกลบตามอัตโนมัติ)
create or replace function public.purge_expired_holds(p_product_ids uuid[] default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.booking_holds
  where expires_at <= now()
    and (p_product_ids is null or product_id = any (p_product_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- นาฬิกาชำระเงิน
--   หยุดนับ  = กำลังตรวจสลิป หรือจ่ายครบแล้วรอตรวจบัตร → วันยังถูกบล็อกโดยไม่มีวันหมดอายุ
--   เริ่มใหม่ = ได้เวลาใหม่ตามที่ตั้งไว้ (2 ชม.) นับจากตอนนี้ → วันถูกบล็อกถึงเส้นตายนั้น
create or replace function public.pause_payment_clock(p_booking_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.bookings set payment_deadline = null where id = p_booking_id;
  update public.availability_blocks set expires_at = null
  where block_type = 'pending'
    and booking_item_id in (select id from public.booking_items where booking_id = p_booking_id);
$$;

create or replace function public.restart_payment_clock(p_booking_id uuid)
returns timestamptz
language plpgsql
set search_path = ''
as $$
declare
  v_deadline timestamptz := now() + make_interval(mins => (select payment_window_minutes from public.settings));
begin
  update public.bookings set payment_deadline = v_deadline where id = p_booking_id;
  update public.availability_blocks set expires_at = v_deadline
  where block_type = 'pending'
    and booking_item_id in (select id from public.booking_items where booking_id = p_booking_id);
  return v_deadline;
end;
$$;

-- ยอดมัดจำคงเหลือ = รับมา − คืน − หักค่าใช้จ่าย − ริบ (คำนวณจากสมุดบัญชีเสมอ)
create or replace function public.deposit_balance(p_booking_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(case when entry_type = 'collected' then amount else -amount end), 0)
  from public.deposit_transactions where booking_id = p_booking_id;
$$;

-- คำนวณสถานะมัดจำใหม่จากสมุดบัญชี (ไม่มีการแก้ยอดเงินตรง ๆ)
create or replace function public.refresh_deposit_status(p_booking_id uuid)
returns public.deposit_status
language plpgsql
set search_path = ''
as $$
declare
  v_b public.bookings;
  v_collected numeric;
  v_refunded numeric;
  v_applied numeric;
  v_balance numeric;
  v_status public.deposit_status;
begin
  select * into v_b from public.bookings where id = p_booking_id;
  select
    coalesce(sum(amount) filter (where entry_type = 'collected'), 0),
    coalesce(sum(amount) filter (where entry_type = 'refunded'), 0),
    coalesce(sum(amount) filter (where entry_type in ('applied_to_charge', 'forfeited')), 0)
  into v_collected, v_refunded, v_applied
  from public.deposit_transactions where booking_id = p_booking_id;
  v_balance := v_collected - v_refunded - v_applied;

  if v_collected = 0 then
    if v_b.verification_method_at_booking <> 'security_deposit' or v_b.deposit_amount = 0 then
      v_status := 'not_required';
    elsif v_b.payment_status = 'waiting_verification' then
      v_status := 'pending';
    else
      v_status := 'required';
    end if;
  elsif v_balance > 0 then
    v_status := case when v_b.deposit_hold_reason is not null then 'held' else 'paid' end;
  elsif v_refunded > 0 and v_applied > 0 then
    v_status := 'partially_refunded';
  elsif v_refunded > 0 then
    v_status := 'refunded';
  else
    v_status := 'forfeited';
  end if;

  update public.bookings set deposit_status = v_status where id = p_booking_id;
  return v_status;
end;
$$;

-- ยกเลิกใบจอง: ปลดวันที่บล็อกทั้งหมดทันที + คืนรางวัลที่ยังไม่ได้ใช้
create or replace function public.cancel_booking_internal(
  p_booking_id uuid,
  p_reason text,
  p_actor_type text,
  p_actor_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status public.booking_status;
  v_paid numeric;
begin
  select status into v_status from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'VELA_NOT_FOUND: booking %', p_booking_id;
  end if;
  -- ยกเลิกได้เฉพาะใบที่ชุดยังไม่ออกจากร้าน
  if v_status not in ('pending_payment', 'confirmed') then
    raise exception 'VELA_INVALID_STATE: booking is %, cannot cancel', v_status;
  end if;

  delete from public.availability_blocks
  where booking_item_id in (select id from public.booking_items where booking_id = p_booking_id);

  update public.booking_items set status = 'cancelled' where booking_id = p_booking_id;

  -- รางวัล Free Messenger ที่ผูกไว้แต่ยังไม่ได้ใช้ → กลับมาใช้ได้อีก
  update public.customer_rewards
  set status = 'available', booking_id = null, applied_at = null, value_applied = null
  where booking_id = p_booking_id and status = 'applied';

  update public.bookings
  set status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason, payment_deadline = null
  where id = p_booking_id;

  perform public.log_booking_event(p_booking_id, 'cancelled', jsonb_build_object('reason', p_reason),
                                   p_actor_type, p_actor_id);

  -- มีเงินที่อนุมัติแล้ว → แจ้งแอดมินให้คืนเงิน
  select coalesce(sum(amount), 0) into v_paid from public.payments
  where booking_id = p_booking_id and payment_type = 'customer_payment' and status = 'approved';
  if v_paid > 0 then
    perform public.log_booking_event(p_booking_id, 'refund_required', jsonb_build_object('amount_paid', v_paid));
  end if;

  perform public.queue_notification(p_booking_id, 'booking_cancelled', jsonb_build_object('reason', p_reason));
end;
$$;

-- ยกเลิกใบจองที่หมดเวลาชำระ (ข้ามใบที่ส่งสลิปแล้วกำลังรอตรวจ และใบที่หยุดนับเวลาไว้)
create or replace function public.expire_unpaid_bookings(p_product_ids uuid[] default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select b.id from public.bookings b
    where b.status = 'pending_payment'
      and b.payment_status <> 'waiting_verification'
      and b.payment_deadline is not null
      and b.payment_deadline <= now()
      and (p_product_ids is null or exists (
        select 1 from public.booking_items bi
        where bi.booking_id = b.id and bi.product_id = any (p_product_ids)))
    for update skip locked
  loop
    perform public.cancel_booking_internal(v_id, 'payment_timeout', 'system', null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- คำนวณช่วงบล็อกของชุดในใบจองใหม่จากข้อมูลล่าสุด
-- p_back_date: วันที่ของกลับถึงร้าน (ไม่ระบุ = ใช้ back_date ของแถว)
-- p_allow_cap: ถ้าขยายแล้วชนใบจองถัดไป ให้หยุดก่อนวันนั้นแทนที่จะ error (ใช้ตอนของกลับช้า)
create or replace function public.refresh_item_block(
  p_item_id uuid,
  p_back_date date default null,
  p_allow_cap boolean default false
)
returns daterange
language plpgsql
set search_path = ''
as $$
declare
  v_item public.booking_items;
  v_block_id uuid;
  v_range daterange;
  v_next_start date;
begin
  select * into v_item from public.booking_items where id = p_item_id;
  select id into v_block_id from public.availability_blocks where booking_item_id = p_item_id;
  if v_block_id is null then
    return null;   -- ใบที่ยกเลิกแล้วไม่มี block
  end if;

  v_range := public.block_range(v_item.rental_start, coalesce(p_back_date, v_item.back_date),
                                v_item.outbound_days, v_item.buffer_days);
  begin
    update public.availability_blocks set during = v_range where id = v_block_id;
  exception when exclusion_violation then
    if not p_allow_cap then
      raise exception 'VELA_UNAVAILABLE: new dates collide with another booking';
    end if;
    -- ชนใบจองถัดไป: บล็อกได้ถึงวันก่อนใบถัดไปเริ่มเท่านั้น แล้วแจ้งพนักงาน
    select min(lower(b.during)) into v_next_start
    from public.availability_blocks b
    where b.product_id = v_item.product_id and b.id <> v_block_id
      and lower(b.during) > lower(v_range);
    v_range := daterange(lower(v_range), v_next_start, '[)');
    update public.availability_blocks set during = v_range where id = v_block_id;
    perform public.log_booking_event(v_item.booking_id, 'next_booking_at_risk',
      jsonb_build_object('booking_item_id', p_item_id, 'next_block_starts', v_next_start));
  end;
  return v_range;
end;
$$;

-- ปิดใบจอง (COMPLETED) เมื่อ:
--   1) ทุกชิ้นกลับถึงร้านแล้ว  2) ทุกชิ้นตรวจสภาพแล้ว (ตัดสินค่าเสียหายแล้ว)
--   3) ถ้ามีชิ้นที่กลับช้า ต้องตัดสินค่าปรับแล้ว (0 บาทก็ได้)
-- ไม่ต้องรอซักเสร็จ: การซักบล็อกชุดผ่านปฏิทินอยู่แล้ว แต่ไม่ทำให้แต้ม/คืนมัดจำล่าช้า
-- พอปิดใบแล้ว ให้แต้มสมาชิกทันที (ในธุรกรรมเดียวกัน)
create or replace function public.maybe_complete_booking(p_booking_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_b public.bookings;
begin
  select * into v_b from public.bookings where id = p_booking_id for update;
  if v_b.status not in ('confirmed', 'active') then
    return false;
  end if;

  -- มีชิ้นที่ยังไม่กลับ หรือยังไม่ได้ตรวจ
  if exists (
    select 1 from public.booking_items bi
    where bi.booking_id = p_booking_id and bi.status <> 'cancelled'
      and (bi.received_back_date is null
           or not exists (select 1 from public.return_inspections ri where ri.booking_item_id = bi.id))
  ) then
    return false;
  end if;

  -- ไม่มีชิ้นไหนที่ยังเช่าอยู่เลย (ยกเลิกหมด) → ไม่ใช่การปิดใบ
  if not exists (select 1 from public.booking_items where booking_id = p_booking_id and status <> 'cancelled') then
    return false;
  end if;

  -- กลับช้า แต่ยังไม่ได้ตัดสินค่าปรับ
  if v_b.late_fee_decided_at is null and exists (
    select 1 from public.booking_items
    where booking_id = p_booking_id and status <> 'cancelled' and received_back_date > expected_back_date
  ) then
    return false;
  end if;

  update public.bookings set status = 'completed', completed_at = now() where id = p_booking_id;
  perform public.log_booking_event(p_booking_id, 'completed');
  perform public.award_booking_loyalty(p_booking_id);
  return true;
end;
$$;

-- เปลี่ยนใบจองเป็น "ยืนยันแล้ว": block รอชำระ → block จองจริง (แถวเดิม ไม่มีช่องว่างให้ใครแทรก)
-- ตรวจซ้ำฝั่งเซิร์ฟเวอร์: ถ้าเลือกยืนยันตัวตนไว้ บัตรต้องผ่านการอนุมัติแล้วเท่านั้น
create or replace function public.confirm_booking_internal(
  p_booking_id uuid,
  p_actor_type text,
  p_actor_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_b public.bookings;
  v_identity public.identity_verification_status;
begin
  select * into v_b from public.bookings where id = p_booking_id for update;
  if v_b.verification_method_at_booking = 'national_id_pending' then
    select identity_verification_status into v_identity from public.customers where id = v_b.customer_id;
    if v_identity <> 'verified' then
      raise exception 'VELA_VERIFICATION_PENDING: identity must be approved before this booking can be confirmed';
    end if;
    update public.bookings set verification_method_at_booking = 'verified' where id = p_booking_id;
  end if;

  update public.availability_blocks
  set block_type = 'booking', expires_at = null
  where booking_item_id in (select id from public.booking_items where booking_id = p_booking_id);

  update public.booking_items set status = 'confirmed'
  where booking_id = p_booking_id and status = 'reserved';

  update public.bookings set status = 'confirmed', payment_deadline = null where id = p_booking_id;

  perform public.log_booking_event(p_booking_id, 'confirmed', '{}'::jsonb, p_actor_type, p_actor_id);
  perform public.queue_notification(p_booking_id, 'payment_confirmed');
end;
$$;

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------

-- สร้าง/อัปเดตลูกค้าจากโปรไฟล์ LINE (เรียกหลังเซิร์ฟเวอร์ตรวจ ID token กับ LINE แล้ว)
create or replace function public.upsert_line_customer(
  p_line_user_id text,
  p_display_name text,
  p_picture_url text default null
)
returns uuid
language sql
set search_path = ''
as $$
  insert into public.customers (line_user_id, line_display_name, line_picture_url, name)
  values (p_line_user_id, p_display_name, p_picture_url, coalesce(p_display_name, ''))
  on conflict (line_user_id) do update
    set line_display_name = excluded.line_display_name,
        line_picture_url  = excluded.line_picture_url
  returning id;
$$;

-- ---------------------------------------------------------------------
-- Checkout hold (15 minutes)
-- ---------------------------------------------------------------------

create or replace function public.create_hold(
  p_customer_id uuid,
  p_product_id uuid,
  p_start date,
  p_end date,
  p_method public.delivery_method
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_reason text;
  v_out smallint;
  v_ret smallint;
  v_hold_id uuid;
  v_expires timestamptz;
begin
  perform public.purge_expired_holds(array[p_product_id]);
  perform public.expire_unpaid_bookings(array[p_product_id]);

  -- ลูกค้าคนเดิมกดใหม่ (เช่น เปลี่ยนวิธีส่ง) → ลบ hold เก่าของตัวเองก่อน
  delete from public.booking_holds where customer_id = p_customer_id and product_id = p_product_id;

  v_reason := public.product_unavailable_reason(p_product_id, p_start, p_end, p_method);
  if v_reason = 'booked' then
    raise exception 'VELA_UNAVAILABLE: product is not available for these dates';
  elsif v_reason = 'too_soon' then
    raise exception 'VELA_TOO_SOON: not enough time to deliver before the rental start';
  elsif v_reason is not null then
    raise exception 'VELA_UNAVAILABLE: %', v_reason;
  end if;

  select t.outbound_days, t.return_transit_days into v_out, v_ret
  from public.default_transit_days(p_method) t;
  v_expires := now() + make_interval(mins => (select checkout_hold_minutes from public.settings));

  insert into public.booking_holds (customer_id, product_id, start_date, end_date, delivery_method, expires_at)
  values (p_customer_id, p_product_id, p_start, p_end, p_method, v_expires)
  returning id into v_hold_id;

  begin
    insert into public.availability_blocks (product_id, block_type, during, hold_id, expires_at)
    values (p_product_id, 'hold',
            public.block_range(p_start, p_end + v_ret, v_out, public.product_buffer_days(p_product_id)),
            v_hold_id, v_expires);
  exception when exclusion_violation then
    raise exception 'VELA_UNAVAILABLE: product was just taken for these dates';
  end;

  return jsonb_build_object('hold_id', v_hold_id, 'expires_at', v_expires);
end;
$$;

-- ---------------------------------------------------------------------
-- Create booking (customer or admin, same rules)
-- ---------------------------------------------------------------------
-- p_items: [{"product_id": "...", "rental_start": "2026-10-18", "rental_end": "2026-10-20",
--            "outbound_days": 1, "return_transit_days": 1}]   ← 2 ช่องหลังใช้ได้เฉพาะแอดมิน
-- p_verification_choice: ลูกค้าที่ยังไม่ยืนยันตัวตนต้องเลือก 'national_id' (ส่งบัตรแล้ว) หรือ 'security_deposit'
-- p_customer_reward_id: รางวัล Free Messenger ที่ลูกค้า "เลือกเปิดใช้เอง" (ไม่ใช้อัตโนมัติ)
-- p_discount: ส่วนลดค่าเช่า (ต้องไม่เกินค่าเช่า)
-- ทั้งใบสำเร็จหรือล้มเหลวพร้อมกัน: ถ้าชุดใดชุดหนึ่งไม่ว่าง จะไม่มีอะไรถูกบันทึกเลย
create or replace function public.create_booking(
  p_customer_id uuid,
  p_method public.delivery_method,
  p_items jsonb,
  p_delivery_fee numeric default 0,
  p_discount numeric default 0,
  p_notes text default '',
  p_source text default 'line',
  p_created_by uuid default null,
  p_verification_choice text default null,
  p_customer_reward_id uuid default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_settings public.settings;
  v_identity public.identity_verification_status;
  v_method_at_booking public.booking_verification_method;
  v_product_ids uuid[];
  v_period text;
  v_seq integer;
  v_booking_id uuid;
  v_booking_number text;
  v_deadline timestamptz;
  v_item jsonb;
  v_product public.products;
  v_start date;
  v_end date;
  v_reason text;
  v_out smallint;
  v_ret smallint;
  v_buffer smallint;
  v_range daterange;
  v_price numeric;
  v_security numeric;
  v_item_id uuid;
  v_rental_total numeric := 0;
  v_security_total numeric := 0;
  v_deposit numeric := 0;
  v_reward record;
  v_coverage numeric := 0;
  v_total_due numeric;
begin
  select * into v_settings from public.settings;

  select identity_verification_status into v_identity from public.customers where id = p_customer_id;
  if not found then
    raise exception 'VELA_NOT_FOUND: customer %', p_customer_id;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'VELA_INVALID_INPUT: booking needs at least one item';
  end if;
  if p_source not in ('line', 'admin') then
    raise exception 'VELA_INVALID_INPUT: unknown source %', p_source;
  end if;
  if coalesce(p_delivery_fee, 0) < 0 or coalesce(p_discount, 0) < 0 then
    raise exception 'VELA_INVALID_INPUT: fees cannot be negative';
  end if;

  -- ยืนยันตัวตนครั้งแรก: ดูจากสถานะยืนยันตัวตน ไม่ใช่จำนวนครั้งที่เคยเช่า
  if not v_settings.require_first_time_verification then
    v_method_at_booking := 'not_required';
  elsif v_identity = 'verified' then
    v_method_at_booking := 'verified';
  elsif p_verification_choice = 'national_id' then
    if v_identity <> 'pending' then
      raise exception 'VELA_VERIFICATION_REQUIRED: upload the ID document before booking with ID verification';
    end if;
    v_method_at_booking := 'national_id_pending';
  elsif p_verification_choice = 'security_deposit' then
    if not v_settings.security_deposit_alternative_enabled then
      raise exception 'VELA_DEPOSIT_OPTION_DISABLED: identity verification is required';
    end if;
    v_method_at_booking := 'security_deposit';
  else
    raise exception 'VELA_VERIFICATION_CHOICE_REQUIRED: choose ID verification or security deposit';
  end if;

  select array_agg((e->>'product_id')::uuid) into v_product_ids
  from jsonb_array_elements(p_items) e;

  -- เคลียร์ hold/ใบค้างชำระที่หมดเวลาแล้ว ก่อนเช็กว่าว่าง
  perform public.purge_expired_holds(v_product_ids);
  perform public.expire_unpaid_bookings(v_product_ids);
  -- ใช้ hold ของลูกค้าคนนี้เอง (ลบ hold แล้วบันทึกเป็นใบจองใน transaction เดียวกัน)
  delete from public.booking_holds
  where customer_id = p_customer_id and product_id = any (v_product_ids);

  -- เลขที่ใบจอง VELA-YYMM-NNN (นับใหม่ทุกเดือน ตามเวลาไทย)
  v_period := to_char(now() at time zone 'Asia/Bangkok', 'YYMM');
  insert into public.booking_number_counters as c (period, last_number) values (v_period, 1)
  on conflict (period) do update set last_number = c.last_number + 1
  returning last_number into v_seq;
  v_booking_number := 'VELA-' || v_period || '-' || lpad(v_seq::text, 3, '0');

  v_deadline := now() + make_interval(mins => v_settings.payment_window_minutes);

  insert into public.bookings (booking_number, customer_id, delivery_method, payment_deadline,
                               delivery_fee, discount, source, created_by, notes, verification_method_at_booking)
  values (v_booking_number, p_customer_id, p_method, v_deadline,
          coalesce(p_delivery_fee, 0), coalesce(p_discount, 0), p_source, p_created_by, coalesce(p_notes, ''),
          v_method_at_booking)
  returning id into v_booking_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    select * into v_product from public.products where id = (v_item->>'product_id')::uuid;
    if not found then
      raise exception 'VELA_NOT_FOUND: product %', v_item->>'product_id';
    end if;
    v_start := (v_item->>'rental_start')::date;
    v_end := (v_item->>'rental_end')::date;

    -- เช็กสถานะสินค้า/วันที่ (การทับซ้อนจริงให้ exclusion constraint ตัดสินด้านล่าง)
    v_reason := public.product_unavailable_reason(v_product.id, v_start, v_end, p_method);
    if v_reason = 'invalid_dates' then
      raise exception 'VELA_INVALID_DATES: % rental_end is before rental_start', v_product.product_code;
    elsif v_reason is not null and v_reason not in ('booked', 'too_soon') then
      raise exception 'VELA_UNAVAILABLE: % (%)', v_product.product_code, v_reason;
    end if;

    -- จำนวนวันขนส่ง: ค่า default ตามวิธีส่ง, แอดมินปรับเองได้
    select t.outbound_days, t.return_transit_days into v_out, v_ret
    from public.default_transit_days(p_method) t;
    if p_source = 'admin' then
      v_out := coalesce((v_item->>'outbound_days')::smallint, v_out);
      v_ret := coalesce((v_item->>'return_transit_days')::smallint, v_ret);
    end if;
    if p_method = 'pickup' and (v_out <> 0 or v_ret <> 0) then
      raise exception 'VELA_INVALID_INPUT: self pickup has no transit days';
    elsif p_method = 'messenger' and (v_out not between 0 and 1 or v_ret not between 0 and 1) then
      raise exception 'VELA_INVALID_INPUT: messenger transit can only be 0 or 1 day';
    elsif v_out < 0 or v_ret < 0 then
      raise exception 'VELA_INVALID_INPUT: transit days cannot be negative';
    end if;

    v_buffer := coalesce(v_product.buffer_days, v_settings.default_buffer_days);
    v_range := public.block_range(v_start, v_end + v_ret, v_out, v_buffer);
    if lower(v_range) < public.vela_today() then
      raise exception 'VELA_TOO_SOON: % needs to leave Vela on %, which has passed',
        v_product.product_code, lower(v_range);
    end if;

    v_price := public.calculate_rental_price(v_product.id, v_end - v_start + 1, v_settings.extra_day_percent);

    -- มูลค่าประกันของชิ้นนี้ (บันทึกไว้ในใบจอง)
    v_security := public.product_security_value(v_product.id);
    if v_method_at_booking = 'security_deposit' and coalesce(v_security, 0) <= 0 then
      raise exception 'VELA_SECURITY_VALUE_MISSING: % has no security value yet, please contact Vela',
        v_product.product_code;
    end if;

    insert into public.booking_items (booking_id, product_id, rental_start, rental_end, rental_price,
                                      extra_day_percent, security_value, outbound_days, return_transit_days, buffer_days)
    values (v_booking_id, v_product.id, v_start, v_end, v_price,
            v_settings.extra_day_percent, v_security, v_out, v_ret, v_buffer)
    returning id into v_item_id;

    -- บล็อกปฏิทิน: ถ้าทับกับใครอยู่ ฐานข้อมูลจะปฏิเสธ และยกเลิกทั้งใบ
    begin
      insert into public.availability_blocks (product_id, block_type, during, booking_item_id, expires_at, created_by)
      values (v_product.id, 'pending', v_range, v_item_id, v_deadline, p_created_by);
    exception when exclusion_violation then
      raise exception 'VELA_UNAVAILABLE: % is no longer available for these dates', v_product.product_code;
    end;

    v_rental_total := v_rental_total + v_price;
    v_security_total := v_security_total + coalesce(v_security, 0);
  end loop;

  -- ส่วนลดใช้กับค่าเช่าเท่านั้น
  if coalesce(p_discount, 0) > v_rental_total then
    raise exception 'VELA_INVALID_INPUT: discount is larger than the rental fee';
  end if;

  -- มัดจำ = % × มูลค่าประกันรวมของทุกชิ้นในใบจอง (เฉพาะลูกค้าที่เลือกวางมัดจำ)
  if v_method_at_booking = 'security_deposit' then
    v_deposit := public.calculate_security_deposit(v_security_total, v_settings.security_deposit_percent);
  end if;

  -- รางวัล Free Messenger: ลูกค้าเลือกเปิดใช้เอง ระบบไม่ใช้ให้อัตโนมัติ
  if p_customer_reward_id is not null then
    select cr.id, cr.max_value, cr.status, cr.expires_at, r.reward_type, r.delivery_method
    into v_reward
    from public.customer_rewards cr join public.rewards r on r.id = cr.reward_id
    where cr.id = p_customer_reward_id and cr.customer_id = p_customer_id
    for update of cr;
    if not found or v_reward.status <> 'available'
       or (v_reward.expires_at is not null and v_reward.expires_at <= now()) then
      raise exception 'VELA_REWARD_NOT_APPLICABLE: reward is not available';
    end if;
    if v_reward.reward_type <> 'delivery_fee_cover' or v_reward.delivery_method <> p_method
       or coalesce(p_delivery_fee, 0) <= 0 then
      raise exception 'VELA_REWARD_NOT_APPLICABLE: reward only covers % delivery fees', v_reward.delivery_method;
    end if;
    v_coverage := least(p_delivery_fee, v_reward.max_value);
    update public.customer_rewards
    set status = 'applied', booking_id = v_booking_id, applied_at = now(), value_applied = v_coverage
    where id = p_customer_reward_id;
  end if;

  update public.bookings
  set rental_fee = v_rental_total,
      security_value_total = v_security_total,
      deposit_rate = case when v_method_at_booking = 'security_deposit' then v_settings.security_deposit_percent else 0 end,
      deposit_calculated = v_deposit,
      deposit_amount = v_deposit,
      deposit_status = case when v_deposit > 0 then 'required'::public.deposit_status
                            else 'not_required'::public.deposit_status end,
      customer_reward_id = p_customer_reward_id,
      reward_coverage = v_coverage
  where id = v_booking_id
  returning total_due into v_total_due;

  perform public.log_booking_event(v_booking_id, 'created',
    jsonb_build_object('source', p_source, 'verification_method', v_method_at_booking),
    case when p_created_by is null then 'customer' else 'staff' end, p_created_by);
  perform public.queue_notification(v_booking_id, 'booking_created',
    jsonb_build_object('total_due', v_total_due, 'payment_deadline', v_deadline, 'deposit', v_deposit));

  return jsonb_build_object(
    'booking_id', v_booking_id,
    'booking_number', v_booking_number,
    'payment_deadline', v_deadline,
    'verification_method', v_method_at_booking,
    'deposit_amount', v_deposit,
    'reward_coverage', v_coverage,
    'total_due', v_total_due
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------

-- ลูกค้าส่งสลิป (ก่อนหมดเวลา) → หยุดนับเวลา บล็อกวันไว้จนกว่าแอดมินตรวจ
create or replace function public.submit_payment_slip(
  p_customer_id uuid,
  p_booking_id uuid,
  p_amount numeric,
  p_slip_path text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment_id uuid;
begin
  select * into v_booking from public.bookings
  where id = p_booking_id and customer_id = p_customer_id
  for update;
  if not found then
    raise exception 'VELA_NOT_FOUND: booking %', p_booking_id;   -- ไม่บอกว่าเป็นใบของคนอื่น
  end if;
  if v_booking.status <> 'pending_payment' or v_booking.payment_status not in ('unpaid', 'partially_paid') then
    raise exception 'VELA_INVALID_STATE: booking is % / %', v_booking.status, v_booking.payment_status;
  end if;
  if v_booking.payment_deadline is not null and v_booking.payment_deadline <= now() then
    raise exception 'VELA_DEADLINE_PASSED: payment deadline has passed';
  end if;

  insert into public.payments (booking_id, payment_type, amount, slip_image_path)
  values (p_booking_id, 'customer_payment', p_amount, p_slip_path)
  returning id into v_payment_id;

  update public.bookings set payment_status = 'waiting_verification' where id = p_booking_id;

  -- ระหว่างตรวจสลิป วันที่ยังถูกบล็อก และไม่มีวันหมดอายุ
  update public.availability_blocks set expires_at = null
  where booking_item_id in (select id from public.booking_items where booking_id = p_booking_id);

  perform public.refresh_deposit_status(p_booking_id);
  perform public.log_booking_event(p_booking_id, 'payment_uploaded',
    jsonb_build_object('payment_id', v_payment_id, 'amount', p_amount), 'customer', null);
  perform public.queue_notification(p_booking_id, 'payment_slip_received');
  return v_payment_id;
end;
$$;

create or replace function public.approve_payment(p_payment_id uuid, p_staff_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_payment public.payments;
  v_booking public.bookings;
  v_paid numeric;
  v_identity public.identity_verification_status;
begin
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: payment %', p_payment_id; end if;
  if v_payment.status <> 'waiting_verification' then
    raise exception 'VELA_INVALID_STATE: payment is already %', v_payment.status;
  end if;
  select * into v_booking from public.bookings where id = v_payment.booking_id for update;

  update public.payments set status = 'approved', verified_at = now(), verified_by = p_staff_id
  where id = p_payment_id;

  select coalesce(sum(amount), 0) into v_paid from public.payments
  where booking_id = v_booking.id and payment_type = 'customer_payment' and status = 'approved';

  perform public.log_booking_event(v_booking.id, 'payment_approved',
    jsonb_build_object('payment_id', p_payment_id, 'amount', v_payment.amount), 'staff', p_staff_id);

  if v_paid < v_booking.total_due then
    -- จ่ายไม่ครบ: ให้เวลาจ่ายส่วนที่เหลือใหม่ วันยังถูกบล็อกถึงเส้นตาย
    update public.bookings set payment_status = 'partially_paid' where id = v_booking.id;
    perform public.restart_payment_clock(v_booking.id);
    perform public.refresh_deposit_status(v_booking.id);
    return;
  end if;

  update public.bookings set payment_status = 'paid' where id = v_booking.id;

  -- รับเงินมัดจำเข้าสมุดบัญชี (ครั้งเดียวต่อใบจอง)
  if v_booking.deposit_amount > 0 then
    insert into public.deposit_transactions (booking_id, entry_type, amount, payment_id, reason, created_by)
    values (v_booking.id, 'collected', v_booking.deposit_amount, p_payment_id, 'deposit received with booking payment', p_staff_id)
    on conflict do nothing;
  end if;
  perform public.refresh_deposit_status(v_booking.id);

  if v_booking.status = 'pending_payment' then
    select identity_verification_status into v_identity from public.customers where id = v_booking.customer_id;
    if v_booking.verification_method_at_booking = 'national_id_pending' and v_identity <> 'verified' then
      -- จ่ายครบแล้ว แต่บัตรยังไม่ผ่าน: หยุดนับเวลา วันยังถูกบล็อก รอแอดมินตรวจบัตร
      perform public.pause_payment_clock(v_booking.id);
      perform public.log_booking_event(v_booking.id, 'awaiting_identity_verification');
    else
      perform public.confirm_booking_internal(v_booking.id, 'staff', p_staff_id);
    end if;
  end if;
end;
$$;

-- ปฏิเสธสลิป:
--   ปกติ → กลับไปรอชำระ ได้เวลาใหม่ 2 ชม. นับจากตอนนี้ วันยังถูกบล็อก + แจ้ง LINE ให้ส่งสลิปใหม่
--   p_cancel = true → "Reject & Cancel Booking" ยกเลิกใบจองและปลดวันทันที
create or replace function public.reject_payment(
  p_payment_id uuid,
  p_staff_id uuid,
  p_reason text default '',
  p_cancel boolean default false
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_payment public.payments;
  v_deadline timestamptz;
  v_has_approved boolean;
begin
  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: payment %', p_payment_id; end if;
  if v_payment.status <> 'waiting_verification' then
    raise exception 'VELA_INVALID_STATE: payment is already %', v_payment.status;
  end if;
  perform 1 from public.bookings where id = v_payment.booking_id for update;

  update public.payments
  set status = 'rejected', rejection_reason = p_reason, verified_at = now(), verified_by = p_staff_id
  where id = p_payment_id;

  perform public.log_booking_event(v_payment.booking_id, 'payment_rejected',
    jsonb_build_object('payment_id', p_payment_id, 'reason', p_reason, 'cancel', p_cancel), 'staff', p_staff_id);

  if p_cancel then
    perform public.cancel_booking_internal(v_payment.booking_id, 'payment_rejected', 'staff', p_staff_id);
    return;
  end if;

  -- ยังมีสลิปอื่นรอตรวจอยู่ → ยังไม่เริ่มนับเวลาใหม่
  if exists (select 1 from public.payments
             where booking_id = v_payment.booking_id and status = 'waiting_verification') then
    return;
  end if;

  select exists (select 1 from public.payments
                 where booking_id = v_payment.booking_id and status = 'approved'
                   and payment_type = 'customer_payment')
  into v_has_approved;

  update public.bookings
  set payment_status = case when v_has_approved then 'partially_paid'::public.payment_status
                            else 'unpaid'::public.payment_status end
  where id = v_payment.booking_id and status = 'pending_payment';

  v_deadline := public.restart_payment_clock(v_payment.booking_id);
  perform public.refresh_deposit_status(v_payment.booking_id);

  perform public.queue_notification(v_payment.booking_id, 'payment_rejected',
    jsonb_build_object('reason', p_reason, 'payment_deadline', v_deadline));
end;
$$;

-- แอดมินขยายเวลาชำระเงิน
create or replace function public.extend_payment_deadline(
  p_booking_id uuid,
  p_new_deadline timestamptz,
  p_staff_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;
  if v_booking.status <> 'pending_payment' then
    raise exception 'VELA_INVALID_STATE: booking is %', v_booking.status;
  end if;
  if p_new_deadline <= now() then
    raise exception 'VELA_INVALID_INPUT: new deadline must be in the future';
  end if;

  update public.bookings set payment_deadline = p_new_deadline where id = p_booking_id;
  -- ถ้ากำลังตรวจสลิปอยู่ block ไม่มีวันหมดอายุอยู่แล้ว ไม่ต้องแก้
  if v_booking.payment_status <> 'waiting_verification' then
    update public.availability_blocks set expires_at = p_new_deadline
    where block_type = 'pending'
      and booking_item_id in (select id from public.booking_items where booking_id = p_booking_id);
  end if;

  perform public.log_booking_event(p_booking_id, 'payment_deadline_extended',
    jsonb_build_object('from', v_booking.payment_deadline, 'to', p_new_deadline), 'staff', p_staff_id);
end;
$$;

-- แอดมินยืนยันใบจองเอง (เช่น ลูกค้าจ่ายเงินสด / คุยกันในแชทแล้ว)
create or replace function public.confirm_booking(p_booking_id uuid, p_staff_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status public.booking_status;
begin
  select status into v_status from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;
  if v_status <> 'pending_payment' then
    raise exception 'VELA_INVALID_STATE: booking is %', v_status;
  end if;
  perform public.confirm_booking_internal(p_booking_id, 'staff', p_staff_id);
end;
$$;

create or replace function public.cancel_booking(p_booking_id uuid, p_staff_id uuid, p_reason text default '')
returns void
language sql
set search_path = ''
as $$
  select public.cancel_booking_internal(p_booking_id, coalesce(nullif(p_reason, ''), 'cancelled_by_staff'),
                                        'staff', p_staff_id);
$$;

-- ---------------------------------------------------------------------
-- Operations: transit days, item status, returns, inspection, late fee, laundry
-- ---------------------------------------------------------------------

-- แอดมินปรับวันขนส่งของชุดในใบจอง (เช่น เมสเซนเจอร์ +1 วัน)
-- ถ้าทำให้ทับใบจองอื่น ฐานข้อมูลจะปฏิเสธ
create or replace function public.update_item_transit_days(
  p_item_id uuid,
  p_outbound_days smallint,
  p_return_transit_days smallint,
  p_staff_id uuid
)
returns daterange
language plpgsql
set search_path = ''
as $$
declare
  v_item public.booking_items;
  v_method public.delivery_method;
  v_range daterange;
begin
  select bi.* into v_item from public.booking_items bi where bi.id = p_item_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking item %', p_item_id; end if;
  if v_item.status in ('cancelled', 'returned', 'inspection', 'laundry', 'completed') then
    raise exception 'VELA_INVALID_STATE: item is %', v_item.status;
  end if;
  select delivery_method into v_method from public.bookings where id = v_item.booking_id;

  if v_method = 'pickup' and (p_outbound_days <> 0 or p_return_transit_days <> 0) then
    raise exception 'VELA_INVALID_INPUT: self pickup has no transit days';
  elsif v_method = 'messenger' and (p_outbound_days not between 0 and 1 or p_return_transit_days not between 0 and 1) then
    raise exception 'VELA_INVALID_INPUT: messenger transit can only be 0 or 1 day';
  elsif p_outbound_days < 0 or p_return_transit_days < 0 then
    raise exception 'VELA_INVALID_INPUT: transit days cannot be negative';
  end if;

  update public.booking_items
  set outbound_days = p_outbound_days, return_transit_days = p_return_transit_days
  where id = p_item_id;

  v_range := public.refresh_item_block(p_item_id);

  perform public.log_booking_event(v_item.booking_id, 'transit_days_changed',
    jsonb_build_object('booking_item_id', p_item_id, 'outbound_days', p_outbound_days,
                       'return_transit_days', p_return_transit_days), 'staff', p_staff_id);
  return v_range;
end;
$$;

-- พนักงานเลื่อนสถานะงาน: confirmed → preparing → ready → rented
-- ส่งให้เมสเซนเจอร์แล้ว (rented) = รางวัล Free Messenger ถูกใช้จริง
create or replace function public.update_item_status(
  p_item_id uuid,
  p_status public.booking_item_status,
  p_staff_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_item public.booking_items;
begin
  if p_status not in ('preparing', 'ready', 'rented') then
    raise exception 'VELA_INVALID_INPUT: use receive_return / record_inspection / laundry functions for %', p_status;
  end if;
  select * into v_item from public.booking_items where id = p_item_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking item %', p_item_id; end if;
  if v_item.status not in ('confirmed', 'preparing', 'ready', 'rented') then
    raise exception 'VELA_INVALID_STATE: item is %', v_item.status;
  end if;

  update public.booking_items set status = p_status where id = p_item_id;
  if p_status = 'rented' then
    update public.bookings set status = 'active' where id = v_item.booking_id and status = 'confirmed';
    update public.customer_rewards set status = 'used', used_at = now()
    where booking_id = v_item.booking_id and status = 'applied';
  end if;

  perform public.log_booking_event(v_item.booking_id, 'item_' || p_status::text,
    jsonb_build_object('booking_item_id', p_item_id), 'staff', p_staff_id);
  if p_status = 'ready' then
    perform public.queue_notification(v_item.booking_id, 'ready_for_pickup');
  elsif p_status = 'rented' then
    perform public.queue_notification(v_item.booking_id, 'rental_started');
  end if;
end;
$$;

-- "รับคืน": ร้านได้รับของจริงแล้ว
-- วันที่ได้รับจริงแทนที่วันประมาณการ แล้วคำนวณวันว่างใหม่อัตโนมัติ
--   มาเร็ว → ปลดวันที่เหลือคืน, มาช้า → บล็อกต่อ (ถ้าชนใบถัดไป หยุดก่อนวันนั้นและแจ้งเตือน)
create or replace function public.receive_return(
  p_booking_id uuid,
  p_staff_id uuid,
  p_item_ids uuid[] default null,     -- ไม่ระบุ = รับคืนทุกชิ้นที่ยังไม่กลับ
  p_received_on date default null,    -- ไม่ระบุ = วันนี้
  p_notes text default ''
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_received date := coalesce(p_received_on, public.vela_today());
  v_return_id uuid;
  v_item_id uuid;
  v_count integer := 0;
begin
  if v_received > public.vela_today() then
    raise exception 'VELA_INVALID_DATES: received date cannot be in the future';
  end if;
  perform 1 from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;

  insert into public.returns (booking_id, received_on, received_by, notes)
  values (p_booking_id, v_received, p_staff_id, coalesce(p_notes, ''))
  returning id into v_return_id;

  for v_item_id in
    select id from public.booking_items
    where booking_id = p_booking_id
      and received_back_date is null
      and status in ('confirmed', 'preparing', 'ready', 'rented', 'overdue')
      and (p_item_ids is null or id = any (p_item_ids))
    for update
  loop
    update public.booking_items
    set received_back_date = v_received, status = 'returned'
    where id = v_item_id;
    perform public.refresh_item_block(v_item_id, null, true);
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'VELA_INVALID_STATE: no items waiting to be returned';
  end if;

  perform public.log_booking_event(p_booking_id, 'returned',
    jsonb_build_object('return_id', v_return_id, 'received_on', v_received, 'items', v_count), 'staff', p_staff_id);
  perform public.queue_notification(p_booking_id, 'returned');
  return v_return_id;
end;
$$;

-- ตรวจสภาพหลังรับคืน (= ตัดสินค่าเสียหาย) แล้วส่งต่อ: ซัก / ซ่อม / พร้อมเช่า / หาย
create or replace function public.record_inspection(
  p_item_id uuid,
  p_staff_id uuid,
  p_condition public.inspection_condition,
  p_next_step public.inspection_next_step,
  p_damage_fee numeric default 0,
  p_repair_cost numeric default 0,
  p_notes text default '',
  p_image_path text default null,
  p_return_id uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_item public.booking_items;
  v_inspection_id uuid;
begin
  select * into v_item from public.booking_items where id = p_item_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking item %', p_item_id; end if;
  if v_item.status not in ('returned', 'inspection') then
    raise exception 'VELA_INVALID_STATE: item is %', v_item.status;
  end if;
  if (p_condition = 'lost') <> (p_next_step = 'lost') then
    raise exception 'VELA_INVALID_INPUT: lost condition and lost next step go together';
  end if;

  insert into public.return_inspections (return_id, booking_item_id, condition, next_step, damage_fee,
                                         repair_cost, notes, image_path, inspected_by)
  values (p_return_id, p_item_id, p_condition, p_next_step, coalesce(p_damage_fee, 0),
          coalesce(p_repair_cost, 0), coalesce(p_notes, ''), p_image_path, p_staff_id)
  returning id into v_inspection_id;

  -- ค่าเสียหายเป็นราคาที่แอดมินกรอกเอง ใช้ตามนั้นเป๊ะ (ไม่ปัดเลข 9)
  if coalesce(p_damage_fee, 0) > 0 then
    update public.bookings set damage_fee = damage_fee + p_damage_fee where id = v_item.booking_id;
  end if;

  if p_next_step = 'laundry' then
    insert into public.laundry_jobs (product_id, booking_item_id) values (v_item.product_id, p_item_id);
    update public.booking_items set status = 'laundry' where id = p_item_id;
  else
    if p_next_step = 'repair' then
      update public.products set status = 'repair' where id = v_item.product_id;
    elsif p_next_step = 'lost' then
      update public.products set status = 'lost' where id = v_item.product_id;
    end if;
    update public.booking_items set status = 'completed' where id = p_item_id;
  end if;

  perform public.log_booking_event(v_item.booking_id, 'inspected',
    jsonb_build_object('booking_item_id', p_item_id, 'condition', p_condition, 'next_step', p_next_step),
    'staff', p_staff_id);
  perform public.maybe_complete_booking(v_item.booking_id);
  return v_inspection_id;
end;
$$;

-- ตัดสินค่าปรับคืนช้า (กรอกเอง ใช้ตามนั้น ไม่ปัดเลข 9; 0 บาทก็ได้) → ปลดล็อกการปิดใบจอง
create or replace function public.record_late_fee_decision(
  p_booking_id uuid,
  p_staff_id uuid,
  p_late_fee numeric,
  p_note text default ''
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_late_fee is null or p_late_fee < 0 then
    raise exception 'VELA_INVALID_INPUT: late fee cannot be negative';
  end if;
  update public.bookings
  set late_fee = p_late_fee, late_fee_decided_at = now(), late_fee_decided_by = p_staff_id
  where id = p_booking_id and status in ('confirmed', 'active');
  if not found then
    raise exception 'VELA_INVALID_STATE: booking % is not open', p_booking_id;
  end if;
  perform public.log_booking_event(p_booking_id, 'late_fee_decided',
    jsonb_build_object('late_fee', p_late_fee, 'note', p_note), 'staff', p_staff_id);
  perform public.maybe_complete_booking(p_booking_id);
end;
$$;

-- คิวซัก: waiting → in_laundry → ready (ready = ชุดพร้อมเช่า)
-- การซักไม่เกี่ยวกับการปิดใบจองแล้ว (ใบจองปิดตั้งแต่ตรวจสภาพเสร็จ)
create or replace function public.update_laundry_job(
  p_job_id uuid,
  p_status public.laundry_status,
  p_staff_id uuid,
  p_cost numeric default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_job public.laundry_jobs;
begin
  select * into v_job from public.laundry_jobs where id = p_job_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: laundry job %', p_job_id; end if;

  update public.laundry_jobs
  set status = p_status,
      cost = coalesce(p_cost, cost),
      sent_at = case when p_status = 'in_laundry' then coalesce(sent_at, now()) else sent_at end,
      ready_at = case when p_status = 'ready' then now() else null end
  where id = p_job_id;

  if p_status = 'ready' and v_job.booking_item_id is not null then
    update public.booking_items set status = 'completed'
    where id = v_job.booking_item_id and status = 'laundry';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Manual blocks (photoshoot, personal use, repair, laundry overrun)
-- ---------------------------------------------------------------------

create or replace function public.create_manual_block(
  p_product_id uuid,
  p_start date,
  p_end date,                     -- วันสุดท้ายที่บล็อก (นับรวม)
  p_staff_id uuid,
  p_type public.block_type default 'manual',
  p_note text default ''
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_type not in ('manual', 'repair') then
    raise exception 'VELA_INVALID_INPUT: manual blocks must be manual or repair';
  end if;
  if p_end < p_start then
    raise exception 'VELA_INVALID_DATES: end is before start';
  end if;
  perform public.purge_expired_holds(array[p_product_id]);
  perform public.expire_unpaid_bookings(array[p_product_id]);
  begin
    insert into public.availability_blocks (product_id, block_type, during, note, created_by)
    values (p_product_id, p_type, daterange(p_start, p_end + 1, '[)'), coalesce(p_note, ''), p_staff_id)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'VELA_UNAVAILABLE: these dates overlap an existing booking or block';
  end;
  return v_id;
end;
$$;

create or replace function public.delete_manual_block(p_block_id uuid, p_staff_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from public.availability_blocks
  where id = p_block_id and block_type in ('manual', 'repair');
  if not found then
    raise exception 'VELA_NOT_FOUND: manual block %', p_block_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Scheduled jobs (called by pg_cron, see file 10)
-- ---------------------------------------------------------------------

-- ทุกนาที: ลบ hold หมดเวลา + ยกเลิกใบที่ไม่จ่ายภายในเวลา
create or replace function public.run_expiry_jobs()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_holds integer;
  v_cancelled integer;
begin
  v_holds := public.purge_expired_holds();
  v_cancelled := public.expire_unpaid_bookings();
  return jsonb_build_object('holds_removed', v_holds, 'bookings_cancelled', v_cancelled);
end;
$$;

-- ทุกวัน (หลังเที่ยงคืนเวลาไทย): ชุดที่ควรกลับถึงร้านแล้วแต่ยังไม่ได้รับคืน
--   → สถานะ overdue, บล็อกปฏิทินต่อ (ครอบวันนี้ + วันซัก), แจ้งเตือน LINE ครั้งแรก
--   ถ้าบล็อกต่อแล้วชนใบจองถัดไป → หยุดก่อนวันนั้นและบันทึก "next_booking_at_risk"
-- (ค่าปรับคืนช้าแอดมินตัดสินเองผ่าน record_late_fee_decision)
create or replace function public.mark_overdue_items()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_item public.booking_items;
  v_count integer := 0;
  v_today date := public.vela_today();
begin
  for v_item in
    select * from public.booking_items
    where received_back_date is null
      and status in ('confirmed', 'preparing', 'ready', 'rented', 'overdue')
      and expected_back_date < v_today
    for update skip locked
  loop
    if v_item.status <> 'overdue' then
      update public.booking_items set status = 'overdue' where id = v_item.id;
      perform public.log_booking_event(v_item.booking_id, 'overdue',
        jsonb_build_object('booking_item_id', v_item.id, 'expected_back_date', v_item.expected_back_date));
      perform public.queue_notification(v_item.booking_id, 'overdue',
        jsonb_build_object('rental_end', v_item.rental_end));
    end if;
    perform public.refresh_item_block(v_item.id, v_today, true);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
