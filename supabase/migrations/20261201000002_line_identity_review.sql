-- Record an authorized admin's review of an ID in LINE without importing the document.
alter table public.customer_verifications
  add column document_source text not null default 'stored_upload'
    check (document_source in ('stored_upload', 'line_review'));

alter table public.customer_verifications
  drop constraint national_id_has_document,
  add constraint national_id_has_document check (
    verification_type <> 'national_id'
    or (document_source = 'stored_upload' and
        (document_storage_path is not null or document_deleted_at is not null))
    or (document_source = 'line_review' and document_storage_path is null)
  );

create function public.record_line_identity_review(p_customer_id uuid, p_staff_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_status public.identity_verification_status;
  v_consent_version text;
  v_verification_id uuid;
begin
  perform public.assert_staff_permission(p_staff_id, 'view_identity');
  select identity_verification_status into v_status
    from public.customers where id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: customer'; end if;
  if v_status = 'verified' then return; end if;
  if v_status = 'pending' then
    raise exception 'VELA_INVALID_STATE: an uploaded document is already awaiting review';
  end if;

  select verification_consent_version into strict v_consent_version from public.settings;
  -- The authorized admin attests that they already saw the ID and obtained consent.
  -- Reuse the existing approval, notification and audit path, keeping only the review record.
  insert into public.customer_verifications
    (customer_id, verification_type, status, document_source, consent_version, consent_at)
  values (p_customer_id, 'national_id', 'pending', 'line_review', v_consent_version, now())
  returning id into v_verification_id;

  perform public.approve_identity_verification(v_verification_id, p_staff_id);
end;
$$;

revoke all on function public.record_line_identity_review(uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_line_identity_review(uuid, uuid) to service_role;
