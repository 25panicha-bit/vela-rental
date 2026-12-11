-- =====================================================================
-- One-time links: ผูกลูกค้าเดิม (ที่แอดมินสร้างไว้) กับบัญชี LINE ของเจ้าของจริง
-- =====================================================================
-- ขั้นตอน: พนักงานสร้างลิงก์ → ส่งให้ลูกค้าในแชต LINE → ลูกค้าเปิดลิงก์และล็อกอิน LINE
--          → เซิร์ฟเวอร์ตรวจ ID token ได้ userId → ลูกค้ายืนยัน (+ เลขท้ายเบอร์ 4 ตัวถ้าร้านมีเบอร์) → ผูก
-- กันผูกผิดคน:
--   • เก็บเฉพาะ hash ของรหัสลิงก์ (รหัสจริงแสดงครั้งเดียวตอนสร้าง)
--   • มีวันหมดอายุ · ใช้ได้ครั้งเดียว · สร้างลิงก์ใหม่ = ลิงก์เก่าของลูกค้าคนนั้นใช้ไม่ได้ทันที
--   • ถ้าร้านมีเบอร์ลูกค้า ต้องกรอกเลขท้าย 4 ตัวให้ตรง (ผิด 5 ครั้ง = ลิงก์ถูกยกเลิก)
--   • ไม่ผูกถ้าลูกค้าคนนี้ผูก LINE อื่นอยู่แล้ว หรือบัญชี LINE นี้ผูกกับลูกค้าคนอื่นอยู่แล้ว
--   • ไม่รวมบัญชีอัตโนมัติจากชื่อหรือเบอร์เด็ดขาด (เบอร์ใช้เป็นคำถามยืนยันเท่านั้น)

create table public.customer_link_tokens (
  id                    uuid primary key default gen_random_uuid(),
  customer_id           uuid not null references public.customers (id) on delete cascade,
  token_hash            text not null unique,            -- sha256(hex) ของรหัสลิงก์ — ไม่เก็บรหัสจริง
  created_by            uuid not null,                   -- staff user id
  created_at            timestamptz not null default now(),
  expires_at            timestamptz not null,
  used_at               timestamptz,
  used_by_line_user_id  text,
  revoked_at            timestamptz,
  revoke_reason         text,
  failed_attempts       smallint not null default 0,
  constraint link_expires_after_create check (expires_at > created_at)
);
create index customer_link_tokens_customer_idx on public.customer_link_tokens (customer_id);
-- ลิงก์ที่ยังใช้ได้ต่อลูกค้ามีได้อย่างมาก 1 อัน
create unique index customer_link_tokens_one_active on public.customer_link_tokens (customer_id)
  where used_at is null and revoked_at is null;

alter table public.customer_link_tokens enable row level security;
-- ไม่มี policy ให้ anon/authenticated และถอนสิทธิ์ตารางออกด้วย (สองชั้น): เข้าถึงผ่านฟังก์ชันฝั่งเซิร์ฟเวอร์ (service_role) เท่านั้น
revoke all on table public.customer_link_tokens from public, anon, authenticated;

