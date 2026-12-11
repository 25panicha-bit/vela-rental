-- =====================================================================
-- Vela Rental: 2/10 core tables (catalog, customers, bookings, calendar, payments, operations)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Settings (one row) and editable content
-- ---------------------------------------------------------------------

create table public.settings (
  id boolean primary key default true check (id),           -- บังคับให้มีแถวเดียว
  default_buffer_days            smallint not null default 1   check (default_buffer_days between 0 and 2),
  checkout_hold_minutes          smallint not null default 15  check (checkout_hold_minutes in (5, 10, 15, 30)),
  payment_window_minutes         integer  not null default 120 check (payment_window_minutes > 0),
  extra_day_percent              numeric(5,2) not null default 30 check (extra_day_percent >= 0),
  parcel_outbound_days           smallint not null default 2 check (parcel_outbound_days >= 0),
  parcel_return_transit_days     smallint not null default 2 check (parcel_return_transit_days >= 0),
  messenger_outbound_days        smallint not null default 0 check (messenger_outbound_days between 0 and 1),
  messenger_return_transit_days  smallint not null default 0 check (messenger_return_transit_days between 0 and 1),
  late_fee_per_day               numeric(10,2) not null default 100 check (late_fee_per_day >= 0),
  payment_instructions           text not null default '',
  pickup_location                text not null default '',
  store_contact                  text not null default '',
  -- ยืนยันตัวตนครั้งแรก + มัดจำ (Step 5c)
  require_first_time_verification       boolean not null default true,
  security_deposit_alternative_enabled  boolean not null default true,
  security_deposit_percent              numeric(5,2) not null default 20 check (security_deposit_percent between 0 and 100),
  security_value_default_source         text not null default 'cost_price' check (security_value_default_source in ('cost_price')),
  verification_consent_text             text not null default
    'ข้าพเจ้ายินยอมให้ Vela Rental เก็บข้อมูลและเอกสารนี้ เพื่อใช้สำหรับการยืนยันตัวตนและการให้บริการเช่าของ Vela Rental เท่านั้น',
  verification_consent_version          text not null default 'v1',
  identity_document_retention_days      integer check (identity_document_retention_days > 0),  -- ว่าง = เก็บจนกว่าจะเพิกถอน/ขอลบ
  allowed_verification_document_types   text[] not null default '{thai_national_id_front}',
  -- สมาชิก / แต้ม (Step 5d)
  baht_per_point                        integer not null default 50 check (baht_per_point > 0),
  points_expiry_months                  integer check (points_expiry_months > 0),             -- ว่าง = แต้มไม่หมดอายุ
  tier_nudge_amount                     numeric(10,2) not null default 1000 check (tier_nudge_amount >= 0),
  updated_at                     timestamptz not null default now()
);
insert into public.settings (id) values (true);

-- หน้าเนื้อหาที่แอดมินแก้เองได้ (กฎการเช่า, วิธีเช่า)
create table public.content_pages (
  slug        text primary key,
  title       text not null,
  body        text not null default '',
  updated_at  timestamptz not null default now()
);
insert into public.content_pages (slug, title) values
  ('rental-rules', 'กฎการเช่า / Rental Rules'),
  ('how-to-rent',  'วิธีเช่า / How to Rent');

-- ข้อความแจ้งเตือน LINE ที่แอดมินแก้ได้ ({{booking_number}} ฯลฯ แทนค่าตอนส่ง)
create table public.notification_templates (
  notification_type  text primary key,
  template           text not null default '',
  enabled            boolean not null default true,
  updated_at         timestamptz not null default now()
);
insert into public.notification_templates (notification_type) values
  ('booking_created'), ('payment_pending'), ('payment_slip_received'), ('payment_confirmed'),
  ('payment_rejected'), ('booking_cancelled'), ('before_rental'), ('ready_for_pickup'),
  ('rental_started'), ('return_reminder'), ('return_due_today'), ('overdue'),
  ('returned'), ('deposit_returned'), ('waitlist_available'),
  ('identity_verified'), ('identity_rejected'), ('deposit_required'),
  ('points_earned'), ('reward_ready'), ('tier_nearby'), ('tier_upgraded');

-- ---------------------------------------------------------------------
-- Staff (Supabase Auth users who can use /admin)
-- ---------------------------------------------------------------------

