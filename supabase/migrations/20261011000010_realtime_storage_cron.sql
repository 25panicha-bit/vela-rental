-- =====================================================================
-- Vela Rental: 10/10 Realtime, Storage buckets, scheduled jobs (Supabase only)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------
-- ปฏิทินลูกค้าฟังการเปลี่ยนแปลงของ availability_blocks
-- หน้าแอดมินฟังใบจอง/การจ่ายเงิน (Realtime เคารพ RLS: เห็นเฉพาะพนักงาน)
alter table public.availability_blocks replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.availability_blocks,
      public.bookings,
      public.booking_items,
      public.payments,
      public.laundry_jobs,
      public.customers;          -- หน้าแอดมิน: สถานะยืนยันตัวตนเปลี่ยนแบบ real-time (ไม่มีข้อมูลบัตรในตารางนี้)
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Storage buckets
-- ---------------------------------------------------------------------
--   product-images  : สาธารณะ (รูปสินค้า)
--   payment-slips   : ส่วนตัว (ลูกค้าอัปโหลดผ่านเซิร์ฟเวอร์ด้วย signed upload URL)
--   return-photos   : ส่วนตัว (รูปสภาพตอนรับคืน)
--   shipping-proofs : ส่วนตัว (รูปแพ็กของ/หลักฐานส่ง/เลขพัสดุ)
--   identity-documents : ส่วนตัวที่สุด (สำเนาบัตรประชาชน) ไม่มี storage policy ใด ๆ เลย
--                        เข้าถึงได้เฉพาะเซิร์ฟเวอร์ (service_role) → แอดมินที่มีสิทธิ์ดูผ่าน signed URL 60 วินาที
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public) values
      ('product-images',  'product-images',  true),
      ('payment-slips',   'payment-slips',   false),
      ('return-photos',   'return-photos',   false),
      ('shipping-proofs', 'shipping-proofs', false)
    on conflict (id) do nothing;

    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('identity-documents', 'identity-documents', false, 5242880,
            array['image/jpeg', 'image/png', 'image/heic'])
    on conflict (id) do nothing;

    create policy "admin uploads product images" on storage.objects
      for insert to authenticated
      with check (bucket_id = 'product-images' and public.is_admin());
    create policy "admin edits product images" on storage.objects
      for update to authenticated
      using (bucket_id = 'product-images' and public.is_admin());
    create policy "admin deletes product images" on storage.objects
      for delete to authenticated
      using (bucket_id = 'product-images' and public.is_admin());

    create policy "staff reads private files" on storage.objects
      for select to authenticated
      using (bucket_id in ('payment-slips', 'return-photos', 'shipping-proofs') and public.is_staff());
    create policy "staff uploads operation photos" on storage.objects
      for insert to authenticated
      with check (bucket_id in ('return-photos', 'shipping-proofs') and public.is_staff());
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Scheduled jobs (pg_cron)
-- ---------------------------------------------------------------------
--   ทุกนาที           : ลบ hold หมดเวลา + ยกเลิกใบที่ไม่จ่ายใน 2 ชม.
--   ทุกวัน 00:05 น. (ไทย) : ตรวจชุดคืนช้า (cron ใช้เวลา UTC → 17:05 UTC)
--   ทุกวัน 00:10 น. (ไทย) : รางวัลหมดอายุ + ให้แต้มใบที่ปิดแล้วแต่ตกหล่น
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('vela-expiry-jobs', '* * * * *', 'select public.run_expiry_jobs()');
    perform cron.schedule('vela-mark-overdue', '5 17 * * *', 'select public.mark_overdue_items()');
    perform cron.schedule('vela-membership-daily', '10 17 * * *', 'select public.run_daily_membership_jobs()');
  else
    raise notice 'pg_cron not available: schedule run_expiry_jobs() and mark_overdue_items() another way';
  end if;
end;
$$;
