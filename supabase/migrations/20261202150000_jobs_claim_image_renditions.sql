-- Photo previews on Vercel (2026-12-02, owner decision): the web app makes the
-- renditions of images itself, as it already runs `generate` jobs. Videos need
-- ffmpeg, which only the worker has, and `rendition` is one job kind for both,
-- so the web app needs a claim that never hands it a video's job.
-- Forward-only (AD-12): `jobs_claim` is left as it is (the worker keeps using it).
--
-- `jobs_claim_image_renditions()` is `jobs_claim(array['rendition'])` limited to
-- jobs whose subject is an image: a case asset of kind `image`, or a client file
-- with an `image/*` type (Story 4.5c-2). Same two steps, same order, same lease.

create function public.jobs_claim_image_renditions()
returns setof public.job
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.job;
begin
  update public.job
     set status = 'failed',
         locked_until = null,
         finished_at = now(),
         updated_at = now(),
         error = jsonb_build_object('code', 'LEASE_EXPIRED', 'message', 'The worker stopped during the last attempt.')
   where id = (
     select job.id
       from public.job
      where job.status = 'running'
        and job.kind = 'rendition'
        and job.locked_until <= now()
        and job.attempts >= job.max_attempts
        and (
          exists (select 1 from public.asset a where a.id = job.subject_id and a.kind = 'image')
          or exists (select 1 from public.client_asset c where c.id = job.subject_id and c.mime_type like 'image/%')
        )
      order by job.locked_until, job.id
      limit 1
      for update skip locked
   )
  returning * into j;
  if found then
    return next j;
    return;
  end if;

  update public.job
     set status = 'running',
         attempts = attempts + 1,
         locked_until = now() + interval '10 minutes',
         updated_at = now()
   where id = (
     select job.id
       from public.job
      where job.kind = 'rendition'
        and (
          (job.status = 'queued' and (job.locked_until is null or job.locked_until <= now()))
          or (job.status = 'running' and job.locked_until <= now() and job.attempts < job.max_attempts)
        )
        and (
          exists (select 1 from public.asset a where a.id = job.subject_id and a.kind = 'image')
          or exists (select 1 from public.client_asset c where c.id = job.subject_id and c.mime_type like 'image/%')
        )
      order by job.created_at, job.id
      limit 1
      for update skip locked
   )
  returning * into j;
  if found then
    return next j;
  end if;
  return;
end;
$$;

revoke all on function public.jobs_claim_image_renditions() from public, anon, authenticated;
grant execute on function public.jobs_claim_image_renditions() to service_role;
