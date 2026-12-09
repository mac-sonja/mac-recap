-- Descrizione is optional again (owner, 2026-12-09): it is only context for the AI that writes
-- the case texts. As `20261022140000_case_study_client_sector.sql`, without the blank-description
-- refusal: a blank description is stored as null (`client_info_text`); over 400 characters still
-- fails `client_description_check`, which already allows null. Same signatures and grants.

create or replace function public.create_client(p_name text, p_industry text, p_description text, p_actor_id uuid)
returns public.client
language plpgsql
security invoker
set search_path = ''
as $$
declare
  letters text;
  candidate text;
  candidates text[];
  suffix integer;
  created public.client;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.client'));

  if exists (
    select 1 from public.client where name_key = public.client_name_key(p_name) and deleted_at is null
  ) then
    raise exception 'CLIENT_NAME_TAKEN' using errcode = 'P0001';
  end if;
  if p_industry is null or not exists (select 1 from public.client_sector where key = p_industry) then
    raise exception 'CLIENT_FIELD_INVALID' using errcode = 'P0001', detail = 'industry';
  end if;

  letters := public.client_code_letters(p_name);
  candidates := array[left(letters, 3)];
  if length(letters) >= 4 then
    candidates := candidates || left(letters, 4);
  end if;
  for suffix in 0..25 loop
    candidates := candidates || (left(letters, 3) || chr(ascii('A') + suffix));
  end loop;

  foreach candidate in array candidates loop
    -- Every row, deleted ones included: codes are never reused.
    if not exists (select 1 from public.client where code = candidate) then
      -- `name_key` is set by the `client_set_name_key` trigger.
      insert into public.client (name, code, industry, description, created_by)
      values (
        btrim(regexp_replace(p_name, '\s+', ' ', 'g')),
        candidate,
        p_industry,
        public.client_info_text(p_description),
        p_actor_id
      )
      returning * into created;
      return created;
    end if;
  end loop;

  raise exception 'CLIENT_CODE_EXHAUSTED' using errcode = 'P0001';
end;
$$;

create or replace function public.update_client(
  p_client_id uuid,
  p_name text,
  p_industry text,
  p_description text,
  p_logo_id uuid,
  p_actor_id uuid
)
returns public.client
language plpgsql
security invoker
set search_path = ''
as $$
declare
  updated public.client;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.client'));

  if not exists (select 1 from public.client where id = p_client_id and deleted_at is null) then
    raise exception 'CLIENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.client
     where name_key = public.client_name_key(p_name) and id <> p_client_id and deleted_at is null
  ) then
    raise exception 'CLIENT_NAME_TAKEN' using errcode = 'P0001';
  end if;
  if p_industry is null or not exists (select 1 from public.client_sector where key = p_industry) then
    raise exception 'CLIENT_FIELD_INVALID' using errcode = 'P0001', detail = 'industry';
  end if;
  if p_logo_id is null then
    raise exception 'CLIENT_FIELD_INVALID' using errcode = 'P0001', detail = 'logoId';
  end if;
  if not exists (select 1 from public.client_logo where id = p_logo_id and client_id = p_client_id) then
    raise exception 'CLIENT_LOGO_INVALID' using errcode = 'P0001';
  end if;

  update public.client
     set name = btrim(regexp_replace(p_name, '\s+', ' ', 'g')),
         industry = p_industry,
         description = public.client_info_text(p_description),
         logo_id = p_logo_id
   where id = p_client_id
  returning * into updated;
  return updated;
end;
$$;
