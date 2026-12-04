---
title: 'Videos play in the configurator before their display copy exists'
type: 'bugfix'
created: '2026-12-03'
status: 'done'
baseline_commit: '0a58849717d7a02b1b83f4fa4c8957dab65ec2b2'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** On the live site (Vercel) there is no worker, so an uploaded video never gets its `video.display` copy or `video.poster`. `renderAssetsOf` leaves any video without `video.display` out of the render assets, so a placed video shows as an empty cell in the configurator (case and client), case detail, library and raccolte. Photos got the same fix in #185; videos were left with the worker.

**Approach:** When a video's `video.display` copy is not ready, render it from a signed link to its original upload (mp4/mov) instead. When the display copy exists it still wins. A still render (page strip, library cards) of a video with no poster shows the video's first frame instead of nothing.

## Boundaries & Constraints

**Always:** The display copy and poster are preferred whenever they exist. The original's link is signed for 15 minutes, like renditions, and only for a live (not removed) video of a live case / live client. Callers keep authorizing access before reading, as today. Image behaviour is unchanged.

**Never:** No ffmpeg on Vercel and no new job types (still deferred work). No change to `getRendition`/`getClientRendition` contracts, the export job, the worker, migrations or db types. No media delete (split off to deferred-work). No new UI copy.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| No worker | video, no `video.display` row | render asset `{ kind: "video", url: <signed original> }`, no poster | N/A |
| Worker ran | video with `video.display` (+ poster) | display copy URL and poster, as today | N/A |
| Original gone | no display copy and original lookup `NOT_FOUND` | video left out (empty cell), page still loads | logged/skipped like `RENDITION_NOT_READY` |
| Other failure | original lookup fails otherwise | throws into the error boundary, as rendition failures do | existing boundary |
| Still render, no poster | `still: true`, video without `posterUrl` | paused muted `<video>` at its first frame (`#t=0.1`, `preload="metadata"`) | N/A |

</frozen-after-approval>

## Code Map

