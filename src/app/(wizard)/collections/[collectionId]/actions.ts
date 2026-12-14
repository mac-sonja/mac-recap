"use server";

import { failure, type ActionResult } from "@/app/_lib/action-result";
import type { AppError } from "@/shared/result";
import { authorize, getActor, type Actor } from "@/modules/access";
import * as collection from "@/modules/collection";
import * as rendering from "@/modules/rendering/server";
import type { ExportTicket, PreparedExport } from "@/modules/rendering/server";
import { kickAiJobs } from "@/server/ai-jobs";

// Story 5.10a: one collection's Pagine panel and top bar; 5.11a: its own text edits, hidden
// pages and page orders. Every change is a compare-and-set on
// the collection's `version` (`expectedVersion`); a stale one is 409 `STALE_COLLECTION` and
// writes nothing. Every role may manage every collection (`manage collections`).

/**
 * Moves a client's whole group: input `{ collectionId, expectedVersion, clientId, to }`. Returns
 * `{ collectionId, version, caseIds }`. 403 `FORBIDDEN`; 400 `INVALID_INPUT`; 404
 * `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`.
 */
export async function moveCollectionGroup(input: unknown): Promise<ActionResult<collection.CollectionWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.moveCollectionGroup(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * Moves one case within its client's group: input `{ collectionId, expectedVersion, caseId, to }`.
 * 403 `FORBIDDEN`; 400 `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`.
 */
export async function moveCollectionItem(input: unknown): Promise<ActionResult<collection.CollectionWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.moveCollectionItem(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * **Aggiungi casi**: input `{ collectionId, expectedVersion, caseIds }`. 403 `FORBIDDEN`; 400
 * `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`, `CASE_NOT_COLLECTABLE`,
 * `COLLECTION_FULL`.
 */
export async function addCollectionItems(input: unknown): Promise<ActionResult<collection.CollectionWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.addCollectionItems(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * **Rimuovi dalla raccolta**: input `{ collectionId, expectedVersion, caseIds }`. 403
 * `FORBIDDEN`; 400 `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`,
 * `COLLECTION_LAST_ITEM` (a collection keeps at least one case).
 */
export async function removeCollectionItems(input: unknown): Promise<ActionResult<collection.CollectionWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.removeCollectionItems(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * The top bar's tags: input `{ collectionId, expectedVersion, businessLines, industries }`.
 * 403 `FORBIDDEN`; 400 `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`.
 */
export async function retagCollection(input: unknown): Promise<ActionResult<{ collectionId: string; version: number; tags: collection.CollectionTags }>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.retagCollection(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * Story 5.11a, double-click a free text and type: the collection's own words, stored in the
 * collection only (no revision, client or intro is written). Input `{ collectionId,
 * expectedVersion, part: { kind, id }, formatId, pageKey, elementId, text }`. Every role. 403
 * `FORBIDDEN`; 400 `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`,
 * `TEXT_NOT_EDITABLE`.
 */
export async function setCollectionText(input: unknown): Promise<ActionResult<collection.CollectionEditWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.setCollectionText(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * Story 5.11a, **Ripristina testo originale** / **Usa originale**: input `{ collectionId,
 * expectedVersion, part, formatId, pageKey, elementId }`. 403 `FORBIDDEN`; 400 `INVALID_INPUT`;
 * 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`.
 */
export async function restoreCollectionText(input: unknown): Promise<ActionResult<collection.CollectionEditWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.restoreCollectionText(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * Story 5.11a, **Elimina dalla raccolta** (`hidden: true`) and **Ripristina** on a page: input
 * `{ collectionId, expectedVersion, part, formatId, pageKey, hidden }`. 403 `FORBIDDEN`; 400
 * `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`, `COLLECTION_LAST_PAGE`.
 */
export async function setCollectionPageHidden(input: unknown): Promise<ActionResult<collection.CollectionEditWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.setCollectionPageHidden(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * Story 5.11a, a part's pages moved: input `{ collectionId, expectedVersion, part, formatId,
 * pageKeys }`. 403 `FORBIDDEN`; 400 `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`.
 */
export async function setCollectionPageOrder(input: unknown): Promise<ActionResult<collection.CollectionEditWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.setCollectionPageOrder(actor.value, input);
  return done.ok ? { ok: true, value: done.value } : failure(done.error);
}

/**
 * **Rigenera post**, **Riprova** and **Scrivi il post** (owner, 2026-12-01): a new summary post
 * for Video and Carosello, written in the background from the collection's cases and tags; its
 * text edits are dropped. Input `{ collectionId, expectedVersion }`. Every role. 403 `FORBIDDEN`;
 * 400 `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`; 409 `STALE_COLLECTION`.
 */
export async function regenerateCollectionPost(input: unknown): Promise<ActionResult<collection.CollectionPostRequestWrite>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const done = await collection.requestCollectionPost(actor.value, input);
  if (!done.ok) return failure(done.error);
  // The post is written by the web app after the response (AD-10 amended).
  kickAiJobs();
  return { ok: true, value: done.value };
}

/**
 * **Esporta** on a collection (Story 5.10b): input `{ collectionId, formats }`. Builds the
 * collection's file from live approved revisions, per client group in its order (a client's
 * approved intro and closing wrap its cases only with 2 or more of them; a "Non disponibile" case
 * is left out); when the same file was exported before, returns `{ status: "ready", url,
 * fileName }` at once (with a `collection_exported` event), otherwise enqueues an `export` job and
 * returns `{ status: "pending", jobId }`. Web requests never render. Every role (`manage
 * collections`, owner 2026-11-10: admin included). 403 `FORBIDDEN`; 400 `INVALID_INPUT`,
 * `FORMAT_NOT_EXPORTABLE`, `FORMAT_NOT_IN_REVISION`; 404 `COLLECTION_NOT_FOUND`; 409
 * `NOT_APPROVED` (no available case), `POST_NOT_READY` (Carosello alone while the summary post
 * is generating, failed or missing). Carosello draws the summary post with the collection's edits
 * (owner, 2026-12-01); asked for with another format while the post isn't ready, it is left out
 * and the ticket says so (`leftOut: ["carosello_1_1"]`). Nothing is enqueued on any error.
 */
export async function requestCollectionExport(input: unknown): Promise<ActionResult<ExportTicket>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  // What is exported is always approved: the module checks every part has an approved revision.
  const approved = authorize(actor.value, "export", { status: "approved" });
  if (!approved.ok) return failure(approved.error);
  const hidden = await draftOfAnother(actor.value, input);
  if (hidden !== null) return failure(hidden);
  const requested = await rendering.requestCollection(actor.value, input);
  return requested.ok ? requested : failure(requested.error);
}

/**
 * Where a collection's **Esporta** stands (Story 5.10b), polled every 2 s: input
 * `{ collectionId, jobId }`. `pending`, `failed`, or `ready` with the signed link (and a
 * `collection_exported` event). 403 `FORBIDDEN`; 400 `INVALID_INPUT`; 404 `NOT_FOUND`,
 * `COLLECTION_NOT_FOUND`; 409 `NOT_APPROVED`, `EXPORT_STALE` (the collection changed since).
 */
export async function getCollectionExportStatus(input: unknown): Promise<ActionResult<ExportTicket>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const approved = authorize(actor.value, "export", { status: "approved" });
  if (!approved.ok) return failure(approved.error);
  const hidden = await draftOfAnother(actor.value, input);
  if (hidden !== null) return failure(hidden);
  const status = await rendering.collectionStatus(actor.value, input);
  return status.ok ? status : failure(status.error);
}

/**
 * **Esporta** on a collection, made in the browser (owner 2026-12-11): input as
 * `requestCollectionExport`, authorized the same way. Its pages' HTML and their files'
 * short-lived links (`leftOut` as there); nothing is stored or enqueued.
 */
export async function prepareCollectionExport(input: unknown): Promise<ActionResult<PreparedExport>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const approved = authorize(actor.value, "export", { status: "approved" });
  if (!approved.ok) return failure(approved.error);
  const hidden = await draftOfAnother(actor.value, input);
  if (hidden !== null) return failure(hidden);
  const prepared = await rendering.prepareCollection(input);
  return prepared.ok ? prepared : failure(prepared.error);
}

/** Another person's draft collection (owner, 2026-12-14) is not exported: `COLLECTION_NOT_FOUND`, or null to go on. */
async function draftOfAnother(actor: Actor, input: unknown): Promise<AppError | null> {
  const id = typeof input === "object" && input !== null && "collectionId" in input ? input.collectionId : null;
  const seen = await collection.canSeeCollection(actor, id);
  if (!seen.ok) return seen.error;
  return seen.value === false ? { code: "COLLECTION_NOT_FOUND", message: "No collection with this id." } : null;
}

/**
 * **Approva** in a collection's configurator (owner, 2026-12-14): input `{ collectionId }`. The
 * creator's draft becomes visible to everyone in the workspace. Returns `{ collectionId,
 * approvedAt }`. 403 `FORBIDDEN`; 400 `INVALID_INPUT`; 404 `COLLECTION_NOT_FOUND`.
 */
export async function approveCollection(input: unknown): Promise<ActionResult<{ collectionId: string; approvedAt: string }>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "manage collections");
  if (!decision.ok) return failure(decision.error);
  const approved = await collection.approveCollection(actor.value, input);
  return approved.ok ? { ok: true, value: approved.value } : failure(approved.error);
}
