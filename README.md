# MAC Recap

Next.js 16 app (App Router, standalone output) plus a worker, built as a modular
monolith. Planning documents live in `_bmad-output/`; the architecture spine is in
`_bmad-output/planning-artifacts/architecture/`.

## Requirements

- Node.js 24 (`nvm use` reads `.nvmrc`); npm installs with exact versions (`.npmrc`).
- Docker, for the local Supabase stack. The Supabase CLI is a pinned dev
  dependency, so no global install is needed.

## Local setup

```sh
npm ci
npm run db:start      # starts the local Supabase stack in Docker (supabase start)
npx supabase status   # prints the local API URL and keys
cp .env.example .env.local
# fill in .env.local from `supabase status`
npm run db:types      # writes src/shared/db.types.ts from the local database
npm run dev
```

### Environment variables

Validated by `src/shared/env.ts`, the only file that reads `process.env`. The
server and the worker refuse to start if any required variable is missing or
invalid. None carries the `NEXT_PUBLIC_` prefix: the browser never talks to
Supabase directly.

| Variable | Local value / purpose |
| --- | --- |
| `SUPABASE_URL` | API URL from `npx supabase status`, `http://127.0.0.1:54321` |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key from `npx supabase status` |
| `SUPABASE_SECRET_KEY` | Secret key from `npx supabase status` (server only) |
| `BASIC_AUTH_USER` | Optional basic-auth gate user, staging only (web only; see below) |
| `BASIC_AUTH_PASSWORD` | Optional basic-auth gate password, staging only (web only; see below) |
| `ANTHROPIC_API_KEY` | Optional: the AI writes a generated case's texts (Story 3.6). Unset: the worker writes the marked test text. A client's intro and outro are always test text (Story 3.11). Set on the web app too (Vercel), it runs AI writing inline (see Run) |

#### File storage

Project files live in the Supabase Storage bucket `material`, created by a migration
(`npx supabase db push`). It is private: only the service role (server) reads and writes it.
The per-file limit is 50 MB, the hosted plan's upload cap. To go to 100 MB, raise the
project's upload limit (Pro), then update `MAX_FILE_BYTES` and add a bucket migration.

#### Sign-in and the basic-auth gate

Sign-in is the way in (Story 6.2). `src/proxy.ts` sends every page request without
a Supabase Auth session to `/sign-in`, except the sign-in screens (`/sign-in`,
`/sign-up`, `/forgot-password`, `/set-password`, `/auth/*`), `/s/{token}` (shared
links, open to anyone with the link) and static files. Each page and action still
resolves the actor itself, so a stale cookie also ends on the sign-in screen.

The HTTP basic-auth gate is now opt-in, in every `NODE_ENV`:

- **Both `BASIC_AUTH_USER` and `BASIC_AUTH_PASSWORD` set**: every request, `/s/*`
  included, needs them first (constant-time compare). Staging, as a non-production
  environment, keeps it on.
- **Both unset or empty**: no gate. Prod and local development run this way.
- **Only one set**: a misconfiguration; the web process exits with code 1 before
  serving, naming the missing one (in the Docker image, before the port opens).
