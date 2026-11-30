-- Duplicate an approved case history (owner, 2026-11-30): **Duplica** on a row of the case
-- history table makes "Copia di {name}", Approvato right away, for the same client and year
-- with its own number and code. Owned by the `case-study` module (AD-11); it also writes the
-- copy's material rows (asset, rendition, context_form) so the whole copy is one transaction.
-- Forward-only (AD-12). Adds one function; no table changes.
--
-- Owner decision (2026-11-30) and NFR2: the copy is created `approved` without Approva. It
-- carries the source's approved revision unchanged (only its asset ids point at the copy's
-- files), so nothing is approved that a person did not approve already. The status is set on
-- insert; no `update case_study set status` is added (AD-3).
--
-- The files are copied in storage first, by the caller (material's `copyCaseFiles`), under the
-- new case's id; `p_assets` names each copied file: `[{ from, to, s3Key, renditions: [{ specHash,
-- path }] }]`. Every `from` must be a live asset of the source; the revision's documents and
-- manifest are remapped from each `from` id to its `to` id (uuids, so a text replace is exact).

-- Copies approved case `p_case_id` as the new case `p_new_case_id`: name "Copia di {name}",
-- the same client, year, locale and business lines, the next number for (client, year) and its
-- code; its details form; the assets and renditions in `p_assets`; one `approved` revision from
-- the source's approved revision, made head and approved revision (`head_version` 1); one
-- `case_created` event carrying `duplicatedFrom` / `duplicatedFromCode`. Returns the new id.
--
-- Raises P0001 with the message `INVALID_INPUT`, `NOT_FOUND` (unknown or soft-deleted case),
-- `CASE_NOT_DUPLICABLE` (not `approved`, or no approved revision), `CLIENT_NOT_FOUND` or
-- `ASSET_NOT_FOUND` (a `from` is not a live asset of the source, or a key is off the new case's
-- prefix); nothing is written then. Service role only.
create function public.duplicate_case_study(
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
begin
  if p_case_id is null or p_new_case_id is null or p_actor_id is null or p_assets is null
     or jsonb_typeof(p_assets) <> 'array' or p_case_id = p_new_case_id then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  select * into src from public.case_study where id = p_case_id and deleted_at is null for share;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if src.status <> 'approved' or src.approved_revision_id is null then
    raise exception 'CASE_NOT_DUPLICABLE' using errcode = 'P0001';
  end if;
  select * into src_rev from public.revision where id = src.approved_revision_id;
  if not found or src_rev.status <> 'approved' then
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
    'approved',
    p_actor_id,
    next_number,
    public.case_study_code(owner.code, src.year, next_number)
  )
  returning * into created;

  insert into public.context_form (case_id, context, solution, results, testimonial_quote, testimonial_author, updated_by)
  select p_new_case_id, f.context, f.solution, f.results, f.testimonial_quote, f.testimonial_author, p_actor_id
    from public.context_form f
   where f.case_id = p_case_id;

  doc_text := src_rev.doc::text;
  generated_text := src_rev.generated_doc::text;
  manifest_text := src_rev.manifest::text;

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

    doc_text := replace(doc_text, from_id::text, to_id::text);
    generated_text := replace(generated_text, from_id::text, to_id::text);
    manifest_text := replace(manifest_text, from_id::text, to_id::text);
  end loop;

  insert into public.revision (case_id, status, generated_doc, doc, manifest, model, fell_back, prompt_version, schema_version, created_by)
  values (
    p_new_case_id,
    'approved',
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

  update public.case_study
     set head_revision_id = copied.id, approved_revision_id = copied.id, head_version = 1
   where id = p_new_case_id;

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
