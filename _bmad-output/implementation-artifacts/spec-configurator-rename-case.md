---
title: 'Rename a case from the configurator top bar'
type: 'feature'
created: '2026-12-04'
status: 'done'
baseline_commit: '2fce011cc3a767628730aeaaced540b0e114ff14'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** With a case open in the configurator, its name at the top is plain text: there is no way to rename the case without leaving for the wizard (drafts only). Cases that are Da approvare or Approvato can't be renamed at all.

**Approach:** Clicking the name in the configurator's top bar turns it into a text field; Enter or leaving the field saves, Esc cancels. The name is the case's "file name": it changes the case's name in lists, the configurator header and download file names, and never any text on the presentation pages (the pages don't show the case name; a title on a page is the page's own text).

## Boundaries & Constraints

**Always:** Works in every status the configurator opens (Da approvare, Approvato), whether or not the document is editable. The name is trimmed, 1–120 characters (as when creating a case). Saving at once (not part of the document or its undo history; an approved case gets no working copy for it). One `case_renamed` event `{ name }` with the actor; an unchanged name saves nothing. Same permission as the configurator's other case field edits (`fill details`); without it the name stays plain text. Italian copy per `mac-recap-ui`.

**Never:** No change to page texts, the document, templates or the AI generation. No rename of the client from this field (the client configurator's header is out of scope). The case code never changes.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Rename | click name, type "Nuovo nome", Enter | header shows the new name; lists and downloads use it after reload; pages unchanged | N/A |
| Cancel | Esc while editing | field closes, old name back, nothing saved | N/A |
| Blank / too long | "   " or 121+ chars | not saved; field stays open with "Il nome non può essere vuoto." / "Massimo 120 caratteri." | inline message |
| Unchanged | same name (after trim) | closes, no request | N/A |
| Server fails | action error | old name back, message "Non siamo riusciti a rinominare la case. Riprova." | rollback |
| No permission | role without `fill details` | name is plain text, not clickable | N/A |

</frozen-after-approval>

## Code Map

- `src/app/(wizard)/_components/configurator/top-bar.tsx:71-85` -- `DocumentHeading` renders `header.name` as a `<span>`; make it an inline-edit button/input when a rename handler is given. `ConfiguratorHeader` is shared with the client modes: the handler is optional, absent there.
- `src/app/(wizard)/_components/configurator/configurator.tsx:109,1638` -- `header` prop and how it reaches `TopBar`; add an optional `onRename` (or `rename` action) prop and keep the shown name in state.
- `src/app/(wizard)/case-studies/[caseId]/configurator/page.tsx:142` -- builds `header`; pass the rename action only when `can(actor, "fill details")`.
- `src/app/(wizard)/case-studies/[caseId]/configurator/actions.ts:125-132` -- `updateCaseFields` action pattern (getActor → authorize("fill details") → module call → `failure`); add `renameCase({ caseId, name })` and `revalidatePath` the case lists as sibling actions do.
- `src/modules/case-study/index.ts:257` `updateCaseFields`, `application/update-case-study-details.ts`, `domain/case-study.ts:457-500` (`requiredText`, schemas), `adapters/supabase/case-study-repository.ts:225-245` `updateFields` -- copy the shape for `renameCase` / `renameCaseInputSchema` (name trimmed 1–120) / repository `rename` calling a new RPC.
- `supabase/migrations/20261104120000_case_study_update_fields.sql` -- pattern for a new migration `rename_case_study(p_case_id, p_name, p_actor_id)`: non-deleted case in `in_review` or `approved` (else `STALE_STATUS`), unknown/deleted `NOT_FOUND`, blank `INVALID_INPUT`, unchanged returns as is, else update `name` + insert `case_renamed` event; service role only. New file name after `20261202150000_*`.
- `src/shared/db.types.ts` -- regenerate or hand-add the RPC type (CI's drift check produces the canonical file).
- `src/modules/rendering/application/request-export.ts:113` -- download file names already read `caseStudy.name`: nothing to change.
- Do not touch `src/modules/rendering/templates/**` (pages bind client name, never case name).

## Tasks & Acceptance

**Execution:**
- [ ] `supabase/migrations/<new>_rename_case_study.sql` -- the RPC above, with a DB test in `test/db/` following the update_case_fields tests.
- [ ] case-study module (domain schema, application use case, repository, `index.ts` export) -- `renameCase(actor, { caseId, name })`.
- [ ] `configurator/actions.ts` -- `renameCase` server action + revalidation.
- [ ] `top-bar.tsx` / `configurator.tsx` / case configurator `page.tsx` -- inline edit wired, permission-gated.
- [ ] `src/shared/i18n/it.ts` -- field label "Nome della case", hint "Clic per rinominare", errors from the matrix.
- [ ] tests: module + action unit tests, `top-bar`/configurator component tests for every matrix row, page test that the handler is passed only with `fill details`.

**Acceptance Criteria:**
- Given an approved case open in the configurator, when it is renamed, then the published pages and any pending copy are unchanged, and the next download is named with the new name.
- Given a rename, when the case list is opened, then it shows the new name.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| 1 | Overlapping renames: late answer/failure overwrites the newer name | medium | No in-flight guard in renameTo → patch (request counter). |
| 2 | Failure reverts to a stale captured name | medium | Same root cause as 1 → patch. |
| 3 | STALE_STATUS / NOT_FOUND leave the page stale | medium | Other saves refresh on these → patch. |
| 4 | One message for permanent refusals | low | Refresh in 3 covers the real cases; bin hidden without permission. Rejected. |
| 5 | Blur pulls focus back to the name | medium | a11y → patch. |
| 6 | Enter during IME composition | low | Direct one-line guard → patch. |
| 7 | Invalid name + blur leaves the field open | false | Frozen matrix row: invalid name keeps the field open with its message. |
| 8 | Unchanged baseline is the live prop | low | Direct correction → patch. |
| 9 | No revalidatePath | false | No action in src uses it; lists render per request; configurator refreshes. |
| 10 | Legacy names over 120 chars can't be closed | medium | create/edit have no cap → patch (unchanged check first). |
| 11 | Create/edit have no 120 cap | low | Out of this change; no harm shown. Rejected. |
| 12 | No success announcement | low | The new name is visible at once. Rejected. |
| 13 | Rename hint only in title | medium | a11y → patch. |
| 14 | File-name characters not stripped | false | Export file names go through cleanName in rendering/domain/export.ts. |
| 15 | SQL btrim vs zod trim | low | SQL only reached through the trimmed schema. Rejected. |
| 16 | 120 written in four places | low | Cosmetic duplication. Rejected. |
| 17 | Gap: adapter rename refusal mapping untested | medium (pre-verified) | patch. |
| 18 | Missing tests: soft-deleted, pending copy untouched, client modes plain text, two renames, Cmd+Z in field | low–medium | Cheap, guard real rules → patch. |
| 19 | Spec not in diff | false | Excluded from the review diff by design. |
| 20 | onRename recreated each render | low | No user harm. Rejected. |

## Verification

**Commands:**
- `npm run typecheck` -- expected: no new errors
- `npm run lint` -- expected: clean
- `npx vitest run src/app/(wizard) src/modules/case-study` -- expected: all pass

**Manual checks (if no CLI):**
- DB tests run in CI (`db` check); no local Docker.
- Never run `supabase db push` or any command against a hosted Supabase project; the owner's session applies the migration after CI.
