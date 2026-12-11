-- Owner, 2026-12-11: the intro's large title is the case's title (Titolo della case history),
-- bound as `{ "record": "case", "field": "name" }` since PR #220. Drafts generated before
-- stored an AI title as own text, so the owner asked to move every WORKING draft of a case
-- onto the binding. Approved and superseded revisions stay as they were approved.
--
-- In every block named "Progetto" (Presentazione intro, Carosello cover, Video intro and
-- Video Risultati e testimonial), a text of style "xl" holding its own words becomes the
-- binding: its words, sources and aspect go, its id, style, size, colour and alignment stay,
-- and it is marked "generated" (a hand-edited title is replaced too, as the owner chose).
-- Each changed draft's version moves on, so an editor open on the old one reloads it.
-- Forward-only (AD-12); the helper functions are dropped at the end.

create function public.tmp_case_title_element(el jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if el->>'type' = 'text' and el->>'style' = 'xl' and el ? 'text' then
    return (el - 'text' - 'sourceRefs' - 'aspect')
      || '{"binding": {"record": "case", "field": "name"}, "provenance": "generated"}'::jsonb;
  end if;
  if jsonb_typeof(el->'items') = 'array' then
    return jsonb_set(el, '{items}', coalesce(
      (select jsonb_agg(public.tmp_case_title_element(item) order by ord) from jsonb_array_elements(el->'items') with ordinality as t(item, ord)),
      '[]'::jsonb));
  end if;
  return el;
end;
$$;

create function public.tmp_case_title_doc(doc jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  format_id text;
  pages jsonb;
begin
  if jsonb_typeof(doc->'formats') <> 'object' then
    return doc;
  end if;
  for format_id in select jsonb_object_keys(doc->'formats') loop
    if jsonb_typeof(doc->'formats'->format_id->'pages') <> 'array' then
      continue;
    end if;
    select coalesce(jsonb_agg(
             case when jsonb_typeof(page->'blocks') = 'array' then
               jsonb_set(page, '{blocks}', coalesce((
                 select jsonb_agg(
                          case when block->>'name' = 'Progetto' and jsonb_typeof(block->'elements') = 'array' then
                            jsonb_set(block, '{elements}', coalesce(
                              (select jsonb_agg(public.tmp_case_title_element(el) order by e_ord)
                                 from jsonb_array_elements(block->'elements') with ordinality as e(el, e_ord)),
                              '[]'::jsonb))
                          else block end
                          order by b_ord)
                   from jsonb_array_elements(page->'blocks') with ordinality as b(block, b_ord)), '[]'::jsonb))
             else page end
             order by p_ord), '[]'::jsonb)
      into pages
      from jsonb_array_elements(doc->'formats'->format_id->'pages') with ordinality as p(page, p_ord);
    doc := jsonb_set(doc, array['formats', format_id, 'pages'], pages);
  end loop;
  return doc;
end;
$$;

update public.revision
   set doc = public.tmp_case_title_doc(doc),
       version = version + 1
 where status = 'working'
   and case_id is not null
   and doc->>'template' like 'mac-case@%'
   and public.tmp_case_title_doc(doc) is distinct from doc;

drop function public.tmp_case_title_doc(jsonb);
drop function public.tmp_case_title_element(jsonb);