create table public.staff_profiles (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  role          public.staff_role not null default 'staff',
  display_name  text not null,
  -- สิทธิ์พิเศษ ต้องเปิดให้ทีละคน (ปิดไว้แม้เป็นแอดมิน)
  can_view_identity_documents  boolean not null default false,
  can_adjust_membership_tier   boolean not null default false,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------

create table public.categories (
  code        text primary key check (code ~ '^[A-Z]{2,3}$'),
  name_en     text not null,
  name_th     text not null,
  sort_order  smallint not null default 0
);
insert into public.categories (code, name_en, name_th, sort_order) values
  ('DR',  'Dress',        'เดรส',          1),
  ('TP',  'Top',          'เสื้อ',          2),
  ('SK',  'Skirt',        'กระโปรง',       3),
  ('PT',  'Pants',        'กางเกง',        4),
  ('SET', 'Matching Set', 'เซ็ต',          5),
  ('BL',  'Blazer',       'เบลเซอร์',       6),
  ('JK',  'Jacket',       'แจ็กเก็ต',       7),
  ('BG',  'Bag',          'กระเป๋า',        8),
  ('AC',  'Accessories',  'เครื่องประดับ',    9),
  ('HT',  'Hat / Cap',    'หมวก',          10),
  ('SH',  'Shoes',        'รองเท้า',        11);

-- หนึ่งแถว = เสื้อผ้าหนึ่งชิ้นจริง (ชุดเหมือนกัน 2 ตัว = 2 แถว 2 รหัส)
create table public.products (
  id              uuid primary key default gen_random_uuid(),
  product_code    text not null unique,
  brand           text not null default '',
  brand_country   text not null check (brand_country ~ '^[A-Z]{2}$'),
  category        text not null references public.categories (code),
  product_name    text not null,
  size            text not null default '',
  colour          text not null default '',
  measurements    text not null default '',
  description     text not null default '',
  condition       text not null default '',
  rental_1_day    numeric(10,2) not null check (rental_1_day >= 0),
  rental_3_day    numeric(10,2) not null check (rental_3_day >= 0),
  rental_5_day    numeric(10,2) not null check (rental_5_day >= 0),
  buffer_days     smallint check (buffer_days between 0 and 2),  -- ว่าง = ใช้ค่า default ของร้าน
  status          public.product_status not null default 'active',
  main_image_url  text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- รหัสสินค้า = ประเทศ-หมวด-เลขรัน และต้องตรงกับประเทศ/หมวดที่กรอก
  constraint product_code_format check (product_code ~ '^[A-Z]{2}-[A-Z]{2,3}-[0-9]{3,}$'),
  constraint product_code_matches check (
    split_part(product_code, '-', 1) = brand_country
    and split_part(product_code, '-', 2) = category
  )
);
create index products_status_idx on public.products (status);
create index products_category_idx on public.products (category);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

-- ราคาทุน + มูลค่าประกัน แยกตารางไว้ ลูกค้ามองไม่เห็นเด็ดขาด (เฉพาะแอดมิน)
-- มัดจำ = % ที่ตั้งไว้ × มูลค่าประกัน (ถ้าไม่ได้ตั้งมูลค่าประกัน ใช้ราคาทุน)
create table public.product_costs (
  product_id      uuid primary key references public.products (id) on delete cascade,
  cost_price      numeric(10,2) check (cost_price >= 0),
  security_value  numeric(10,2) check (security_value >= 0),
  notes       text not null default '',
  updated_at  timestamptz not null default now()
);

create table public.product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references public.products (id) on delete cascade,
  image_url   text not null,
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, sort_order);

create table public.product_status_history (
  id          bigint generated always as identity primary key,
  product_id  uuid not null references public.products (id) on delete cascade,
  booking_id  uuid,
  old_status  text,
  new_status  text not null,
  changed_by  uuid,
  created_at  timestamptz not null default now()
);
create index product_status_history_product_idx on public.product_status_history (product_id, created_at desc);

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------

