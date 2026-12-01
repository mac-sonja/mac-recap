---
title: 'Esporta in the configurator of an approved case; Salva le modifiche'
type: 'feature'
created: '2026-11-30'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Opening an Approvato case in the configurator gives no way to export it; people have to go back to the case page. The button that puts a copy's edits online reads **Aggiorna la versione approvata**, which the owner wants as **Salva le modifiche**.

**Approach:** On an Approvato case's configurator, with no pending copy, the top bar's right side shows **Esporta** (the same export pill and dialog as a Raccolta's, wired to the case's export actions). Editing starts a copy: Esporta hides and **Scarta le modifiche** / **Salva le modifiche** show. Once saved (or discarded) the page reloads with no copy and Esporta is visible again. The rename covers the button, its confirm dialog, banner and toast, wording kept consistent ("salvi le modifiche").

Decisions recorded by the agent (user would barely notice): Esporta only on cases, not on an approved client intro or client file (no single-intro export exists); a person without the `export` permission sees the pill with an inactive confirm, as on the case page.

</frozen-after-approval>

## Implementation Notes

- Switched to an `exportCase` data prop (not a ReactNode) so the dialog ticks the format in view, as on a Raccolta.
- New client wrapper `CaseExportButton` (case-studies/_components) builds the `DownloadButton` with `caseDownload` and `actionLabel` Esporta; the server page can't pass the handler functions itself.
- `TopBar` gets `exportAction`; it stays mounted and is `hidden` while a copy is pending, so an export already running isn't dropped by the first edit.
- Esporta needs `approvedRevisionId` (older approved cases have nothing to export).
- Not checked in a browser: the worktree has no `.env.local`.

## Review Triage Log

- medium — first edit unmounted Esporta and dropped a running export's wait → patched (kept mounted, hidden).
- low — page comment sat above the wrong prop → patched.
- medium — approved case with no approved revision showed Esporta → patched (gate on `approvedRevisionId`).
- low (deferred to owner) — autosave says *Salvato* while the button says *Salva le modifiche*; could read as "already online". Owner's wording; raised in the summary.
- false — pill size off in the top bar: the Raccolta top bar uses the same `DownloadButton` pill; the owner asked for "just like Raccolte".
- false — "Esporta" vs "Scarica" naming: Esporta is the owner's explicit ask.
- low rejected — no-permission user gets an inactive confirm: same behaviour as the case page today.
- low rejected — data prop vs ReactNode pattern: needed for the format in view.
- low rejected — historic doc comments/test titles still say Aggiorna: comments only.
- low rejected — more unit tests for show/hide in the client: page tests cover both states and the old-case gate.
