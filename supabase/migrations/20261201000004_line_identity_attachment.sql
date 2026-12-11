alter type public.identity_access_action add value if not exists 'attach_document';

alter table public.customer_verifications
  drop constraint customer_verifications_document_source_check,
  add constraint customer_verifications_document_source_check
    check (document_source in ('stored_upload', 'line_review', 'line_review_upload')),
  drop constraint national_id_has_document,
  add constraint national_id_has_document check (
    verification_type <> 'national_id'
    or (document_source in ('stored_upload', 'line_review_upload') and
        (document_storage_path is not null or document_deleted_at is not null))
    or (document_source = 'line_review' and document_storage_path is null)
  );

-- Bind an uploaded JPEG to one customer and record the staff member who attached it.
create function public.record_line_identity_attachment(
  p_customer_id uuid, p_document_id uuid, p_staff_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_identity public.identity_verification_status;
  v_review public.customer_verifications;
  v_consent_version text;
  v_path text := p_customer_id::text || '/' || p_document_id::text || '.jpg';
begin
  perform public.assert_staff_permission(p_staff_id, 'view_identity');
  if p_document_id is null then raise exception 'VELA_INVALID_INPUT: document id required'; end if;
  select identity_verification_status into v_identity
    from public.customers where id = p_customer_id for update;
  if not found then raise exception 'VELA_NOT_FOUND: customer'; end if;
  if v_identity = 'pending' then
    raise exception 'VELA_INVALID_STATE: an uploaded document is already awaiting review';
  end if;
  select verification_consent_version into strict v_consent_version from public.settings;

  if v_identity = 'verified' then
    select * into v_review from public.customer_verifications
      where customer_id = p_customer_id and status = 'verified'
      order by verified_at desc, id limit 1 for update nowait;
    if not found then
      -- Legacy customers may have an approved status without a verification record.
      insert into public.customer_verifications
        (id, customer_id, status, document_source, document_storage_path,
         consent_version, consent_at, verified_at, verified_by)
      values (p_document_id, p_customer_id, 'verified', 'line_review_upload', v_path,
              v_consent_version, now(), now(), p_staff_id)
      returning * into v_review;
    elsif v_review.document_storage_path is not null or v_review.document_deleted_at is not null then
      raise exception 'VELA_DOCUMENT_EXISTS: an identity document was already recorded';
    else
      update public.customer_verifications
      set document_source = 'line_review_upload',
          document_storage_path = v_path,
          consent_version = v_consent_version,
          consent_at = now()
      where id = v_review.id;
    end if;
    insert into public.identity_access_log (verification_id, customer_id, staff_id, action)
    values (v_review.id, p_customer_id, p_staff_id, 'attach_document');
    return;
  end if;

  insert into public.customer_verifications
    (id, customer_id, status, document_source, document_storage_path, consent_version, consent_at)
  values (p_document_id, p_customer_id, 'pending', 'line_review_upload', v_path, v_consent_version, now());
  insert into public.identity_access_log (verification_id, customer_id, staff_id, action)
  values (p_document_id, p_customer_id, p_staff_id, 'attach_document');
  perform public.approve_identity_verification(p_document_id, p_staff_id);
end;
$$;

-- Resolve and audit the private path only in an authorized view request.
create function public.get_verified_identity_attachment(p_customer_id uuid, p_staff_id uuid)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.assert_staff_permission(p_staff_id, 'view_identity');
  select v.id into v_id from public.customer_verifications v
    join public.customers c on c.id = v.customer_id
    where v.customer_id = p_customer_id and c.identity_verification_status = 'verified'
      and v.status = 'verified' and v.document_storage_path is not null and v.document_deleted_at is null
    order by v.verified_at desc, v.id limit 1 for share of v;
  if v_id is null then return null; end if;
  return public.get_identity_document_for_review(v_id, p_staff_id);
end;
$$;

revoke all on function public.record_line_identity_attachment(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_verified_identity_attachment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.record_line_identity_attachment(uuid, uuid, uuid) to service_role;
grant execute on function public.get_verified_identity_attachment(uuid, uuid) to service_role;

-- Keep direct client access closed even if a broader storage policy is added later.
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'create policy "identity documents require server authorization" on storage.objects
      as restrictive for all to anon, authenticated
      using (bucket_id <> ''identity-documents'')
      with check (bucket_id <> ''identity-documents'')';
  end if;
end;
$$;
