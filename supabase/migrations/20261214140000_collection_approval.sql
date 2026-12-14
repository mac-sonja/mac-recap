-- Raccolte approval (owner, 2026-12-14): a collection starts as its creator's draft and becomes
-- visible to the whole workspace once its creator presses **Approva** in the configurator. Owned
-- by the `collection` module. Forward-only (AD-12); runs as one transaction. No applied migration
-- is edited.
--
-- `collection.approved_at`: null while the collection is a draft (seen only by `created_by`), set
-- once by `approve_collection`. Every collection made before this change was already shared with
-- everyone, so it counts as approved from its last update. A copy (**Duplica**) is a new draft of
-- whoever made it: `duplicate_collection` inserts without `approved_at`, so nothing changes there.

alter table public.collection add column approved_at timestamptz null;

update public.collection set approved_at = updated_at where approved_at is null;

-- Approves live collection `p_collection_id` for its creator `p_actor_id`: sets `approved_at`
-- (kept when already set) and appends one `collection_approved` event at its current version,
-- which it does not bump. Returns the approval time. Raises P0001 `INVALID_INPUT` or
-- `COLLECTION_NOT_FOUND` (unknown, deleted, or another person's draft); nothing is written then.
create function public.approve_collection(p_collection_id uuid, p_actor_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_version integer;
  current_creator uuid;
  current_approved timestamptz;
begin
  if p_collection_id is null or p_actor_id is null then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  select version, created_by, approved_at into current_version, current_creator, current_approved
    from public.collection where id = p_collection_id and deleted_at is null for update;
  if not found or (current_approved is null and current_creator <> p_actor_id) then
    raise exception 'COLLECTION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if current_approved is not null then
    return current_approved;
  end if;
  update public.collection set approved_at = now() where id = p_collection_id returning approved_at into current_approved;
  insert into public.collection_event (collection_id, actor_id, type, version, data)
  values (p_collection_id, p_actor_id, 'collection_approved', current_version, '{}'::jsonb);
  return current_approved;
end;
$$;

revoke all on function public.approve_collection(uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_collection(uuid, uuid) to service_role;
