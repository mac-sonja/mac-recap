-- Descrizione has no length limit (owner, 2026-12-10): it is only context for the AI that
-- writes the case texts. `client_description_check` keeps refusing a blank (non-null)
-- description; `create_client` / `update_client` already store a blank one as null.

alter table public.client drop constraint client_description_check;
alter table public.client
  add constraint client_description_check check (description is null or char_length(btrim(description)) >= 1);
