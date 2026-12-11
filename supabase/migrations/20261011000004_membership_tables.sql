-- =====================================================================
-- Vela Rental: 4/10 VELA Membership, Points and Rewards tables
-- =====================================================================
-- สามเรื่องแยกกันเด็ดขาด:
--   แต้ม (Vela Points)  = สกุลเงินสะสม ใช้แลกรางวัล       → loyalty_transactions
--   รางวัล (Rewards)     = สิทธิ์ที่แลกด้วยแต้ม              → rewards / customer_rewards
--   ระดับสมาชิก (Tier)   = สถานะระยะยาว ตามยอดเช่าสะสมทั้งหมด → membership_tiers / customer_memberships
-- ระบบสมาชิกไม่อ่านข้อมูลยืนยันตัวตนหรือมัดจำเลย

create table public.membership_tiers (
  id                      uuid primary key default gen_random_uuid(),
  code                    text not null unique check (code ~ '^[A-Z_]+$'),
  name                    text not null,
  minimum_lifetime_spend  numeric(12,2) not null unique check (minimum_lifetime_spend >= 0),
  points_multiplier       numeric(4,2) not null default 1.0 check (points_multiplier > 0),
  benefits                jsonb not null default '{}'::jsonb,   -- สิทธิพิเศษในอนาคต (ยังไม่เปิดใช้ใน MVP)
  sort_order              smallint not null default 0,
  active                  boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create trigger membership_tiers_updated_at before update on public.membership_tiers
  for each row execute function public.set_updated_at();

insert into public.membership_tiers (code, name, minimum_lifetime_spend, points_multiplier, sort_order) values
  ('MEMBER', 'VELA MEMBER', 0,     1.0, 1),
  ('MUSE',   'VELA MUSE',   5000,  1.0, 2),
  ('ICON',   'VELA ICON',   15000, 1.0, 3);

-- สถานะสมาชิกของลูกค้า (หนึ่งแถวต่อลูกค้า สร้างอัตโนมัติ)
-- points_balance เป็นแค่ค่าแคช ความจริงอยู่ที่ loyalty_transactions เสมอ
-- points_balance ติดลบได้ (เช่น ถูกย้อนแต้มหลังแลกไปแล้ว) แต่หน้าลูกค้าจะแสดง 0
create table public.customer_memberships (
  customer_id              uuid primary key references public.customers (id) on delete cascade,
  membership_tier_id       uuid not null references public.membership_tiers (id),
  lifetime_eligible_spend  numeric(12,2) not null default 0,
  points_balance           integer not null default 0,
  tier_updated_at          timestamptz not null default now(),
  member_since             timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index customer_memberships_tier_idx on public.customer_memberships (membership_tier_id);
create trigger customer_memberships_updated_at before update on public.customer_memberships
  for each row execute function public.set_updated_at();

-- แคตตาล็อกรางวัล (แอดมินแก้ได้)
create table public.rewards (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,
  name             text not null,
  description      text not null default '',
  points_cost      integer not null check (points_cost > 0),
  reward_type      text not null check (reward_type in ('delivery_fee_cover')),
  delivery_method  public.delivery_method,           -- รางวัลค่าส่งใช้ได้กับวิธีส่งนี้เท่านั้น
  max_value        numeric(10,2) not null check (max_value > 0),
  valid_days       integer check (valid_days > 0),    -- ว่าง = ไม่หมดอายุหลังแลก
  active           boolean not null default true,
  sort_order       smallint not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint delivery_reward_has_method check (reward_type <> 'delivery_fee_cover' or delivery_method is not null)
);
create trigger rewards_updated_at before update on public.rewards
  for each row execute function public.set_updated_at();

insert into public.rewards (code, name, description, points_cost, reward_type, delivery_method, max_value, sort_order)
values ('FREE_MESSENGER', 'Free Messenger Delivery', 'ส่งเมสเซนเจอร์ฟรี 1 ครั้ง (สูงสุด ฿150)',
        100, 'delivery_fee_cover', 'messenger', 150, 1);

-- รางวัลที่ลูกค้าแลกแล้ว
create table public.customer_rewards (
  id                     uuid primary key default gen_random_uuid(),
  customer_id            uuid not null references public.customers (id) on delete cascade,
  reward_id              uuid not null references public.rewards (id),
  status                 public.customer_reward_status not null default 'available',
  points_spent           integer not null check (points_spent > 0),
  max_value              numeric(10,2) not null,       -- ณ ตอนแลก
  redeem_transaction_id  uuid,                          -- FK เพิ่มด้านล่าง
  booking_id             uuid references public.bookings (id) on delete set null,
  applied_at             timestamptz,
  value_applied          numeric(10,2),
  used_at                timestamptz,
  expires_at             timestamptz,
  cancelled_at           timestamptz,
  cancel_reason          text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint applied_has_booking check (status not in ('applied', 'used') or booking_id is not null)
);
create index customer_rewards_customer_idx on public.customer_rewards (customer_id, status);
-- รางวัลหนึ่งชิ้นผูกกับใบจองได้ใบเดียว
create unique index customer_rewards_one_per_booking on public.customer_rewards (booking_id)
  where status in ('applied', 'used');
create trigger customer_rewards_updated_at before update on public.customer_rewards
  for each row execute function public.set_updated_at();

alter table public.bookings
  add constraint bookings_customer_reward_fk
  foreign key (customer_reward_id) references public.customer_rewards (id) on delete set null;

-- สมุดบัญชีแต้ม: แหล่งความจริงของแต้มทั้งหมด (เพิ่มอย่างเดียว ไม่แก้ ไม่ลบ)
create table public.loyalty_transactions (
  id                       uuid primary key default gen_random_uuid(),
  customer_id              uuid not null references public.customers (id) on delete cascade,
  type                     public.loyalty_transaction_type not null,
  points                   integer not null,                      -- +20, −100 …
  eligible_spend           numeric(12,2) not null default 0,      -- เฉพาะ earn (+) และ reversal ของ earn (−)
  booking_id               uuid references public.bookings (id) on delete set null,
  customer_reward_id       uuid references public.customer_rewards (id) on delete set null,
  reverses_transaction_id  uuid references public.loyalty_transactions (id),
  baht_per_point           integer,                                -- snapshot ตอน earn
  points_multiplier        numeric(4,2),                           -- snapshot ตอน earn
  expires_at               timestamptz,
  reason                   text not null default '',
  created_by               uuid,                                   -- staff id (ว่าง = ระบบ/ลูกค้า)
  idempotency_key          text unique,
  created_at               timestamptz not null default now(),
  constraint sign_matches_type check (
    (type in ('earn', 'bonus') and points >= 0)
    or (type in ('redeem', 'expire') and points < 0)
    or (type in ('reversal', 'adjustment'))
  ),
  constraint spend_only_on_earn check (eligible_spend = 0 or type in ('earn', 'reversal')),
  constraint earn_has_booking check (type <> 'earn' or booking_id is not null),
  constraint reversal_has_target check (type <> 'reversal' or reverses_transaction_id is not null)
);
create index loyalty_transactions_customer_idx on public.loyalty_transactions (customer_id, created_at desc);
-- *** ได้แต้มจากใบจองหนึ่งได้ครั้งเดียวเท่านั้น (รันซ้ำไม่ได้แต้มซ้ำ) ***
create unique index loyalty_one_earn_per_booking on public.loyalty_transactions (booking_id)
  where type = 'earn';
-- ย้อนรายการเดิมได้ครั้งเดียว
create unique index loyalty_one_reversal_per_transaction on public.loyalty_transactions (reverses_transaction_id)
  where type = 'reversal';

alter table public.customer_rewards
  add constraint customer_rewards_redeem_tx_fk
  foreign key (redeem_transaction_id) references public.loyalty_transactions (id);

create table public.membership_tier_history (
  id                        bigint generated always as identity primary key,
  customer_id               uuid not null references public.customers (id) on delete cascade,
  old_tier_id               uuid references public.membership_tiers (id),
  new_tier_id               uuid not null references public.membership_tiers (id),
  lifetime_spend_at_change  numeric(12,2) not null,
  reason                    public.tier_change_reason not null,
  note                      text not null default '',
  changed_by                uuid,
  created_at                timestamptz not null default now()
);
create index membership_tier_history_customer_idx on public.membership_tier_history (customer_id, created_at desc);

-- ลูกค้าใหม่ทุกคนเริ่มที่ VELA MEMBER อัตโนมัติ
create or replace function public.create_customer_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tier uuid;
begin
  select id into v_tier from public.membership_tiers
  where active order by minimum_lifetime_spend asc limit 1;
  insert into public.customer_memberships (customer_id, membership_tier_id) values (new.id, v_tier);
  insert into public.membership_tier_history (customer_id, old_tier_id, new_tier_id, lifetime_spend_at_change, reason)
  values (new.id, null, v_tier, 0, 'initial');
  return new;
end;
$$;
create trigger customers_create_membership after insert on public.customers
  for each row execute function public.create_customer_membership();
