-- Delete a Da approvare case history too (owner, 2026-11-30: AR3 amended again, delete in
-- `draft`, `in_review` or `approved`, always soft; the button is in the configurator).
-- Forward-only (AD-12): `delete_case_study` keeps its signature from
-- 20261028220000_case_study_delete_approved.sql and only accepts one more status. No table
-- changes, so the generated database types don't change.
--
-- Compatible with the running image (README, Migrations): the previous image never sends
-- `in_review`, so every call it makes keeps its exact meaning.
--
-- The caller still states the status it is deleting, and the case must still be in it: so
-- **Elimina** in the configurator never deletes a case that was approved meanwhile. In
-- elaborazione (`generating`) cases stay undeletable.

-- Soft-deletes one non-deleted case in `p_status` (`draft`, `in_review` or `approved`) and
-- writes its `case_deleted` case event, with the actor and reason `{p_status}_deleted`, in
-- one transaction; returns the case as deleted. The row is read `for update`, so a
-- concurrent status change either waits for the delete or makes it refuse. Raises P0001
-- `NOT_FOUND` (unknown or already deleted case) or `CASE_NOT_DELETABLE` (`p_status` is not
-- deletable, or the case is not in `p_status`); nothing is written then. Service role only.
create or replace function public.delete_case_study(p_case_id uuid, p_actor_id uuid, p_status text default 'draft')
returns public.case_study
language plpgsql
security invoker
set search_path = ''
as $$
declare
  existing public.case_study;
  deleted public.case_study;
begin
  select * into existing from public.case_study where id = p_case_id and deleted_at is null for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_status is null or p_status not in ('draft', 'in_review', 'approved') or existing.status <> p_status then
    raise exception 'CASE_NOT_DELETABLE' using errcode = 'P0001';
  end if;

  update public.case_study set deleted_at = now() where id = p_case_id
  returning * into deleted;

  insert into public.case_event (case_id, actor_id, type, data)
  values (
    deleted.id,
    p_actor_id,
    'case_deleted',
    jsonb_build_object(
      'reason', p_status || '_deleted',
      'clientId', deleted.client_id,
      'code', deleted.code,
      'status', deleted.status
    )
  );

  return deleted;
end;
$$;

revoke all on function public.delete_case_study(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.delete_case_study(uuid, uuid, text) to service_role;
