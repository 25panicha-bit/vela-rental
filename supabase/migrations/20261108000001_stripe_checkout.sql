-- =====================================================================
-- Stripe Checkout: duplicate-safe payment confirmation for online bookings
-- =====================================================================
-- Stripe is only a payment processor. The booking amount and ownership are
-- always checked again in Postgres before a booking is confirmed.

create table public.stripe_checkout_sessions (
  id                          uuid primary key default gen_random_uuid(),
  booking_id                  uuid not null references public.bookings (id) on delete cascade,
  customer_id                 uuid not null references public.customers (id),
  stripe_checkout_session_id  text not null unique,
  stripe_payment_intent_id    text,
  amount_minor                bigint not null check (amount_minor > 0),
  currency                    text not null default 'thb' check (currency = lower(currency)),
  status                      text not null default 'open'
                              check (status in ('open', 'paid', 'failed', 'expired')),
  expires_at                  timestamptz,
  paid_at                     timestamptz,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create index stripe_checkout_booking_idx
  on public.stripe_checkout_sessions (booking_id, created_at desc);

create trigger stripe_checkout_sessions_updated_at
  before update on public.stripe_checkout_sessions
  for each row execute function public.set_updated_at();

-- Every Stripe event ID is accepted at most once. Stripe retries webhooks, so
-- this table is part of the correctness boundary rather than only an audit log.
create table public.stripe_webhook_events (
  event_id      text primary key,
  event_type    text not null,
  session_id    text not null,
  processed_at  timestamptz not null default now()
);

alter table public.stripe_checkout_sessions enable row level security;
alter table public.stripe_webhook_events enable row level security;

-- Called only after the route handler has verified Stripe's webhook signature.
-- It independently verifies booking owner, exact THB amount and the Checkout
-- Session registered by this server. All writes happen in one transaction.
create or replace function public.finalize_stripe_checkout(
  p_event_id text,
  p_event_type text,
  p_checkout_session_id text,
  p_payment_intent_id text,
  p_booking_id uuid,
  p_customer_id uuid,
  p_amount_minor bigint,
  p_currency text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_checkout public.stripe_checkout_sessions;
  v_booking public.bookings;
  v_payment_id uuid;
  v_inserted integer;
begin
  if coalesce(trim(p_event_id), '') = '' or coalesce(trim(p_checkout_session_id), '') = '' then
    raise exception 'VELA_INVALID_INPUT: missing Stripe identifiers';
  end if;

  insert into public.stripe_webhook_events (event_id, event_type, session_id)
  values (p_event_id, p_event_type, p_checkout_session_id)
  on conflict (event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('ok', true, 'replayed', true);
  end if;

  select * into v_checkout
  from public.stripe_checkout_sessions
  where stripe_checkout_session_id = p_checkout_session_id
  for update;
  if not found then
    raise exception 'VELA_NOT_FOUND: Stripe Checkout Session was not registered';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: booking %', p_booking_id; end if;

  if v_checkout.booking_id <> p_booking_id
     or v_checkout.customer_id <> p_customer_id
     or v_booking.customer_id <> p_customer_id then
    raise exception 'VELA_PAYMENT_MISMATCH: booking owner does not match';
  end if;
  if lower(coalesce(p_currency, '')) <> 'thb'
     or v_checkout.currency <> 'thb'
     or p_amount_minor <> v_checkout.amount_minor
     or p_amount_minor <> round(v_booking.total_due * 100)::bigint then
    raise exception 'VELA_PAYMENT_MISMATCH: amount or currency does not match';
  end if;

  -- A second successful event for the same session is safe and makes no new
  -- payment, deposit entry, booking event or LINE notification.
  if v_checkout.status = 'paid' then
    return jsonb_build_object('ok', true, 'replayed', true, 'booking_id', v_booking.id);
  end if;
  if v_booking.status <> 'pending_payment' or v_booking.payment_status not in ('unpaid', 'partially_paid') then
    raise exception 'VELA_INVALID_STATE: booking is % / %', v_booking.status, v_booking.payment_status;
  end if;

  insert into public.payments (
    booking_id, payment_type, amount, status, note, reference,
    idempotency_key, verified_at, verified_by
  ) values (
    v_booking.id, 'customer_payment', v_booking.total_due, 'approved',
    'Paid through Stripe Checkout', coalesce(nullif(trim(p_payment_intent_id), ''), p_checkout_session_id),
    'stripe-checkout:' || p_checkout_session_id, now(), null
  )
  returning id into v_payment_id;

  update public.bookings set payment_status = 'paid' where id = v_booking.id;

  if v_booking.deposit_amount > 0 then
    insert into public.deposit_transactions (booking_id, entry_type, amount, payment_id, reason, created_by)
    values (v_booking.id, 'collected', v_booking.deposit_amount, v_payment_id,
            'deposit received with Stripe booking payment', null)
    on conflict do nothing;
  end if;
  perform public.refresh_deposit_status(v_booking.id);
  perform public.log_booking_event(
    v_booking.id,
    'payment_approved',
    jsonb_build_object('payment_id', v_payment_id, 'amount', v_booking.total_due, 'provider', 'stripe'),
    'system',
    null
  );
  perform public.confirm_booking_internal(v_booking.id, 'system', null);

  update public.stripe_checkout_sessions
  set status = 'paid',
      stripe_payment_intent_id = nullif(trim(p_payment_intent_id), ''),
      paid_at = now()
  where id = v_checkout.id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'booking_id', v_booking.id,
    'booking_number', v_booking.booking_number
  );
end;
$$;

create or replace function public.mark_stripe_checkout_failed(
  p_event_id text,
  p_event_type text,
  p_checkout_session_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  insert into public.stripe_webhook_events (event_id, event_type, session_id)
  values (p_event_id, p_event_type, p_checkout_session_id)
  on conflict (event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return false; end if;

  update public.stripe_checkout_sessions
  set status = 'failed'
  where stripe_checkout_session_id = p_checkout_session_id and status = 'open';
  return true;
end;
$$;

revoke all on table public.stripe_checkout_sessions from public, anon, authenticated;
revoke all on table public.stripe_webhook_events from public, anon, authenticated;
grant all on table public.stripe_checkout_sessions to service_role;
grant all on table public.stripe_webhook_events to service_role;

revoke execute on function public.finalize_stripe_checkout(text, text, text, text, uuid, uuid, bigint, text)
  from public, anon, authenticated;
revoke execute on function public.mark_stripe_checkout_failed(text, text, text)
  from public, anon, authenticated;
grant execute on function public.finalize_stripe_checkout(text, text, text, text, uuid, uuid, bigint, text)
  to service_role;
grant execute on function public.mark_stripe_checkout_failed(text, text, text)
  to service_role;
