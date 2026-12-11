-- Owner, 2026-12-11: "Titolo della case history" is its own field, asked first under
-- "Raccontaci il progetto" (before Contesto), required to go on from Dettagli, and it is the
-- intro's large title in every format (the `case.title` binding). The case's name keeps its
-- place in Dettagli as "Nome progetto". Forward-only (AD-12).
--
-- 1. `context_form.title`: plain text stored as given ('' means empty), at most 120
--    characters (MAX_TITLE_CHARS in material/domain/details-form.ts).
-- 2. `save_context_field` takes `title` too.
-- 3. `duplicate_case_study` (Duplica) copies it with the rest of the form.
-- 4. Undoes 20261211180000 on working drafts: it bound their large title to the case's
--    name, which was the wrong field. Each title bound to `case.name` in a "Progetto" block
--    gets back the element it was: the one with the same id in the case's approved
--    revision when that one was typed by hand, else the one in the draft's own
--    generated_doc (the AI's words). One found in neither is bound to `case.title`.

-- ---------------------------------------------------------------------------
-- 1. The column
-- ---------------------------------------------------------------------------

alter table public.context_form
  add column if not exists title text not null default ''
    constraint context_form_title_check check (char_length(title) <= 120);

-- ---------------------------------------------------------------------------
-- 2. save_context_field: as 20261026120000, with `title`
-- ---------------------------------------------------------------------------

create or replace function public.save_context_field(
  p_case_id uuid,
  p_field text,
  p_text text,
  p_actor_id uuid
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  has_row boolean;
  previous text;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('context_form:' || coalesce(p_case_id::text, ''), 0)
  );

  perform 1 from public.case_study where id = p_case_id and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_field is null or p_field not in ('title', 'context', 'solution') then
    raise exception 'UNKNOWN_FIELD' using errcode = 'P0001';
  end if;

  select
    case p_field when 'title' then f.title when 'context' then f.context else f.solution end
  into previous
  from public.context_form f
  where f.case_id = p_case_id
  for update;
  has_row := found;
  previous := coalesce(previous, '');

  if previous = p_text then
    return previous;
  end if;

  if has_row then
    update public.context_form set
      title = case when p_field = 'title' then p_text else title end,
      context = case when p_field = 'context' then p_text else context end,
      solution = case when p_field = 'solution' then p_text else solution end,
      updated_by = p_actor_id
    where case_id = p_case_id;
  else
    insert into public.context_form (case_id, title, context, solution, updated_by)
    values (
      p_case_id,
      case when p_field = 'title' then p_text else '' end,
      case when p_field = 'context' then p_text else '' end,
      case when p_field = 'solution' then p_text else '' end,
      p_actor_id
    );
  end if;

  return previous;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. duplicate_case_study: as 20261210140000, copying `title`
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- 4. Working drafts bound to the case's name get their title back
-- ---------------------------------------------------------------------------

-- Text elements by id in a document's "Progetto" blocks, groups and rows walked.
create function public.tmp_progetto_texts(doc jsonb)
returns table (element_id text, element jsonb)
language sql
immutable
set search_path = ''
as $$
  with recursive walk(el) as (
    select el
      from jsonb_each(coalesce(doc->'formats', '{}'::jsonb)) as f(format_id, fmt),
           jsonb_array_elements(coalesce(fmt->'pages', '[]'::jsonb)) as p(page),
           jsonb_array_elements(coalesce(page->'blocks', '[]'::jsonb)) as b(block),
           jsonb_array_elements(coalesce(block->'elements', '[]'::jsonb)) as e(el)
     where block->>'name' = 'Progetto'
    union all
    select item
      from walk, jsonb_array_elements(case when jsonb_typeof(walk.el->'items') = 'array' then walk.el->'items' else '[]'::jsonb end) as i(item)
  )
  select el->>'elementId', el from walk where el->>'type' = 'text';
$$;

-- An element and its items, each title bound to `case.name` replaced from `originals`
-- (element id → element), or bound to `case.title` when it has none.
create function public.tmp_restore_title_element(el jsonb, originals jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if el->>'type' = 'text' and el->'binding' = '{"record": "case", "field": "name"}'::jsonb and el->>'style' = 'xl' then
    if originals ? (el->>'elementId') then
      return originals->(el->>'elementId');
    end if;
    return jsonb_set(el, '{binding}', '{"record": "case", "field": "title"}'::jsonb);
  end if;
  if jsonb_typeof(el->'items') = 'array' then
    return jsonb_set(el, '{items}', coalesce(
      (select jsonb_agg(public.tmp_restore_title_element(item, originals) order by ord)
         from jsonb_array_elements(el->'items') with ordinality as t(item, ord)),
      '[]'::jsonb));
  end if;
  return el;
end;
$$;

-- The document with every "Progetto" block's elements passed through tmp_restore_title_element.
create function public.tmp_restore_title_doc(doc jsonb, originals jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  format_id text;
  pages jsonb;
begin
  if jsonb_typeof(doc->'formats') <> 'object' then
    return doc;
  end if;
  for format_id in select jsonb_object_keys(doc->'formats') loop
    if jsonb_typeof(doc->'formats'->format_id->'pages') <> 'array' then
      continue;
    end if;
    select coalesce(jsonb_agg(
             case when jsonb_typeof(page->'blocks') = 'array' then
               jsonb_set(page, '{blocks}', coalesce((
                 select jsonb_agg(
                          case when block->>'name' = 'Progetto' and jsonb_typeof(block->'elements') = 'array' then
                            jsonb_set(block, '{elements}', coalesce(
                              (select jsonb_agg(public.tmp_restore_title_element(el, originals) order by e_ord)
                                 from jsonb_array_elements(block->'elements') with ordinality as e(el, e_ord)),
                              '[]'::jsonb))
                          else block end
                          order by b_ord)
                   from jsonb_array_elements(page->'blocks') with ordinality as b(block, b_ord)), '[]'::jsonb))
             else page end
             order by p_ord), '[]'::jsonb)
      into pages
      from jsonb_array_elements(doc->'formats'->format_id->'pages') with ordinality as p(page, p_ord);
    doc := jsonb_set(doc, array['formats', format_id, 'pages'], pages);
  end loop;
  return doc;
end;
$$;

with drafts as (
  select r.id,
         r.doc,
         -- The originals: the AI's titles from the draft's generated_doc, overlaid by the
         -- titles typed by hand in the case's approved revision (same element ids).
         coalesce((select jsonb_object_agg(g.element_id, g.element)
                     from public.tmp_progetto_texts(r.generated_doc) g
                    where g.element->>'style' = 'xl' and g.element ? 'text'), '{}'::jsonb)
         || coalesce((select jsonb_object_agg(a.element_id, a.element)
                        from public.case_study c
                        join public.revision ar on ar.id = c.approved_revision_id
                        cross join lateral public.tmp_progetto_texts(ar.doc) a
                       where c.id = r.case_id
                         and a.element->>'style' = 'xl' and a.element ? 'text'
                         and a.element->>'provenance' = 'human_edited'), '{}'::jsonb) as originals
    from public.revision r
   where r.status = 'working'
     and r.case_id is not null
     and exists (select 1 from public.tmp_progetto_texts(r.doc) t
                  where t.element->'binding' = '{"record": "case", "field": "name"}'::jsonb)
)
update public.revision r
   set doc = public.tmp_restore_title_doc(d.doc, d.originals),
       version = r.version + 1
  from drafts d
 where r.id = d.id;

drop function public.tmp_restore_title_doc(jsonb, jsonb);
drop function public.tmp_restore_title_element(jsonb, jsonb);
drop function public.tmp_progetto_texts(jsonb);
