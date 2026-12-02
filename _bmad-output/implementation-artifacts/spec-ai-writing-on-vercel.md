---
title: 'AI writing runs in the web app (Vercel) without an always-on worker'
type: 'feature'
created: '2026-12-02'
status: 'done'
baseline_commit: '16925a2ce9cb07e7a22a81ba9d351b35b9787e02'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-raccolta-summary-post.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The hosted app runs on Vercel, which only runs short request-driven code; the always-on worker (`node dist/worker.js`) has no host. So AI writing (case drafts, client intros, raccolta summary posts) is queued and never done: pages wait on "Stiamo scrivendo…" forever.

**Approach:** The web app runs queued `generate` jobs itself, in the background of the request that queued them (Next.js `after()`), through the same job queue, lease and handler the worker uses. Pages waiting on AI writing also run any pending `generate` jobs when they refresh, which covers retries and jobs cut off mid-run. The worker keeps working alongside (claims are atomic). Owner decision 2026-12-02: AI writing first; downloads and photo previews follow as the next change, so the inline runner takes any job kind and its handlers, and this change wires only `generate`.

## Boundaries & Constraints

**Always:**
- **Same queue, same handler:** jobs are claimed with `jobs_claim` for kind `generate` only, as the `system` actor, run by `generation/worker` `generateHandler()`, with lease renewal, retry/backoff, `job_failed` events and `onPermanentFailure` exactly as the loop does. One shared code path, not a copy of the loop.
- **Budget:** one run claims and runs jobs one at a time until none is claimable or `INLINE_JOB_BUDGET_MS` (240 s) has passed; it never starts a job after the budget. Routes that trigger it allow `maxDuration = 300`.
- **Triggers:**
  - Right after a `generate` job is queued: `generateCaseStudy` (case-studies actions), the client intro request, `createCollection`, `duplicateCollection`, and the summary post request (Rigenera / Riprova / Scrivi il post).
  - On the server render of a page showing a subject in a generating state: the generating screen, case-studies table, client intro status, raccolta editor (each already refreshes every `GENERATING_REFRESH_MS`).
  - At most one inline run per server instance at a time (a module-level flag); extra triggers return at once.
- **Only with a real key:** inline runs happen only when `ANTHROPIC_API_KEY` is set. Without it nothing runs inline (no test text on the hosted app); the worker still writes test text locally as today.
- **Errors:** a trigger never fails or slows the request that fired it; inline failures are logged (ids only).
- **AD-10 amended:** web code may reach `generation/worker.ts`, its `anthropic` and `documents` adapters, and `@anthropic-ai/sdk`, through one web-side entry only. sharp, ffmpeg, Playwright, fonts and the `material`/`rendering` worker entries stay forbidden in web code; `test/web-imports.test.ts` keeps enforcing that.

**Never:**
- Running `rendition` or `export` jobs in the web app.
- Changing job tables, migrations or the job RPCs.
- Changing the worker's behaviour or what it claims.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| Queue + run | Create a raccolta, key set | Post job claimed by the web request's background; post written | handler error → job retried later via page refresh |
| No key | Key unset | No inline run; job waits for a worker | — |
| Worker too | Worker running | Each job run once (atomic claim) | — |
| Cut off | Function stopped mid-job | Lease expires; next page refresh reclaims it | last attempt → `failed`, page shows failure |
| Busy | Two triggers on one instance | Second returns at once | — |
| Budget | 3 queued jobs, 2 take 130 s each | Runs 2; third left for the next trigger | — |

</frozen-after-approval>

## Code Map

- `src/modules/jobs/application/run-loop.ts` `makeStartJobLoop` (L118): `tick`/`runOne`/`settle`/renew/`reportFailed`. Extract the per-job part so a new `runJobsOnce({ actor, handlers, budgetMs })` reuses it; the loop's behaviour and tests stay unchanged. Export from `jobs/index.ts` (L62 `startJobLoop` pattern).
- `src/worker/run.ts`: `workerHandlers` (generate = `generationWorker.generateHandler()`), `getSystemActor` from access. Reference only.
- New web-side entry, e.g. `src/server/ai-jobs.ts`: `runPendingAiJobs()` — key check, single-flight flag, system actor, `runJobsOnce` with `{ generate }`; and `kickAiJobs()` = `after(() => runPendingAiJobs())`, swallowing errors.
- Enqueue sites: `src/app/(tool)/case-studies/actions.ts` L240 `generateCaseStudy`; `src/app/(tool)/clients/actions.ts` L236 `startClientIntro`; `src/app/(tool)/collections/actions.ts` create/duplicate; `src/app/(wizard)/collections/[collectionId]/actions.ts` L150 `requestCollectionPost` caller.
- Generating pages: `src/app/(wizard)/_components/generating-screen.tsx`, `src/app/(tool)/case-studies/_components/case-studies-table.tsx`, `src/app/(tool)/clients/_components/intro-status.tsx`, raccolta `collection-view.tsx`: kick from their server page/loader when a subject is generating (`src/shared/case-status.ts` `GENERATING_REFRESH_MS`).
- `src/modules/generation/worker.ts` header comment and `test/web-imports.test.ts` + `test/helpers/web-imports.ts` (`FORBIDDEN_IN_WEB`): allow the generation path via the one entry; keep the other bans and the positive control.
- `_bmad-output/planning-artifacts/architecture/architecture-MAC Recap-2026-10-08/ARCHITECTURE-SPINE.md` AD-10 (L213): note the amendment. `README.md` Run section: Vercel runs AI jobs inline when the key is set.
- **Tests:** `runJobsOnce` (budget, none claimable, failure/retry, lease lost) next to `run-loop.test.ts`; `ai-jobs` (no key, single flight, errors swallowed); each action/page calls the kick (mocked); web-imports guard.

