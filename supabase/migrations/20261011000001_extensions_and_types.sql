-- =====================================================================
-- Vela Rental: 1/10 extensions, enum types, shared helper functions
-- =====================================================================

-- btree_gist ทำให้ใช้ "=" กับ uuid ใน exclusion constraint ได้
-- (ใช้ป้องกันการจองซ้อนในไฟล์ถัดไป)
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Enum types
-- ---------------------------------------------------------------------

-- สถานะของตัวสินค้า (ชิ้นจริง): ใช้งานได้ / ซ่อม / หาย / เลิกใช้
create type public.product_status as enum ('active', 'repair', 'lost', 'retired');

create type public.delivery_method as enum ('pickup', 'messenger', 'parcel');

-- สถานะของใบจองทั้งใบ
create type public.booking_status as enum (
  'pending_payment',  -- รอชำระเงิน (บล็อกวันไว้ชั่วคราว)
  'confirmed',        -- ชำระแล้ว/แอดมินยืนยันแล้ว
  'active',           -- มีชุดอยู่กับลูกค้าแล้ว
  'completed',        -- คืนครบ ตรวจครบ จบงาน
  'cancelled'
);

-- สถานะการชำระเงินของใบจอง
create type public.payment_status as enum (
  'unpaid', 'waiting_verification', 'partially_paid', 'paid', 'refunded'
);

-- สถานะของชุดแต่ละตัวในใบจอง (เดินตาม flow การทำงานหน้าร้าน)
create type public.booking_item_status as enum (
  'reserved',     -- อยู่ในใบจองที่ยังไม่จ่าย
  'confirmed',
  'preparing',
  'ready',        -- พร้อมให้รับ/พร้อมส่ง
  'rented',       -- อยู่กับลูกค้า (รวมช่วงขนส่ง)
  'overdue',      -- เลยวันที่ควรกลับถึงร้านแล้วแต่ยังไม่ได้รับคืน
  'returned',     -- ร้านได้รับคืนแล้ว
  'inspection',
  'laundry',
  'completed',
  'cancelled'
);

-- ประเภทของการบล็อกปฏิทินสินค้า
create type public.block_type as enum (
  'hold',     -- ลูกค้ากำลังกรอกจอง (หมดอายุใน 15 นาที)
  'pending',  -- ส่งใบจองแล้ว รอชำระ (หมดอายุตาม payment_deadline)
  'booking',  -- ยืนยันแล้ว
  'manual',   -- แอดมินบล็อกเอง (ถ่ายรูป, ใช้ส่วนตัว, ซักไม่ทัน)
  'repair'    -- ส่งซ่อม
);

create type public.payment_type as enum (
  'customer_payment',  -- เงินที่ลูกค้าโอนเข้ามา (สลิป)
  'deposit_refund',    -- คืนมัดจำให้ลูกค้า
  'refund'             -- คืนเงินอื่น ๆ (เช่น ยกเลิก)
);

create type public.payment_record_status as enum ('waiting_verification', 'approved', 'rejected');

create type public.staff_role as enum ('staff', 'admin');

create type public.inspection_condition as enum ('normal', 'minor_damage', 'major_damage', 'lost');

create type public.inspection_next_step as enum ('laundry', 'repair', 'available', 'lost');

create type public.laundry_status as enum ('waiting', 'in_laundry', 'ready');

create type public.notification_status as enum ('queued', 'sent', 'failed', 'skipped');

create type public.waitlist_status as enum ('waiting', 'notified', 'booked', 'cancelled');

-- ---- ยืนยันตัวตนครั้งแรก + มัดจำ (Step 5c) ----

-- สถานะยืนยันตัวตนของลูกค้า (เป็นตัวตัดสินว่าต้องวางมัดจำหรือไม่ ไม่ใช่จำนวนครั้งที่เคยเช่า)
create type public.identity_verification_status as enum ('not_started', 'pending', 'verified', 'rejected', 'revoked');

create type public.verification_type as enum ('national_id', 'security_deposit');

create type public.verification_record_status as enum ('pending', 'verified', 'rejected', 'revoked');

-- วิธีที่ใช้ตอนจอง (บันทึกไว้ในใบจอง แม้ตั้งค่าเปลี่ยนภายหลัง)
create type public.booking_verification_method as enum (
  'verified',             -- ยืนยันตัวตนแล้ว ไม่ต้องวางมัดจำ
  'national_id_pending',  -- ส่งบัตรแล้ว รอแอดมินตรวจ (ยืนยันใบจองไม่ได้จนกว่าจะผ่าน)
  'security_deposit',     -- ไม่ให้บัตร วางมัดจำแทน
  'not_required'          -- ร้านปิดระบบยืนยันตัวตนไว้
);

create type public.deposit_status as enum (
  'not_required', 'required', 'pending', 'paid', 'held', 'partially_refunded', 'refunded', 'forfeited'
);

create type public.deposit_entry_type as enum ('collected', 'refunded', 'applied_to_charge', 'forfeited');

create type public.deposit_charge_type as enum ('damage', 'lost', 'late_fee', 'other');

create type public.identity_access_action as enum ('view_document', 'approve', 'reject', 'revoke', 'delete_document');

-- ---- สมาชิก / แต้ม / รางวัล (Step 5d) ----

create type public.loyalty_transaction_type as enum ('earn', 'redeem', 'bonus', 'expire', 'reversal', 'adjustment');

create type public.customer_reward_status as enum ('available', 'applied', 'used', 'expired', 'cancelled');

create type public.tier_change_reason as enum ('initial', 'auto_upgrade', 'manual_adjustment');

-- ---------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------

-- "วันนี้" ตามเวลาประเทศไทยเสมอ (ไม่ใช้ UTC)
create or replace function public.vela_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Bangkok')::date;
$$;

-- ปัดราคาขึ้นให้ลงท้ายด้วย 9 (ใช้กับราคาที่ระบบคำนวณเองเท่านั้น)
-- ตัวอย่าง: 173 → 179, 181 → 189, 179 → 179, 2100 → 2109
create or replace function public.round_up_to_9(amount numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select ceil((amount - 9) / 10) * 10 + 9;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
