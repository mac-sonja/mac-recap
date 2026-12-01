---
title: 'Raccolte: create from tags, always-on Crea raccolta, case-history-style table, Crea raccolta from Clienti'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'a356e972cca2b833d04eee5a48e14852245eb30e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-5-10a-collections.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Collections are made backwards: you pick cases in the Libreria first and only then choose tags. On Raccolte, **Crea raccolta** shows only while the list is empty, so a second collection can't be started there. The list also looks different from the Case history table.

**Approach:** One two-step **Crea raccolta** dialog: (1) name and tags, (2) the cases, ticked, grouped by client, where you can untick some. **Crea** saves the collection and opens it. The dialog opens from three places:
- Raccolte: the button sits at the top left of the table and is always shown. Step 2 lists the cases matching the tags.
- Libreria: the ticked cards. The flow stays, but now goes through step 2.
- Clienti: new tick boxes on client cards. Step 2 lists the approved cases of the ticked clients.

The Raccolte table follows the Case history table.

## Boundaries & Constraints

**Owner decisions (2026-12-01):**
- **Match rule:** a case matches if one of its business lines OR its client's industry is among the picked tags (`matchesTags`, as in Aggiungi casi).
- **Libreria:** keep its selection mode and add the same selection mode to Clienti.
- **Duplica:** deferred to its own run, as an exact copy.

