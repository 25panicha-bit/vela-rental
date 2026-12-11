do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('admin-payment-slips', 'admin-payment-slips', false, 3145728, array['image/jpeg']);

    create policy "admin payment slips require server authorization" on storage.objects
      as restrictive for all to anon, authenticated
      using (bucket_id <> 'admin-payment-slips')
      with check (bucket_id <> 'admin-payment-slips');
  end if;
end;
$$;

create function public.record_staff_booking_payment(
  p_booking_id uuid, p_staff_id uuid, p_amount numeric, p_expected_paid numeric,
  p_slip_id uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
  v_payment_id uuid;
  v_paid numeric;
  v_slip_path text;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking'; end if;
  if v_booking.status <> 'pending_payment' then
    raise exception 'VELA_INVALID_STATE: booking is no longer awaiting payment';
  end if;

  select coalesce(sum(amount), 0) into v_paid from public.payments
  where booking_id = p_booking_id and payment_type = 'customer_payment' and status = 'approved';
  if v_paid is distinct from p_expected_paid then
    raise exception 'VELA_PAYMENT_CHANGED: refresh the booking before recording another payment';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2)
     or p_amount > coalesce(v_booking.total_due, 0) - v_paid then
    raise exception 'VELA_INVALID_INPUT: amount exceeds the balance or is not a valid payment';
  end if;

  if p_slip_id is not null then
    v_slip_path := 'admin-payment-slips/' || p_booking_id::text || '/' || p_slip_id::text || '.jpg';
  end if;

  -- Older attempts can have a payment awaiting approval. Never replace an existing slip.
  select * into v_payment from public.payments
  where booking_id = p_booking_id and payment_type = 'customer_payment' and status = 'waiting_verification'
  order by (amount = p_amount) desc, uploaded_at, id limit 1 for update nowait;
  if found then
    if v_payment.amount <> p_amount then
      raise exception 'VELA_PAYMENT_CHANGED: an existing payment is awaiting approval for another amount';
    end if;
    if v_slip_path is not null then
      if v_payment.slip_image_path is not null then
        raise exception 'VELA_SLIP_ALREADY_ATTACHED: payment already has a slip';
      end if;
      update public.payments set slip_image_path = v_slip_path where id = v_payment.id;
    end if;
    v_payment_id := v_payment.id;
  else
    v_payment_id := public.submit_payment_slip(v_booking.customer_id, p_booking_id, p_amount, v_slip_path);
  end if;
  perform public.approve_payment(v_payment_id, p_staff_id);
  return v_payment_id;
end;
$$;

revoke all on function public.record_staff_booking_payment(uuid, uuid, numeric, numeric, uuid) from public, anon, authenticated;
grant execute on function public.record_staff_booking_payment(uuid, uuid, numeric, numeric, uuid) to service_role;
