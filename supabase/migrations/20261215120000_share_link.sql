-- Share links (Stories 5.5–5.7, owner 2026-12-15: Presentazione only, started from the
-- configurator), owned by the `sharing` module. Forward-only (AD-12); runs as one transaction.
--
-- `share_link`: a link `/s/{token}` to one format of one case. It holds no copy of the case: every
-- open resolves the case's live approved revision at request time. Anyone with the link can view
-- (`access_mode` 'unlisted', the only mode in use). A case has at most one live link per format:
-- **Copia link** hands back the live one, or creates it. A link is turned off (`revoked_at`) and
-- never turned back on; the next **Copia link** creates a new token. A link whose case is
-- deleted, no longer approved, or whose `expires_at` has passed shows "no longer available".
--
-- The browser never queries the table: RLS is on with no policies, and it is revoked from anon
-- and authenticated. The service role may only read; every write goes through a
-- security-definer function below, executable by the service role only.

create table public.share_link (
  id uuid primary key default gen_random_uuid(),
  -- Random, at least 128 bits, URL-safe (base64url without padding): 22 to 64 characters.
  token text not null constraint share_link_token_key unique
    constraint share_link_token_check check (token ~ '^[A-Za-z0-9_-]{22,64}$'),
  case_id uuid not null constraint share_link_case_id_fkey references public.case_study (id),
  -- Owner 2026-12-15: presentations only for now. Widen with a new migration when a format joins.
  format text not null constraint share_link_format_check check (format in ('presentazione_16_9')),
  access_mode text not null default 'unlisted' constraint share_link_access_mode_check check (access_mode in ('unlisted')),
  created_by uuid not null constraint share_link_created_by_fkey references public.profile (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz null,
  revoked_at timestamptz null,
  revoked_by uuid null constraint share_link_revoked_by_fkey references public.profile (id),
  constraint share_link_revoked_check check ((revoked_at is null) = (revoked_by is null))
);

-- One live link per case and format.
create unique index share_link_live_key on public.share_link (case_id, format) where revoked_at is null;
create index share_link_case_id_idx on public.share_link (case_id);

alter table public.share_link enable row level security;
revoke all on table public.share_link from public, anon, authenticated, service_role;
grant select on table public.share_link to service_role;

-- Only `revoked_at` and `revoked_by` ever change, once.
create function public.share_link_reject_change()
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

create trigger share_link_reject_change
  before update or delete on public.share_link
  for each row execute function public.share_link_reject_change();

-- The live link to `p_format` of case `p_case_id`, or a new one with `p_token`. The case must be
-- approved, with an approved revision, and not deleted: otherwise P0001 `NOT_APPROVED` (or
-- `NOT_FOUND` for no such case). Returns `{ id, token, createdAt, created }`.
create function public.get_or_create_share_link(p_case_id uuid, p_format text, p_token text, p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_case public.case_study%rowtype;
  link public.share_link%rowtype;
begin
  select * into found_case from public.case_study where id = p_case_id and deleted_at is null for share;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if found_case.status <> 'approved' or found_case.approved_revision_id is null then
    raise exception 'NOT_APPROVED' using errcode = 'P0001';
  end if;

  select * into link from public.share_link where case_id = p_case_id and format = p_format and revoked_at is null;
  if found then
    return jsonb_build_object('id', link.id, 'token', link.token, 'createdAt', link.created_at, 'created', false);
  end if;

  insert into public.share_link (token, case_id, format, created_by)
  values (p_token, p_case_id, p_format, p_actor_id)
  on conflict (case_id, format) where revoked_at is null do nothing
  returning * into link;
  if link.id is null then
    -- Someone else created it a moment ago: hand theirs back.
    select * into link from public.share_link where case_id = p_case_id and format = p_format and revoked_at is null;
    return jsonb_build_object('id', link.id, 'token', link.token, 'createdAt', link.created_at, 'created', false);
  end if;
  return jsonb_build_object('id', link.id, 'token', link.token, 'createdAt', link.created_at, 'created', true);
end;
$$;

-- Turns off the live link to `p_format` of case `p_case_id`. Returns the turned-off link's id, or
-- null when there was none live (already off: nothing to do).
create function public.turn_off_share_link(p_case_id uuid, p_format text, p_actor_id uuid)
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
   where case_id = p_case_id and format = p_format and revoked_at is null
  returning id into link_id;
  return link_id;
end;
$$;

revoke all on function public.share_link_reject_change() from public, anon, authenticated, service_role;
revoke all on function public.get_or_create_share_link(uuid, text, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.turn_off_share_link(uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_or_create_share_link(uuid, text, text, uuid) to service_role;
grant execute on function public.turn_off_share_link(uuid, text, uuid) to service_role;
