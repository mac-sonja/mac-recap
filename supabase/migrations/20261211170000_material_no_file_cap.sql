-- A case study's Media have no file limit any more (owner decision, 2026-12-11): the
-- 20-file cap in `create_asset` and `restore_asset` (20261013120000_material_asset.sql)
-- goes. Same signatures, grants and per-case lock; only the count check is dropped.
-- Forward-only (AD-12).

create or replace function public.create_asset(
  p_id uuid,
  p_case_id uuid,
  p_kind text,
  p_original_file_name text,
  p_content_type text,
  p_size_bytes bigint,
  p_s3_key text,
  p_actor_id uuid
)
returns public.asset
language plpgsql
security invoker
set search_path = ''
as $$
declare
  created public.asset;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('asset:' || p_case_id::text, 0));

  perform 1 from public.asset where id = p_id;
  if found then
    raise exception 'ASSET_ALREADY_CONFIRMED' using errcode = 'P0001';
  end if;

  perform 1 from public.case_study where id = p_case_id and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  insert into public.asset (id, case_id, kind, original_file_name, content_type, size_bytes, s3_key, created_by)
  values (p_id, p_case_id, p_kind, p_original_file_name, p_content_type, p_size_bytes, p_s3_key, p_actor_id)
  returning * into created;

  return created;
end;
$$;

comment on function public.create_asset(uuid, uuid, text, text, text, bigint, text, uuid) is
  'Inserts one confirmed asset under a per-case lock. Raises P0001 ASSET_ALREADY_CONFIRMED or NOT_FOUND. No file cap (2026-12-11). Service role only.';

create or replace function public.restore_asset(
  p_case_id uuid,
  p_asset_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  removed_at timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('asset:' || p_case_id::text, 0));

  perform 1 from public.case_study where id = p_case_id and deleted_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  select deleted_at into removed_at from public.asset where id = p_asset_id and case_id = p_case_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if removed_at is null then
    return false;
  end if;

  update public.asset set deleted_at = null where id = p_asset_id and case_id = p_case_id;
  return true;
end;
$$;

revoke all on function public.create_asset(uuid, uuid, text, text, text, bigint, text, uuid) from public, anon, authenticated;
grant execute on function public.create_asset(uuid, uuid, text, text, text, bigint, text, uuid) to service_role;
revoke all on function public.restore_asset(uuid, uuid) from public, anon, authenticated;
grant execute on function public.restore_asset(uuid, uuid) to service_role;