-- ลูกค้าระบุตัวตนด้วย LINE User ID (ลูกค้าที่แอดมินสร้างเองอาจยังไม่มี)
create table public.customers (
  id                 uuid primary key default gen_random_uuid(),
  line_user_id       text unique,
  line_display_name  text,
  line_picture_url   text,
  name               text not null default '',
  phone              text not null default '',
  instagram          text not null default '',
  notes              text not null default '',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Bookings and booking items
-- ---------------------------------------------------------------------

create table public.booking_number_counters (
  period       text primary key,   -- 'YYMM' ตามเวลาไทย
  last_number  integer not null default 0
);

create table public.bookings (
  id                uuid primary key default gen_random_uuid(),
  booking_number    text not null unique,              -- VELA-2610-001
  customer_id       uuid not null references public.customers (id),
  status            public.booking_status not null default 'pending_payment',
  payment_status    public.payment_status not null default 'unpaid',
  delivery_method   public.delivery_method not null,
  -- เส้นตายชำระเงิน: ว่าง = หยุดนับเวลา (กำลังตรวจสลิป / จ่ายแล้วรอตรวจบัตร)
  payment_deadline  timestamptz,
  -- เงิน: แต่ละประเภทแยกช่อง (มัดจำไม่ใช่รายได้, ส่วนลดใช้กับค่าเช่าเท่านั้น)
  rental_fee        numeric(10,2) not null default 0 check (rental_fee >= 0),
  discount          numeric(10,2) not null default 0 check (discount >= 0),   -- ส่วนลดค่าเช่า
  delivery_fee      numeric(10,2) not null default 0 check (delivery_fee >= 0),
  reward_coverage   numeric(10,2) not null default 0 check (reward_coverage >= 0), -- ส่วนที่รางวัล Free Messenger จ่ายแทน
  late_fee          numeric(10,2) not null default 0 check (late_fee >= 0),
  damage_fee        numeric(10,2) not null default 0 check (damage_fee >= 0),
  -- มัดจำ (Step 5c): เก็บกติกาที่ใช้ ณ ตอนจองไว้ในใบจอง
  verification_method_at_booking  public.booking_verification_method not null,
  security_value_total            numeric(10,2) not null default 0 check (security_value_total >= 0),
  deposit_rate                    numeric(5,2) not null default 0,
  deposit_calculated              numeric(10,2) not null default 0 check (deposit_calculated >= 0),
  deposit_amount                  numeric(10,2) not null default 0 check (deposit_amount >= 0),
  deposit_status                  public.deposit_status not null default 'not_required',
  deposit_override_by             uuid,
  deposit_override_reason         text,
  deposit_hold_reason             text,
  -- รางวัลที่ใช้กับใบจองนี้ (FK เพิ่มในไฟล์ 4)
  customer_reward_id  uuid,
  -- ถ้าคืนช้า ต้องมีการตัดสินค่าปรับก่อนปิดใบจอง (0 บาทก็ได้)
  late_fee_decided_at  timestamptz,
  late_fee_decided_by  uuid,
  completed_at      timestamptz,
  total_due         numeric(10,2) generated always as
                      (rental_fee - discount + deposit_amount + delivery_fee - reward_coverage + late_fee + damage_fee) stored,
  source            text not null default 'line' check (source in ('line', 'admin')),
  created_by        uuid,                              -- staff user id ถ้าแอดมินสร้าง
  notes             text not null default '',
  cancelled_at      timestamptz,
  cancel_reason     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint reward_within_delivery check (reward_coverage <= delivery_fee),
  constraint deposit_matches_method check (
    (verification_method_at_booking = 'security_deposit') or (deposit_amount = 0)
  )
);
create index bookings_customer_idx on public.bookings (customer_id, created_at desc);
create index bookings_deadline_idx on public.bookings (payment_deadline)
  where status = 'pending_payment' and payment_deadline is not null;
create index bookings_customer_status_idx on public.bookings (customer_id, status);
create trigger bookings_updated_at before update on public.bookings
  for each row execute function public.set_updated_at();

-- หนึ่งแถว = ชุดหนึ่งตัวในใบจอง
-- "วันเช่าที่ลูกค้าจ่ายเงิน" อยู่ที่นี่ ส่วน "วันที่สินค้าถูกบล็อก" อยู่ใน availability_blocks
create table public.booking_items (
  id                    uuid primary key default gen_random_uuid(),
  booking_id            uuid not null references public.bookings (id) on delete cascade,
  product_id            uuid not null references public.products (id),
  -- วันเช่าของลูกค้า (นับรวมวันแรกและวันคืน)
  rental_start          date not null,
  rental_end            date not null,
  rental_days           integer generated always as (rental_end - rental_start + 1) stored,
  -- ราคาและจำนวนวันขนส่ง/ซัก ณ ตอนจอง (ตั้งค่าเปลี่ยนทีหลังไม่กระทบใบจองเก่า)
  rental_price          numeric(10,2) not null check (rental_price >= 0),
  extra_day_percent     numeric(5,2) not null,
  security_value        numeric(10,2),        -- มูลค่าประกัน ณ ตอนจอง (ใช้คิดมัดจำ)
  outbound_days         smallint not null check (outbound_days >= 0),
  return_transit_days   smallint not null check (return_transit_days >= 0),
  buffer_days           smallint not null check (buffer_days between 0 and 2),
  -- วันที่ร้านได้รับของคืนจริง (ว่าง = ยังไม่กลับ)
  received_back_date    date,
  -- วันที่คำนวณให้พนักงานดู
  ship_by_date          date generated always as (rental_start - outbound_days) stored,
  expected_back_date    date generated always as (rental_end + return_transit_days) stored,
  back_date             date generated always as
                          (coalesce(received_back_date, rental_end + return_transit_days)) stored,
  available_again_date  date generated always as
                          (coalesce(received_back_date, rental_end + return_transit_days) + buffer_days + 1) stored,
  status                public.booking_item_status not null default 'reserved',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint rental_dates_order check (rental_end >= rental_start)
);
create index booking_items_booking_idx on public.booking_items (booking_id);
create index booking_items_product_idx on public.booking_items (product_id, rental_start);
-- หาชุดที่ยังไม่กลับร้าน (ใช้ทุกครั้งที่ค้นหาว่าง)
create index booking_items_not_back_idx on public.booking_items (product_id, expected_back_date)
  where received_back_date is null;
create trigger booking_items_updated_at before update on public.booking_items
  for each row execute function public.set_updated_at();

-- hold ระหว่างลูกค้ากรอกข้อมูลจอง (15 นาที)
create table public.booking_holds (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.customers (id) on delete cascade,
  product_id       uuid not null references public.products (id) on delete cascade,
  start_date       date not null,
  end_date         date not null,
  delivery_method  public.delivery_method not null,
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now(),
  constraint hold_dates_order check (end_date >= start_date)
);
create index booking_holds_expires_idx on public.booking_holds (expires_at);

-- ---------------------------------------------------------------------
-- Availability blocks: the inventory calendar
-- ---------------------------------------------------------------------
-- ตารางนี้คือ "ปฏิทินสินค้า" ทุกวันที่ชุดไม่ว่างจะอยู่ที่นี่
-- ตารางนี้ลูกค้าเห็นได้ (ใช้แสดงปฏิทิน real-time) จึงห้ามใส่ข้อมูลส่วนตัวลูกค้า
create table public.availability_blocks (
  id               uuid primary key default gen_random_uuid(),
  product_id       uuid not null references public.products (id) on delete cascade,
  block_type       public.block_type not null,
  -- ช่วงวันที่ถูกบล็อก แบบ [วันแรกที่บล็อก, วันแรกที่ว่าง)
  during           daterange not null,
  booking_item_id  uuid unique references public.booking_items (id) on delete cascade,
  hold_id          uuid unique references public.booking_holds (id) on delete cascade,
  expires_at       timestamptz,
  note             text not null default '',   -- ข้อความนี้ลูกค้าเห็นได้ ห้ามใส่ข้อมูลส่วนตัว
  created_by       uuid,
  created_at       timestamptz not null default now(),

  constraint during_is_bounded check (
    not isempty(during) and not lower_inf(during) and not upper_inf(during)
  ),
  -- hold ต้องมีวันหมดอายุ, booking/manual/repair ห้ามหมดอายุ, pending มีหรือไม่มีก็ได้ (ไม่มี = กำลังตรวจสลิป)
  constraint expiry_matches_type check (
    (block_type = 'hold' and expires_at is not null)
    or (block_type = 'pending')
    or (block_type in ('booking', 'manual', 'repair') and expires_at is null)
  ),
  constraint links_match_type check (
    (block_type = 'hold' and hold_id is not null and booking_item_id is null)
    or (block_type in ('pending', 'booking') and booking_item_id is not null and hold_id is null)
    or (block_type in ('manual', 'repair') and booking_item_id is null and hold_id is null)
  ),

  -- *** หัวใจของการป้องกันจองซ้อน ***
  -- ฐานข้อมูลจะไม่ยอมบันทึกช่วงวันที่ทับกันของสินค้าชิ้นเดียวกันเด็ดขาด
  -- ไม่ว่าจะมาจากหน้าลูกค้า หน้าแอดมิน หรือกดจองพร้อมกันในเสี้ยววินาที
  constraint no_overlapping_blocks
    exclude using gist (product_id with =, during with &&)
);
create index availability_blocks_expires_idx on public.availability_blocks (expires_at)
  where expires_at is not null;

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------

create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  booking_id        uuid not null references public.bookings (id) on delete cascade,
  payment_type      public.payment_type not null default 'customer_payment',
  amount            numeric(10,2) not null check (amount > 0),
  slip_image_path   text,                  -- path ใน Storage bucket "payment-slips"
  status            public.payment_record_status not null default 'waiting_verification',
  rejection_reason  text,
  note              text not null default '',
  uploaded_at       timestamptz not null default now(),
  verified_at       timestamptz,
  verified_by       uuid,
  created_at        timestamptz not null default now()
);
create index payments_booking_idx on public.payments (booking_id);
create index payments_waiting_idx on public.payments (uploaded_at) where status = 'waiting_verification';

