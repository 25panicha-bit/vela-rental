-- Staff can still make and edit customer profiles. Only trusted server functions
-- can set verification status and its timestamp.
create function public.guard_customer_identity_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.identity_verification_status is distinct from 'not_started' or new.verified_at is not null then
      raise exception 'VELA_FORBIDDEN: an approval must be recorded through the verification workflow';
    end if;
  elsif new.identity_verification_status is distinct from old.identity_verification_status
        or new.verified_at is distinct from old.verified_at then
    raise exception 'VELA_FORBIDDEN: an approval must be recorded through the verification workflow';
  end if;
  return new;
end;
$$;

create trigger guard_customer_identity_status
  before insert or update of identity_verification_status, verified_at on public.customers
  for each row execute function public.guard_customer_identity_status();

revoke all on function public.guard_customer_identity_status() from public, anon, authenticated;
