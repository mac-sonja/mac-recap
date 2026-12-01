---
title: 'Raccolta summary post: one AI-written Video and Carosello for the whole collection'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'd04dd88d0e4efd65a34ca7ba07407a7ded9ffc9f'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-5-10a-collections.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-5-11a-collection-edits.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-3-9-ai-client-intro-draft.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A collection's Video and Carosello show each case's own post one after another, so they read as a list of cases rather than one story about MAC's work in the collection's services and sectors.

**Approach:** Each collection gets one AI-written **summary post**, stored with the collection. It is written from the collection's cases and focused on its tags (business lines as deliverable types, industries as sectors). In the editor, Video and Carosello show that post instead of the per-case pages. Presentazione is unchanged.

## Boundaries & Constraints

**Owner decisions (2026-12-01):**
- **Carosello:** cover + themes + closing.
  - **Cover:** the collection's title and subtitle, over a photo from one of its cases.
  - **Themes:** 2–3 slides, each a theme drawn from the tags (a service or a sector), with a head and body saying what MAC did and for whom, naming clients as examples.
  - **Closing:** the usual Chiusura.
- **Video:** intro only. One page with the title, the subtitle, and the animation of images from the cases.
- **Generation:** automatic when a collection is created, plus **Rigenera post**. The editor flags the post when the collection's cases or tags changed since it was written.
- **Editing:** its free texts are edited like other collection texts (double-click, Salva). Rigenera post asks to confirm, then replaces those edits.
- **Split:** the Carosello download of the post is a separate, later run. Until then, the download keeps today's per-case pages.

**Always:**
- **Inputs to the AI:**
  - The collection's name and tag labels.
  - For each available case: client name, client sector, business lines, and the free texts of its approved revision (title, subtitle, challenge, idea and output heads/bodies, taken from any format).
  - Text only: no images or files are sent.
- **Prompt:** a new versioned prompt `collection-post.v1` following the case copywriting guide (`GUIDE`), in Italian. The agency is named "MAC" only. Length budgets per text key come from the template.
- **Run:** a background `generate` job with a new subject `collection_post`, enqueued by `createCollection` and by Rigenera. Without `ANTHROPIC_API_KEY`, test text is written, as for cases.
- **Images:** chosen in code, not by the AI. Each case contributes its first favourite image (else its first image), in collection order, up to 5. The cover uses the first one; the animation uses all of them.
- **Storage:** a new table holds per collection the document, the case ids and tags it was written from, status (`generating` | `ready` | `failed`), model, prompt version and timestamps. It follows the collection's RLS and service-role writer pattern. Its edits use a new collection part kind `summary` (part id = the collection id).
- **Editor, Video and Carosello:**
  - **While generating:** "Stiamo scrivendo il post della raccolta…" shows, and the page refreshes every `GENERATING_REFRESH_MS`.
  - **On failure:** "Non siamo riusciti a scrivere il post." with **Riprova**.
  - **When the post is older than the collection's cases or tags:** a note says so, with **Rigenera post**.
  - **Rigenera post** (top bar, Video/Carosello only) asks to confirm, and offers to save unsaved changes first (the existing ask-first guard). It then replaces the post and drops its text edits.
- **Pagine (Video/Carosello):** one "Post della raccolta" part listing its pages with eye buttons. No project rows; those stay in Presentazione.

**Never:**
- Changing case or client documents, or the Presentazione composition.
- Any export change (the Carosello download is the next run; Video export is out of scope).
- AI-chosen images.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| Create | New collection, 3 cases, tags Branding + Moda | Job enqueued; Video/Carosello show "Stiamo scrivendo…"; then the post | job fails → message + Riprova |
| Carosello | Post ready | Cover, 2–3 theme slides naming clients, Chiusura | — |
| Video | Post ready | One page: title, subtitle, animation of ≤5 case images | no images → animation omitted |
| Edit | Double-click a theme head, Salva | Saved as a `summary` part edit | — |
| Stale | A case added after generation | Note + Rigenera post | — |
| Regenerate | Rigenera post → confirm | New post; summary edits dropped | unsaved changes → ask-first |
| Presentazione | Any | Per-case pages as today | — |
| No API key | Dev | Test text post | — |

</frozen-after-approval>

## Code Map

- **Formats/templates:** `src/modules/rendering/domain/formats.ts:9` (`carosello_1_1`, `video_9_16`); `rendering/templates/index.ts:16` (registry); `templates/mac-case/v1/pages.ts` (Video intro L281 with `carousel_04` animation; Carosello cover/sfida/idea L217–278; closing L423).
  - Add a `mac-collection@1` template, with Video `intro` and Carosello `cover`, `theme` and `closing`, built from those blocks with free texts only.
  - Bound elements (services, logos, meta) read a single case, so don't use them.
- **Document:** `generation/domain/document.ts:22`. Add kind `collection_post`.
- **Generation:**
  - New port and Anthropic adapter, mirroring `ports/client-intro-writer.ts` and `adapters/anthropic/client-intro-writer.ts`.
  - New prompt `adapters/prompts/collection-post.v1.ts`.
  - In `application/generate-case.ts:193`, `makeGenerateHandler` dispatches on `payload.subject`: add `collection_post`.
  - Wiring in `generation/worker.ts`. Test text as in `test-draft.ts`.
- **Collection module:**
  - `src/modules/collection/**`: new use cases (`requestPost`, `getPost`, `savePost` for the worker, staleness) and repository functions.
  - `createCollection` enqueues the job through `jobs`' index.
  - `domain/edits.ts:15`: part kind `summary`.
