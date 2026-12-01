-- A collection's summary post (Video and Carosello), owned by the `collection` module.
-- Forward-only (AD-12); runs as one transaction. No applied migration is edited.
--
-- `collection_post`: one AI-written post per collection, written in the background (a `generate`
-- job with subject `collection_post`) from the collection's cases and tags. It holds the document
-- (template `mac-collection@1`: Carosello cover, themes and closing; Video intro), the case ids
-- and tags it was written from (so the page can tell when the collection changed since), its
-- status (`generating` | `ready` | `failed`), the model and prompt version, and timestamps.
-- `request_id` names the request a job answers: a job of an older request never writes.
--
-- The post's free texts are edited like any collection text (`collection_text_edit`), and its
-- pages hidden or ordered, as a new part kind `summary` whose `part_id` is the collection itself.
-- Asking for (and writing) a new post drops all of those.
--
-- Same pattern as 20261110160000_collection.sql: RLS on with no policies, revoked from anon and
-- authenticated, the service role may only read, and every write goes through a security-definer
-- function executable by the service role only, each logging one `collection_event`.

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------

create table public.collection_post (
  collection_id uuid primary key constraint collection_post_collection_id_fkey references public.collection (id),
  status text not null constraint collection_post_status_check check (status in ('generating', 'ready', 'failed')),
  -- The request the current or last job answers.
  request_id uuid not null,
  -- The post's document (kind `collection_post`); kept while a new one is written.
  doc jsonb null constraint collection_post_doc_check check (doc is null or jsonb_typeof(doc) = 'object'),
  -- What the post was written from: the collection's case ids (any order) and its tags.
  case_ids uuid[] not null default '{}'::uuid[] constraint collection_post_case_ids_check check (cardinality(case_ids) <= 200),
  business_lines text[] not null default '{}'::text[] constraint collection_post_business_lines_check check (cardinality(business_lines) <= 20),
  industries text[] not null default '{}'::text[] constraint collection_post_industries_check check (cardinality(industries) <= 100),
  model text null constraint collection_post_model_check check (model is null or char_length(model) between 1 and 200),
  prompt_version text null constraint collection_post_prompt_version_check check (prompt_version is null or char_length(prompt_version) between 1 and 100),
  -- Why the last job failed for good (an error code), when `failed`.
  error_code text null constraint collection_post_error_code_check check (error_code is null or error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  requested_at timestamptz not null default now(),
  written_at timestamptz null,
  updated_at timestamptz not null default now(),
  constraint collection_post_ready_check check (status <> 'ready' or (doc is not null and written_at is not null))
);

-- Backstop: RLS on with no policies denies anon and authenticated. The service role may only read.
alter table public.collection_post enable row level security;
revoke all on table public.collection_post from public, anon, authenticated, service_role;
grant select on table public.collection_post to service_role;

-- ---------------------------------------------------------------------------
-- The part kind CHECKs take 'summary' (the post; its part id is the collection)
-- ---------------------------------------------------------------------------

alter table public.collection_text_edit drop constraint collection_text_edit_part_kind_check;
alter table public.collection_text_edit add constraint collection_text_edit_part_kind_check
  check (part_kind in ('case', 'client_intro', 'brand', 'summary'));

alter table public.collection_hidden_page drop constraint collection_hidden_page_part_kind_check;
alter table public.collection_hidden_page add constraint collection_hidden_page_part_kind_check
  check (part_kind in ('case', 'client_intro', 'brand', 'summary'));

alter table public.collection_page_order drop constraint collection_page_order_part_kind_check;
alter table public.collection_page_order add constraint collection_page_order_part_kind_check
  check (part_kind in ('case', 'client_intro', 'brand', 'summary'));

alter table public.collection_text_edit add constraint collection_text_edit_summary_part_id_check
  check (part_kind <> 'summary' or part_id = collection_id);
alter table public.collection_hidden_page add constraint collection_hidden_page_summary_part_id_check
  check (part_kind <> 'summary' or part_id = collection_id);
alter table public.collection_page_order add constraint collection_page_order_summary_part_id_check
  check (part_kind <> 'summary' or part_id = collection_id);

-- Checks a part of collection `p_collection_id` and one of its formats: a case in it, a client
-- with a case in it, MAC's part (the sentinel id), or its post (the collection's own id); a
-- well-formed format. Raises P0001 `INVALID_INPUT` (detail `part`) otherwise. Same signature and
-- grants as before.
create or replace function public.collection_check_part(p_collection_id uuid, p_part_kind text, p_part_id uuid, p_format text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_part_kind is null or p_part_id is null or p_format is null or p_format !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'part';
  end if;
  if p_part_kind = 'case' then
    if not exists (select 1 from public.collection_item where collection_id = p_collection_id and case_id = p_part_id) then
      raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'part';
    end if;
  elsif p_part_kind = 'client_intro' then
    if not exists (
      select 1 from public.collection_item item join public.case_study c on c.id = item.case_id
       where item.collection_id = p_collection_id and c.client_id = p_part_id
    ) then
      raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'part';
    end if;
  elsif p_part_kind = 'brand' then
    if p_part_id <> '4d414300-0000-4000-8000-000000000000'::uuid then
      raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'part';
    end if;
  elsif p_part_kind = 'summary' then
    if p_part_id <> p_collection_id
       or not exists (select 1 from public.collection_post where collection_id = p_collection_id and status = 'ready') then
      raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'part';
    end if;
  else
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'part';
  end if;
end;
$$;

revoke all on function public.collection_check_part(uuid, text, uuid, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Writers (service role only)
-- ---------------------------------------------------------------------------

-- Asks for a new post of collection `p_collection_id` (on creation, and **Rigenera post**) if its
-- version is still `p_expected_version` (compare-and-set): the post becomes `generating` for
-- request `p_request_id` (its last document kept until the new one is written), and the post's
-- text edits, hidden pages and page orders are dropped (a new post reuses its page keys). The version is not bumped (the cases, order, name and tags are as they
-- were); logs `collection_post_requested` at the current version. Returns that version. Raises
-- P0001 `INVALID_INPUT`, `COLLECTION_NOT_FOUND` or `STALE_COLLECTION`; nothing is written then.
create function public.request_collection_post(p_collection_id uuid, p_expected_version integer, p_request_id uuid, p_actor_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_request_id is null or p_actor_id is null then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  perform public.collection_lock(p_collection_id, p_expected_version);
  insert into public.collection_post (collection_id, status, request_id)
  values (p_collection_id, 'generating', p_request_id)
  on conflict (collection_id)
  do update set status = 'generating', request_id = excluded.request_id, error_code = null, requested_at = now(), updated_at = now();
  delete from public.collection_text_edit where collection_id = p_collection_id and part_kind = 'summary';
  delete from public.collection_hidden_page where collection_id = p_collection_id and part_kind = 'summary';
  delete from public.collection_page_order where collection_id = p_collection_id and part_kind = 'summary';
  insert into public.collection_event (collection_id, actor_id, type, version, data)
  values (p_collection_id, p_actor_id, 'collection_post_requested', p_expected_version, jsonb_build_object('requestId', p_request_id));
  return p_expected_version;
end;
$$;

-- Writes the post of request `p_request_id` (the worker): its document, the case ids and tags it
-- was written from, the model and prompt version; the post becomes `ready`. Only while that
-- request is still the post's and `generating`: an older request raises `STALE_POST` and writes
-- nothing. The version is not bumped (nothing the page saves names the post's words); logs
-- `collection_post_written` at the current version. Raises P0001 `INVALID_INPUT`,
-- `COLLECTION_NOT_FOUND` or `STALE_POST`; nothing is written then.
create function public.save_collection_post(
  p_collection_id uuid,
  p_request_id uuid,
  p_doc jsonb,
  p_case_ids uuid[],
  p_business_lines text[],
  p_industries text[],
  p_actor_id uuid,
  p_model text default null,
  p_prompt_version text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_version integer;
begin
  if p_request_id is null or p_actor_id is null
     or p_doc is null or jsonb_typeof(p_doc) <> 'object' or p_doc ->> 'kind' is distinct from 'collection_post'
     or p_case_ids is null or array_position(p_case_ids, null) is not null or cardinality(p_case_ids) > 200
     or p_business_lines is null or array_position(p_business_lines, null) is not null or cardinality(p_business_lines) > 20
     or p_industries is null or array_position(p_industries, null) is not null or cardinality(p_industries) > 100
     or (p_model is not null and char_length(p_model) not between 1 and 200)
     or (p_prompt_version is not null and char_length(p_prompt_version) not between 1 and 100) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  select version into current_version from public.collection where id = p_collection_id and deleted_at is null for update;
  if not found then
    raise exception 'COLLECTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  update public.collection_post
     set status = 'ready', doc = p_doc, case_ids = p_case_ids, business_lines = p_business_lines, industries = p_industries,
         model = p_model, prompt_version = p_prompt_version, error_code = null, written_at = now(), updated_at = now()
   where collection_id = p_collection_id and request_id = p_request_id and status = 'generating';
  if not found then
    raise exception 'STALE_POST' using errcode = 'P0001';
  end if;
  delete from public.collection_text_edit where collection_id = p_collection_id and part_kind = 'summary';
  delete from public.collection_hidden_page where collection_id = p_collection_id and part_kind = 'summary';
  delete from public.collection_page_order where collection_id = p_collection_id and part_kind = 'summary';
  insert into public.collection_event (collection_id, actor_id, type, version, data)
  values (p_collection_id, p_actor_id, 'collection_post_written', current_version,
          jsonb_build_object('requestId', p_request_id, 'promptVersion', p_prompt_version));
end;
$$;

-- The job of request `p_request_id` failed for good (or could not be queued): the post becomes
-- `failed` with `p_error_code`, while that request is still the post's and `generating`;
-- otherwise nothing is written. Logs `collection_post_failed` at the current version. Raises
-- P0001 `INVALID_INPUT`; an unknown or deleted collection writes nothing.
create function public.fail_collection_post(p_collection_id uuid, p_request_id uuid, p_error_code text, p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_version integer;
begin
  if p_request_id is null or p_actor_id is null or p_error_code is null or p_error_code !~ '^[A-Z][A-Z0-9_]{0,63}$' then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  select version into current_version from public.collection where id = p_collection_id and deleted_at is null for update;
  if not found then
    return;
  end if;
  update public.collection_post
     set status = 'failed', error_code = p_error_code, updated_at = now()
   where collection_id = p_collection_id and request_id = p_request_id and status = 'generating';
  if not found then
    return;
  end if;
  insert into public.collection_event (collection_id, actor_id, type, version, data)
  values (p_collection_id, p_actor_id, 'collection_post_failed', current_version,
          jsonb_build_object('requestId', p_request_id, 'code', p_error_code));
end;
$$;

revoke all on function public.request_collection_post(uuid, integer, uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_collection_post(uuid, uuid, jsonb, uuid[], text[], text[], uuid, text, text) from public, anon, authenticated;
revoke all on function public.fail_collection_post(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.request_collection_post(uuid, integer, uuid, uuid) to service_role;
grant execute on function public.save_collection_post(uuid, uuid, jsonb, uuid[], text[], text[], uuid, text, text) to service_role;
grant execute on function public.fail_collection_post(uuid, uuid, text, uuid) to service_role;