- **Worker**: never needs them.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Next.js dev server |
| `npm run build` | Production build: `next build` (`.next/standalone`), then `build:dist` |
| `npm run build:dist` | esbuild bundles `dist/worker.js` and `dist/preflight.js` (Node 24, CJS, deps inlined except the native `sharp`, resolved from `node_modules`) |
| `npm run dev:renditions-backfill` | Dev only: enqueues `rendition` jobs for every live case image/video missing a current rendition (refuses the production project; runs on mac-recap-dev or local, reads `.env.local`) |
| `npm run dev:test-draft -- <caseId>` | Dev only, no AI: builds a test draft of a Bozza case with material (each format's default pages, texts marked "[bozza di prova]"), writes it as a new working revision and moves the case to Da approvare (refuses the production project; runs on mac-recap-dev or local, reads `.env.local`) |
| `npm run lint` | ESLint, including the module-boundary rules |
| `npm run typecheck` | Generates Next route types, then `tsc --noEmit` |
| `npm test` | Vitest unit tests and lint-boundary fixtures (no Docker; skips `test/db/**`) |
| `npm run test:db` | DB tests in `test/db/**` against the running local stack (see Database tests) |
| `npm run db:start` | `supabase start` (needs Docker) |
| `npm run db:types` | `supabase gen types` from the local DB into `src/shared/db.types.ts` |

### Test draft (dev only)

Until the AI generator (Stories 3.6, 3.7) exists, `npm run dev:test-draft -- <caseId>`
gives a case a draft to open in the configurator. The case must be in Bozza and have
material. The command builds each format's default pages from the case (images oldest
first, Risultati and testimonial from the details form; client and case values stay
bindings) with test texts marked "[bozza di prova]" that cite the form answers or the
case's first file. It writes them as a new working revision as the `system` actor and
moves the case to Da approvare; if the write fails the case goes back to Bozza. It
calls no LLM and refuses anything but mac-recap-dev or a local stack. Exit code 0 on
success, 1 otherwise (the error code is logged).

CI (`.github/workflows/ci.yml`) has three jobs: `check` runs `npm ci`, lint, typecheck,
tests and the build on Node 24 (no Docker); `image` builds the Docker image and runs
`scripts/smoke-image.sh` against it (see Deploy); `db` starts the local Supabase stack,
applies every migration, runs `npm run test:db` and checks `db.types.ts` for drift
(see Database tests).

## Layout and boundaries

```text
src/
  app/        pages, server actions, route handlers
  worker/     worker entry, bundled to dist/worker.js (runs the jobs loop as the system actor)
  preflight.ts  env + gate check loaded before server.js, bundled to dist/preflight.js
  shared/     env.ts, result.ts, log.ts, utils.ts, db.types.ts (committed, see below)
  modules/
    case-study/ material/ generation/ rendering/ sharing/ access/ jobs/
      domain/ application/ index.ts   (+ ports/ adapters/ only at vendor seams)
supabase/     config.toml, migrations/ (forward-only SQL)
```

`eslint.config.mjs` enforces the boundaries:

- `src/app` and `src/worker` import a module only through `@/modules/<module>` (its `index.ts`).
- A module imports another module only through its index. Inside `src/modules`, cross-folder
  imports use the `@/modules/...` alias; only `./` relative imports are allowed.
- Vendor SDKs (Supabase, Anthropic, Playwright, sharp) are imported only in `adapters/`;
  generated DB types too.
- `domain/` imports only `@/shared/*`, files of its own `domain/` and `zod`.
- `src/modules/integration` is reserved for Epic 7; no MCP client in the MVP.
- `process.env` is read only in `src/shared/env.ts`.

## UI: tokens, dictionary, shell

- **Theme tokens** live in `src/app/globals.css` under `@theme` (Tailwind 4, CSS-first).
  Names are fixed by DESIGN.md: colours `surface`, `surface-raised`, `foreground`,
  `foreground-muted`, `border`, `primary`, `primary-foreground`, `focus-ring`, `danger`,
  `status-draft|generating|review|approved`; fonts `display`, `heading`, `body`, `label`,
  `mono`; rounding `sm`, `md`, `full`. Values are placeholders (greyscale chrome, four
  distinct status hues, system font stacks) until the MAC UI guidelines arrive; they
  change values only. Tailwind's default palette, fonts and radii are cleared, so
  components can use only these tokens (`bg-surface`, `text-foreground-muted`,
  `font-mono`, `rounded-md`). `test/tokens.test.ts` checks every name exists and that no
  `src/app/**/*.tsx` uses raw colours or font stacks.
- **Template renderers (Epic 3) never consume tool tokens**: case study output has its
  own styling, independent of the tool UI.
- **Italian dictionary:** every UI string comes from `src/shared/i18n/it.ts` (the `it`
  object, or the typed `t("dot.path")` accessor). Plain verbs, no exclamation marks.
