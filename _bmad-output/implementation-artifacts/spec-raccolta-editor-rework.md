---
title: 'Raccolta editor: eye icon on pages, projects-only reordering, Salva, Reset testi'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'a156fcbdc4420b99e7f73eacc28a0c2a374e2636'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-5-11a-collection-edits.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In the Raccolta editor, every change is saved the moment it's made, and there is no **Salva**. Single pages have a ⋯ menu and can be dragged, which makes Pagine busy when only projects should move. Restoring the original texts means restoring them one at a time.

**Approach:** Changes made on the page are held as unsaved until **Salva**. A page row in Pagine has only an eye button (show/hide) and can't be moved; only projects (client groups and cases) are reordered. **Ripristina tutti i testi** asks to confirm, then puts every text back to its original as an unsaved change.

## Boundaries & Constraints

**Owner decisions (2026-12-01):**
- **Salva covers everything on the page:** texts, show/hide, project moves and reset all wait for Salva.
- **Page-reloading actions with unsaved changes ask first.** These are Aggiungi casi's **Aggiungi**, Rimuovi dalla raccolta's confirm, Modifica tag's **Salva tag** and **Esporta**. Before acting, a dialog asks "Hai modifiche non salvate. Salvarle prima di continuare?" with **Salva e continua** and **Annulla**. Salva e continua runs Salva, then the action. If Salva fails, the action doesn't run. With nothing unsaved, they act as today.

**Always:**
- **Unsaved changes:** text edits, single-text restores, page show/hide, client-group moves, case moves, and Ripristina tutti i testi.
  - They show at once on the canvas and in Pagine but are not written.
  - **Salva** (top bar, `PRIMARY_ACTION`) writes them in the order they were made, through the existing actions, with compare-and-set chaining.
  - **Salva** is disabled when nothing is unsaved.
  - A small "Modifiche non salvate" note sits next to it while something is unsaved.
- **Salva outcome:**
  - Success says "Modifiche salvate."
  - A failure stops at the failing write, reads the page again (what got written stays) and says what failed.
  - A stale collection gives the existing stale message plus a re-read.
- **Leaving with unsaved changes:**
  - The back arrow and other in-app navigation ask to confirm ("Hai modifiche non salvate. Uscire senza salvarle?").
  - Closing or reloading the tab uses the browser's `beforeunload` prompt.
  - Leaving after confirming drops the changes.
- **Pagine page rows:**
  - The ⋯ menu, drag handle, drag-and-drop, and Alt+↑/↓ on single pages are gone.
  - Each page row has one eye icon button: **Nascondi** (Eye) / **Mostra** (EyeOff), with `aria-pressed` and a label naming the page.
  - The "a part keeps at least one page" refusal stays.
