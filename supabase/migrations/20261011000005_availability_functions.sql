-- =====================================================================
-- Vela Rental: 5/10 pricing, deposit preview and availability (read-only functions)
-- =====================================================================
-- ฟังก์ชันในไฟล์นี้เป็น SECURITY DEFINER เพื่อให้เช็กข้อมูลภายใน (ใบจอง, งานซัก)
-- ได้ครบแม้ลูกค้าไม่มีสิทธิ์อ่านตารางเหล่านั้น แต่ผลลัพธ์ที่คืนไปไม่มีข้อมูลส่วนตัว

-- ---------------------------------------------------------------------
-- Pricing
-- ---------------------------------------------------------------------

-- คำนวณค่าเช่าตามจำนวนวันเช่า (นับรวมวันแรกและวันคืน)
--   1 วัน      → ราคา 1 วัน
--   2–3 วัน    → ราคา 3 วัน
--   4–5 วัน    → ราคา 5 วัน
--   6 วันขึ้นไป → ราคา 5 วัน + (วันที่เกิน × % ของราคา 1 วัน) แล้วปัดขึ้นให้ลงท้ายด้วย 9
-- ราคาที่แอดมินกรอกเอง (1/3/5 วัน) ใช้ตามที่กรอกเป๊ะ ไม่ปัด
create or replace function public.calculate_rental_price(
  p_product_id uuid,
  p_rental_days integer,
  p_extra_day_percent numeric default null
)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p record;
  v_pct numeric;
