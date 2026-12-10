-- Owner 2026-12-10: a Bozza that already has pages (an Approvato case brought back to Bozza,
-- or a copy of one) is worked on in the configurator, never regenerated; and a Bozza can be
-- duplicated. Owned by the `case-study` module (AD-11). Forward-only (AD-12): every function
-- keeps its signature, so the generated database types don't change.
--
-- Compatible with the running image (README, Migrations): every call the previous image makes
-- keeps its meaning. The functions only accept one more status (`draft`) where they refused it.
--
-- * `fork_head`: a draft with an approved revision forks it too, on its first edit, as an
--   approved case does (Story 4.9). Its head is then a working copy, as a Da approvare one's.
-- * `save_revision_doc`: a draft's working head is saved, as a Da approvare case's.
-- * `rename_case_study`: a draft is renamed from the configurator's top bar too.
-- * `approve_revision` (**Approva**): a draft is approved too. Its working head becomes the
--   approved revision and the previous approved revision, if any, `superseded`. A draft whose
--   head is still its approved revision (brought back to Bozza, not edited) just goes back to
--   `approved` on that revision. One status write, behind the transition flag, as before.
-- * `duplicate_case_study` (**Duplica**): a draft is copied too, and the copy is a draft. Its
--   head, if it has one, is copied as the copy's `working` head (no approved revision), so it
--   opens in the configurator; without one, only the details and files are copied.