- **Shell:** `src/app/(tool)/layout.tsx` resolves the actor and renders the left sidebar.
  Nav items come from `can(actor, action)` in `@/modules/access`, never from role names;
  items a role can't use are absent. Each page calls `requireSurface(action)`
  (`src/app/_lib/surface.ts`), which redirects to the role's landing (`landingFor`, defined
  only in `access`) when the policy denies it; `/` redirects there too. With no actor the
  no-actor message renders instead of the shell. Desktop only (≥1024 px; icons only at
  1024–1279 px).
- **Dialog:** `src/app/_components/dialog.tsx` is the only dialog (native `<dialog>`,
  `showModal()`); one level deep, a second open is refused; callers supply the actions.
  `open` is controlled and `onClose` only asks to close; a backdrop click does nothing;
  focus returns to the opener (mark an initial-focus control with `data-autofocus`).

## Database types

`src/shared/db.types.ts` is committed so CI can typecheck without Docker. It must
match the migrations in `supabase/migrations/`: after adding or changing a
migration, whoever has Docker runs `npm run db:start` and `npm run db:types`
and commits the regenerated file with the migration. (The first version was
written by hand in `supabase gen types` shape for the `profile` migration.)
Only `adapters/` may import it.

The CI `db` job enforces this: it runs `npm run db:types` and fails if the result
differs from the committed file (the diff is in the log). On that failure it uploads
the generated file as the `db-types` workflow artifact. Without Docker, download that
artifact from the failed run, commit it as `src/shared/db.types.ts`, and push; the
job passes from then on.

## Database tests

`test/db/**` checks the migrations against a real Postgres: the exact seed rows,
RLS on with no policies, the role check against `ROLES`, that reads and writes on
`profile` are refused (permission denied) for the publishable key (select, insert)
and for the `anon`/`authenticated` roles (select, insert, update, delete), and that
the real `getActor()` adapter resolves the dev owner/designer and returns
`UNAUTHENTICATED` while it is disabled. They need Docker and are not part of `npm test`.

```sh
npm run db:start   # once; applies supabase/migrations/ and the seed
npm run test:db    # reads URLs and keys from `supabase status`; nothing is hard-coded
```

`npm run test:db` (`scripts/test-db.sh`) maps `supabase status -o env` onto
`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` and
`SUPABASE_DB_URL`, then runs Vitest with `vitest.db.config.mts`. Without a running
stack it exits 1 and tells you to run `npm run db:start`. After changing a
migration, `npx supabase db reset` re-applies everything before rerunning.

## Authorization

Every server action and route handler calls `getActor()` and then
`authorize(actor, action, resource)` from `@/modules/access` before any other
module call (AD-11); `test/authorize-guard.test.ts` enforces this for
`"use server"` modules, inline server actions and `route.ts` handlers. The
role matrix lives only in `src/modules/access/domain/policy.ts`. Since Story 6.1,
`getActor()` resolves the Supabase Auth session to a `profile` by email
(case-insensitive) and reads the role from the database on every request; the
seeded dev owner/designer is disabled. Sign-in, sign-up and email-link actions
run before there is an actor and call only the access session entry points
(listed in `test/helpers/authorize-guard.ts`). The seeded `system` profile is the
worker's actor, resolved only through `getSystemActor()` (its id never leaves
`access`), and can never sign in. The worker still calls
`authorize(system, "job work")` before every job. Supabase Auth settings for each
environment: [docs/auth-setup.md](docs/auth-setup.md).

Exact versions only: `test/scaffold.test.ts` fails if any dependency in `package.json`
uses `^`, `~` or a tag.

## Background jobs

Long work (renditions, generation, exports) runs in the worker, never in a web
request (AD-10). The `jobs` module owns the `job` table, whose state changes only
through the `jobs_*` SQL functions in
`supabase/migrations/20261016120000_jobs_job.sql` (database clock, service role
only; the service role can read `job` but not write it directly):

- `enqueue({ kind, subjectId, inputHash, payload })` is idempotent: while a job
  with the same kind, subject and input hash is queued or running, that job is returned.
