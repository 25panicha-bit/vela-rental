-- =====================================================================
-- ROLLBACK for 20261014000001_customer_line_links.sql — NOT a migration (ไม่ถูก push อัตโนมัติ)
-- =====================================================================
-- ใช้เมื่อจำเป็นและได้รับอนุมัติแล้วเท่านั้น
-- สิ่งที่ถอย: ฟังก์ชันลิงก์ใช้ครั้งเดียว 5 ตัว + ตาราง customer_link_tokens
-- สิ่งที่คงไว้: ข้อมูลลูกค้า การจอง และการผูก LINE ที่ทำสำเร็จแล้ว (customers.line_user_id ไม่ถูกแก้)
-- สิ่งที่หาย: ประวัติลิงก์ (hash ของรหัส, เวลาใช้/หมดอายุ) — ลิงก์ที่ยังไม่ใช้จะใช้ไม่ได้ทันที
-- หลังถอย หน้า /link และปุ่มสร้างลิงก์ในแอดมินจะขึ้น "ยังไม่เปิดใช้งาน" เอง
begin;

drop function if exists public.create_customer_link_token(uuid, uuid, integer);
drop function if exists public.preview_customer_link_token(text);
drop function if exists public.redeem_customer_link_token(text, text, text, text, text);
drop function if exists public.unlink_customer_line(uuid, uuid, text);
drop function if exists public.link_token_hash(text);
drop table if exists public.customer_link_tokens;

delete from supabase_migrations.schema_migrations where version = '20261014000001';

commit;