- `src/app/(wizard)/_lib/configurator-data.ts:125-186` -- `renderAssetsOf` / `clientRenderAssetsOf`: drop videos without `video.display`. Add an optional `getVideoOriginal` reader used only when `video.display` is skippable-missing.
- `src/modules/material/application/get-rendition.ts`, `client-renditions.ts` -- pattern to copy for the new readers (validate uuid, live asset/case or live client file, `presignKeys` with `RENDITION_URL_TTL_SECONDS`).
- `src/modules/material/adapters/asset-key.ts` -- `assetKey(caseId, id, contentType)` / `clientAssetKey(clientId, id, contentType)`: the original's key. Only adapters build keys; inject them from `index.ts` as `readAssetBytes` does (`index.ts:226`, `:318`).
- `src/modules/material/index.ts:292-335` -- public `getRendition` / `getClientRendition`; add `getVideoOriginal` / `getClientVideoOriginal` beside them.
- Call sites passing `material.getRendition` / `getClientRendition` into `renderAssetsOf` / `clientRenderAssetsOf`: case configurator `page.tsx:113,122` and `actions.ts:205-220`; client configurator `page.tsx:102`, `actions.ts:231`, `file-parts.ts:40`, `case-media.ts:37`; `(tool)/case-studies/[caseId]/page.tsx:66,73`; `(tool)/library/page.tsx:69`; `collections/[collectionId]/collection-data.ts:55,90`.
- `src/modules/rendering/templates/mac-case/v1/render/media.tsx` -- `Media` and `shownAsset`: still + no poster currently renders nothing.
- Do not touch `src/modules/rendering/application/export-handler.ts` (worker export, uses posters).

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/material/application/get-video-original.ts` -- new `makeGetVideoOriginal` (case) and `makeGetClientVideoOriginal` (client) returning `Result<{ url: string }>`; `NOT_FOUND` for unknown/removed/non-video/deleted case or client -- one reader per owner, mirrors rendition readers.
- [x] `src/modules/material/index.ts` -- export `getVideoOriginal(assetId)` / `getClientVideoOriginal(assetId)` wired with `assetKey` / `clientAssetKey` -- public seam for the app.
- [x] `src/app/(wizard)/_lib/configurator-data.ts` -- `renderAssetsOf(assets, getRendition, getVideoOriginal?)` and `clientRenderAssetsOf(files, getClientRendition, getClientVideoOriginal?)`: fall back to the original when `video.display` is not ready -- the fix.
- [x] every call site in the Code Map -- pass the matching original reader -- so all surfaces show videos.
- [x] `src/modules/rendering/templates/mac-case/v1/render/media.tsx` -- still video without poster renders a paused first-frame `<video>`; `shownAsset` keeps it -- page strip and library cards are not empty.
- [x] tests: `configurator-data` fallback cases from the matrix; new reader unit tests (live video, removed, image id, deleted case/client); `Media` still-without-poster markup.

**Acceptance Criteria:**
- Given a video uploaded on the live site with no worker, when it is placed on a page in the case or client configurator, then it plays (muted, looping) in the editor and the Anteprima.
- Given the same video, when the page strip or a library card renders it still, then its first frame shows.
- Given a video whose display copy exists, when any surface renders it, then the display copy and its poster are used, as before.

## Implementation Notes

- `media.tsx` is under the "published template versions are immutable" check, so its hash in `templates/hashes.json` was updated in place (no v2 folder). Export output is unchanged: the export job always passes a poster, so the new still-without-poster branch never runs there.
- The original's link is signed without checking the object exists; `NOT_FOUND` comes from the asset/file lookup (unknown, removed, non-video, deleted case or client). A missing object shows as a video that fails to load in the browser, not an empty cell.
- Page/action test mocks of `@/modules/material` now stub `getVideoOriginal` / `getClientVideoOriginal` as `NOT_FOUND`, keeping their existing expectations.

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| 1 | Exports never finish without a worker | false (out of scope) | Intent's Never excludes the export job; already in deferred-work (exports inline on Vercel). |
| 2 | Non-NOT_FOUND original error fails the whole page | false | Frozen matrix row "Other failure" requires the throw; parity with rendition errors, which already throw for the same codes. |
| 3 | HEVC .mov may not decode; blank cell looks filled | low | Known limit recorded in Design Notes; guarding needs codec detection (added complexity). Rejected. |
| 4 | 15-min link expiry stalls long originals | low | Same TTL and streaming already applied to display copies; rare (tab open >15 min on an unbuffered loop). Rejected. |
| 5 | Still renders fetch metadata of large originals in grids | low | preload=metadata fetches a header range; one cover per library card. Rejected. |
| 6 | Still background video without poster keeps on-photo styling | low | Frame normally paints; same styling already applied in animated renders. Rejected. |
| 7 | In-place edit of published mac-case/v1 media.tsx | false | Precedent: c0d1e8c and 24dafc8 updated v1 hashes in place; spec Code Map named this file; exports unaffected (poster always passed). |
| 8 | shownAsset is now a thin wrapper | low | Removing it means editing more template files; no user harm. Rejected. |
| 9 | getVideoOriginal JSDoc omits CASE_LOOKUP_FAILED | low | Direct doc correction → patch. |
| 10 | Missing tests: fragment URL, display-missing-poster-ready, presign err, client log | low | Cheap direct tests for the first two → patch; rest rejected (covered by existing branches). |
| 11 | Log text says "rendition" when original failed | low | Cosmetic. Rejected. |
| 12 | Diff omits its own spec | false | Spec is in _bmad-output and was excluded from the review diff by design. |
| 13 | Edge: headless still capture before frame loads | false | Exports pass posters (img path); overflow report measures layout, not pixels. |
| 14 | Gap: no caller test proves call sites pass the reader | medium (pre-verified) | patch: overridable mocks + caller tests in actions/page tests. |
| 15 | Gap: index.ts key wiring of the new readers untested | medium (pre-verified) | patch: index.test.ts wiring tests. |

## Design Notes

Separate readers instead of a fallback inside `getRendition`: `RenditionLink` promises width/height and a rendition content type, which an original can't give, and the export job must keep failing as `RENDITION_NOT_READY` so it waits for the poster. Known limit: an iPhone HEVC `.mov` plays in Safari and recent Chrome on Mac but may not in every browser until the worker makes the mp4 copy.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run src/app/(wizard)/_lib src/modules/material src/modules/rendering` -- expected: all pass

**Manual checks (if no CLI):**
- Local dev without the worker: upload an mp4 in the configurator, place it, see it play.