- **Page order already saved** by 5.11a stays applied. There's no UI to change it any more.
- **Projects:** client groups and cases keep drag, Alt+↑/↓, and their menu (Sposta su/giù, Rimuovi dalla raccolta).
- **Ripristina tutti i testi** (top bar, `SECONDARY_ACTION`):
  - Only shown while any text differs from its original, in any format.
  - It opens a confirmation dialog: "Ripristinare tutti i testi?" / "Tutti i testi tornano a quelli originali, in ogni formato. Diventa effettivo quando premi Salva." / Annulla / Ripristina.
  - Confirming drops every text edit (all parts, all formats, MAC's title included) as unsaved changes.

**Never:**
- Database or module changes. This is a UI-side draft over the existing actions.
- Changing the case configurator.
- The AI summary post, or Duplica.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| Edit then Salva | Change a text, press Salva | Written; "Modifiche salvate."; Salva disabled again | stale → message + re-read |
| Edit, leave | Change a text, back arrow, confirm | Navigates; nothing written | Annulla → stays |
| Reload | Unsaved change, reload tab | Browser prompt; after reload the text is the saved one | — |
| Hide page | Eye on a page | Page leaves the canvas, shows faded; unsaved | last shown page → refused |
| No page moves | Pagine page row | No ⋯ menu, no drag handle, Alt+↓ does nothing | — |
| Move project | Drag a case within its group | Order shown; unsaved until Salva | failure → re-read |
| Reset all | 3 edited texts in 2 formats; Ripristina tutti i testi → Ripristina | All originals shown; unsaved; Salva writes 3 restores | Annulla → nothing |
| Reset, no save | Reset, then leave and confirm | Edits still there on return | — |
| Ask first | Unsaved edit; Aggiungi casi → Aggiungi | Dialog; Salva e continua saves then adds | Salva fails → nothing added |
| Partial failure | 2nd of 3 writes refused | Stops; page re-read; failure said | — |

</frozen-after-approval>

## Code Map

- `src/app/(wizard)/collections/[collectionId]/_components/collection-view.tsx`:
  - `enqueue` (L220) today writes at once. Turn it into a draft: record each change as a `{ next state, save(v), failed(code) }` entry in a pending list.
  - Salva drains the list in order with `versionRef`, then sets `confirmed` and clears the list. On failure it stops and calls `router.refresh()` (it remounts).
  - `writeThenRefresh` (L418) and the add, remove, tags and export paths go through an "ask first" guard while dirty. `CollectionExportButton` (`collection-export-button.tsx`) needs a hook (e.g. an `onBeforeOpen` returning whether to proceed).
  - The header's right cluster (L516+) gets Salva, Ripristina tutti i testi and the unsaved note.
  - Back `Link` (L481): guard it. Add a `beforeunload` listener while dirty.
- `.../_components/collection-pagine.tsx`: `RunPages` (L181–330) drops drag, Alt-key moves, `RowMenu` and `onMovePage` for pages, and gets an eye toggle button. Project rows (L500–640) are unchanged.
- `.../_components/collection-file.ts`: `withTextEdit`, `pageTextEdits` and `originalText` help build reset-all. A pure `withAllTextsRestored(edits)` plus the list of `{partKey, formatId, pageKey, elementId}` restores goes here.
- `src/app/_components/dialog.tsx`: the confirmation dialogs (reset, leave).
- `src/shared/i18n/it.ts` `collection` block: Salva, saved, unsaved note, reset dialog, leave confirm and eye labels. Drop the page move/menu strings no longer used.
- Tests: `collection-view.test.tsx` (moves and edits currently assert immediate writes, so rewrite them to assert writes happen only on Salva) and `collection-file.test.ts` (reset helper).

## Tasks & Acceptance

**Execution:**
- [x] `collection-file.ts` -- reset-all helper + tests.
- [x] `collection-view.tsx` -- draft list, Salva, unsaved note, leave guards, reset dialog, ask-first guard + tests per matrix row.
- [x] `collection-pagine.tsx` -- eye toggle on page rows, page moves removed + tests.
- [x] `it.ts` copy.

**Acceptance Criteria:**
- Given any edit on the page, when no Salva is pressed, then no collection action is called.
- Given `npm run typecheck`, `lint`, `test`, `build`, when they run, then they pass.

## Implementation Notes

- **Draft.** `enqueue` and its write queue/epoch are gone. Each change becomes a `Draft` (`next` state, `save(v)`, `failed(code)`) in a ref list; **Salva** (`saveAll`) drains a snapshot of it in order with `versionRef`, moving `confirmed` forward per write. A refusal stops there, puts `confirmed` back on screen (what got written), clears the list, says `failed(code)` (stale: `collections.stale`) and calls `router.refresh()`. Changes made while Salva runs stay for the next Salva. Salva first ends an open text.
- **Ask first.** `askFirst()` returns `true` at once when nothing is unsaved, else a promise answered by the "Salvarle prima di continuare?" dialog, resolved only after that dialog has closed (one Dialog at a time). Aggiungi, the remove confirm and Salva tag close their own dialog first, then ask; a failed add after saving reopens Aggiungi casi with its error, a failed retag is said on the page. Esporta: `DownloadButton` gained `onBeforeOpen` (passed through `CollectionExportButton`).
- **Leaving.** A `window` capture click listener catches same-origin links (the back arrow included) while anything is unsaved (an open, typed text counts) and asks "Uscire senza salvarle?"; confirming drops the drafts and `router.push`es. `beforeunload` is registered while dirty.
- **Reset all.** `withAllTextsRestored(edits)` gives the edits with no texts and the restores in order; each restore is a Draft whose `next` removes the texts one by one, so a partial failure shows exactly what was written. The button shows while `edits.texts` is not empty; icon only below 2xl.
- **Pagine.** Page rows lost drag, Alt+↑/↓ and `RowMenu`; each has one eye button (`aria-pressed` = hidden, label "Nascondi {name}" / "Mostra {name}"). `movedPageOrder`/`withPageOrder` removed. `CollectionActions.setPageOrder` is left in the interface (page.tsx still wires it) but nothing calls it.

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | Typing doesn't count as dirty: no reload prompt, Salva/note hidden (blind, edge, gap) | medium | `dirty = unsaved > 0`; `session.current.typed` only seen by `hasUnsaved()` | patch |
| 2 | Browser Back/Forward leaves without asking (blind, edge) | medium | Only `<a>` clicks and `beforeunload` are guarded; app-router popstate is client-side | patch |
| 3 | Failure message lost after a partial Salva (edge) | medium | page.tsx keys the view on `${id}:${version}`; a written draft bumps it, the refresh remounts | patch |
| 4 | Annulla on the save-first question drops picked cases / edited tags (blind) | low | `add` returns null (dialog success path clears `picked`); tags dialog closed | patch |
| 5 | Rimuovi after Salva e continua untested (gap) | medium | Only Annulla path tested | patch |
| 6 | addItems / retag refused after Salva e continua untested (gap) | medium | Both tests only cover success | patch |
| 7 | Drafts added during a failed Salva dropped (blind, edge) | low | Needs edits within a save's few ms; the remount drops them anyway | reject |
| 8 | "Riprova" copy though the rest is dropped (blind) | low | Covered by the carried message (#3); copy unchanged elsewhere in the app | reject |
| 9 | Drafts never merged (blind) | low | Correct result; extra writes only at demo scale | reject |
| 10 | Same-page hash/query links trigger the leave dialog (blind, edge) | low | No such links on this page | reject |
| 11 | Salva e continua while another Salva runs with newer drafts (edge) | low | Needs a second save started mid-save; rare | reject |
| 12 | `onBeforeOpen` promise rejection unhandled (edge) | false | `askFirst` never rejects | reject |
| 13 | Esc leaves the ask dialog stuck mid-save (blind) | false | `Dialog` hands Esc's `cancel` to `onClose`; `answerAsk` ignores it while pending and the dialog stays open | reject |
| 14 | Eye label flips with `aria-pressed` (blind) | low | Both asked for in the frozen spec | reject |
| 15 | Unused `setPageOrder` wiring; no way to reset an old order (blind) | low | Dead wiring harmless; keeping old orders was approved | reject |
| 16 | Wider test list (double Salva, reset partial failure, other links, brittle button count) (blind) | low | Core paths tested; the rest are thin variants | reject |
| 17 | Ask dialog lacks a description; no ⌘S; move status reads final (blind) | low | Not asked for; wording follows the spec | reject |
| 18 | `restoreAllTexts`/`draft` build from render-time state (blind) | false | The click that opens the reset dialog blurs any open text first (its draft re-renders before confirm); drafts are user-paced | reject |

## Verification

**Commands:**
- `npm run typecheck && npm run lint && npm test` -- expected: pass.
- `npm run build` -- expected: pass.
