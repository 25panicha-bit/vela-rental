alter table public.delivery_booking_requests
  add column line_notification_id uuid references public.notifications(id) on delete set null;

create function public.quote_delivery_request_and_notify(p_request_id uuid, p_staff_id uuid, p_fee numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request public.delivery_booking_requests;
  v_notification uuid;
begin
  perform public.assert_staff_permission(p_staff_id, 'admin');
  select * into v_request from public.delivery_booking_requests where id = p_request_id for update;
  perform public.quote_delivery_booking_request(p_request_id, p_staff_id, p_fee);

  if v_request.delivery_fee = p_fee and v_request.line_notification_id is not null then
    return v_request.line_notification_id;
  end if;

  update public.notifications set status = 'skipped', error = 'Delivery fee updated before sending'
  where id = v_request.line_notification_id and status = 'queued';

  insert into public.notifications (customer_id, notification_type, payload)
  select v_request.customer_id, 'delivery_quote_ready', jsonb_build_object(
    'delivery_fee', p_fee, 'product_code', p.product_code, 'product_name', p.product_name,
    'delivery_method', v_request.delivery_method, 'rental_start', v_request.rental_start, 'rental_end', v_request.rental_end
  )
  from public.products p where p.id = v_request.product_id
  returning id into v_notification;

  update public.delivery_booking_requests set line_notification_id = v_notification where id = p_request_id;
  return v_notification;
end;
$$;

revoke all on function public.quote_delivery_request_and_notify(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.quote_delivery_request_and_notify(uuid, uuid, numeric) to service_role;
