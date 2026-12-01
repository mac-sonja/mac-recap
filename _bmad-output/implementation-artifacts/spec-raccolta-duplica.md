---
title: 'Duplica on the Raccolte table: an exact copy of a collection'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '7a0c10e9e577899cb346509d71049d510e384a70'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/spec-raccolta-create-flow-and-list.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-raccolta-summary-post.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** To make a variant of a collection (another pitch, the same cases), people must rebuild it and redo every edit by hand.

**Approach:** A **Duplica** button on each Raccolte row makes an exact copy, "{name} (copia)", with the same tags, cases in the same order, and the collection's own edits (texts, hidden pages, page order) and summary post. One new security-definer DB function writes it all in one transaction.

## Boundaries & Constraints

**Always:**
- **Copy:** name `"{name} (copia)"`; if that exceeds 120 characters, the original name is cut (and trimmed) so the whole fits. Same tags. Same cases in the same order, leaving out soft-deleted cases (reads drop them anyway); positions renumbered 0…n-1. A case no longer approved stays, as it does in the original.
- **Edits:** every `collection_text_edit`, `collection_hidden_page` and `collection_page_order` row is copied. Rows with part kind `summary` take the copy's id as `part_id` (the check `part_id = collection_id`); others keep theirs. `updated_by` becomes the actor.
- **Summary post:** a `ready` post is copied as is (doc, case ids, tags, model, prompt version, `written_at`), so the copy shows the same post and isn't flagged stale. A post that is `generating`, `failed` or missing is not copied: the copy asks for its own post after creation, the same way `createCollection` does (a failed request is logged, the copy stays created).
- **Version:** the copy starts at version 1, with one `collection_created` event whose data adds `duplicatedFrom` (the source id). The source is unchanged and its version is not checked (Duplica reads, never writes it).
- **Flow** (owner, 2026-12-01): the copy icon asks first: "Duplicare «{name}»?" with **Duplica** / **Annulla**. On success the copy's editor opens (`/collections/{id}`); on failure the dialog stays open with the error.
- **Access:** `manage collections`, as the other Raccolte actions. Function executable by the service role only.
- **Atomic:** a failure writes nothing. Unknown or deleted source → `COLLECTION_NOT_FOUND`.

**Never:**
- Copying export history (`collection_exported` events or `export` rows) or the source's event log.
- Changing the source collection.
- Touching case or client data.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected | Error |
|---|---|---|---|
| Duplicate | "Moda 2026", 4 cases, 3 text edits, 1 hidden page, ready post with 1 summary edit | New "Moda 2026 (copia)", same cases/order/tags, same edits, same post + edit | — |
| Long name | 118-character name | Name cut so "… (copia)" is ≤120 | — |
| Post not ready | Source post generating or failed or missing | Copy created; its own post is asked for | request fails → logged, copy kept |
| Deleted case | Source holds a soft-deleted case | Copy leaves it out | — |
| Gone | Source deleted meanwhile | Nothing written; "La raccolta non esiste più." | `COLLECTION_NOT_FOUND` |

</frozen-after-approval>

## Code Map