create or replace function public.fork_head(
  p_case_id uuid,
  p_expected_head_version integer,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_status text;
  c_head_revision_id uuid;
  c_approved_revision_id uuid;
  c_head_version integer;
  head_rev public.revision;
  source_rev public.revision;
  created public.revision;
begin
  if p_case_id is null or p_expected_head_version is null or p_actor_id is null then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select status, head_revision_id, approved_revision_id, head_version
    into c_status, c_head_revision_id, c_approved_revision_id, c_head_version
    from public.case_study
   where id = p_case_id and deleted_at is null
     for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if c_status not in ('approved', 'draft') or c_approved_revision_id is null then
    raise exception 'CASE_NOT_EDITABLE' using errcode = 'P0001';
  end if;

  -- Already forked: the copy is the head.
  if c_head_revision_id is distinct from c_approved_revision_id then
    select * into head_rev from public.revision where id = c_head_revision_id;
    if not found or head_rev.status <> 'working' then
      raise exception 'REVISION_NOT_WRITABLE' using errcode = 'P0001';
    end if;
    return jsonb_build_object('revision', to_jsonb(head_rev), 'headVersion', c_head_version);
  end if;

  if c_head_version <> p_expected_head_version then
    raise exception 'STALE_HEAD' using errcode = 'P0001';
  end if;

  select * into source_rev from public.revision where id = c_approved_revision_id;
  if not found or source_rev.status <> 'approved' then
    raise exception 'REVISION_NOT_WRITABLE' using errcode = 'P0001';
  end if;

  insert into public.revision (case_id, status, generated_doc, doc, manifest, model, fell_back, prompt_version, schema_version, created_by)
  values (
    p_case_id,
    'working',
    source_rev.generated_doc,
    source_rev.doc,
    source_rev.manifest,
    source_rev.model,
    source_rev.fell_back,
    source_rev.prompt_version,
    source_rev.schema_version,
    p_actor_id
  )
  returning * into created;

  update public.case_study
     set head_revision_id = created.id, head_version = head_version + 1
   where id = p_case_id;

  insert into public.case_event (case_id, revision_id, actor_id, type, data)
  values (
    p_case_id,
    created.id,
    p_actor_id,
    'revision_forked',
    jsonb_build_object('fromRevisionId', c_approved_revision_id, 'headVersion', c_head_version + 1)
  );

  return jsonb_build_object('revision', to_jsonb(created), 'headVersion', c_head_version + 1);
end;
$$;

revoke all on function public.fork_head(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.fork_head(uuid, integer, uuid) to service_role;

create or replace function public.save_revision_doc(
  p_revision_id uuid,
  p_doc jsonb,
  p_expected_version integer,
  p_actor_id uuid
)
returns public.revision
language plpgsql
security definer
set search_path = ''
as $$
declare
  r_case_id uuid;
  c_status text;
  c_head_revision_id uuid;
  c_approved_revision_id uuid;
  current_rev public.revision;
  saved public.revision;
begin
  if p_revision_id is null or p_expected_version is null or p_actor_id is null
     or coalesce(jsonb_typeof(p_doc), '') <> 'object'
     or coalesce(jsonb_typeof(p_doc -> 'schemaVersion'), '') <> 'number'
     or coalesce(p_doc ->> 'schemaVersion', '') !~ '^[0-9]{1,4}$' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select case_id into r_case_id from public.revision where id = p_revision_id;
  if r_case_id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select status, head_revision_id, approved_revision_id into c_status, c_head_revision_id, c_approved_revision_id
    from public.case_study
   where id = r_case_id and deleted_at is null
     for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if c_head_revision_id is distinct from p_revision_id then
    raise exception 'STALE_HEAD' using errcode = 'P0001';
  end if;
  -- A draft's head is never its approved revision here: that one is checked `working` below.
  if not (c_status in ('in_review', 'draft')
          or (c_status = 'approved' and c_approved_revision_id is not null and c_head_revision_id is distinct from c_approved_revision_id)) then
    raise exception 'CASE_NOT_EDITABLE' using errcode = 'P0001';
  end if;

  select * into current_rev from public.revision where id = p_revision_id for update;
  if current_rev.status <> 'working' then
    raise exception 'REVISION_NOT_WRITABLE' using errcode = 'P0001';
  end if;
  if current_rev.version <> p_expected_version then
    raise exception 'STALE_REVISION' using errcode = 'P0001';
  end if;

  update public.revision
     set doc = p_doc,
         schema_version = (p_doc ->> 'schemaVersion')::integer,
         version = version + 1
   where id = p_revision_id
  returning * into saved;

  insert into public.case_event (case_id, revision_id, actor_id, type, data)
  values (r_case_id, p_revision_id, p_actor_id, 'revision_saved', jsonb_build_object('version', saved.version));

  return saved;
end;
$$;

revoke all on function public.save_revision_doc(uuid, jsonb, integer, uuid) from public, anon, authenticated;
grant execute on function public.save_revision_doc(uuid, jsonb, integer, uuid) to service_role;

create or replace function public.rename_case_study(
  p_case_id uuid,
  p_name text,
  p_actor_id uuid
)
returns public.case_study
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing public.case_study;
  updated public.case_study;
  trimmed text := btrim(coalesce(p_name, ''));
begin
  select * into existing from public.case_study where id = p_case_id and deleted_at is null for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if existing.status not in ('in_review', 'approved', 'draft') then
    raise exception 'STALE_STATUS' using errcode = 'P0001';
  end if;
  if char_length(trimmed) not between 1 and 120 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  if existing.name = trimmed then
    return existing;
  end if;

  update public.case_study set name = trimmed
  where id = p_case_id
  returning * into updated;

  insert into public.case_event (case_id, actor_id, type, data)
  values (updated.id, p_actor_id, 'case_renamed', jsonb_build_object('name', updated.name));

  return updated;
end;
$$;

revoke all on function public.rename_case_study(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.rename_case_study(uuid, text, uuid) to service_role;

-- Approves revision `p_revision_id`, the head of case `p_case_id` (`in_review` or `draft`),
-- with the compare-and-sets of 20261103120000_case_study_approve.sql. A `working` head becomes
-- `approved` (a previous approved revision `superseded`); a draft's head that is still its
-- approved revision stays as it is. The case becomes `approved` with `approved_revision_id` the
-- head, and the `transition` (`{ event: "approve", from, to }`) and `revision_approved` events
-- are written. Errors as before; `CASE_NOT_APPROVABLE` for any other status.
create or replace function public.approve_revision(
  p_case_id uuid,
  p_revision_id uuid,
  p_expected_revision_version integer,
  p_expected_head_version integer,
  p_actor_id uuid
)
returns public.revision
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_status text;
  c_head_revision_id uuid;
  c_approved_revision_id uuid;
  c_head_version integer;
  current_rev public.revision;
  approved_rev public.revision;
  unchanged boolean;
begin
  if p_case_id is null or p_revision_id is null or p_expected_revision_version is null
     or p_expected_head_version is null or p_actor_id is null then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select status, head_revision_id, approved_revision_id, head_version
    into c_status, c_head_revision_id, c_approved_revision_id, c_head_version
    from public.case_study
   where id = p_case_id and deleted_at is null
     for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select * into current_rev from public.revision where id = p_revision_id for update;
  if not found or current_rev.case_id is distinct from p_case_id then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if c_head_revision_id is distinct from p_revision_id or c_head_version <> p_expected_head_version then
    raise exception 'STALE_HEAD' using errcode = 'P0001';
  end if;
  if c_status not in ('in_review', 'draft') then
    raise exception 'CASE_NOT_APPROVABLE' using errcode = 'P0001';
  end if;
  -- A draft brought back from Approvato and not edited: its head is still the approved revision.
  unchanged := c_status = 'draft' and p_revision_id = c_approved_revision_id and current_rev.status = 'approved';
  if not unchanged and current_rev.status <> 'working' then
    raise exception 'REVISION_NOT_WRITABLE' using errcode = 'P0001';
  end if;
  if current_rev.version <> p_expected_revision_version then
    raise exception 'STALE_REVISION' using errcode = 'P0001';
  end if;

  if unchanged then
    approved_rev := current_rev;
  else
    -- The previous approved revision goes first, so a case never holds two approved ones.
    if c_approved_revision_id is not null and c_approved_revision_id <> p_revision_id then
      update public.revision set status = 'superseded' where id = c_approved_revision_id and status = 'approved';
    end if;
    update public.revision
       set status = 'approved'
     where id = p_revision_id
    returning * into approved_rev;
  end if;

  perform pg_catalog.set_config('mac_recap.status_transition', 'on', true);
  update public.case_study
     set status = 'approved',
         approved_revision_id = p_revision_id
   where id = p_case_id;
  perform pg_catalog.set_config('mac_recap.status_transition', 'off', true);

  insert into public.case_event (case_id, actor_id, type, data)
  values (p_case_id, p_actor_id, 'transition', jsonb_build_object('event', 'approve', 'from', c_status, 'to', 'approved'));
  insert into public.case_event (case_id, revision_id, actor_id, type, data)
  values (
    p_case_id,
    p_revision_id,
    p_actor_id,
    'revision_approved',
    jsonb_build_object('revisionId', p_revision_id, 'version', approved_rev.version)
  );

  return approved_rev;
end;
$$;

revoke all on function public.approve_revision(uuid, uuid, integer, integer, uuid) from public, anon, authenticated;
grant execute on function public.approve_revision(uuid, uuid, integer, integer, uuid) to service_role;

create or replace function public.duplicate_case_study(
  p_case_id uuid,
  p_new_case_id uuid,
  p_assets jsonb,
  p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  src public.case_study;
  src_rev public.revision;
  has_rev boolean := false;
  owner public.client;
  next_number integer;
  created public.case_study;
  item jsonb;
  rend jsonb;
  from_id uuid;
  to_id uuid;
  doc_text text;
  generated_text text;
  manifest_text text;
  copied public.revision;
  copied_approved uuid;
begin
  if p_case_id is null or p_new_case_id is null or p_actor_id is null or p_assets is null
     or jsonb_typeof(p_assets) <> 'array' or p_case_id = p_new_case_id then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select * into src from public.case_study where id = p_case_id and deleted_at is null for share;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if src.status = 'approved' then
    if src.approved_revision_id is null then
      raise exception 'CASE_NOT_DUPLICABLE' using errcode = 'P0001';
    end if;
    select * into src_rev from public.revision where id = src.approved_revision_id;
    if not found or src_rev.status <> 'approved' then
      raise exception 'CASE_NOT_DUPLICABLE' using errcode = 'P0001';
    end if;
    has_rev := true;
  elsif src.status = 'draft' then
    -- A draft's pages are its head, if it has one (brought back from Approvato, or a copy).
    if src.head_revision_id is not null then
      select * into src_rev from public.revision where id = src.head_revision_id;
      has_rev := found;
    end if;
  else
    raise exception 'CASE_NOT_DUPLICABLE' using errcode = 'P0001';
  end if;

  select * into owner from public.client where id = src.client_id and deleted_at is null for share;
  if not found then
    raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0001';
  end if;

  insert into public.case_number_counter as counter (client_id, year, last_number)
  values (src.client_id, src.year, 1)
  on conflict (client_id, year) do update set last_number = counter.last_number + 1
  returning counter.last_number into next_number;

  insert into public.case_study (id, name, client_id, year, locale, business_lines, status, created_by, number, code)
  values (
    p_new_case_id,
    'Copia di ' || src.name,
    src.client_id,
    src.year,
    src.locale,
    src.business_lines,
    src.status,
    p_actor_id,
    next_number,
    public.case_study_code(owner.code, src.year, next_number)
  )
  returning * into created;

  insert into public.context_form (case_id, context, solution, results, testimonial_quote, testimonial_author, updated_by)
  select p_new_case_id, f.context, f.solution, f.results, f.testimonial_quote, f.testimonial_author, p_actor_id
    from public.context_form f
   where f.case_id = p_case_id;

  if has_rev then
    doc_text := src_rev.doc::text;
    generated_text := src_rev.generated_doc::text;
    manifest_text := src_rev.manifest::text;
  end if;

  for item in select value from jsonb_array_elements(p_assets) loop
    from_id := (item ->> 'from')::uuid;
    to_id := (item ->> 'to')::uuid;
    if from_id is null or to_id is null
       or coalesce(item ->> 's3Key', '') not like 'cases/' || p_new_case_id || '/assets/' || to_id || '/original.%' then
      raise exception 'ASSET_NOT_FOUND' using errcode = 'P0001';
    end if;

    insert into public.asset (id, case_id, kind, original_file_name, content_type, size_bytes, s3_key, is_favourite, created_by)
    select to_id, p_new_case_id, a.kind, a.original_file_name, a.content_type, a.size_bytes, item ->> 's3Key', a.is_favourite, p_actor_id
      from public.asset a
     where a.id = from_id and a.case_id = p_case_id and a.deleted_at is null;
    if not found then
      raise exception 'ASSET_NOT_FOUND' using errcode = 'P0001';
    end if;

    for rend in select value from jsonb_array_elements(coalesce(item -> 'renditions', '[]'::jsonb)) loop
      if coalesce(rend ->> 'path', '') not like 'cases/' || p_new_case_id || '/assets/' || to_id || '/renditions/%' then
        raise exception 'ASSET_NOT_FOUND' using errcode = 'P0001';
      end if;
      insert into public.rendition (asset_id, spec_hash, path, content_type, width, height, size_bytes)
      select to_id, r.spec_hash, rend ->> 'path', r.content_type, r.width, r.height, r.size_bytes
        from public.rendition r
       where r.asset_id = from_id and r.spec_hash = rend ->> 'specHash';
    end loop;

    if has_rev then
      doc_text := replace(doc_text, from_id::text, to_id::text);
      generated_text := replace(generated_text, from_id::text, to_id::text);
      manifest_text := replace(manifest_text, from_id::text, to_id::text);
    end if;
  end loop;

  if has_rev then
    -- An approved source's copy is approved on its approved pages; a draft's copy gets a working head.
    insert into public.revision (case_id, status, generated_doc, doc, manifest, model, fell_back, prompt_version, schema_version, created_by)
    values (
      p_new_case_id,
      case when src.status = 'approved' then 'approved' else 'working' end,
      generated_text::jsonb,
      doc_text::jsonb,
      manifest_text::jsonb,
      src_rev.model,
      src_rev.fell_back,
      src_rev.prompt_version,
      src_rev.schema_version,
      p_actor_id
    )
    returning * into copied;

    -- Only an approved copy is also the approved revision.
    if src.status = 'approved' then
      copied_approved := copied.id;
    end if;
    update public.case_study
       set head_revision_id = copied.id,
           approved_revision_id = copied_approved,
           head_version = 1
     where id = p_new_case_id;
  end if;

  insert into public.case_event (case_id, revision_id, actor_id, type, data)
  values (
    p_new_case_id,
    copied.id,
    p_actor_id,
    'case_created',
    jsonb_build_object(
      'name', created.name,
      'client', owner.name,
      'clientId', owner.id,
      'clientCode', owner.code,
      'code', created.code,
      'year', created.year,
      'locale', created.locale,
      'businessLines', created.business_lines,
      'duplicatedFrom', src.id,
      'duplicatedFromCode', src.code
    )
  );

  return p_new_case_id;
end;
$$;

revoke all on function public.duplicate_case_study(uuid, uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.duplicate_case_study(uuid, uuid, jsonb, uuid) to service_role;