- The worker claims one job at a time with a 10-minute lease (`FOR UPDATE SKIP
  LOCKED`) and renews it every minute, so the lease only detects a crashed
  worker. A failed attempt is retried after 30 s, 60 s; after 3 attempts (or a
  non-retryable error) the job is `failed` and `job_failed` is written on its case.
- The UI reads outcomes only through `getJobsFor(subjectId)`.

Handlers so far: `rendition` (Story 3.2). Confirming a case image or video
enqueues it; the worker (`src/modules/material/worker.ts`, imported only by
`src/worker`) makes WebP `image.thumb` (≤ 480 px) and `image.display` (≤ 2048
px), or a `video.poster` WebP frame and a `video.display` H.264/AAC MP4 (≤ 1920
px) with sharp and ffmpeg, stores them at
`cases/{caseId}/assets/{assetId}/renditions/{specHash}.{ext}` and records each in
`rendition`. Copies are whole-image downscales only (never enlarged, cropped or
filtered); originals are only read. Other modules get a 15-minute signed URL
through `material.getRendition(assetId, specName)`. The Material step polls only
while an asset's `rendition` job is queued or running. ffprobe gets 30 s and
ffmpeg max(60 s, 6 × the duration); the display MP4 is capped at 4 Mbit/s. The video test needs ffmpeg
and ffprobe on the PATH and is skipped without them (CI installs them).

Web code never loads the worker-only packages: `test/web-imports.test.ts`
bundles `src/app/**`, `src/proxy.ts` and `src/instrumentation*.ts` with esbuild
and fails if they reach Playwright, `sharp` or `child_process`, or any
`src/modules/*/worker.ts`. One exception (AD-10 amended 2026-12-02):
`src/server/ai-jobs.ts`, the only web file that may import
`src/modules/generation/worker.ts`, reaches `@anthropic-ai/sdk` through the
generation module's Anthropic adapter, so the web app can run AI writing inline.

## Deploy

One Docker image runs both processes. It is built on
`mcr.microsoft.com/playwright:v1.63.0-noble` (Node 24, npm, the Playwright
browsers, user `pwuser`) with ffmpeg pinned to Ubuntu noble's `7:6.1.1-3ubuntu5`
and `tini` (`0.19.0-1`) as PID 1 for both processes (`ENTRYPOINT`).
The image carries no host-specific configuration; every setting comes from the
environment at run time.

### Build

```sh
docker build --platform linux/amd64 --tag mac-recap:<version> .
scripts/smoke-image.sh mac-recap:<version>   # optional locally; CI runs it on every PR
```

Build the image you deploy with `--platform linux/amd64`, so one built on an Apple
Silicon machine still runs on an amd64 host.

The runtime runs as `pwuser` with `NODE_ENV=production`, `HOSTNAME=0.0.0.0` and
`PORT=3000`, and contains only the standalone server, `.next/static` and `dist/`.
`HOSTNAME` is the address the web process binds to: a host that injects its own
`HOSTNAME` (Kubernetes sets it to the pod name) must set it back to `0.0.0.0`, or
the server listens only on that name and probes and traffic miss it.

### Run

