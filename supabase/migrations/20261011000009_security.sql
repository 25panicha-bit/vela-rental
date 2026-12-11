-- =====================================================================
-- Vela Rental: 9/10 Row Level Security and function permissions
-- =====================================================================
-- หลักการ:
--   • ลูกค้าทั่วไป (anon): อ่านได้แค่ แคตตาล็อก รูป หมวด เนื้อหา และปฏิทินว่าง/ไม่ว่าง
--   • ข้อมูลของลูกค้า (ใบจอง, การจ่ายเงิน): เซิร์ฟเวอร์อ่าน/เขียนให้ด้วย service_role
--     หลังยืนยันตัวตน LINE แล้ว และกรองด้วย customer_id ของคนนั้นเท่านั้น
--   • พนักงาน (authenticated + staff_profiles): อ่านได้ทุกอย่างในหน้าแอดมิน
--   • แอดมิน: แก้สินค้า ตั้งค่า เนื้อหา พนักงาน
--   • การเขียนใบจอง/การเงิน/ปฏิทิน/สมาชิก/ยืนยันตัวตน: ผ่านฟังก์ชันในไฟล์ 6–8 เท่านั้น (service_role)
--   • บัตรประชาชน: เฉพาะแอดมินที่เปิดสิทธิ์ can_view_identity_documents เท่านั้น พนักงานทั่วไปเห็นแค่สถานะ

-- ---------------------------------------------------------------------
-- Role helpers
-- ---------------------------------------------------------------------

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff_profiles where user_id = auth.uid());
$$;

create or replace function public.can_view_identity_documents()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff_profiles
                 where user_id = auth.uid() and role = 'admin' and can_view_identity_documents);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff_profiles where user_id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------------
-- Enable RLS everywhere (no policy = no access, except service_role)
-- ---------------------------------------------------------------------

alter table public.settings                 enable row level security;
alter table public.content_pages            enable row level security;
alter table public.notification_templates   enable row level security;
alter table public.staff_profiles           enable row level security;
alter table public.categories               enable row level security;
alter table public.products                 enable row level security;
alter table public.product_costs            enable row level security;
alter table public.product_images           enable row level security;
alter table public.product_status_history   enable row level security;
alter table public.customers                enable row level security;
alter table public.booking_number_counters  enable row level security;
alter table public.bookings                 enable row level security;
alter table public.booking_items            enable row level security;
alter table public.booking_holds            enable row level security;
alter table public.availability_blocks      enable row level security;
alter table public.payments                 enable row level security;
alter table public.booking_events           enable row level security;
alter table public.returns                  enable row level security;
alter table public.return_inspections       enable row level security;
alter table public.laundry_jobs             enable row level security;
alter table public.notifications            enable row level security;
alter table public.favorites                enable row level security;
alter table public.waitlists                enable row level security;
alter table public.customer_verifications   enable row level security;
alter table public.identity_access_log      enable row level security;
alter table public.deposit_transactions     enable row level security;
alter table public.membership_tiers         enable row level security;
alter table public.customer_memberships     enable row level security;
alter table public.rewards                  enable row level security;
alter table public.customer_rewards         enable row level security;
alter table public.loyalty_transactions     enable row level security;
alter table public.membership_tier_history  enable row level security;

-- ---------------------------------------------------------------------
-- Public catalog (anyone)
-- ---------------------------------------------------------------------

create policy "public reads catalog products" on public.products
  for select to anon, authenticated
  using (status in ('active', 'repair') or public.is_staff());

create policy "public reads product images" on public.product_images
  for select to anon, authenticated using (true);

create policy "public reads categories" on public.categories
  for select to anon, authenticated using (true);

create policy "public reads content pages" on public.content_pages
  for select to anon, authenticated using (true);

create policy "public reads membership tiers" on public.membership_tiers
  for select to anon, authenticated using (active or public.is_staff());

create policy "public reads active rewards" on public.rewards
  for select to anon, authenticated using (active or public.is_staff());

-- ปฏิทินว่าง/ไม่ว่าง: ไม่มีข้อมูลส่วนตัว จึงเปิดให้ทุกคนอ่าน (ใช้กับ Realtime)
create policy "public reads availability" on public.availability_blocks
  for select to anon, authenticated using (true);

-- ---------------------------------------------------------------------
-- Staff: read everything operational
-- ---------------------------------------------------------------------