-- ---------------------------------------------------------------------
-- Timeline, returns, inspections, laundry
-- ---------------------------------------------------------------------

-- ไทม์ไลน์ของใบจอง (บันทึกเพิ่มอย่างเดียว ไม่แก้ไข)
create table public.booking_events (
  id          bigint generated always as identity primary key,
  booking_id  uuid not null references public.bookings (id) on delete cascade,
  event_type  text not null,
  detail      jsonb not null default '{}'::jsonb,
  actor_type  text not null check (actor_type in ('customer', 'staff', 'system')),
  actor_id    uuid,
  created_at  timestamptz not null default now()
);
create index booking_events_booking_idx on public.booking_events (booking_id, created_at);

create table public.returns (
  id           uuid primary key default gen_random_uuid(),
  booking_id   uuid not null references public.bookings (id) on delete cascade,
  received_on  date not null,
  received_by  uuid,
  notes        text not null default '',
  created_at   timestamptz not null default now()
);
create index returns_booking_idx on public.returns (booking_id);

create table public.return_inspections (
  id               uuid primary key default gen_random_uuid(),
  return_id        uuid references public.returns (id) on delete set null,
  booking_item_id  uuid not null unique references public.booking_items (id) on delete cascade,
  condition        public.inspection_condition not null,
  next_step        public.inspection_next_step not null,
  damage_fee       numeric(10,2) not null default 0 check (damage_fee >= 0),
  repair_cost      numeric(10,2) not null default 0 check (repair_cost >= 0),
  notes            text not null default '',
  image_path       text,
  inspected_by     uuid,
  created_at       timestamptz not null default now()
);

