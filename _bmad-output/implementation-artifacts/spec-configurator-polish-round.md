---
title: 'Configurator polish round (owner, 2026-12-02)'
type: 'feature'
created: '2026-12-02'
status: 'done'
baseline_commit: 'ff0a0c42828601975af8c554080b875667575f38'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The owner reviewed the configurator and listed 13 changes to its copy, its page actions, its sidebars and its search field.

**Approach:** One PR of UI changes inside the configurator. There is no schema or server change. Ripristina reuses the existing Pagine di default logic.

Owner's list (2026-12-02), with the decisions taken:
1. **Scarta le modifiche**: the confirm dialog stays, because the action throws work away. After a discard the configurator closes and goes to `back.href`, the same as the back arrow.
2. The MAC intro note reads "Pagina fissa di MAC." (like the outro).
3. The intro page cannot be deleted. That is a page whose own key is `intro` (the template's Intro), in a case, a client intro, or each part of a client file. It shows no bin, and Elimina pagina is inactive for it.
4. A "+ Nuova pagina" button sits in the right sidebar's Pagine list, after the last page. It does the same thing as the canvas's "+ Aggiungi pagina", which stays.
5. Media tab: a divider line sits between the project's media and the client's other media (in client mode, between the client's media and its cases' media).
6. Page labels show only the number (canvas and right-panel thumbnails). Section names stay.
7. The **Pagine di default** section leaves the left sidebar. A **Ripristina** button sits to the left of each page's delete icon on the canvas. It lays the page out again as the template page it started as, filled with the AI-generated texts (as Pagine di default did). It shows only on pages that come from a template page; pages added by hand have none.
8. The page delete icon gets its label: **Elimina**.
9. In Elementi, "Testi" becomes **Blocco testi**. The selected element's name changes to match.
10. The Pages tab has no search field. Media keeps it.
11. The case code leaves the top bar.
12. Long text in the search field stays inside the field.
14. Owner decision after review (2026-12-02): with Pagine di default gone, a deleted template page can't be brought back once undo history is gone. Accepted; no replacement.
13. Mid-run addition: the button at the foot of the left sidebar for a Da approvare case is relabelled from **Elimina** to **Scarta case**. It still deletes the case, and its dialog is unchanged.

## Boundaries & Constraints

**Always:** All copy lives in `it.ts`. Follow the mac-recap-ui house rules. Every page edit stays one undo step.

**Never:** No db or server action changes. Don't remove the left panel's Elimina pagina button. Don't change the delete dialog of the Da approvare case.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Discard approved copy | Confirm Scarta | Copy discarded, browser goes to `back.href` | Failure: message, stay |
| Restore page | Page key `content` | Re-laid as content_3 with generated texts | — |
| Restore Carosello intro | Key `intro` | Intro + Sfida/Idea back | — |
| Added page | Key `p-…` | No Ripristina | — |
| Intro delete | Key `intro` / `seg|intro` | No bin; Elimina pagina inactive; removePage refuses | — |

</frozen-after-approval>

## Code Map

CFG = `src/app/(wizard)/_components/configurator/`
- `CFG/configurator.tsx:1310-1345` `discardCopy` -- after `onDiscard` ok → `router.push(back.href)` instead of `reloadOwn()`.
- `CFG/configurator.tsx:886` `pickDefaultPage` -- template for a new `restorePage(pageKey)`. It finds the DefaultPage whose first built page's key equals the page's local key (`splitFilePageKey`), using `defaultPages(formatId, templateOf(pageKey))`.
- `CFG/configurator.tsx:1131` `removePage` -- intro guard.
- `CFG/canvas.tsx:574-586` -- bin on CanvasPage label → "Elimina" text + Ripristina to its left. `:573` pageLabel. `:854` brandNote. `:943` canvas add button (unchanged).
- `CFG/left-panel.tsx:493-508` -- remove the Pagine di default section. `:603-612` Elimina pagina gets disabled for intro. `:92` elementName.
- `CFG/right-panel.tsx:265` thumb label → number only. `:306-321` search shown only on the Media tab. `:434` add "+ Nuova pagina" after the list (prop `onAddPage`, wired like canvas at configurator.tsx:1770).
- `CFG/media-tab.tsx:461` -- divider before the second group.
- `CFG/top-bar.tsx:83-86` -- remove the code span.
- `src/app/_components/field-styles.ts:5` SEARCH_FIELD -- add `min-w-0 text-ellipsis`; check the overflow in the browser.
- `src/app/(tool)/case-studies/_components/delete-case-button.tsx` -- in_review trigger uses new `inReviewButton: "Scarta case"`.
- `src/shared/i18n/it.ts` -- brandNote, pageLabel, elements.group/elementTypes.text_group, pages.restore/restoreLabel/deleteText/addSide, delete.inReviewButton.
- Tests: configurator.test.tsx (default pages 1850-1947, pageLabel 2876, search 1980/2001, delete 2909-2976), configurator-client.test.tsx:298, it.test.ts:391/399, case page.test.tsx:465/494.

## Tasks & Acceptance

**Execution:**
- [x] `src/shared/i18n/it.ts` -- copy changes -- items 2, 6–9, 13
- [x] `CFG/configurator.tsx` -- discard closes, restorePage, intro guard, wire new props -- items 1, 3, 4, 7
- [x] `CFG/canvas.tsx` -- label number only, Ripristina + Elimina text, no bin on intro, brand note -- items 2, 3, 6–8
- [x] `CFG/left-panel.tsx` -- drop Pagine di default, Elimina pagina inactive on intro -- items 3, 7
- [x] `CFG/right-panel.tsx`, `CFG/media-tab.tsx`, `CFG/top-bar.tsx`, `field-styles.ts`, `delete-case-button.tsx` -- items 4, 5, 6, 10–13
- [x] Tests -- update the changed assertions; add tests for restorePage matching, the intro guard, and discard → push(back)

**Acceptance Criteria:**
- Given an approved case with edits, when Scarta is confirmed, then the copy is dropped and the browser is on the back page.
- Given the Pages tab, then there is no search field; given the Media tab, a long query stays inside the field.
- Given the left sidebar, then there is no Pagine di default section.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence / route |
|---|-------|---------|---------|------------------|
| 1 | blind+edge | Removing Pagine di default leaves no way to bring back a deleted template page (Risultati, Chiusura, Sfida, Idea) once undo history is gone | medium | restorableAs only matches pages still present; p-* pages get no Ripristina. Owner memory: Pagine di default is the recovery tool → intent_gap; owner accepted the loss (decision 14), no change |
| 2 | edge | content_1 / content_5 / standalone Sfida-Idea template pages unreachable | low | Same root as 1; Layout presets still give the grids → grouped with 1 |
| 3 | verif+blind | No test for Ripristina on client-file keys (`seg|key`) | medium | configurator-file.test.tsx never queries data-restore-page → patch |
| 4 | blind | Page names lost for screen readers (label is number only) | medium | thumbnail button and canvas label carry only `{n}` → patch: sr-only name |
| 5 | edge | Ripristina shown on Risultati when case has no rows/testimonial; click refuses | low | probe uses fullest shape; real fill builds nothing → patch: hide when real build empty |
| 6 | blind | Elimina pagina on intro explains only via title | low | aria-disabled + title only; other tools use aria-describedby → patch |
| 7 | blind | codeLabel string unused; moveProject alias | low | direct deletion → patch |
| 8 | edge | Carosello intro restore can exceed MAX pages | low | pre-existing in applyDefaultPage (Pagine di default had the same) → defer |
| 9 | blind | Ripristina on a case page in the file doesn't ask like Elimina | low | undoable with ⌘Z; fix adds a dialog → rejected |
| 10 | blind | Scarta case dialog still says Elimina; Scarta has two meanings | false | owner-approved decision 13 (dialog unchanged) |
| 11 | blind | + Nuova pagina vs + Aggiungi pagina labels | false | owner-approved decision 4 |
| 12 | blind | No message after Scarta; file mode now leaves the page | false | decision 1: close as the back arrow |
| 13 | blind | Media query persists across tabs | false | query only feeds Media, which keeps search |
| 14 | edge | `content` once laid out as 1/5 immagini restores as 3 immagini | false | decision 7: restore to the template page it started as (content = 3 immagini) |
| 15 | edge | Sfida/Idea have no own Ripristina | false | decision 7 wording; they come back with Intro |

## Verification

**Commands:**
- `npx tsc --noEmit` -- no errors
- `npx vitest run src/app/(wizard) src/shared/i18n src/app/(tool)/case-studies` -- green
- `npx eslint src/app/(wizard)/_components/configurator` -- clean

**Manual checks:**
- In the browser preview: the search overflow, Ripristina/Elimina on page labels, the right-sidebar + Nuova pagina, the media divider.