create or replace function public.link_token_hash(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- พนักงานสร้างลิงก์ (คืนรหัสจริงครั้งเดียว) · อายุ 15 นาที–3 วัน (ค่าเริ่มต้น 24 ชม.)
create or replace function public.create_customer_link_token(
  p_customer_id uuid,
  p_staff_id uuid,
  p_ttl_minutes integer default 1440
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_customer public.customers;
  v_token text;
  v_expires timestamptz;
begin
  perform public.assert_staff_permission(p_staff_id, 'staff');
  if p_ttl_minutes is null or p_ttl_minutes < 15 or p_ttl_minutes > 4320 then
    raise exception 'VELA_INVALID_INPUT: link lifetime must be 15 minutes to 3 days';
  end if;
  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: customer %', p_customer_id; end if;
  if v_customer.line_user_id is not null then
    raise exception 'VELA_INVALID_STATE: customer is already linked to a LINE account';
  end if;

  -- ลิงก์เก่าที่ยังไม่ใช้ของลูกค้าคนนี้ใช้ไม่ได้อีก
  update public.customer_link_tokens
     set revoked_at = now(), revoke_reason = 'replaced by a new link'
   where customer_id = p_customer_id and used_at is null and revoked_at is null;

  -- สุ่ม 2 × UUIDv4 = 244 บิต (เดาไม่ได้) ในรูป hex 64 ตัว
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires := now() + make_interval(mins => p_ttl_minutes);
  insert into public.customer_link_tokens (customer_id, token_hash, created_by, expires_at)
  values (p_customer_id, public.link_token_hash(v_token), p_staff_id, v_expires);
  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

-- สถานะลิงก์สำหรับหน้า "ผูกบัญชี" (ไม่เปิดเผยข้อมูลลูกค้าเกินจำเป็น: ชื่อปิดบางส่วน)
create or replace function public.preview_customer_link_token(p_token text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  t public.customer_link_tokens;
  c public.customers;
  v_digits text;
begin
  select * into t from public.customer_link_tokens where token_hash = public.link_token_hash(coalesce(p_token, ''));
  if not found then return jsonb_build_object('status', 'invalid'); end if;
  if t.revoked_at is not null then return jsonb_build_object('status', 'invalid'); end if;
  if t.used_at is not null then return jsonb_build_object('status', 'used'); end if;
  if t.expires_at <= now() then return jsonb_build_object('status', 'expired'); end if;
  select * into c from public.customers where id = t.customer_id;
  v_digits := regexp_replace(coalesce(c.phone, ''), '\D', '', 'g');
  return jsonb_build_object(
    'status', 'valid',
    'masked_name', case when length(trim(c.name)) > 0 then left(trim(c.name), 1) || '***' else '' end,
    'needs_phone_check', length(v_digits) >= 4,
    'expires_at', t.expires_at
  );
end;
$$;

-- ลูกค้ายืนยันการผูก (เรียกหลังเซิร์ฟเวอร์ตรวจ ID token แล้วเท่านั้น)
-- คืน jsonb แทนการ raise สำหรับกรณีที่คาดไว้ เพื่อให้ตัวนับครั้งที่กรอกผิดถูกบันทึกจริง
create or replace function public.redeem_customer_link_token(
  p_token text,
  p_line_user_id text,
  p_display_name text,
  p_picture_url text default null,
  p_phone_last4 text default null
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  t public.customer_link_tokens;
  c public.customers;
  v_digits text;
  v_attempts smallint;
begin
  if p_line_user_id is null or p_line_user_id !~ '^U[0-9a-f]{32}$' then
    raise exception 'VELA_INVALID_INPUT: verified LINE user id required';
  end if;
  select * into t from public.customer_link_tokens
   where token_hash = public.link_token_hash(coalesce(p_token, '')) for update;
  if not found or t.revoked_at is not null then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if t.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'used'); end if;
  if t.expires_at <= now() then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;

  select * into c from public.customers where id = t.customer_id for update;

  -- คำถามยืนยันว่าเป็นเจ้าของ (ไม่ใช่การจับคู่อัตโนมัติ)
  v_digits := regexp_replace(coalesce(c.phone, ''), '\D', '', 'g');
  if length(v_digits) >= 4 and coalesce(p_phone_last4, '') <> right(v_digits, 4) then
    v_attempts := t.failed_attempts + 1;
    update public.customer_link_tokens
       set failed_attempts = v_attempts,
           revoked_at = case when v_attempts >= 5 then now() end,
           revoke_reason = case when v_attempts >= 5 then 'too many wrong phone digits' end
     where id = t.id;
    return jsonb_build_object('ok', false, 'reason', case when v_attempts >= 5 then 'locked' else 'phone_mismatch' end,
                              'attempts_left', greatest(5 - v_attempts, 0));
  end if;

  if c.line_user_id is not null and c.line_user_id <> p_line_user_id then
    return jsonb_build_object('ok', false, 'reason', 'customer_already_linked');
  end if;
  if exists (select 1 from public.customers where line_user_id = p_line_user_id and id <> c.id) then
    -- บัญชี LINE นี้เป็นของลูกค้าอีกคนในระบบแล้ว → ไม่รวมบัญชีให้อัตโนมัติ (ให้แอดมินตรวจ)
    return jsonb_build_object('ok', false, 'reason', 'line_account_in_use');
  end if;

  update public.customers
     set line_user_id = p_line_user_id,
         line_display_name = p_display_name,
         line_picture_url = p_picture_url
   where id = c.id;
  update public.customer_link_tokens
     set used_at = now(), used_by_line_user_id = p_line_user_id
   where id = t.id;
  return jsonb_build_object('ok', true, 'customer_id', c.id);
end;
$$;

-- แอดมินยกเลิกการผูก (กรณีผูกผิด) — ไม่ลบการจองหรือข้อมูลอื่น
create or replace function public.unlink_customer_line(p_customer_id uuid, p_staff_id uuid, p_reason text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'VELA_INVALID_INPUT: a reason is required';
  end if;
  update public.customers
     set line_user_id = null, line_display_name = null, line_picture_url = null
   where id = p_customer_id;
  if not found then raise exception 'VELA_NOT_FOUND: customer %', p_customer_id; end if;
  update public.customer_link_tokens
     set revoked_at = now(), revoke_reason = 'unlinked: ' || trim(p_reason)
   where customer_id = p_customer_id and used_at is null and revoked_at is null;
end;
$$;

revoke execute on function
  public.link_token_hash(text),
  public.create_customer_link_token(uuid, uuid, integer),
  public.preview_customer_link_token(text),
  public.redeem_customer_link_token(text, text, text, text, text),
  public.unlink_customer_line(uuid, uuid, text)
from public, anon, authenticated;
grant execute on function
  public.link_token_hash(text),
  public.create_customer_link_token(uuid, uuid, integer),
  public.preview_customer_link_token(text),
  public.redeem_customer_link_token(text, text, text, text, text),
  public.unlink_customer_line(uuid, uuid, text)
to service_role;
