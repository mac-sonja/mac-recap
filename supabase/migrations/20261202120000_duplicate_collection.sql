-- **Duplica** on the Raccolte list (owner, 2026-12-01): an exact copy of a collection, owned by
-- the `collection` module. Forward-only (AD-12); runs as one transaction. No applied migration
-- is edited.
--
-- The copy gets its own name (worked out by the module: "{name} (copia)"), the same tags, the
-- same cases in the same order (a soft-deleted case left out, positions renumbered from 0; a case
-- no longer approved stays, as in the original), the collection's own edits (text edits, hidden
-- pages, page orders) and, when it is `ready`, the summary post as it is. It starts at version 1
-- with one `collection_created` event whose data adds `duplicatedFrom`. Export history and the
-- source's log are not copied; the source is only read (never written, its version not checked).
--
-- Same pattern as 20261110160000_collection.sql: a security-definer writer executable by the
-- service role only.

-- Copies live collection `p_collection_id` as a new collection named `p_name` (trimmed, 1–120
-- characters), created by `p_actor_id`. Edits of a part that the copy no longer holds (a
-- soft-deleted case, or a client left with no case) are not copied; the post's edits (part kind
-- `summary`) take the copy's id as their part id and are copied only with a `ready` post; every
-- copied text edit is `updated_by` the actor. Returns `{ id, version, postCopied }`; with
-- `postCopied` false the module asks for the copy's own post. Raises P0001 `INVALID_INPUT` (a
-- bad name or actor, or no case left) or `COLLECTION_NOT_FOUND` (unknown or deleted); nothing is
-- written then.
create function public.duplicate_collection(p_collection_id uuid, p_name text, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  v_case_ids uuid[];
  v_client_ids uuid[];
  v_business_lines text[];
  v_industries text[];
  v_post_copied boolean := false;
begin
  if p_collection_id is null or p_actor_id is null
     or p_name is null or p_name <> btrim(p_name) or char_length(p_name) not between 1 and 120 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'name';
  end if;
  -- A share lock: every writer of the source updates its row, so the copy reads one state of it.
  perform 1 from public.collection where id = p_collection_id and deleted_at is null for share;
  if not found then
    raise exception 'COLLECTION_NOT_FOUND' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(item.case_id order by item.position), '{}'::uuid[]) into v_case_ids
    from public.collection_item item
    join public.case_study c on c.id = item.case_id
   where item.collection_id = p_collection_id and c.deleted_at is null;
  if cardinality(v_case_ids) < 1 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'caseIds';
  end if;
  select coalesce(array_agg(key order by key) filter (where kind = 'business_line'), '{}'::text[]),
         coalesce(array_agg(key order by key) filter (where kind = 'industry'), '{}'::text[])
    into v_business_lines, v_industries
    from public.collection_tag where collection_id = p_collection_id;

  insert into public.collection (name, created_by) values (p_name, p_actor_id) returning id into new_id;
  insert into public.collection_item (collection_id, case_id, position)
  select new_id, item.case_id, (item.ord - 1)::integer from unnest(v_case_ids) with ordinality as item (case_id, ord);
  insert into public.collection_tag (collection_id, kind, key)
  select new_id, kind, key from public.collection_tag where collection_id = p_collection_id;

  -- A ready post is copied as it is; a new request id (its own), the same words and source.
  insert into public.collection_post (
    collection_id, status, request_id, doc, case_ids, business_lines, industries, model, prompt_version, requested_at, written_at, updated_at
  )
  select new_id, 'ready', gen_random_uuid(), p.doc, p.case_ids, p.business_lines, p.industries, p.model, p.prompt_version, p.requested_at, p.written_at, now()
    from public.collection_post p
   where p.collection_id = p_collection_id and p.status = 'ready';
  v_post_copied := found;

  -- The edits of the parts the copy holds: its cases, its clients' intros, MAC's part, and the
  -- post (its part id the copy's own) when the post came along.
  select coalesce(array_agg(distinct c.client_id), '{}'::uuid[]) into v_client_ids from public.case_study c where c.id = any (v_case_ids);

  insert into public.collection_text_edit (collection_id, part_kind, part_id, format, page_key, element_id, text, original_hash, updated_by)
  select new_id, e.part_kind, case when e.part_kind = 'summary' then new_id else e.part_id end,
         e.format, e.page_key, e.element_id, e.text, e.original_hash, p_actor_id
    from public.collection_text_edit e
   where e.collection_id = p_collection_id
     and ((e.part_kind = 'case' and e.part_id = any (v_case_ids))
          or (e.part_kind = 'client_intro' and e.part_id = any (v_client_ids))
          or e.part_kind = 'brand'
          or (e.part_kind = 'summary' and v_post_copied));
  insert into public.collection_hidden_page (collection_id, part_kind, part_id, format, page_key)
  select new_id, h.part_kind, case when h.part_kind = 'summary' then new_id else h.part_id end, h.format, h.page_key
    from public.collection_hidden_page h
   where h.collection_id = p_collection_id
     and ((h.part_kind = 'case' and h.part_id = any (v_case_ids))
          or (h.part_kind = 'client_intro' and h.part_id = any (v_client_ids))
          or h.part_kind = 'brand'
          or (h.part_kind = 'summary' and v_post_copied));
  insert into public.collection_page_order (collection_id, part_kind, part_id, format, page_keys)
  select new_id, o.part_kind, case when o.part_kind = 'summary' then new_id else o.part_id end, o.format, o.page_keys
    from public.collection_page_order o
   where o.collection_id = p_collection_id
     and ((o.part_kind = 'case' and o.part_id = any (v_case_ids))
          or (o.part_kind = 'client_intro' and o.part_id = any (v_client_ids))
          or o.part_kind = 'brand'
          or (o.part_kind = 'summary' and v_post_copied));

  insert into public.collection_event (collection_id, actor_id, type, version, data)
  values (new_id, p_actor_id, 'collection_created', 1, jsonb_build_object(
    'name', p_name,
    'businessLines', to_jsonb(v_business_lines),
    'industries', to_jsonb(v_industries),
    'caseIds', to_jsonb(v_case_ids),
    'duplicatedFrom', p_collection_id
  ));

  return jsonb_build_object('id', new_id, 'version', 1, 'postCopied', v_post_copied);
end;
$$;

revoke all on function public.duplicate_collection(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.duplicate_collection(uuid, text, uuid) to service_role;