create table public.laundry_jobs (
  id               uuid primary key default gen_random_uuid(),
  product_id       uuid not null references public.products (id) on delete cascade,
  booking_item_id  uuid references public.booking_items (id) on delete set null,
  status           public.laundry_status not null default 'waiting',
  cost             numeric(10,2) not null default 0 check (cost >= 0),
  sent_at          timestamptz,
  ready_at         timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index laundry_jobs_open_idx on public.laundry_jobs (product_id) where status <> 'ready';
create trigger laundry_jobs_updated_at before update on public.laundry_jobs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Notifications, favorites, waitlist
-- ---------------------------------------------------------------------

-- คิวข้อความ LINE: ระบบใส่แถวไว้ แล้ว worker ฝั่งเซิร์ฟเวอร์เป็นคนส่ง
create table public.notifications (
  id                 uuid primary key default gen_random_uuid(),
  customer_id        uuid not null references public.customers (id) on delete cascade,
  booking_id         uuid references public.bookings (id) on delete cascade,
  notification_type  text not null,
  payload            jsonb not null default '{}'::jsonb,
  message            text,                 -- ข้อความที่ส่งจริง (เติมตอนส่ง)
  status             public.notification_status not null default 'queued',
  error              text,
  sent_at            timestamptz,
  created_at         timestamptz not null default now()
);
create index notifications_queued_idx on public.notifications (created_at) where status = 'queued';

create table public.favorites (
  customer_id  uuid not null references public.customers (id) on delete cascade,
  product_id   uuid not null references public.products (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (customer_id, product_id)
);

create table public.waitlists (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.customers (id) on delete cascade,
  product_id       uuid not null references public.products (id) on delete cascade,
  start_date       date not null,
  end_date         date not null,
  delivery_method  public.delivery_method not null default 'pickup',
  status           public.waitlist_status not null default 'waiting',
  created_at       timestamptz not null default now(),
  constraint waitlist_dates_order check (end_date >= start_date)
);
create index waitlists_product_idx on public.waitlists (product_id) where status = 'waiting';

-- ---------------------------------------------------------------------
-- Product status history (automatic)
-- ---------------------------------------------------------------------

create or replace function public.log_product_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    insert into public.product_status_history (product_id, old_status, new_status, changed_by)
    values (new.id, old.status::text, new.status::text, auth.uid());
  end if;
  return new;
end;
$$;
create trigger products_status_history after update of status on public.products
  for each row execute function public.log_product_status_change();