Start both processes from the same image with the same environment (the
variables in [Environment variables](#environment-variables); the worker ignores
the basic-auth pair):

| Process | Command | Notes |
| --- | --- | --- |
| Web | default `CMD`: `node --require ./dist/preflight.js server.js` | Listens on 3000. The preflight checks the environment and the basic-auth gate first, so a missing or invalid variable exits 1 before the port opens. |
| Worker | `node dist/worker.js` | Resolves the `system` profile, then logs one JSON readiness line (`"msg":"worker ready"` with its `actorId`) and polls the `job` queue every 2 s, one job at a time (it claims only `rendition` jobs so far). On SIGTERM or SIGINT it stops claiming, gives a running job up to 10 s, releases it if unfinished, and exits 0. Exits 1 without a readiness line on an invalid environment or when the `system` profile can't be read (Supabase unreachable, missing or disabled). |

```sh
docker run --env-file staging.env -p 3000:3000 mac-recap:<version>
docker run --env-file staging.env mac-recap:<version> node dist/worker.js
```

**On Vercel** there is no always-on worker. When `ANTHROPIC_API_KEY` is set, the web
app runs queued `generate` jobs (case drafts, client intros, collection summary posts)
itself, in the background of the request that queued them (Next.js `after()`), and again
on each refresh of a page waiting on AI writing, which picks up retries. It uses the same
queue, lease, retries and handler as the worker, one job at a time, at most one run per
server instance, starting no job after 180 s. A job still running at 280 s is stopped and
released before the route's 300 s limit (`maxDuration = 300`), attempt given back, so the
next refresh runs it again. Without the key nothing runs inline and the jobs wait for a worker.
A worker can run alongside: each job is claimed once.

Photo previews run inline the same way, with or without the key: after an image is
uploaded, while the material step or the configurator waits on a preview, and on each
load of a configurator, the web app makes pending image renditions with sharp. It claims
through `jobs_claim_image_renditions()`, which never returns a video's job. Video
renditions (ffmpeg) and `export` jobs still need the worker.

What Vercel needs: `ANTHROPIC_API_KEY` in the project's Production environment, and
Fluid compute on (for `maxDuration = 300`). Without the key nothing runs inline.

### Environments

- **Prod** has its own Supabase project and its own private storage bucket in an EU
  region, runs with no basic-auth gate, and lets in only signed-in users (plus
  `/s/{token}`).
- **Staging** has its own Supabase project too and keeps the basic-auth gate (both
  variables set), so it stays private as a non-production environment.
- Migrations reach staging first, then prod (see Migrations).

### Probes

The image defines no `HEALTHCHECK` because the worker shares it. Configure the host
instead:

- **Web:** a TCP check on port 3000, or an HTTP check on `/sign-in` (200 without a
  session). Where the gate is on (staging), the HTTP check must send
  `Authorization: Basic <base64 of user:password>`, or every path answers 401.
- **Worker:** process liveness only; it opens no port.

### Stop timeout

On SIGTERM the worker gives a running job up to 10 s, then releases it so another
worker can pick it up at once. Set the host's stop timeout (the time between
SIGTERM and SIGKILL) to **at least 15 s** for the worker; Docker's default is 10 s,
so use `docker stop --time 15` (or `stop_grace_period: 15s` in Compose). With less,
SIGKILL can land before the release and the job waits for its 10-minute lease to expire.

### Caching

No shared cache or CDN may sit in front of the web process. Next serves
`/_next/static/*` as `public, immutable`, so a shared cache could replay those
responses to clients that never passed the gate (staging) or signed in.

### Migrations

Migrations are forward-only SQL files in `supabase/migrations/`; never edit or
revert one that has been applied. To recover from a bad migration, write a new
corrective migration and push it the same way. Each environment has its own
Supabase project. Apply migrations before starting the image that needs them:

- **Compatible with the running image.** A migration is applied while the previous
  image is still serving, so it must not break that image: add before you remove
  (new columns nullable or defaulted, renames and drops in a later migration once
  no running image uses the old shape).
- **Credentials.** `supabase link` and `db push` need a Supabase access token
  (`SUPABASE_ACCESS_TOKEN`, or `npx supabase login`) and the project's database
  password (`SUPABASE_DB_PASSWORD`, or the prompt).

```sh
npx supabase link --project-ref <staging-project-ref>
npx supabase db push            # staging first
# deploy the new image to staging and check it
npx supabase link --project-ref <prod-project-ref>
npx supabase db push            # prod only after staging
npx supabase link --project-ref <staging-project-ref>   # re-link staging at once
```

`supabase link` stores the project ref locally (`supabase/.temp`), and a later bare
`db push` targets whatever is linked. Re-link staging right after a prod push, or
push to prod with `npx supabase db push --db-url <prod-connection-string>` without
linking it, so a casual `db push` can never reach prod.
