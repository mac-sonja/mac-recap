-- Share links to a raccolta (owner 2026-12-16: "nelle raccolte non c'è condivisione link
-- presentazioni"), owned by the `sharing` module. Forward-only (AD-12); runs as one transaction.
-- No applied migration is edited.
--
-- A `share_link` now points at one case (`case_id`) or one collection (`collection_id`), never
-- both. A collection's link shows its Presentazione as the collection's page draws it now: its
-- cases' live approved revisions with the collection's own edits laid over. Nothing is copied.
-- Only an approved collection (`approved_at` set, not deleted) can be shared: a draft is its
-- creator's alone. One live link per collection and format, as for a case.

alter table public.share_link alter column case_id drop not null;
alter table public.share_link
  add column collection_id uuid null constraint share_link_collection_id_fkey references public.collection (id);
alter table public.share_link
  add constraint share_link_target_check check ((case_id is null) <> (collection_id is null));

create unique index share_link_collection_live_key on public.share_link (collection_id, format)
  where revoked_at is null and collection_id is not null;
create index share_link_collection_id_idx on public.share_link (collection_id);

-- Only `revoked_at` and `revoked_by` ever change, once (now also guarding `collection_id`).
create or replace function public.share_link_reject_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'share_link rows are never deleted; set revoked_at instead' using errcode = 'P0001';
  end if;
  if new.id is distinct from old.id
     or new.token is distinct from old.token
     or new.case_id is distinct from old.case_id
     or new.collection_id is distinct from old.collection_id
     or new.format is distinct from old.format
     or new.access_mode is distinct from old.access_mode
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.expires_at is distinct from old.expires_at
     or old.revoked_at is not null then
    raise exception 'share_link only changes once, when it is turned off' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- The live link to `p_format` of collection `p_collection_id`, or a new one with `p_token`. The
-- collection must be approved and not deleted: otherwise P0001 `NOT_APPROVED` (a draft) or
-- `NOT_FOUND` (no such collection). Returns `{ id, token, createdAt, created }`.
create function public.get_or_create_collection_share_link(p_collection_id uuid, p_format text, p_token text, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_collection public.collection%rowtype;
  link public.share_link%rowtype;
begin
  select * into found_collection from public.collection where id = p_collection_id and deleted_at is null for share;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if found_collection.approved_at is null then
    raise exception 'NOT_APPROVED' using errcode = 'P0001';
  end if;

  select * into link from public.share_link where collection_id = p_collection_id and format = p_format and revoked_at is null;
  if found then
    return jsonb_build_object('id', link.id, 'token', link.token, 'createdAt', link.created_at, 'created', false);
  end if;

  insert into public.share_link (token, collection_id, format, created_by)
  values (p_token, p_collection_id, p_format, p_actor_id)
  on conflict (collection_id, format) where revoked_at is null and collection_id is not null do nothing
  returning * into link;
  if link.id is null then
    -- Someone else created it a moment ago: hand theirs back.
    select * into link from public.share_link where collection_id = p_collection_id and format = p_format and revoked_at is null;
    return jsonb_build_object('id', link.id, 'token', link.token, 'createdAt', link.created_at, 'created', false);
  end if;
  return jsonb_build_object('id', link.id, 'token', link.token, 'createdAt', link.created_at, 'created', true);
end;
$$;

-- Turns off the live link to `p_format` of collection `p_collection_id`. Returns the turned-off
-- link's id, or null when there was none live.
create function public.turn_off_collection_share_link(p_collection_id uuid, p_format text, p_actor_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  link_id uuid;
begin
  update public.share_link
     set revoked_at = now(), revoked_by = p_actor_id
   where collection_id = p_collection_id and format = p_format and revoked_at is null
  returning id into link_id;
  return link_id;
end;
$$;

revoke all on function public.share_link_reject_change() from public, anon, authenticated, service_role;
revoke all on function public.get_or_create_collection_share_link(uuid, text, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.turn_off_collection_share_link(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_or_create_collection_share_link(uuid, text, text, uuid) to service_role;
grant execute on function public.turn_off_collection_share_link(uuid, text, uuid) to service_role;
