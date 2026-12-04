---
title: 'Delete uploaded images and videos from the configurator Media tab'
type: 'feature'
created: '2026-12-04'
status: 'done'
baseline_commit: '0a58849717d7a02b1b83f4fa4c8957dab65ec2b2'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The configurator's Media tab lists the uploaded images and videos but has no way to delete one. A wrong or unwanted upload stays in the list (and counts against the file limit) unless the user leaves for the wizard's Materiale step or the Clienti panel.

**Approach:** Add a delete (bin) control to each tile the tab owns — the case's files in a case configurator, the client's files in a client configurator — using the existing soft-delete operations (`removeAsset`, `removeClientMaterial`). The tile leaves the list at once; the file's picture leaves the canvas.

## Boundaries & Constraints

**Always:** Same permissions as today's removals (`upload` for case files, `manage clients` for client files); a role without them sees no bin. Removal is immediate and has no undo, like the Materiale step; on failure the tile comes back with a message. Already-gone (`NOT_FOUND`) counts as removed. Italian copy follows `mac-recap-ui`.

**Never:** No hard delete of stored objects; no new server operation, migration or db change. The cross-owner group (the case configurator's "Del cliente", the client configurator's "Dalle sue case") gets no bin. No bulk delete.

## Decisions (owner, 2026-12-04)

