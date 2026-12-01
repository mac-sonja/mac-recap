---
title: 'Raccolta Carosello download draws the summary post'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '9eff76d0661ba2c48f82d8686616b65c0be15904'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-raccolta-summary-post.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-5-11b-collection-export-applies-edits.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In the editor, a collection's Carosello is its AI summary post. Its download, though, still gives each case's own pages, so the file doesn't match what people prepared.

**Approach:** The collection's Carosello download draws the summary post (cover, theme slides, Chiusura) with the collection's edits on it: words, hidden pages and order, exactly as the editor shows it. While the post isn't ready, the Carosello download is refused with a clear message. Presentazione and Video are unchanged.

## Boundaries & Constraints

**Always:**
- **Carosello file:** the PNG slides in a ZIP, as today, drawn from the ready post's Carosello pages with the collection's `summary` edits applied by the same rule as the editor. One shared function serves both. A part never ends up with all its pages hidden.
- **Images:** the post's images are its source cases' images (the post's stored case ids). They are gathered the way case images are today: still renditions.
- **Post not ready** (owner decision 2026-12-01): the post is generating, failed or missing.
  - **Carosello alone:** refused with code `POST_NOT_READY`, and the dialog says "Il post della raccolta non è ancora pronto."
  - **Carosello with other formats** (e.g. Presentazione + Carosello): the download goes ahead with the other formats only. The request's result says Carosello was left out, and the dialog notes "Carosello non incluso: il post della raccolta non è ancora pronto."
  - The file and hash are then those of the remaining formats only, so a single remaining format is that format's own file.
- **Freshness:** the Carosello hash covers the post's identity (its written time, or another stable id, plus its document) and its `summary` edits. A regenerated or edited post gives a new file, and a download in progress whose post changed ends as stale, with the existing message.
- **Presentazione:** byte-for-byte unchanged. Same composition, same `collectionHashInput` v2 and same `EXPORT_RENDER_VERSION`, so no existing Presentazione file is redrawn.
- No database migration.

**Never:**
- Video export.
- Changing case, client or Presentazione export behaviour.
- Changing the `export` table or its schemas.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| Carosello | Post ready, one theme head edited, theme-2 hidden | ZIP: cover, theme-1 (edited words), theme-3 if any, Chiusura | — |
| Not ready | Post generating / failed / none | Refused: "Il post della raccolta non è ancora pronto." | — |
| Bundle | Presentazione + Carosello, post not ready | Presentazione-only file; note that Carosello was left out | — |
| Presentazione | Any post state | Same file and hash as before this change | — |
| Fresh | Post regenerated after a download | New hash; new file on next download | in-progress job → stale message |
| Images | Post with 3 case images | Cover and slides show them | missing rendition → placeholder as for cases |

</frozen-after-approval>

## Code Map

- `src/modules/rendering/application/export-source.ts`:
  - `CollectionSourceDeps` (L384): add `getCollectionPost`.
  - `readCollectionSources` (L497–581): for `carosello_1_1`, build a summary drawing from the ready post, or fail with `POST_NOT_READY` (with `skipMissingFormats`, skip it instead).
  - `DrawPart`/`ExportDrawing` (L146–170): add a summary drawing kind carrying the post's doc pages, source case ids and `pageCount`.
- `src/modules/rendering/collection-edits.ts`: add the shared summary rule (order, words, hidden, never all hidden). Move it here from `src/app/(wizard)/collections/[collectionId]/_components/collection-file.ts` `summarySegments` (L322–344), which then calls it.
- `src/modules/rendering/domain/export.ts`: the Carosello summary hash input under a new tag (e.g. `export.collection.post.v1`). Keep `collectionHashInput` v2 for Presentazione. Bundle hashes come from the drawings as today.
- `src/modules/rendering/application/export-handler.ts`:
  - `mediaAssets` (L157–203): for a summary drawing, take the post's case ids.
  - `draw` (L242–288): render the summary drawing with `renderFormat(doc.template, format, { pages, assets, values: no bound values })`, not `composeParts`, which throws on a `collection_post` doc (`compose.tsx:110`).
  - Add `POST_NOT_READY` to `PERMANENT` (L82).
- `src/modules/rendering/application/request-export.ts`:
  - `makeRequestCollection` (L452): when Carosello is asked for and the post isn't ready, drop it from the formats. If it was the only one, refuse with `POST_NOT_READY`; otherwise continue and return `leftOut: ["carosello_1_1"]` (an optional field on the result).
  - `makeCollectionStatus` (L497) keeps skipping missing formats.
- `src/modules/rendering/adapters/collection/read-collection.ts`: add `readCollectionPost` (through the collection index `getCollectionPost`). Wire it in `rendering/server.ts` (L48–58) and the worker's `worker.ts` (L23–46).
- `src/app/(wizard)/collections/[collectionId]/actions.ts` (L154–164 JSDoc): the new code.
- `src/app/(wizard)/collections/[collectionId]/_components/collection-download.ts` `collectionRefusalFor` (L6–12): map `POST_NOT_READY`. Show the left-out note in the dialog (`src/app/_components/download-button.tsx`, through an optional note on the request result).
- `src/shared/i18n/it.ts` `download`: the new message.
- **Tests:**
  - `request-collection.test.ts`, `export-handler.test.ts` (collections section, fixtures in `export.fixtures.ts`), `content-hash.test.ts`, `collection-edits.test.ts`, `read-collection.test.ts`, `collection-download.test.ts`, `collection-file.test.ts`.
  - `test/collection-export-edits.test.ts`: the editor and the export show the same summary pages.
  - A test that the Presentazione hash is unchanged.

## Tasks & Acceptance

**Execution:**
- [x] Shared summary rule in `collection-edits.ts`; `collection-file.ts` uses it + tests.
- [x] Post read adapter + wiring.
- [x] `export-source.ts` summary drawing + hash + `POST_NOT_READY` + tests.
- [x] `export-handler.ts` media and draw for the summary drawing + tests.
- [x] `request-export.ts` refusal / left-out + tests; UI refusal and note copy + tests.

**Acceptance Criteria:**
- Given an existing Presentazione export, when its hash is computed after this change, then it equals the one before.
- Given `npm run typecheck`, `lint`, `test` and `build`, when they run, then they pass.

## Implementation Notes

- No migration. Do not run `supabase db push`.
- **Shared rule.** `applySummaryEdits(pages, partKey, formatId, edits, { wordPage? })` in `rendering/collection-edits.ts` (exported from the index): ordered and worded pages, effective hidden keys (none when all would be), shown pages, and the effective edits for the hash. `collection-file.ts` `summarySegments` calls it with its cached `withWords`.
- **Drawing.** `ExportDrawing.summary = { template, pages (shown), caseIds }` with `parts: []`; `pageCount` is the shown pages. The handler lists media of `caseIds` only (a `NOT_FOUND` listing is skipped: placeholders), reads no logo and no client file, and draws with `exportPagesHtml` (`renderFormat`, no bound values, still).
- **Hash.** `collectionPostHashInput`: `export.collection.post.v1`, render version, format, `[collection id, name]`, `[writtenAt, JSON of the doc, sorted case ids]`, the effective summary edit row (or null). Presentazione's hash is pinned in `request-collection.test.ts` to its value at baseline 9eff76d.
- **Not ready.** `readCollectionSources` reads the post only when Carosello is asked for. Not ready: `POST_NOT_READY`, or left out with `skipMissingFormats` / `leaveOutUnreadyPost` (`leftOut`). `requestCollection` always leaves out and refuses `POST_NOT_READY` when nothing is left; the ticket carries `leftOut`. The dialog stays open with the note (role `status`) while the file is made.

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | A failed post read fails Presentazione status polls and mixed requests (edge, gap, blind) | medium | `if (!found.ok) return found;` ignores `skipMissingFormats`/`leaveOutUnreadyPost`; status reads all formats | patch |
| 2 | Ready post without Carosello pages refuses a mixed request (edge) | low | Pages loop only honours `skipMissingFormats`; one-condition fix | patch |
| 3 | `failed` ticket drops the left-out note (edge) | low | A failed job shows the failure toast; the note adds nothing | reject |
| 4 | Ready post with null `writtenAt` shares a hash (edge) | false | `collection_post_ready_check` requires `written_at` when ready | reject |
| 5 | Deleted source case fails the job; duplicate case ids (edge) | false | `material.listAssets` returns `NOT_FOUND` for a deleted case (handled as placeholder); `case_ids` come from a unique list | reject |
| 6 | A stale post is exported (blind) | false | Owner: the download is what the editor shows; the editor shows the stale post, flagged | reject |
| 7 | "Non è ancora pronto" for failed/missing posts (blind) | low | Copy fixed in the frozen spec | reject |
| 8 | No pre-click warning; Carosello stays ticked (blind) | low | Not asked; the note explains after the click | reject |
| 9 | `EXPORT_TOO_LARGE` / `NOT_APPROVED` still apply to Carosello (blind) | low | Collections hold ≤200 cases; an approved case is needed for the post anyway | reject |
| 10 | Export record lists every case as a part (blind) | low | Record names the collection's content; no reader credits cases from it | reject |
| 11 | Note hard-wired to Carosello (blind) | low | Only Carosello draws a post; Video isn't exportable | reject |
| 12 | `POST_NOT_READY` mid-job gives the generic toast (blind) | low | Needs a regeneration during a job; Riprova then refuses clearly | reject |
| 13 | Old Carosello case edits orphaned (blind) | low | Harmless rows; they'd apply again only if per-case Carosello came back | reject |
| 14 | Hash over the stored document JSON (blind) | low | Stable as stored; a read-shape change costs one redraw | reject |
| 15 | `groups[0].cases[0]`, `post!` assumptions (blind) | false | `readCollectionParts` refuses a collection with no available case (`NOT_APPROVED`); `post` is set whenever a summary format is drawn | reject |
| 16 | Pinned Presentazione hash, duplicated helpers, hard-coded copy in tests (blind) | low | The pin is the acceptance check; the rest is test style | reject |
| 17 | Spec not in the diff (blind) | false | Reviewer input excluded `_bmad-output` by design | reject |

## Verification

**Commands:**
- `npm run typecheck && npm run lint && npm test` -- expected: pass.
- `npm run build` -- expected: pass.
