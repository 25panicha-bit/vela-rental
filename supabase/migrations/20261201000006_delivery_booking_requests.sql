create table public.delivery_booking_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id),
  product_id uuid not null references public.products(id),
  delivery_method public.delivery_method not null check (delivery_method in ('messenger', 'parcel')),
  rental_start date not null,
  rental_end date not null check (rental_end >= rental_start),
  area text not null default '' check (length(area) <= 200),
  delivery_fee numeric(10,2) check (delivery_fee >= 0),
  quoted_at timestamptz,
  quoted_by uuid,
  booking_id uuid references public.bookings(id) on delete set null,
  created_at timestamptz not null default now(),
  unique(customer_id, product_id, delivery_method, rental_start, rental_end)
);

create index delivery_booking_request_dates on public.delivery_booking_requests(rental_start, created_at);
alter table public.delivery_booking_requests enable row level security;
revoke all on table public.delivery_booking_requests from public, anon, authenticated;
grant select, insert on table public.delivery_booking_requests to service_role;

create function public.quote_delivery_booking_request(p_request_id uuid, p_staff_id uuid, p_fee numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  if p_fee is null or p_fee < 0 or p_fee > 99999999.99 or p_fee <> round(p_fee, 2) then
    raise exception 'VELA_INVALID_INPUT: delivery fee';
  end if;
  update public.delivery_booking_requests r
  set delivery_fee = p_fee, quoted_at = now(), quoted_by = p_staff_id
  where r.id = p_request_id and r.rental_start >= public.vela_today()
  and (r.booking_id is null or exists (select 1 from public.bookings b
    where b.id = r.booking_id and b.status = 'cancelled' and b.payment_status = 'unpaid'));
  if not found then raise exception 'VELA_INVALID_STATE: this request can no longer be quoted'; end if;
end;
$$;

create function public.create_booking_from_delivery_request(
  p_request_id uuid, p_customer_id uuid, p_product_id uuid, p_method public.delivery_method,
  p_start date, p_end date, p_expected_fee numeric
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_request public.delivery_booking_requests;
  v_existing public.bookings;
  v_result jsonb;
begin
  select * into v_request from public.delivery_booking_requests
  where id = p_request_id and customer_id = p_customer_id and product_id = p_product_id
    and delivery_method = p_method and rental_start = p_start and rental_end = p_end
  for update;
  if not found or v_request.delivery_fee is null or v_request.delivery_fee is distinct from p_expected_fee then
    raise exception 'VELA_DELIVERY_QUOTE_REQUIRED: delivery fee missing or changed';
  end if;

  if v_request.booking_id is not null then
    select * into v_existing from public.bookings where id = v_request.booking_id;
    if found and not (v_existing.status = 'cancelled' and v_existing.payment_status = 'unpaid') then
      if v_existing.status = 'pending_payment' and v_existing.payment_status = 'unpaid'
        and v_existing.payment_deadline > now() then
        return jsonb_build_object('existing_booking_id', v_existing.id);
      end if;
      raise exception 'VELA_DELIVERY_BOOKING_EXISTS: check the existing booking';
    end if;
  end if;

  v_result := public.create_booking(
    p_customer_id, p_method,
    jsonb_build_array(jsonb_build_object('product_id', p_product_id, 'rental_start', p_start, 'rental_end', p_end)),
    v_request.delivery_fee, 0, 'Online delivery request ' || p_request_id::text, 'line', null, 'security_deposit'
  );
  update public.delivery_booking_requests set booking_id = (v_result->>'booking_id')::uuid where id = p_request_id;
  return v_result;
end;
$$;

revoke all on function public.quote_delivery_booking_request(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.create_booking_from_delivery_request(uuid, uuid, uuid, public.delivery_method, date, date, numeric) from public, anon, authenticated;
grant execute on function public.quote_delivery_booking_request(uuid, uuid, numeric) to service_role;
grant execute on function public.create_booking_from_delivery_request(uuid, uuid, uuid, public.delivery_method, date, date, numeric) to service_role;