1. **A file already on a page:** deleting it also takes it off every page that uses it, in every format (its cells become empty, so saving keeps working). Before that, a popup confirm (the app's `Dialog`, danger action) warns that it is on a page and will be taken off.
2. **Confirmation:** ask only when it matters: the file is on a page (decision 1), or a client image would drop below the client's minimum images. Otherwise delete at once, like the Materiale step.
3. **Client files in a case configurator:** no bin on the "Del cliente" group there; client files are deleted from the client configurator (or Clienti).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Unused file | bin on a tile not on any page | tile leaves the list, announced "{name} rimosso." | N/A |
| Server fails | action errors (not NOT_FOUND) | tile stays/returns, message "Non siamo riusciti a rimuovere il file. Riprova." | rollback |
| Already removed | action returns NOT_FOUND | treated as removed | N/A |
| Double click | bin pressed twice while saving | one request | busy guard |
| File on a page | bin on a file used by any page of any format | confirm dialog; on Elimina: removed from Media and from every page (cells empty), autosave works; on Annulla: nothing changes | server failure: pages unchanged, tile returns, message |
| Client below minimum | client configurator, image delete leaving fewer than the minimum | confirm dialog with the minimum warning | N/A |

</frozen-after-approval>

## Code Map

- `src/app/(wizard)/_components/configurator/media-tab.tsx` -- `MediaTile` (star button pattern for a second icon button: hover-reveal in grid, always visible in list) and `MediaTab` (`files` state, `favouriteBusy` guard pattern, `relist`, `onListed`, `say`, `subject.kind`).
- `src/app/(tool)/case-studies/actions.ts:156` `removeAsset({ caseId, assetId })`; `src/app/(tool)/clients/actions.ts:220` `removeClientMaterial({ clientId, assetId })` -- reuse as is.
- `src/app/(wizard)/_components/configurator/configurator.tsx:323` `assets` state and `:1005` `listed` -- drop a removed id from `assets` and `files` so placed cells empty; `right-panel.tsx:459` passes the callbacks.
- `src/app/(wizard)/_components/material-step.tsx:485` `remove` and `src/app/(tool)/clients/_components/client-image-slots.tsx:245-270` -- removal UX and copy to mirror (`it.wizard.material.list.remove`, `errors.remove`, `announce.removed`).
- `src/modules/case-study/application/revisions.ts:131` `referencedAssetIds(doc)` -- every file id a document uses (all formats), for the on-page check.
- `src/app/_components/dialog.tsx` `Dialog` with `DANGER_ACTION`/`SECONDARY_ACTION` (`src/app/_components/button-styles`) -- confirm popup, as `src/app/(tool)/case-studies/_components/delete-case-button.tsx`.
- `src/app/(tool)/clients/_components/client-image-slots.tsx` `limits.minImages` / `copy.belowMin` -- client minimum rule and copy.
- `src/shared/i18n/it.ts:1610` `configurator.media` -- add new strings here; `missing.*` is the save-refused copy.

## Tasks & Acceptance

**Execution:**
- [x] `media-tab.tsx` -- bin button per owned tile, busy guard, optimistic removal with rollback, announce -- the feature.
- [x] `configurator.tsx` / `right-panel.tsx` -- on removal, drop the id from `files`/`assets` and take it off every page of every format through the document's normal edit path (autosaved; ⌘Z must not bring back a reference to the deleted file, so the page removal is not left on the undo stack, or undo skips it) -- decision 1 -- canvas stays consistent.
- [x] `src/shared/i18n/it.ts` -- bin label `Elimina {name}`; confirm title `Eliminare {name}?`, body "È usato nelle pagine: lo togliamo anche da lì. Non si può annullare.", buttons Elimina / Annulla; below-minimum body reuses the Clienti wording -- copy.
- [x] tests in `media-tab.test.tsx` / `configurator.test.tsx` -- matrix rows, owner-only bins, permission-less role sees none.

**Acceptance Criteria:**
- Given a case configurator, when the user deletes one of the case's images, then it leaves the Media list and does not come back on reload.
- Given a client configurator, when the user deletes one of the client's videos, then it leaves the list and the Clienti panel no longer shows it.
- Given a role without the permission, when it opens the Media tab, then no bin is shown.

## Implementation Notes

- Permission: new `Configurator` prop `mediaRemoval` (case page: `can(actor, "upload")`; client page: `can(actor, "manage clients")` with `minImages: CLIENT_MATERIAL_MIN_IMAGES`); absent means no bin.
- Undo: new `DocumentState.scrub(transform)` (in `useDocument`, and fanned out to every part in the client's file) rewrites what is shown and every undo/redo step, with no step of its own; ⌘Z can't bring the file back.
- Page removal uses `forgetAssets` (page-editing.ts): `clearAssets` plus animation `assetIds` and text `sourceRefs`, so approval's missing-file check stays clear. The on-page confirm uses `pageAssetIds` (the client-side twin of `referencedAssetIds`, which lives in a server module): source refs are not "on a page", but they are still dropped.
- The confirm dialog is mounted only while asking (a closed `<dialog>` broke existing tests that query the page's dialog/buttons).

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| 1 | Bin on a non-editable revision: server deletes, scrub never saves → dangling ref | high | configurator gates onPickMedia on editable but not removal → patch (gate on editable). |
| 2 | Client file: file on a read-only/unmounted part is deleted but that part keeps the ref | high | use-client-file.tsx change() refuses such parts, scrub doesn't → patch (refuse delete with message; scrub editable parts only). |
| 3 | Cross-document refs (case file on client intro from a case configurator; client file on case docs not loaded) | medium | Same behaviour already exists for Materiale/Clienti deletes; the save-refused "Togli dalla pagina" flow covers it → defer. |
| 4 | Editing an approved part creates a working copy | false | That is the normal edit-approved flow (needsFork) whenever the part is editable; matches decision 1. Reported to owner. |
| 5 | sourceRefs-only use does not trigger the popup | low | Only text provenance changes; no visible page content. Rejected. |
| 6 | Focus lost after deletion | medium | House a11y rules → patch. |
| 7 | Grid bin hidden on touch / near the star | low | Desktop tool; same pattern as the star. Rejected. |
| 8 | Below-minimum confirm omits "Non si può annullare." | low | Direct copy fix → patch. |
| 9 | Id case compared raw in media-tab | low | Ids come from one server listing; no mismatch path shown. Rejected. |
| 10 | Dialog outlives a file removed elsewhere | low | Confirm sends a NOT_FOUND treated as removed; harmless. Rejected. |
| 11 | Server delete then autosave may fail | low | Existing save-refused flow recovers. Rejected. |
| 12 | FORBIDDEN shows generic retry message | low | Bin hidden without permission. Rejected. |
| 13 | Unmount during removal drops announcement | low | Pages still scrubbed; cosmetic. Rejected. |
| 14 | Spec named media-tab.test.tsx | false | Tab paths are covered in configurator tests that mount MediaTab. |
| 15 | Gap: client_file removal untested | medium (pre-verified) | patch. |
| 16 | Gap: redo after scrub untested | medium (pre-verified) | patch. |
| 17 | Gap: relist crossing a removal untested | medium (pre-verified) | patch. |
| 18 | Gap: page wiring of mediaRemoval untested | medium (pre-verified) | patch. |

## Verification

**Commands:**
- `npm run typecheck` -- expected: no new errors
- `npm run lint` -- expected: clean
- `npx vitest run src/app/(wizard)/_components/configurator` -- expected: all pass