- **Migration:** a new `2026120112xxxx_collection_post.sql`.
  - The post table, its writer functions and `collection_event` entries.
  - Widen `part_kind` and `collection_check_part` (pattern: `20261113120000_collection_brand_part.sql`).
  - Then `npm run db:types`.
- **Page:**
  - `src/app/(wizard)/collections/[collectionId]/collection-data.ts`, `page.tsx`, `actions.ts` (`regeneratePost`).
  - `_components/collection-file.ts` `collectionSegments` (L204): for Video/Carosello, return a single `summary` segment (pattern: `BRAND_PART`, `rendering/compose.tsx` `withBrand` L163).
  - `collection-view.tsx` (top bar, generating/failed/stale states, Salva and ask-first already present).
  - `collection-pagine.tsx`.
- **Copy:** `src/shared/i18n/it.ts` `collection`.
- **Tests:**
  - Prompt and adapter (mocked SDK), the job handler, module unit and db tests, composition and view states.
  - `test/permissions.test.ts` for the new action.

## Tasks & Acceptance

**Execution:**
- [x] Migration + `db:types`.
- [x] Template `mac-collection@1` + document kind.
- [x] Generation: port, adapter, prompt, handler subject, test text.
- [x] Collection module: post use cases, enqueue on create, `summary` part kind.
- [x] Page: segments, states, Rigenera, Pagine part.
- [x] `it.ts`, permissions tests.

**Acceptance Criteria:**
- Given `npm run typecheck`, `lint`, `test`, `test:db`, `build`, when they run, then they pass.
- Given a collection, when its Presentazione is viewed or any format is exported, then it is identical to before.

## Implementation Notes

- Do not run `supabase db push` against any hosted project; the migration reaches dev only after CI and the owner's OK.
- **Version.** Asking for a post (creation, Rigenera, Riprova) is a compare-and-set on `collection.version` but doesn't bump it, so `createCollection` still returns version 1 and the page isn't remounted; the page drops the post's text edits locally. Writing a post (worker) doesn't bump it either; the page re-reads the post from props while polling.
- **Missing post.** A collection made before this change has no post: Video/Carosello show "Questa raccolta non ha ancora un post." with **Scrivi il post** (the same request as Riprova).
- **Text sent.** Each case's free texts (no labels, no fixed Chiusura), at most 12 per case, each cut to 600 characters; labelled by block and style ("Sfida · Titolo").
- **db.types.ts** was written by hand (no local Docker); CI's drift check may want its generated copy.

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | Post stuck in `generating` polls forever with no way out (blind, edge, gap) | medium | Rigenera hidden while generating; `failPost` failure or a lost job leaves it there | patch |
| 2 | Old hidden pages / page orders apply to a regenerated post (blind, edge) | low | Page keys reused (`intro`, `theme-1..3`, `closing`); only text edits dropped; one SQL delete each | patch |
| 3 | Saved post's source/writtenAt never read back through the repository (gap) | medium | Only raw-SQL row checks after save | patch |
| 4 | No view test edits a summary post text (gap) | medium | `postPart` passed to `originalText` at two call sites, only the helper is tested | patch |
| 5 | Redundant return in `createCollection` (blind, gap) | low | Both arms return `created` | patch |
| 6 | Failed post request doesn't fail creation: untested (gap) | low | Needs a DB failure seam in the index wiring | defer |
| 7 | Export still uses per-case pages (blind) | false | Owner split the download into the next run; spec says no export change | reject |
| 8 | Stale check misses a case newly approved or re-approved (blind, edge) | low | Needs revision ids in the post's source; rare | reject |
| 9 | Same failure copy for `NO_AVAILABLE_CASE`; Riprova loops (blind) | low | Needs every case unavailable; adds a message branch | reject |
| 10 | Every creation makes an AI call (blind) | false | Owner chose automatic generation on create | reject |
| 11 | Theme limits defined in two modules (blind) | low | Same value today; no caller diverges | reject |
| 12 | Old post hidden while regenerating (blind) | false | Spec: "Stiamo scrivendo…" while generating | reject |
| 13 | Images may come from case files outside the revision; removed case's image renders empty (blind, edge) | low | Case material belongs to an approved case; removal raises the stale banner | reject |
| 14 | Post row shows a Lock icon (blind) | low | Cosmetic; the pages under it are editable | reject |
| 15 | Failed state shows Rigenera and Riprova (blind) | low | Both request a new post | reject |
| 16 | Test text writes a post with zero available cases (edge) | low | Dev-only path without an API key | reject |
| 17 | Test text could write 1 theme (edge) | false | Tags require ≥1 business line and ≥1 industry, so ≥2 labels | reject |
| 18 | A case deleted mid-read fails the source read (edge) | low | Race between two reads; the job retries | reject |
| 19 | Edits/export fail when the post read fails (edge) | low | Same database as every other read on that path | reject |
| 20 | Two tabs request concurrently → two AI jobs (edge) | low | Older one ends as `STALE_POST`; rare | reject |
| 21 | Extra test ideas (soft-deleted request, theme label vs tag) (blind) | low | Thin variants of covered paths | reject |

## Verification

**Commands:**
- `npm run typecheck && npm run lint && npm test` -- expected: pass.
- `npm run test:db` -- expected: pass (or CI's `db` check if no local Supabase).
- `npm run build` -- expected: pass.