create policy "staff read settings"       on public.settings               for select to authenticated using (public.is_staff());
create policy "staff read templates"      on public.notification_templates for select to authenticated using (public.is_staff());
create policy "staff read staff"          on public.staff_profiles         for select to authenticated using (public.is_staff());
create policy "staff read status history" on public.product_status_history for select to authenticated using (public.is_staff());
create policy "staff read customers"      on public.customers              for select to authenticated using (public.is_staff());
create policy "staff read bookings"       on public.bookings               for select to authenticated using (public.is_staff());
create policy "staff read booking items"  on public.booking_items          for select to authenticated using (public.is_staff());
create policy "staff read holds"          on public.booking_holds          for select to authenticated using (public.is_staff());
create policy "staff read payments"       on public.payments               for select to authenticated using (public.is_staff());
create policy "staff read events"         on public.booking_events         for select to authenticated using (public.is_staff());
create policy "staff read returns"        on public.returns                for select to authenticated using (public.is_staff());
create policy "staff read inspections"    on public.return_inspections     for select to authenticated using (public.is_staff());
create policy "staff read laundry"        on public.laundry_jobs           for select to authenticated using (public.is_staff());
create policy "staff read notifications"  on public.notifications          for select to authenticated using (public.is_staff());
create policy "staff read favorites"      on public.favorites              for select to authenticated using (public.is_staff());
create policy "staff read waitlists"      on public.waitlists              for select to authenticated using (public.is_staff());
create policy "staff read deposit ledger" on public.deposit_transactions   for select to authenticated using (public.is_staff());
create policy "staff read memberships"    on public.customer_memberships   for select to authenticated using (public.is_staff());
create policy "staff read customer rewards" on public.customer_rewards     for select to authenticated using (public.is_staff());
create policy "staff read loyalty ledger" on public.loyalty_transactions   for select to authenticated using (public.is_staff());
create policy "staff read tier history"   on public.membership_tier_history for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------
-- Identity documents: only admins with the explicit permission
-- ---------------------------------------------------------------------
-- แถวเต็ม (มี path เอกสาร) และบันทึกการเข้าถึง: เฉพาะแอดมินที่เปิดสิทธิ์ดูบัตร
create policy "identity admins read verifications" on public.customer_verifications
  for select to authenticated using (public.can_view_identity_documents());
create policy "identity admins read access log" on public.identity_access_log
  for select to authenticated using (public.can_view_identity_documents());

-- พนักงานทั่วไปเห็นได้แค่สถานะ/วันที่/เหตุผล (ไม่มี path เอกสาร) ผ่าน view นี้
create view public.customer_verification_overview
with (security_barrier = true)
as
  select id, customer_id, verification_type, status, document_type,
         submitted_at, verified_at, rejected_at, rejection_reason, revoked_at, revoke_reason,
         consent_version, consent_at, document_deleted_at,
         (document_storage_path is not null) as has_document
  from public.customer_verifications
  where public.is_staff();
revoke all on public.customer_verification_overview from public, anon, authenticated;
grant select on public.customer_verification_overview to authenticated;

-- พนักงานเพิ่ม/แก้ข้อมูลลูกค้าได้ (สร้างใบจองให้ลูกค้าที่ทักมาทาง IG)
create policy "staff insert customers" on public.customers
  for insert to authenticated with check (public.is_staff());
create policy "staff update customers" on public.customers
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

-- ---------------------------------------------------------------------
-- Admin: products, costs, settings, content, staff
-- ---------------------------------------------------------------------

create policy "admin manages products" on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages product costs" on public.product_costs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages product images" on public.product_images
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages categories" on public.categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin updates settings" on public.settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages content" on public.content_pages
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages templates" on public.notification_templates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages staff" on public.staff_profiles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages membership tiers" on public.membership_tiers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin manages rewards" on public.rewards
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------
-- Supabase ให้สิทธิ์เรียกทุกฟังก์ชันกับ anon/authenticated โดยอัตโนมัติ → ปิดก่อน แล้วเปิดเฉพาะที่ปลอดภัย

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
-- ฟังก์ชันที่สร้างในอนาคตก็ปิดไว้ก่อนเหมือนกัน
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- อ่านอย่างเดียว ไม่มีข้อมูลส่วนตัว: ใครก็เรียกได้
grant execute on function
  public.vela_today(),
  public.round_up_to_9(numeric),
  public.block_range(date, date, integer, integer),
  public.calculate_rental_price(uuid, integer, numeric),
  public.default_transit_days(public.delivery_method),
  public.product_buffer_days(uuid),
  public.product_unavailable_reason(uuid, date, date, public.delivery_method, uuid),
  public.check_product_availability(uuid, date, date, public.delivery_method),
  public.get_available_products(date, date, public.delivery_method, text, text, text, text, numeric, numeric),
  public.get_product_calendar(uuid, date, date),
  public.calculate_security_deposit(numeric, numeric),
  public.get_deposit_preview(uuid),
  public.points_for_spend(numeric, numeric, integer),
  public.is_staff(),
  public.is_admin(),
  public.can_view_identity_documents()
to anon, authenticated;
-- หมายเหตุ: product_security_value() ไม่เปิดให้สาธารณะ (เปิดเผยราคาทุน)
