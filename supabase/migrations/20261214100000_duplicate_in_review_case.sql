-- Duplica on a Da approvare case (owner 2026-12-14): the case history table offers Duplica on
-- Da approvare rows too. `duplicate_case_study` now also copies an `in_review` case: its head
-- (the generated pages being reviewed) becomes the copy's `working` head, and the copy is a
-- draft (Bozza), since nobody has reviewed it yet. Anything else is unchanged: an approved
-- case's copy is approved, a draft's a draft, and In elaborazione is still refused
-- (CASE_NOT_DUPLICABLE).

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
  elsif src.status in ('draft', 'in_review') then
    -- A draft's pages are its head, if it has one (brought back from Approvato, or a copy);
    -- a Da approvare's are its head, the generated pages being reviewed (owner 2026-12-14).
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
    -- A Da approvare's copy is a Bozza: nobody has reviewed it yet (owner 2026-12-14).
    case when src.status = 'in_review' then 'draft' else src.status end,
    p_actor_id,
    next_number,
    public.case_study_code(owner.code, src.year, next_number)
  )
  returning * into created;

  insert into public.context_form (case_id, title, context, solution, results, testimonial_quote, testimonial_author, updated_by)
  select p_new_case_id, f.title, f.context, f.solution, f.results, f.testimonial_quote, f.testimonial_author, p_actor_id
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
    -- An approved source's copy is approved on its approved pages; a draft's or a Da approvare's
    -- copy (a draft) gets a working head.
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
