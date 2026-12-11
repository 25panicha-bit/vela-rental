-- =====================================================================
-- Vela Rental: 3/10 first-time identity verification + security deposit tables
-- =====================================================================
-- ข้อมูลบัตรประชาชนเป็นข้อมูลอ่อนไหวมาก:
--   • ไม่เก็บเลขบัตรประชาชน ไม่ทำ OCR
--   • ไฟล์รูปอยู่ใน private bucket "identity-documents" เท่านั้น เก็บแค่ path (ไม่เก็บ URL)
--   • ตาราง Membership ห้ามอ้างอิงตารางในไฟล์นี้

-- สถานะยืนยันตัวตนอยู่ในข้อมูลลูกค้า (ไม่ใช่ข้อมูลสมาชิก)
alter table public.customers
  add column identity_verification_status public.identity_verification_status not null default 'not_started',
  add column verified_at timestamptz;

-- หนึ่งแถว = การส่งเอกสารหนึ่งครั้ง (เก็บประวัติทุกครั้ง)
create table public.customer_verifications (
  id                       uuid primary key default gen_random_uuid(),
  customer_id              uuid not null references public.customers (id) on delete cascade,
  verification_type        public.verification_type not null default 'national_id',
  status                   public.verification_record_status not null default 'pending',
  document_type            text not null default 'thai_national_id_front',
  -- path ใน bucket identity-documents: {customer_id}/{verification_id}.jpg (มีแต่ UUID ไม่มีชื่อ/เลขบัตร)
  document_storage_path    text,
  submitted_at             timestamptz not null default now(),
  verified_at              timestamptz,
  verified_by              uuid,
  rejected_at              timestamptz,
  rejection_reason         text,
  revoked_at               timestamptz,
  revoked_by               uuid,
  revoke_reason            text,
  consent_version          text not null,
  consent_at               timestamptz not null,
  document_deleted_at      timestamptz,
  document_deleted_reason  text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint national_id_has_document check (
    verification_type <> 'national_id' or document_storage_path is not null or document_deleted_at is not null
  )
);
create index customer_verifications_customer_idx on public.customer_verifications (customer_id, submitted_at desc);
-- ลูกค้าหนึ่งคนมีเอกสารรอตรวจได้ทีละชุดเท่านั้น
create unique index customer_verifications_one_pending on public.customer_verifications (customer_id)
  where status = 'pending';
create trigger customer_verifications_updated_at before update on public.customer_verifications
  for each row execute function public.set_updated_at();

-- บันทึกทุกครั้งที่แอดมินเปิดดู/อนุมัติ/ปฏิเสธ/เพิกถอน/ลบเอกสาร (เพิ่มอย่างเดียว)
create table public.identity_access_log (
  id               bigint generated always as identity primary key,
  verification_id  uuid references public.customer_verifications (id) on delete set null,
  customer_id      uuid not null references public.customers (id) on delete cascade,
  staff_id         uuid,
  action           public.identity_access_action not null,
  created_at       timestamptz not null default now()
);
create index identity_access_log_customer_idx on public.identity_access_log (customer_id, created_at desc);

-- สมุดบัญชีเงินมัดจำ: ทุกการเปลี่ยนแปลงเป็นแถวใหม่ ห้ามแก้ยอดตรง ๆ
-- ยอดคงเหลือ = รับมา − คืน − หักเป็นค่าเสียหาย/ค่าปรับ − ริบ
create table public.deposit_transactions (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings (id) on delete cascade,
  entry_type   public.deposit_entry_type not null,
  amount       numeric(10,2) not null check (amount > 0),
  charge_type  public.deposit_charge_type,     -- ใช้กับ applied_to_charge / forfeited
  payment_id   uuid references public.payments (id),
  reason       text not null default '',
  created_by   uuid,                            -- staff id (ว่าง = ระบบ)
  created_at   timestamptz not null default now(),
  constraint charge_type_when_applied check (
    (entry_type in ('applied_to_charge', 'forfeited')) = (charge_type is not null)
  )
);
create index deposit_transactions_booking_idx on public.deposit_transactions (booking_id, created_at);
-- รับมัดจำได้ครั้งเดียวต่อใบจอง
create unique index deposit_transactions_one_collected on public.deposit_transactions (booking_id)
  where entry_type = 'collected';