**Always:**
- **Step 1:** name (1–120) and tags (≥1 business line, ≥1 industry), using today's `NameField`/`TagsFields` and checks. **Avanti** goes to step 2. **Indietro** keeps what you typed.
- **Step 2:**
  - The approved, non-deleted cases from the source, all ticked to start.
  - They are grouped under client headings, so a client's cases always sit together. Raccolte orders clients A→Z, with each client's cases newest first. Libreria and Clienti keep the order of selection, each client's group sitting where its first case was.
  - Each row shows the case name and code.
  - You can only untick here; nothing can be added (that's **Aggiungi casi**, inside the collection).
  - It shows "{n} selezionate". **Crea** is disabled at 0 ticked, and more than 200 gives the existing "too many" message.
- **No cases:** a tag search with no match, or ticked clients with no approved case, says so in step 2, with **Indietro** to go back.
- **Crea** calls the existing `createCollection` with the ticked ids in the order shown, then opens `/collections/{id}`. Field errors take you back to step 1.
- **Clienti:**
  - For roles with `manage collections`, the card of a client with ≥1 approved case gets a tick box (outside the card's link, like library cards). Other clients get none.
  - Once something is ticked, a selection bar shows "{n} clienti selezionati", **Annulla selezione** and **Crea raccolta**.
- **Raccolte table**, laid out like `CaseStudiesTable`:
  - Toolbar: **Crea raccolta** on the left, shown even with rows. Search on the right: name, tag labels and creator, accent- and case-insensitive, debounced, and `/` focuses it.
  - Columns are sortable, with arrows: Raccolta, Tag, Case, Creata da, then the action buttons with no header text, then Aggiornata last. Default sort is newest update first.
  - The whole row opens the collection, with Case history's click rules.
  - Actions: Rinomina and Elimina, as today.
  - If nothing matches the search, the table says so and offers **Azzera ricerca**.
  - The pill filters are replaced by the search.
  - Empty list: the empty card's action opens the dialog. It no longer links to the Libreria.

**Never:**
- Duplica, the changes inside the Raccolta editor, or the AI summary post (all deferred).
- Changing `createCollection`, the database, or the collection page.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| From tags | Branding + Moda; 3 matches, 2 from client A | Step 2: A [2], B [1], all ticked; Crea → opens with A's cases adjacent | — |
| Untick | Untick one | Saved without it | 0 ticked → Crea disabled |
| No match | Tags with no approved case | Message + Indietro | — |
| Back | Indietro | Step 1, values kept | — |
| From Libreria | Pick A1, B1, A2 | Step 2: A [A1, A2], B [B1] | — |
| From Clienti | Tick clients A, C | Step 2: all approved cases of A and C | — |
| Second collection | List has rows | Crea raccolta visible top left | — |
| Search | "moda" | Rows whose name, tag or creator match | none → Azzera ricerca |

</frozen-after-approval>

## Code Map

- `src/app/(tool)/collections/_components/create-collection-dialog.tsx` -- becomes the two-step dialog. Props: `source: { kind: "tags"; cases } | { kind: "picked"; cases }` (cases in the `CollectionCandidate` shape from `(wizard)/collections/[collectionId]/_components/collection-file.ts:102`) and `options`. Grouping is done with `groupsOf` / the create order from the collection domain (`modules/collection/domain/collection.ts:147,168`, exported `groupsOf`). Matching uses `matchesTags` (`collection-file.ts:299`). Rows are styled like `add-cases-dialog.tsx`.
- `src/app/(tool)/collections/page.tsx` -- loads the candidate cases (approved list + `listClientIndustries`, as `candidatesOf` in `[collectionId]/collection-data.ts:112`, minus the "inside" filter). Lift a shared helper if that's cleaner. Passes them to the table, and the empty state opens the dialog.
- `src/app/(tool)/collections/_components/collections-table.tsx` -- rebuild on `case-studies/_components/case-studies-table.tsx` (toolbar, `sortHeader`, `openRow`, `isTextField`, `SEARCH_DEBOUNCE_MS`). Use the normalising helper behind `matchesCaseSearch` (`case-studies/_components/filter-sort.ts:81`). Keep `RenameDialog` and `DeleteDialog`.
- `src/app/(tool)/library/_components/library-selection.tsx` and `library/page.tsx` -- pass the selected cases' candidate data (not just ids) to the new dialog.
- `src/app/(tool)/clients/page.tsx`, `_components/clients-table.tsx` (card grid) -- with `can(actor, "manage collections")`, load approved cases + industries and wrap the grid in a client selection, plus a tick box on cards with `approvedCount > 0`. Reuse the `LibrarySelection` / `CardCheckbox` pattern, generalised or copied.
- `src/shared/i18n/it.ts` `collections` (~L885), `library.select`, `clients` -- copy for step 2, search, sort, the client selection, and the new empty state.
- Tests: `collections-table.test.tsx`, `collections/page.test.tsx`, new `create-collection-dialog.test.tsx`, `library-selection.test.tsx`, `clients-table.test.tsx`, `clients/page.test.tsx`.

## Tasks & Acceptance

**Execution:**
- [x] `create-collection-dialog.tsx` -- two steps, both source kinds + tests for the matrix rows.
- [x] `collections-table.tsx`, `collections/page.tsx` -- toolbar CTA, search, sort, row open, empty state + tests.
- [x] `library-selection.tsx`, `library/page.tsx` -- feed the new dialog + tests.
- [x] `clients/page.tsx`, `clients-table.tsx` -- client selection + Crea raccolta + tests.
- [x] `it.ts` copy.

**Acceptance Criteria:**
- Given a list that already has collections, when Raccolte loads, then **Crea raccolta** is on the toolbar's left.
- Given a role without `manage collections`, when Clienti loads, then no tick boxes are shown.
- Given `npm run typecheck`, `lint`, `test`, `build`, when they run, then they pass.

## Implementation Notes

- **Candidates.** `collections/_lib/candidates.ts` (server): `candidateOf` and `approvedCandidates(listed?)` (approved list + `listClientIndustries`); `candidatesOf` (Aggiungi casi) now uses it minus the "inside" filter. Candidates carry `clientId`, `approvedAt`, `updatedAt` on top of `CollectionCandidate` (`CreateCandidate`).
- **Order rules** are client-side in `collections/_components/create-steps.ts` (`stepGroups`, `casesOfIds`, `casesOfClients`), not the module's `groupsOf` (its index is server-only); same rule: a client's group sits where its first case is. "Newest" = `approvedAt`, else `updatedAt`.
- **Dialog** keeps unticked ids (so new tag matches start ticked); >200 ticked shows the existing too-many message and refuses Crea.
- **Selection UI** shared in `collections/_components/selection.tsx` (`SelectionBar`, `SelectBox`), used by `LibrarySelection` and the new `clients/_components/client-selection.tsx`. A client is tickable when it has an approved case in the candidates (not `approvedCount`, which is 0 for a role that can't list cases).
- **Clienti** reuses its own case list for the candidates (every scope there holds every approved case); the sector list is read once for the panel and the dialog. A failed candidate read drops the tick boxes (logged), never the page.
- **Raccolte**: the empty state lives in `CollectionsTable`; a failed candidate read logs and the dialog finds no cases. `isTextField` is now exported from `case-studies-table.tsx`.

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | Null creator sorts first when Creata da is descending (edge, verify) | low | `sign * compare` flips the `\uffff` sentinel | patch |
| 2 | Focus lost on an empty step 2 (edge, blind, verify) | medium | Body holds only a `<p>`; Avanti unmounts | patch |
| 3 | Clienti doc comment says sector failure drops tick boxes (verify) | low | Code passes `sectorsFailed: true`, logs nothing | patch |
| 4 | Draft-only clients on Clienti untested (verify gap) | medium | Owner/admin scope `{}` feeds drafts; only `approvedCandidates`' filter guards them | patch |
| 5 | Non-adding sector failure on Clienti untested (verify gap) | medium | Only the `nuovo=1` throw path is tested | patch |
| 6 | Libreria page wiring of `cases` untested (verify gap) | low | Code uses the full `approved` list today; needs a client render in the page test | defer |
| 7 | `Date.parse` NaN in sorts (edge) | false | `updatedAt`/`approvedAt` come from DB timestamps, always valid ISO | reject |
| 8 | Dialogs unmount when the last collection is deleted (edge) | false | `DeleteDialog` calls `onClose()` before `onDone()` refresh; nothing open is lost | reject |
| 9 | Empty-step copy says "clienti" when Libreria ids all dropped (edge) | low | Needs every ticked case to lose approval between renders; fix adds a source flag | reject |
| 10 | Failed candidate read shows "no match" on Raccolte (edge, blind) | low | Logged rare failure; fix adds a new prop and message | reject |
| 11 | Stale client/library ticks after refresh (edge, blind) | low | No refresh happens during selection; fix adds pruning logic | reject |
| 12 | `/` swallowed while a modal dialog is open (edge) | low | Same handler as Case history (pre-existing pattern); harmless | reject |
| 13 | Clienti has no per-tick 200 limit warning (blind) | low | Step 2 shows the limit and blocks Crea; unticking resolves it | reject |
| 14 | Clienti reads approved cases without `list cases` (blind) | false | Collections read approved cases under `manage collections` by 5.10a decision, as on Raccolte | reject |
| 15 | `candidates.ts` lacks a `server-only` import (blind) | low | Not imported by any client file; the case-study module it imports is server code | reject |
| 16 | Extra reads on every Raccolte/Clienti load (blind) | low | Demo scale; lazy loading adds an action and loading state | reject |
| 17 | Business-line/industry filters removed (blind) | false | Approved in the spec: the search replaces the pill filters | reject |
| 18 | Tag column sorts on a joined string (blind) | low | Cosmetic; column is sortable as the spec asks | reject |
| 19 | Unticks persist across tag changes (blind) | low | Only a case unticked before stays unticked; new matches start ticked as specified | reject |
| 20 | Shared helpers live in other routes' folders (blind) | low | No named breakage; existing pattern (`CHOICE_PILL`, `matchesCaseSearch`) | reject |
| 21 | Missing unit tests for helpers, focus, search with unknown key (blind) | low | Covered paths overlap rows 1, 2, 4, 5; the rest are thin wrappers | reject |
| 22 | Italian copy: "Nessuna case", mixed counts (blind) | false | "case" is the app's invariable noun ("{n} case" throughout); counts name different things (cases vs clients) | reject |

## Verification

**Commands:**
- `npm run typecheck && npm run lint && npm test` -- expected: pass.
- `npm run build` -- expected: pass.

**Manual checks:**
- In the browser preview: create from tags, untick one case and check that a client's cases sit together; create from the Libreria and from Clienti; compare the table with Case history.
