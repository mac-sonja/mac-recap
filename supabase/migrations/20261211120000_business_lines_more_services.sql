-- Owner, 2026-12-11: seven more Servizi (Campagna di comunicazione, Editorial Design,
-- Report, UX/UI design, App, Fotografia, Packaging Design), shown after Sviluppo. Video's
-- label becomes "Video & Motion" in the UI only; its key stays `video`.
-- Forward-only (AD-12): replaces the checks that list the values, keeping their names.
-- Every list must stay exactly BUSINESS_LINES in case-study/domain/case-study.ts.

alter table public.case_study drop constraint case_study_business_lines_check;
alter table public.case_study
  add constraint case_study_business_lines_check
  check (business_lines <@ array['branding', 'social_media', 'video', 'web_design', 'advertising', 'eventi', 'sviluppo', 'campagna_comunicazione', 'editorial_design', 'report', 'ux_ui_design', 'app', 'fotografia', 'packaging_design']::text[]);

alter table public.collection_tag drop constraint collection_tag_key_check;
alter table public.collection_tag
  add constraint collection_tag_key_check check (
    (kind = 'business_line' and key in ('branding', 'social_media', 'video', 'web_design', 'advertising', 'eventi', 'sviluppo', 'campagna_comunicazione', 'editorial_design', 'report', 'ux_ui_design', 'app', 'fotografia', 'packaging_design'))
    or (kind = 'industry' and key ~ '^[a-z0-9_]{1,48}$')
  );

create or replace function public.collection_check_tags(p_business_lines text[], p_industries text[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_business_lines is null or p_industries is null
     or coalesce(array_ndims(p_business_lines), 1) <> 1 or coalesce(array_ndims(p_industries), 1) <> 1
     or cardinality(p_business_lines) < 1 or cardinality(p_industries) < 1
     or cardinality(p_business_lines) > 20 or cardinality(p_industries) > 100
     or array_position(p_business_lines, null) is not null or array_position(p_industries, null) is not null
     or cardinality(p_business_lines) <> (select count(distinct k) from unnest(p_business_lines) as k)
     or cardinality(p_industries) <> (select count(distinct k) from unnest(p_industries) as k)
     or not (p_business_lines <@ array['branding', 'social_media', 'video', 'web_design', 'advertising', 'eventi', 'sviluppo', 'campagna_comunicazione', 'editorial_design', 'report', 'ux_ui_design', 'app', 'fotografia', 'packaging_design']::text[]) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'tags';
  end if;
  if (select count(*) from public.client_sector where key = any (p_industries)) <> cardinality(p_industries) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001', detail = 'tags';
  end if;
end;
$$;