begin
  if p_rental_days is null or p_rental_days < 1 then
    raise exception 'VELA_INVALID_DATES: rental must be at least 1 day';
  end if;

  select rental_1_day, rental_3_day, rental_5_day into v_p
  from public.products where id = p_product_id;
  if not found then
    raise exception 'VELA_NOT_FOUND: product %', p_product_id;
  end if;

  v_pct := coalesce(p_extra_day_percent, (select extra_day_percent from public.settings));

  if p_rental_days = 1 then
    return v_p.rental_1_day;
  elsif p_rental_days <= 3 then
    return v_p.rental_3_day;
  elsif p_rental_days <= 5 then
    return v_p.rental_5_day;
  else
    return public.round_up_to_9(
      v_p.rental_5_day + (p_rental_days - 5) * v_p.rental_1_day * v_pct / 100
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Logistics days and block range
-- ---------------------------------------------------------------------

-- จำนวนวันขนส่งขาไป/ขากลับ ตามวิธีส่ง (ค่า default ของร้าน)
create or replace function public.default_transit_days(
  p_method public.delivery_method,
  out outbound_days smallint,
  out return_transit_days smallint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case p_method
      when 'parcel'    then s.parcel_outbound_days
      when 'messenger' then s.messenger_outbound_days
      else 0::smallint end,
    case p_method
      when 'parcel'    then s.parcel_return_transit_days
      when 'messenger' then s.messenger_return_transit_days
      else 0::smallint end
  from public.settings s;
$$;

-- จำนวนวันซักของสินค้าชิ้นนี้ (ถ้าไม่ได้ตั้งเฉพาะ ใช้ค่า default ของร้าน)
create or replace function public.product_buffer_days(p_product_id uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p.buffer_days, s.default_buffer_days)
  from public.products p cross join public.settings s
  where p.id = p_product_id;
$$;

-- ช่วงวันที่สินค้าถูกบล็อก = [วันส่งออก, วันแรกที่ว่าง)
--   วันส่งออก    = วันเริ่มเช่า − วันขนส่งขาไป
--   วันแรกที่ว่าง = วันที่กลับถึงร้าน + วันซัก + 1
create or replace function public.block_range(
  p_rental_start date,
  p_back_date date,         -- วันที่ของกลับถึงร้าน (จริงหรือประมาณการ)
  p_outbound_days integer,
  p_buffer_days integer
)
returns daterange
language sql
immutable
set search_path = ''
as $$
  select daterange(p_rental_start - p_outbound_days, p_back_date + p_buffer_days + 1, '[)');
$$;

-- ---------------------------------------------------------------------
-- Single-product check (with a reason the UI can show)
-- ---------------------------------------------------------------------

-- คืนค่า null = ว่าง จองได้
-- คืนค่าข้อความ = เหตุผลที่จองไม่ได้:
--   not_found, not_active, invalid_dates, too_soon, not_returned, not_ready, booked
create or replace function public.product_unavailable_reason(
  p_product_id uuid,
  p_start date,
  p_end date,
  p_method public.delivery_method default 'pickup',
  p_ignore_holds_of uuid default null    -- ไม่นับ hold ของลูกค้าคนนี้เอง
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status public.product_status;
  v_out smallint;
  v_ret smallint;
  v_range daterange;
begin
  select status into v_status from public.products where id = p_product_id;
  if not found then return 'not_found'; end if;
  if v_status <> 'active' then return 'not_active'; end if;   -- ซ่อม/หาย/เลิกใช้
  if p_start is null or p_end is null or p_end < p_start then return 'invalid_dates'; end if;

  select t.outbound_days, t.return_transit_days into v_out, v_ret
  from public.default_transit_days(p_method) t;

  v_range := public.block_range(p_start, p_end + v_ret, v_out, public.product_buffer_days(p_product_id));

  -- ส่งพัสดุต้องมีเวลาส่งของก่อนวันเริ่มเช่า
  if lower(v_range) < public.vela_today() then return 'too_soon'; end if;

  -- ชุดที่เลยกำหนดกลับร้านแล้วแต่ยังไม่ได้รับคืน: ห้ามจองทุกวันจนกว่าร้านกด "รับคืน"
  if exists (
    select 1 from public.booking_items bi
    where bi.product_id = p_product_id
      and bi.received_back_date is null
      and bi.expected_back_date < public.vela_today()
      and bi.status not in ('reserved', 'cancelled')
  ) then
    return 'not_returned';
  end if;

  -- จองเริ่มวันนี้: ชุดต้องอยู่ที่ร้านและพร้อมจริง (ไม่ได้อยู่ระหว่างซัก)
  if lower(v_range) <= public.vela_today() and exists (
    select 1 from public.laundry_jobs lj
    where lj.product_id = p_product_id and lj.status <> 'ready'
  ) then
    return 'not_ready';
  end if;

  if exists (
    select 1 from public.availability_blocks b
    left join public.booking_holds h on h.id = b.hold_id
    where b.product_id = p_product_id
      and b.during && v_range
      and (b.expires_at is null or b.expires_at > now())
      and (p_ignore_holds_of is null or h.customer_id is distinct from p_ignore_holds_of)
  ) then
    return 'booked';
  end if;

  return null;
end;
$$;

create or replace function public.check_product_availability(
  p_product_id uuid,
  p_start date,
  p_end date,
  p_method public.delivery_method default 'pickup'
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.product_unavailable_reason(p_product_id, p_start, p_end, p_method) is null;
$$;

-- ---------------------------------------------------------------------
-- Find by date: all products free for the whole range
-- ---------------------------------------------------------------------
-- ใช้กับหน้า "หาชุดตามวันที่", "ว่างตอนนี้", "ว่างเสาร์-อาทิตย์นี้"
-- เขียนเป็น SQL ก้อนเดียว (ไม่วนเช็กทีละชิ้น) เพื่อให้เร็วแม้มีสินค้าหลายพันชิ้น
-- เงื่อนไขต้องตรงกับ product_unavailable_reason ข้างบนเสมอ
create or replace function public.get_available_products(
  p_start date,
  p_end date,
  p_method public.delivery_method default 'pickup',
  p_category text default null,
  p_size text default null,
  p_colour text default null,
  p_brand text default null,
  p_min_price numeric default null,
  p_max_price numeric default null
)
returns table (
  id uuid,
  product_code text,
  product_name text,
  brand text,
  category text,
  size text,
  colour text,
  main_image_url text,
  rental_days integer,
  rental_price numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with params as (
    select
      t.outbound_days  as out_days,
      t.return_transit_days as ret_days,
      s.default_buffer_days,
      s.extra_day_percent,
      public.vela_today() as today,
      (p_end - p_start + 1) as days
    from public.default_transit_days(p_method) t
    cross join public.settings s
    where p_start is not null and p_end is not null and p_end >= p_start
  ),
  candidates as (
    select
      p.*,
      public.block_range(p_start, p_end + prm.ret_days, prm.out_days,
                         coalesce(p.buffer_days, prm.default_buffer_days)) as want,
      prm.today,
      prm.days,
      case
        when prm.days = 1 then p.rental_1_day
        when prm.days <= 3 then p.rental_3_day
        when prm.days <= 5 then p.rental_5_day
        else public.round_up_to_9(p.rental_5_day + (prm.days - 5) * p.rental_1_day * prm.extra_day_percent / 100)
      end as price
    from public.products p
    cross join params prm
    where p.status = 'active'
      and (p_category is null or p.category = p_category)
      and (p_size is null or p.size = p_size)
      and (p_colour is null or p.colour ilike p_colour)
      and (p_brand is null or p.brand ilike p_brand)
  )
  select c.id, c.product_code, c.product_name, c.brand, c.category, c.size, c.colour,
         c.main_image_url, c.days, c.price
  from candidates c
  where lower(c.want) >= c.today
    and (p_min_price is null or c.price >= p_min_price)
    and (p_max_price is null or c.price <= p_max_price)
    -- ชุดที่ยังไม่กลับร้านทั้งที่เลยกำหนดแล้ว
    and not exists (
      select 1 from public.booking_items bi
      where bi.product_id = c.id
        and bi.received_back_date is null
        and bi.expected_back_date < c.today
        and bi.status not in ('reserved', 'cancelled')
    )
    -- จองเริ่มวันนี้ แต่ชุดยังซักไม่เสร็จ
    and not (lower(c.want) <= c.today and exists (
      select 1 from public.laundry_jobs lj
      where lj.product_id = c.id and lj.status <> 'ready'
    ))
    -- ไม่มีการบล็อกใด ๆ ทับช่วงที่ต้องการ (ใช้ GiST index ของ exclusion constraint)
    and not exists (
      select 1 from public.availability_blocks b
      where b.product_id = c.id
        and b.during && c.want
        and (b.expires_at is null or b.expires_at > now())
    )
  order by c.created_at desc;
$$;

-- ---------------------------------------------------------------------
-- Calendar for one product (customer + admin)
-- ---------------------------------------------------------------------
-- สถานะรายวันของสินค้าหนึ่งชิ้น ใช้วาดปฏิทิน
--   available / pending / booked / blocked
create or replace function public.get_product_calendar(
  p_product_id uuid,
  p_from date,
  p_to date
)
returns table (day date, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    d::date as day,
    case when (select status from public.products where id = p_product_id) <> 'active' then 'blocked'
    else coalesce((
      select case b.block_type
               when 'booking' then 'booked'
               when 'pending' then 'pending'
               when 'hold'    then 'pending'
               else 'blocked' end
      from public.availability_blocks b
      where b.product_id = p_product_id
        and b.during @> d::date
        and (b.expires_at is null or b.expires_at > now())
      limit 1
    ), 'available') end as state
  from generate_series(p_from, p_to, interval '1 day') d
  where p_to - p_from <= 400;
$$;

-- ---------------------------------------------------------------------
-- Security deposit (Step 5c)
-- ---------------------------------------------------------------------

-- มูลค่าประกันของสินค้า: ใช้ที่แอดมินตั้งไว้ ถ้าไม่ได้ตั้ง ใช้ราคาทุน (ว่าง = ยังไม่ได้ตั้งเลย)
create or replace function public.product_security_value(p_product_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pc.security_value, pc.cost_price)
  from public.product_costs pc where pc.product_id = p_product_id;
$$;

-- มัดจำ = % ที่ตั้งไว้ × มูลค่าประกันรวม  → ปัดเป็นบาทเต็ม (ไม่ปัดเลข 9 เพราะไม่ใช่ราคาขาย)
create or replace function public.calculate_security_deposit(p_security_value_total numeric, p_percent numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(p_security_value_total * p_percent / 100, 0);
$$;

-- ตัวอย่างมัดจำสำหรับหน้าแสดงสินค้า ("มัดจำ ฿400 · ยืนยันตัวตนครั้งเดียว ไม่ต้องวางมัดจำ")
-- คืนค่า null ถ้าร้านปิดระบบมัดจำ หรือสินค้ายังไม่ได้ตั้งมูลค่าประกัน
create or replace function public.get_deposit_preview(p_product_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not s.require_first_time_verification or not s.security_deposit_alternative_enabled then null
    when coalesce(public.product_security_value(p_product_id), 0) <= 0 then null
    else public.calculate_security_deposit(public.product_security_value(p_product_id), s.security_deposit_percent)
  end
  from public.settings s;
$$;