- `supabase/migrations/20261110160000_collection.sql` L23–66 tables, L225–275 `create_collection` (pattern for the new function, events, revoke/grant at L395+). `20261111120000_collection_edits.sql` edit tables; `20261201120000_collection_post.sql` post table and `summary` part rule.
- New `supabase/migrations/20261202120000_duplicate_collection.sql`: `duplicate_collection(p_collection_id uuid, p_name text, p_actor_id uuid) returns jsonb { id, version, postCopied }`. Then `npm run db:types` (or hand-write; CI's drift check may want its copy).
- `src/modules/collection/ports/collection-repository.ts` (`create` L21): add `duplicate`. Adapter `adapters/supabase/collection-repository.ts`.
- `src/modules/collection/domain/collection.ts` / `validation.ts`: `copyName(name)` (name max `COLLECTION_NAME_MAX`).
- `src/modules/collection/application/collections.ts`: `duplicate(actor, input)` use case (`{ collectionId }`).
- `src/modules/collection/index.ts` (`createCollection` L84): `duplicateCollection`, requesting a post when not copied (same logging).
- `src/app/(tool)/collections/actions.ts` (`deleteCollection` L44 pattern): `duplicateCollection`.
- `src/app/(tool)/collections/_components/collections-table.tsx`: copy icon (lucide `Copy`) left of Rinomina (L294–312), aria-label with the name; `DeleteDialog` L402 is the dialog pattern.
- `src/shared/i18n/it.ts` `collections`: copy for button, dialog, errors.
- **Tests:** `test/db/collection.db.test.ts` (function: copy, summary remap, post copied vs not, deleted case, gone, rights), `application/collections.test.ts`, `domain/collection.test.ts` (`copyName`), `collections-table.test.tsx`, `test/permissions.test.ts`.

## Tasks & Acceptance

**Execution:**
- [x] Migration + db types.
- [x] Port, adapter, `copyName`, use case, index (post request) + tests.
- [x] Action, table button and dialog, copy + tests.

**Acceptance Criteria:**
- Given a duplicated collection, when its editor and downloads are opened, then they show the same pages and texts as the source.
- Given `npm run typecheck`, `lint`, `test`, `test:db` (or CI's `db`) and `build`, when they run, then they pass.

## Implementation Notes

- Do not run `supabase db push`; the migration reaches dev only after CI and the owner's OK.
- **Edits of parts the copy lacks** (a soft-deleted case's, or a client intro whose client has no case left) are not copied: the copy doesn't hold those parts. Brand edits always are; `summary` edits only with a copied (`ready`) post.
- **Consistency:** the writer takes a `for share` lock on the source row (every source writer updates it), so the copy reads one state; the source is never written.
- **Post:** a copied post gets a new `request_id` (any old job of the source's request can't write it); every other column, `requested_at` and `written_at` included, is copied.
- **No case left** (every case soft-deleted): the writer refuses with `INVALID_INPUT` (`caseIds`); the dialog shows the generic failure.
- **db.types.ts** written by hand (no local Docker); CI's drift check may want its generated copy. The DB tests were not run locally (no local Supabase); CI's `db` check runs them.

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Evidence | Route |
|---|---------|---------|----------|-------|
| 1 | DB tests never exercise the summary part-id swap for hidden pages/orders or the part filters (gap) | medium | Only `client_intro` hidden and `brand` order are seeded; removing the swap or filters passes | patch |
| 2 | Copy kept when its post request fails: untested (gap) | medium | Same seam as `createCollection` (already deferred); needs a DB failure seam | defer |
| 3 | Returned version is stale after the post request (blind) | false | `request_collection_post` returns `p_expected_version` without bumping | reject |
| 4 | Copy opens stale when the source holds a deleted case (blind) | low | The source shows the same flag: the copy mirrors it | reject |
| 5 | Dialog has no description (blind) | low | Owner chose title + Duplica / Annulla | reject |
| 6 | No-case-left gets the generic "Riprova" (blind, edge) | low | Needs every case deleted; adds a message branch | reject |
| 7 | `postCopied` unused in the UI (blind) | false | The copy's editor already shows "Stiamo scrivendo il post…" | reject |
| 8 | Name read before the lock: a rename in between (blind) | low | Two-request race; the copy is still correct apart from the name | reject |
| 9 | "(copia) (copia)" on copies of copies (blind) | low | Spec's naming rule; the copy is renamable | reject |
| 10 | Dialog stuck if navigation stalls; no pending label (blind, edge) | low | `router.push` to a known route; rare | reject |
| 11 | UI catch / double-click branches untested (blind) | low | Thin variants of tested paths | reject |
| 12 | Null ids report `detail = 'name'` (blind, edge) | low | The schema validates ids before the call | reject |
| 13 | Lower-case "raccolta" in "La raccolta non esiste più." (blind) | false | Common noun mid-sentence, as elsewhere in `it.ts` | reject |
| 14 | Name cut inside a grapheme cluster (edge) | low | Needs a ~112-char name ending in a ZWJ emoji | reject |
| 15 | A not-ready post isn't copied, so pages differ (edge) | false | Owner-approved rule in the frozen spec; the source shows "Stiamo scrivendo…" too | reject |

## Verification

**Commands:**
- `npm run typecheck && npm run lint && npm test` -- expected: pass.
- `npm run build` -- expected: pass.