## Tasks & Acceptance

**Execution:**
- [x] `runJobsOnce` in jobs + tests.
- [x] Web entry `ai-jobs` + tests.
- [x] Wire triggers in actions and generating pages + tests.
- [x] AD-10 amendment: guard test, comments, spine note, README.

**Acceptance Criteria:**
- Given the worker's existing tests, when they run, then they pass unchanged.
- Given `npm run typecheck`, `lint`, `test` and `build`, when they run, then they pass.

## Implementation Notes

- Do not run `supabase db push`; no migration is expected.
- After merge the owner adds `ANTHROPIC_API_KEY` to Vercel (Production) and redeploys.

## Spec Change Log

- 2026-12-02, owner ("Yes, add photos"), after testing on Vercel showed no images in the configurator: photo previews join this change. The web app also runs `rendition` jobs of **images** (case and client files) inline, through a new claim `jobs_claim_image_renditions()` (migration `20261202150000`) that never returns a video's job, with the material module's web-safe `photo-worker.ts` (sharp only) behind `src/server/photo-jobs.ts`. Triggers: image upload confirmations (case and client), `listAssets` / `getRenderAssets` while an image preview is pending, and each configurator load (case and client, `maxDuration = 300`). This lifts two **Never** lines for images only: rendition jobs of images run in the web app, and one job RPC is added (the existing ones are unchanged). Videos and `export` stay with the worker.

## Review Triage Log

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | Job claimed near the 240 s budget runs past `maxDuration` 300 s, killed under a 10-min lease; refreshes can't reclaim it, attempt lost; README claim wrong (blind, edge, gap) | medium | Budget only gates starts; `JOB_LEASE_MS` 10 min; editor stops polling at 10 min | patch |
| 2 | Retries after backoff, or a failed first attempt, wait for the next kicking request when no waiting page is open (blind, edge) | medium | No scheduled trigger; Vercel Hobby cron runs once a day | defer |
| 3 | Raccolte list / Libreria never kick (blind, edge) | low | The creating action kicks at once; the editor kicks while generating | reject |
| 4 | `duplicateCollection` kicks with `postCopied: true`; comment says otherwise (blind) | low | Direct condition fix | patch |
| 5 | `createCollection` kicks when nothing was queued (blind) | low | One empty claim; harmless | reject |
| 6 | Double-click kick branch untested; error test mocks persist (blind, gap) | low | Test-only, direct fix | patch |
| 7 | mammoth/unpdf not asserted in web bundle; function size unchecked (blind) | maybe-false | Local build passes; the PR's Vercel deployment settles it | reject |
| 8 | `maxDuration` exports untested (blind) | low | Every current caller's route exports it | reject |
| 9 | README lacks Vercel key / Fluid compute note (blind) | low | One-line doc fix | patch |
| 10 | Preview deployments sharing a database could claim jobs (blind) | low | Vercel Preview has no Supabase vars or key today | reject |
| 11 | Logs carry no error code or timing (blind) | low | Ids-only rule; adds fields only | reject |
| 12 | Single-flight is per instance only (blind) | low | Correctness comes from the atomic claim | reject |
| 13 | Handler wiring checked by source text only (blind, gap) | low | Thin pass-through, compiler-checked | reject |
| 14 | A kick during a run's last empty claim is lost (edge) | low | Waiting pages refresh every 5 s and kick again | reject |
| 15 | No signal when the key is missing on Vercel (edge) | low | Owner adds the key at deploy; spec decision | reject |

## Verification

**Commands:**
- `npm run typecheck && npm run lint && npm test` -- expected: pass.
- `npm run build` -- expected: pass.
