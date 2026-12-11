-- =====================================================================
-- Vela Rental: 8/10 VELA Membership, Points and Rewards functions
-- =====================================================================
-- service_role เท่านั้น (ไฟล์ 9)
-- ระบบสมาชิกไม่อ่าน customer_verifications / identity_access_log / มัดจำ เด็ดขาด
-- สถานะยืนยันตัวตนไม่มีผลกับแต้ม ระดับ หรือยอดสะสม

-- ---------------------------------------------------------------------
-- Formulas
-- ---------------------------------------------------------------------

-- ยอดที่นับแต้ม/ระดับ = ค่าเช่าชุดหลังหักส่วนลดค่าเช่า
-- ไม่นับ: มัดจำ ค่าส่ง ค่าปรับ ค่าเสียหาย ค่าซ่อม (ส่วนที่รางวัล Free Messenger จ่ายแทนก็เป็นค่าส่ง จึงไม่กระทบ)
create or replace function public.booking_eligible_spend(p_booking_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select greatest(rental_fee - discount, 0) from public.bookings where id = p_booking_id;
$$;

-- แต้ม = ปัดลง(ยอดที่นับ × ตัวคูณของระดับ ÷ บาทต่อแต้ม)   เช่น 900 ÷ 50 = 18
create or replace function public.points_for_spend(p_spend numeric, p_multiplier numeric, p_baht_per_point integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select floor(coalesce(p_spend, 0) * coalesce(p_multiplier, 1) / p_baht_per_point)::integer;
$$;

-- ระดับที่ยอดสะสมนี้ผ่านเกณฑ์ (สูงสุดที่ผ่าน)
create or replace function public.membership_tier_for_spend(p_spend numeric)
returns uuid
language sql
stable
set search_path = ''
as $$
  select id from public.membership_tiers
  where active and minimum_lifetime_spend <= coalesce(p_spend, 0)
  order by minimum_lifetime_spend desc limit 1;
$$;

-- เพิ่มแถวในสมุดแต้ม + อัปเดตค่าแคชในธุรกรรมเดียวกันเสมอ
create or replace function public.post_loyalty_transaction(
  p_customer_id uuid,
  p_type public.loyalty_transaction_type,
  p_points integer,
  p_reason text,
  p_created_by uuid default null,
  p_eligible_spend numeric default 0,
  p_booking_id uuid default null,
  p_customer_reward_id uuid default null,
  p_reverses_transaction_id uuid default null,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_expiry_months integer;
begin
  select points_expiry_months into v_expiry_months from public.settings;
  insert into public.loyalty_transactions (customer_id, type, points, eligible_spend, booking_id, customer_reward_id,
                                           reverses_transaction_id, reason, created_by, idempotency_key, expires_at)
  values (p_customer_id, p_type, p_points, coalesce(p_eligible_spend, 0), p_booking_id, p_customer_reward_id,
          p_reverses_transaction_id, coalesce(p_reason, ''), p_created_by, p_idempotency_key,
          case when p_type in ('earn', 'bonus') and v_expiry_months is not null
               then now() + make_interval(months => v_expiry_months) end)
  returning id into v_id;

  update public.customer_memberships
  set points_balance = points_balance + p_points,
      lifetime_eligible_spend = lifetime_eligible_spend + coalesce(p_eligible_spend, 0)
  where customer_id = p_customer_id;
  return v_id;
end;
$$;

-- เลื่อนระดับอัตโนมัติ (ขึ้นอย่างเดียว ไม่ลดระดับอัตโนมัติเด็ดขาด)
create or replace function public.upgrade_tier_if_qualified(p_customer_id uuid, p_booking_id uuid default null)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_m public.customer_memberships;
  v_current_min numeric;
  v_new uuid;
  v_new_min numeric;
  v_new_name text;
begin
  select * into v_m from public.customer_memberships where customer_id = p_customer_id for update;
  select minimum_lifetime_spend into v_current_min from public.membership_tiers where id = v_m.membership_tier_id;
  v_new := public.membership_tier_for_spend(v_m.lifetime_eligible_spend);
  select minimum_lifetime_spend, name into v_new_min, v_new_name from public.membership_tiers where id = v_new;
  if v_new is null or v_new_min <= v_current_min then
    return false;
  end if;

  update public.customer_memberships set membership_tier_id = v_new, tier_updated_at = now()
  where customer_id = p_customer_id;
  insert into public.membership_tier_history (customer_id, old_tier_id, new_tier_id, lifetime_spend_at_change, reason)
  values (p_customer_id, v_m.membership_tier_id, v_new, v_m.lifetime_eligible_spend, 'auto_upgrade');
  if p_booking_id is not null then
    perform public.queue_notification(p_booking_id, 'tier_upgraded', jsonb_build_object('tier', v_new_name));
  else
    perform public.queue_customer_notification(p_customer_id, 'tier_upgraded', jsonb_build_object('tier', v_new_name));
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- Booking completed → earn points (idempotent)
-- ---------------------------------------------------------------------
-- เรียกจาก maybe_complete_booking ในธุรกรรมเดียวกัน และจากงานตรวจทุกคืน
-- รันซ้ำกี่ครั้งก็ได้แต้ม/ยอดสะสมครั้งเดียว (unique index loyalty_one_earn_per_booking)
create or replace function public.award_booking_loyalty(p_booking_id uuid)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_b public.bookings;
  v_m public.customer_memberships;
  v_tier public.membership_tiers;
  v_bpp integer;
  v_nudge numeric;
  v_eligible numeric;
  v_points integer;
  v_tx uuid;
  v_before integer;
  v_reward_cost integer;
  v_next public.membership_tiers;
  v_spend_after numeric;
begin
  select * into v_b from public.bookings where id = p_booking_id;
  if not found or v_b.status <> 'completed' then
    return null;
  end if;
  select baht_per_point, tier_nudge_amount into v_bpp, v_nudge from public.settings;

  -- ล็อกแถวสมาชิกก่อน กันการให้แต้มซ้อนกัน
  select * into v_m from public.customer_memberships where customer_id = v_b.customer_id for update;
  select * into v_tier from public.membership_tiers where id = v_m.membership_tier_id;

  v_eligible := public.booking_eligible_spend(p_booking_id);
  v_points := public.points_for_spend(v_eligible, v_tier.points_multiplier, v_bpp);
  v_before := v_m.points_balance;

  insert into public.loyalty_transactions (customer_id, type, points, eligible_spend, booking_id,
                                           baht_per_point, points_multiplier, reason, expires_at)
  select v_b.customer_id, 'earn', v_points, v_eligible, p_booking_id, v_bpp, v_tier.points_multiplier,
         'booking completed',
         case when s.points_expiry_months is not null then now() + make_interval(months => s.points_expiry_months) end
  from public.settings s
  on conflict (booking_id) where type = 'earn' do nothing
  returning id into v_tx;

  if v_tx is null then
    return null;   -- เคยให้แต้มใบนี้ไปแล้ว ไม่ทำซ้ำ
  end if;

  update public.customer_memberships
  set points_balance = points_balance + v_points,
      lifetime_eligible_spend = lifetime_eligible_spend + v_eligible
  where customer_id = v_b.customer_id;
  v_spend_after := v_m.lifetime_eligible_spend + v_eligible;

  -- แจ้ง LINE
  select min(points_cost) into v_reward_cost from public.rewards where active;
  if v_points > 0 then
    perform public.queue_notification(p_booking_id, 'points_earned', jsonb_build_object(
      'points', v_points,
      'available_points', greatest(v_before + v_points, 0),
      'points_to_reward', greatest(coalesce(v_reward_cost, 0) - (v_before + v_points), 0)));
  end if;
  if v_reward_cost is not null and v_before < v_reward_cost and v_before + v_points >= v_reward_cost then
    perform public.queue_notification(p_booking_id, 'reward_ready');
  end if;

  if not public.upgrade_tier_if_qualified(v_b.customer_id, p_booking_id) then
    -- ใกล้ถึงระดับถัดไป → ชวนเช่าต่อ
    select t.* into v_next from public.membership_tiers t
    where t.active and t.minimum_lifetime_spend > v_tier.minimum_lifetime_spend
    order by t.minimum_lifetime_spend limit 1;
    if v_next.id is not null and v_next.minimum_lifetime_spend - v_spend_after <= v_nudge then
      perform public.queue_notification(p_booking_id, 'tier_nearby', jsonb_build_object(
        'next_tier', v_next.name, 'amount_remaining', v_next.minimum_lifetime_spend - v_spend_after));
    end if;
  end if;

  return v_points;
end;
$$;

-- ย้อนแต้มของใบจองที่ปิดไปแล้ว (เช่น คืนเงินภายหลัง)
-- เพิ่มแถว reversal (ไม่ลบ/แก้แถว earn เดิม) แต้มติดลบได้ภายใน แต่ระดับไม่ลดอัตโนมัติ
create or replace function public.reverse_booking_loyalty(p_booking_id uuid, p_staff_id uuid, p_reason text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_earn public.loyalty_transactions;
  v_id uuid;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  select * into v_earn from public.loyalty_transactions where booking_id = p_booking_id and type = 'earn';
  if not found then
    raise exception 'VELA_NOT_FOUND: no points were earned for this booking';
  end if;
  perform 1 from public.customer_memberships where customer_id = v_earn.customer_id for update;
  if exists (select 1 from public.loyalty_transactions where reverses_transaction_id = v_earn.id) then
    raise exception 'VELA_INVALID_STATE: already reversed';
  end if;
  v_id := public.post_loyalty_transaction(v_earn.customer_id, 'reversal', -v_earn.points, p_reason, p_staff_id,
                                          -v_earn.eligible_spend, p_booking_id, null, v_earn.id);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Rewards
-- ---------------------------------------------------------------------

-- ลูกค้าแลกรางวัลเอง (100 แต้ม → Free Messenger 1 ครั้ง)
-- กดซ้ำ/เน็ตกระตุก: ใช้ idempotency_key เดิม → ได้รางวัลชิ้นเดิม ไม่ตัดแต้มซ้ำ
create or replace function public.redeem_reward(
  p_customer_id uuid,
  p_reward_id uuid,
  p_idempotency_key text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_reward public.rewards;
  v_m public.customer_memberships;
  v_existing uuid;
  v_cr uuid;
  v_tx uuid;
begin
  if coalesce(p_idempotency_key, '') = '' then
    raise exception 'VELA_INVALID_INPUT: idempotency key required';
  end if;
  -- ล็อกแถวสมาชิก: การแลกของลูกค้าคนเดียวกันทำได้ทีละรายการ
  select * into v_m from public.customer_memberships where customer_id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: customer %', p_customer_id; end if;

  select customer_reward_id into v_existing from public.loyalty_transactions
  where idempotency_key = p_idempotency_key and customer_id = p_customer_id and type = 'redeem';
  if v_existing is not null then
    return v_existing;
  end if;

  select * into v_reward from public.rewards where id = p_reward_id and active;
  if not found then raise exception 'VELA_NOT_FOUND: reward is not available'; end if;

  -- ต้องมีแต้มพอจริง (แต้มติดลบ/มีหนี้แต้ม = แลกไม่ได้)
  if v_m.points_balance < v_reward.points_cost then
    raise exception 'VELA_NOT_ENOUGH_POINTS: % points needed', v_reward.points_cost;
  end if;

  insert into public.customer_rewards (customer_id, reward_id, points_spent, max_value, expires_at)
  values (p_customer_id, p_reward_id, v_reward.points_cost, v_reward.max_value,
          case when v_reward.valid_days is not null then now() + make_interval(days => v_reward.valid_days) end)
  returning id into v_cr;

  v_tx := public.post_loyalty_transaction(p_customer_id, 'redeem', -v_reward.points_cost,
                                          'redeemed ' || v_reward.code, null, 0, null, v_cr, null, p_idempotency_key);
  update public.customer_rewards set redeem_transaction_id = v_tx where id = v_cr;
  return v_cr;
end;
$$;

-- แอดมินยกเลิกรางวัลที่ยังไม่ได้ใช้ (คืนแต้มด้วย reversal ของรายการแลก)
create or replace function public.cancel_customer_reward(
  p_customer_reward_id uuid,
  p_staff_id uuid,
  p_reason text,
  p_refund_points boolean default true
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_cr public.customer_rewards;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  select * into v_cr from public.customer_rewards where id = p_customer_reward_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: reward %', p_customer_reward_id; end if;
  if v_cr.status <> 'available' then
    raise exception 'VELA_INVALID_STATE: reward is %', v_cr.status;
  end if;
  perform 1 from public.customer_memberships where customer_id = v_cr.customer_id for update;

  update public.customer_rewards set status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason
  where id = p_customer_reward_id;
  if p_refund_points then
    perform public.post_loyalty_transaction(v_cr.customer_id, 'reversal', v_cr.points_spent, p_reason, p_staff_id,
                                            0, null, v_cr.id, v_cr.redeem_transaction_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Admin adjustments (all audited in the ledger / tier history)
-- ---------------------------------------------------------------------

create or replace function public.adjust_points(
  p_customer_id uuid,
  p_staff_id uuid,
  p_points integer,
  p_reason text,
  p_is_bonus boolean default false,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  if p_points is null or p_points = 0 or (p_is_bonus and p_points < 0) then
    raise exception 'VELA_INVALID_INPUT: points must be non-zero (bonus must be positive)';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  perform 1 from public.customer_memberships where customer_id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: customer %', p_customer_id; end if;
  return public.post_loyalty_transaction(p_customer_id,
    case when p_is_bonus then 'bonus'::public.loyalty_transaction_type else 'adjustment'::public.loyalty_transaction_type end,
    p_points, p_reason, p_staff_id, 0, null, null, null, p_idempotency_key);
end;
$$;

-- แก้ระดับสมาชิกเอง (กรณีพิเศษเท่านั้น) ต้องมีสิทธิ์ can_adjust_membership_tier
create or replace function public.adjust_membership_tier(
  p_customer_id uuid,
  p_staff_id uuid,
  p_tier_code text,
  p_reason text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_m public.customer_memberships;
  v_tier uuid;
begin
  perform public.assert_staff_permission(p_staff_id, 'adjust_tier');
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  select id into v_tier from public.membership_tiers where code = p_tier_code and active;
  if v_tier is null then raise exception 'VELA_NOT_FOUND: tier %', p_tier_code; end if;
  select * into v_m from public.customer_memberships where customer_id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: customer %', p_customer_id; end if;
  if v_m.membership_tier_id = v_tier then
    return;
  end if;
  update public.customer_memberships set membership_tier_id = v_tier, tier_updated_at = now()
  where customer_id = p_customer_id;
  insert into public.membership_tier_history (customer_id, old_tier_id, new_tier_id, lifetime_spend_at_change,
                                              reason, note, changed_by)
  values (p_customer_id, v_m.membership_tier_id, v_tier, v_m.lifetime_eligible_spend,
          'manual_adjustment', p_reason, p_staff_id);
end;
$$;

-- ---------------------------------------------------------------------
-- Member page summary (/member)
-- ---------------------------------------------------------------------
-- ลูกค้าเห็นแต้มไม่ติดลบเสมอ: available = max(ยอดในสมุด, 0), หนี้แต้ม = max(−ยอด, 0)
-- แต้มรอรับ (pending) = ใบจองที่ยืนยัน/กำลังเช่า และยังไม่ปิด (ไม่นับ hold, ค้างจ่าย, ยกเลิก)
create or replace function public.get_member_summary(p_customer_id uuid)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_m public.customer_memberships;
  v_tier public.membership_tiers;
  v_next public.membership_tiers;
  v_bpp integer;
  v_pending_points integer;
  v_pending_spend numeric;
  v_reward public.rewards;
begin
  select * into v_m from public.customer_memberships where customer_id = p_customer_id;
  if not found then raise exception 'VELA_NOT_FOUND: customer %', p_customer_id; end if;
  select * into v_tier from public.membership_tiers where id = v_m.membership_tier_id;
  select baht_per_point into v_bpp from public.settings;

  select coalesce(sum(public.points_for_spend(greatest(b.rental_fee - b.discount, 0), v_tier.points_multiplier, v_bpp)), 0),
         coalesce(sum(greatest(b.rental_fee - b.discount, 0)), 0)
  into v_pending_points, v_pending_spend
  from public.bookings b
  where b.customer_id = p_customer_id and b.status in ('confirmed', 'active');

  select t.* into v_next from public.membership_tiers t
  where t.active and t.minimum_lifetime_spend > v_tier.minimum_lifetime_spend
  order by t.minimum_lifetime_spend limit 1;

  select r.* into v_reward from public.rewards r where r.active order by r.points_cost, r.sort_order limit 1;

  return jsonb_build_object(
    'tier', jsonb_build_object('code', v_tier.code, 'name', v_tier.name),
    'available_points', greatest(v_m.points_balance, 0),
    'points_deficit', greatest(-v_m.points_balance, 0),
    'pending_points', v_pending_points,
    'lifetime_eligible_spend', v_m.lifetime_eligible_spend,
    'pending_spend', v_pending_spend,
    'next_tier', case when v_next.id is null then null else jsonb_build_object(
      'code', v_next.code,
      'name', v_next.name,
      'minimum_lifetime_spend', v_next.minimum_lifetime_spend,
      'amount_remaining', greatest(v_next.minimum_lifetime_spend - v_m.lifetime_eligible_spend, 0),
      'amount_remaining_after_pending',
        greatest(v_next.minimum_lifetime_spend - v_m.lifetime_eligible_spend - v_pending_spend, 0)) end,
    'is_highest_tier', v_next.id is null,
    'reward', case when v_reward.id is null then null else jsonb_build_object(
      'reward_id', v_reward.id,
      'code', v_reward.code,
      'name', v_reward.name,
      'points_cost', v_reward.points_cost,
      'points_needed', greatest(v_reward.points_cost - v_m.points_balance, 0),
      'points_needed_after_pending', greatest(v_reward.points_cost - v_m.points_balance - v_pending_points, 0),
      'can_redeem', v_m.points_balance >= v_reward.points_cost) end,
    'available_rewards', (select count(*) from public.customer_rewards
                          where customer_id = p_customer_id and status = 'available')
  );
end;
$$;

-- ---------------------------------------------------------------------
-- Maintenance
-- ---------------------------------------------------------------------

-- คำนวณค่าแคชใหม่จากสมุดแต้ม (สมุดคือความจริงเสมอ)
create or replace function public.reconcile_membership_cache(p_customer_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.customer_memberships m
  set points_balance = coalesce(t.points, 0),
      lifetime_eligible_spend = coalesce(t.spend, 0)
  from (select sum(points) as points, sum(eligible_spend) as spend
        from public.loyalty_transactions where customer_id = p_customer_id) t
  where m.customer_id = p_customer_id;
$$;

-- ทุกวัน: รางวัลหมดอายุ + ให้แต้มใบจองที่ปิดแล้วแต่ยังไม่ได้แต้ม (กันตกหล่น ไม่ให้ซ้ำ)
-- (การหมดอายุของแต้มเปิดได้ใน settings.points_expiry_months: งานตัดแต้มหมดอายุยังไม่เปิดใน MVP)
create or replace function public.run_daily_membership_jobs()
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_expired integer;
  v_awarded integer := 0;
  v_booking uuid;
begin
  update public.customer_rewards set status = 'expired'
  where status = 'available' and expires_at is not null and expires_at <= now();
  get diagnostics v_expired = row_count;

  for v_booking in
    select b.id from public.bookings b
    where b.status = 'completed'
      and not exists (select 1 from public.loyalty_transactions lt where lt.booking_id = b.id and lt.type = 'earn')
  loop
    if public.award_booking_loyalty(v_booking) is not null then
      v_awarded := v_awarded + 1;
    end if;
  end loop;
  return jsonb_build_object('rewards_expired', v_expired, 'bookings_awarded', v_awarded);
end;
$$;
