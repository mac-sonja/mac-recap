-- Owner 2026-12-04: a case can be renamed from the configurator's top bar while it is Da
-- approvare or Approvato. The name is the case's "file name" (lists, the configurator
-- header, download file names); no page text, revision or document changes. Owned by the
-- `case-study` module (AD-11).
--
-- `rename_case_study(p_case_id, p_name, p_actor_id)` saves the trimmed name on a
-- non-deleted case in `in_review` or `approved`: an unknown or deleted case raises P0001
-- `NOT_FOUND`, any other status P0001 `STALE_STATUS`, a blank name or one longer than 120
-- characters (after trimming) P0001 `INVALID_INPUT`. It never touches `code`, `number`,
-- the revisions or the approved version (an approved case gets no working copy). A changed
-- name writes one `case_renamed` event `{ name }` with the actor in the same transaction;
-- an unchanged one returns the case as is and writes nothing. Nothing is written on any
-- error. Service role only.

create function public.rename_case_study(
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
  if existing.status not in ('in_review', 'approved') then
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
