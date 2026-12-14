// Public surface of the collection module (Stories 5.10a, 5.11a). Code outside this module imports only
// this file. The module owns `collection`, `collection_item`, `collection_tag` and
// `collection_event`, and (5.11a) `collection_text_edit`, `collection_hidden_page` and
// `collection_page_order` (AD-1): nobody else writes them. It reaches cases only through the
// case-study module's index, and never copies a case: a collection holds case ids, resolved to
// each case's live approved revision at every read. It also owns `collection_post` (owner,
// 2026-12-01): each collection's AI-written summary post, written by a `generate` job.
import { randomUUID } from "node:crypto";
import type { Actor } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import { readCollectionActivity, type CollectionActivity } from "@/modules/collection/adapters/supabase/collection-activity";
import { createSupabaseCollectionRepository } from "@/modules/collection/adapters/supabase/collection-repository";
import { makeCollectionUseCases, type CollectionDetail, type CollectionDuplicate, type CollectionSummary } from "@/modules/collection/application/collections";
import { makeCollectionEditUseCases, type CollectionEdits, type CollectionEditWrite } from "@/modules/collection/application/edits";
import { makeCollectionPostUseCases, type CollectionPost, type CollectionPostRequestWrite } from "@/modules/collection/application/post";
import type { CollectionPostSource } from "@/modules/generation";
import * as jobs from "@/modules/jobs";
import { it } from "@/shared/i18n/it";
import { log } from "@/shared/log";
import { visibleTo, type CollectionTags, type CollectionWrite } from "@/modules/collection/domain/collection";
import { z } from "zod";
import { err, ok, type Result } from "@/shared/result";

export {
  COLLECTION_ITEMS_MAX,
  COLLECTION_NAME_MAX,
  COLLECTION_TAG_KINDS,
  groupsOf,
} from "@/modules/collection/domain/collection";
export type { CollectionTagKind, CollectionTags, CollectionWrite, ItemGroup } from "@/modules/collection/domain/collection";
export type { CollectionDetail, CollectionDuplicate, CollectionItem, CollectionSummary } from "@/modules/collection/application/collections";
export { COLLECTION_PART_KINDS, COLLECTION_TEXT_MAX } from "@/modules/collection/domain/edits";
export type { CollectionPart, CollectionPartKind, StoredHiddenPage, StoredPageOrder } from "@/modules/collection/domain/edits";
export type { CollectionEdits, CollectionEditWrite, CollectionTextEdit } from "@/modules/collection/application/edits";
export { COLLECTION_POST_STATUSES } from "@/modules/collection/domain/post";
export type { CollectionActivity, CollectionActivityType } from "@/modules/collection/adapters/supabase/collection-activity";
export type { CollectionPostStatus } from "@/modules/collection/domain/post";
export type { CollectionPost, CollectionPostRequestWrite } from "@/modules/collection/application/post";

/**
 * Drafts (owner, 2026-12-14): a collection not yet approved exists only for its creator. Every
 * read and write a person makes on one collection passes here first: another person's draft is
 * `COLLECTION_NOT_FOUND`, as if it weren't there. An id that isn't a uuid is left to the use case.
 */
async function visibleCollection(actor: Actor, input: unknown): Promise<Result<void>> {
  const raw = typeof input === "string" ? input : typeof input === "object" && input !== null && "collectionId" in input ? input.collectionId : null;
  const id = z.uuid().safeParse(raw);
  if (!id.success) return ok(undefined);
  const found = await createSupabaseCollectionRepository().find(id.data.toLowerCase());
  if (!found.ok) return found;
  if (found.value !== null && !visibleTo(found.value, actor.id)) {
    return err({ code: "COLLECTION_NOT_FOUND", message: "No collection with this id.", details: { collectionId: id.data } });
  }
  return ok(undefined);
}

/** Runs `use` only when `actor` may see the collection `input` names. */
async function seen<T>(actor: Actor, input: unknown, run: () => Promise<Result<T>>): Promise<Result<T>> {
  const visible = await visibleCollection(actor, input);
  return visible.ok ? run() : visible;
}

/** Whether `actor` may see collection `collectionId` (approved, or their own draft); an unknown id is left to the caller's read. */
export async function canSeeCollection(actor: Actor, collectionId: unknown): Promise<Result<boolean>> {
  const visible = await visibleCollection(actor, collectionId);
  if (visible.ok) return ok(true);
  return visible.error.code === "COLLECTION_NOT_FOUND" ? ok(false) : visible;
}

/** How many events a collection's *Attività* reads (as a case's). */
const COLLECTION_ACTIVITY_LIMIT = 50;

/**
 * A collection's *Attività* (owner 2026-12-14, laid out as a case's): its milestones, newest
 * first. `COLLECTION_NOT_FOUND` for another person's draft or a malformed id. Call only after
 * `authorize(actor, 'manage collections')`.
 */
export async function listCollectionActivity(viewer: Actor, collectionId: unknown): Promise<Result<CollectionActivity[]>> {
  const id = z.uuid().safeParse(collectionId);
  if (!id.success) return err({ code: "COLLECTION_NOT_FOUND", message: "No collection with this id.", details: { collectionId: String(collectionId) } });
  return seen(viewer, id.data, () => readCollectionActivity(id.data.toLowerCase(), COLLECTION_ACTIVITY_LIMIT));
}

/**
 * The live collections `viewer` can see (approved, or their own drafts) that hold case `caseId`,
 * newest update first: what a case's page lists under *Raccolte* (owner 2026-12-14). Call only
 * after `authorize(actor, 'manage collections')`.
 */
export async function listCollectionsWithCase(viewer: Actor, caseId: string): Promise<Result<{ id: string; name: string; approvedAt: string | null }[]>> {
  const listed = await createSupabaseCollectionRepository().list();
  if (!listed.ok) return listed;
  const wanted = caseId.toLowerCase();
  return ok(
    listed.value
      .filter((c) => visibleTo(c, viewer.id) && c.caseIds.some((id) => id.toLowerCase() === wanted))
      .map(({ id, name, approvedAt }) => ({ id, name, approvedAt })),
  );
}

const collectionUseCases = () =>
  makeCollectionUseCases({
    collections: createSupabaseCollectionRepository(),
    listCases: () => caseStudy.list({}),
    liveRevision: (caseId) => caseStudy.getLiveRevision({ kind: "case", id: caseId }),
    businessLines: caseStudy.BUSINESS_LINES,
  });

/** A client's approved intro document's live revision, or null (none, not approved, or none live). */
async function liveIntroRevision(clientId: string): Promise<Result<caseStudy.CaseStudyRevision | null>> {
  const intro = await caseStudy.getClientIntro(clientId);
  if (!intro.ok) return intro;
  if (intro.value === null || intro.value.approvedRevisionId === null) return { ok: true, value: null };
  return caseStudy.getLiveRevision({ kind: "client_intro", id: intro.value.id });
}

const collectionEditUseCases = () =>
  makeCollectionEditUseCases({
    collections: createSupabaseCollectionRepository(),
    listCases: () => caseStudy.list({}),
    liveRevision: (caseId) => caseStudy.getLiveRevision({ kind: "case", id: caseId }),
    liveIntroRevision,
  });

const collectionPostUseCases = () =>
  makeCollectionPostUseCases({
    collections: createSupabaseCollectionRepository(),
    listCases: () => caseStudy.list({}),
    liveRevision: (caseId) => caseStudy.getLiveRevision({ kind: "case", id: caseId }),
    listClientIndustries: caseStudy.listClientIndustries,
    listClientSectors: caseStudy.listClientSectors,
    businessLineLabel: (line) => (Object.hasOwn(it.businessLines, line) ? it.businessLines[line as keyof typeof it.businessLines] : line),
    enqueue: (job) => jobs.enqueue(job),
    newId: randomUUID,
  });

/**
 * Creates a collection: input `{ name, businessLines, industries, caseIds }` (name trimmed,
 * 1–120 characters; at least one business line from `BUSINESS_LINES` and one industry, a
 * `client_sector` key; 1–200 approved, non-deleted cases, each once, in the order they were
 * selected). Saved in that order with each client's cases gathered where its first selected case
 * was, with one `collection_created` event. Then its summary post is asked for (a `generate`
 * job; owner, 2026-12-01). Returns `{ collectionId, version, caseIds }`. Call only after
 * `authorize(actor, 'manage collections')`. `INVALID_INPUT` (naming the field),
 * `CASE_NOT_COLLECTABLE`; nothing is written on any error. A post that can't be asked for
 * leaves the collection created without one (logged): its page offers to write it.
 */
export async function createCollection(actor: Actor, input: unknown): Promise<Result<CollectionWrite>> {
  const created = await collectionUseCases().create(actor, input);
  if (!created.ok) return created;
  // The request doesn't bump the version: the created collection's version stays the one returned.
  const requested = await collectionPostUseCases().request(actor, created.value.collectionId, created.value.version);
  if (!requested.ok) {
    log.error(`collection post not requested: ${requested.error.code}`, { collectionId: created.value.collectionId });
  }
  return created;
}

/**
 * **Duplica** on the Raccolte list (owner, 2026-12-01): input `{ collectionId }`. An exact copy
 * named "{name} (copia)" (the name cut so the whole fits 120 characters), with the same tags,
 * cases in the same order (a deleted case left out), the collection's own edits and, when ready,
 * its summary post, at version 1 with one `collection_created` event (`duplicatedFrom`). The
 * source is only read. When its post wasn't copied (not ready, or none), the copy's own post is
 * asked for, as on creation: a request that fails is logged and the copy stays. Returns
 * `{ collectionId, version, postCopied }`. Call only after `authorize(actor, 'manage
 * collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`; nothing is written on any error.
 */
export async function duplicateCollection(actor: Actor, input: unknown): Promise<Result<CollectionDuplicate>> {
  const copied = await seen(actor, input, () => collectionUseCases().duplicate(actor, input));
  if (!copied.ok || copied.value.postCopied) return copied;
  const requested = await collectionPostUseCases().request(actor, copied.value.collectionId, copied.value.version);
  if (!requested.ok) {
    log.error(`collection post not requested: ${requested.error.code}`, { collectionId: copied.value.collectionId });
  }
  return copied;
}

/**
 * Every live collection, newest update first: name, tags, the number of its cases not deleted,
 * who created it, and when it changed. Call only after `authorize(actor, 'manage collections')`.
 */
export async function listCollections(viewer: Actor): Promise<Result<CollectionSummary[]>> {
  const listed = await collectionUseCases().list();
  return listed.ok ? ok(listed.value.filter((c) => visibleTo(c, viewer.id))) : listed;
}

/**
 * **Approva** in a collection's configurator (owner, 2026-12-14): input `{ collectionId }`. The
 * creator's draft becomes visible to the whole workspace; approving again changes nothing.
 * Returns `{ collectionId, approvedAt }`. Call only after `authorize(actor, 'manage
 * collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND` (unknown, deleted, another's draft).
 */
export async function approveCollection(actor: Actor, input: unknown): Promise<Result<{ collectionId: string; approvedAt: string }>> {
  const parsed = z.object({ collectionId: z.uuid() }).safeParse(input);
  if (!parsed.success) return err({ code: "INVALID_INPUT", message: "Invalid or missing: collectionId.", details: { fields: ["collectionId"] } });
  const collectionId = parsed.data.collectionId.toLowerCase();
  const approved = await createSupabaseCollectionRepository().approve(collectionId, actor.id);
  return approved.ok ? ok({ collectionId, approvedAt: approved.value }) : approved;
}

/**
 * One live collection with its cases in order, each resolved now to its current record and live
 * approved revision (`revision: null` when it has none any more: "Non disponibile"); a deleted
 * case is left out. Never a working or superseded revision. Call only after
 * `authorize(actor, 'manage collections')`. `COLLECTION_NOT_FOUND` for an unknown, malformed or
 * deleted id.
 */
export function getCollection(collectionId: unknown, viewer?: Actor): Promise<Result<CollectionDetail>> {
  // Without a viewer (the export's own read, after its action checked who asked) every live collection.
  if (viewer === undefined) return collectionUseCases().get(collectionId);
  return seen(viewer, collectionId, () => collectionUseCases().get(collectionId));
}

/**
 * Renames a collection: input `{ collectionId, expectedVersion, name }`, a compare-and-set on its
 * version. Returns `{ collectionId, version, name }`. Call only after `authorize(actor, 'manage
 * collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function renameCollection(actor: Actor, input: unknown): Promise<Result<{ collectionId: string; version: number; name: string }>> {
  return seen(actor, input, () => collectionUseCases().rename(actor, input));
}

/**
 * Replaces a collection's tags: input `{ collectionId, expectedVersion, businessLines,
 * industries }`, at least one of each; a compare-and-set on its version. Call only after
 * `authorize(actor, 'manage collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function retagCollection(actor: Actor, input: unknown): Promise<Result<{ collectionId: string; version: number; tags: CollectionTags }>> {
  return seen(actor, input, () => collectionUseCases().retag(actor, input));
}

/**
 * Soft-deletes a collection: input `{ collectionId }`. It leaves every list and read. Call only
 * after `authorize(actor, 'manage collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`.
 */
export function deleteCollection(actor: Actor, input: unknown): Promise<Result<void>> {
  return seen(actor, input, () => collectionUseCases().remove(actor, input));
}

/**
 * Adds cases to a collection: input `{ collectionId, expectedVersion, caseIds }`; each joins the
 * end of its client's group, or a new group at the end. A compare-and-set on the version. Call
 * only after `authorize(actor, 'manage collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`,
 * `STALE_COLLECTION`, `CASE_NOT_COLLECTABLE`, `COLLECTION_FULL`.
 */
export function addCollectionItems(actor: Actor, input: unknown): Promise<Result<CollectionWrite>> {
  return seen(actor, input, () => collectionUseCases().addItems(actor, input));
}

/**
 * Removes cases from a collection: input `{ collectionId, expectedVersion, caseIds }`. The last
 * case stays (`COLLECTION_LAST_ITEM`). A compare-and-set on the version. Call only after
 * `authorize(actor, 'manage collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function removeCollectionItems(actor: Actor, input: unknown): Promise<Result<CollectionWrite>> {
  return seen(actor, input, () => collectionUseCases().removeItems(actor, input));
}

/**
 * Moves a client's whole group: input `{ collectionId, expectedVersion, clientId, to }`. A
 * compare-and-set on the version. Call only after `authorize(actor, 'manage collections')`.
 * `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function moveCollectionGroup(actor: Actor, input: unknown): Promise<Result<CollectionWrite>> {
  return seen(actor, input, () => collectionUseCases().moveGroup(actor, input));
}

/**
 * Moves one case within its client's group: input `{ collectionId, expectedVersion, caseId, to }`.
 * A compare-and-set on the version. Call only after `authorize(actor, 'manage collections')`.
 * `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function moveCollectionItem(actor: Actor, input: unknown): Promise<Result<CollectionWrite>> {
  return seen(actor, input, () => collectionUseCases().moveItem(actor, input));
}

/**
 * Logs that a file of the collection was handed out (Story 5.10b): input `{ collectionId,
 * exportId, format }`, one `collection_exported` event in `collection_event` (the version is not
 * bumped). Called by the rendering module's collection delivery, after `authorize(actor, 'manage
 * collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`.
 */
export function recordCollectionExported(actor: Actor, input: unknown): Promise<Result<void>> {
  return seen(actor, input, () => collectionUseCases().recordExported(actor, input));
}

/**
 * Story 5.11a: every edit of a live collection (its own words for free texts, hidden pages, page
 * orders), each text edit checked now against its original's hash (`originalChanged`). Never
 * applied to the originals: the page applies them over each part's live approved pages. Call
 * only after `authorize(actor, 'manage collections')`. `COLLECTION_NOT_FOUND`.
 */
export function getCollectionEdits(collectionId: unknown): Promise<Result<CollectionEdits>> {
  return collectionEditUseCases().edits(collectionId);
}

/**
 * Story 5.11a, the collection's words for one free text of a part's page: input `{ collectionId,
 * expectedVersion, part: { kind: "case" | "client_intro", id }, formatId, pageKey, elementId,
 * text }` (at most 5,000 characters). Stored in the collection only, with the hash of the
 * original words; no revision, client or intro is written. The original's own words remove the
 * edit. A compare-and-set on the version. Call only after `authorize(actor, 'manage
 * collections')`. `INVALID_INPUT`, `TEXT_NOT_EDITABLE` (a client or case field, or no text),
 * `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function setCollectionText(actor: Actor, input: unknown): Promise<Result<CollectionEditWrite>> {
  return seen(actor, input, () => collectionEditUseCases().setText(actor, input));
}

/**
 * Story 5.11a, **Ripristina testo originale** / **Usa originale**: input `{ collectionId,
 * expectedVersion, part, formatId, pageKey, elementId }`; the collection's words go. A
 * compare-and-set on the version. Call only after `authorize(actor, 'manage collections')`.
 * `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function restoreCollectionText(actor: Actor, input: unknown): Promise<Result<CollectionEditWrite>> {
  return seen(actor, input, () => collectionEditUseCases().restoreText(actor, input));
}

/**
 * Story 5.11a, **Elimina dalla raccolta** (`hidden: true`) and **Ripristina**: input
 * `{ collectionId, expectedVersion, part, formatId, pageKey, hidden }`. A part keeps at least
 * one page (`COLLECTION_LAST_PAGE`). A compare-and-set on the version. Call only after
 * `authorize(actor, 'manage collections')`. `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function setCollectionPageHidden(actor: Actor, input: unknown): Promise<Result<CollectionEditWrite>> {
  return seen(actor, input, () => collectionEditUseCases().setPageHidden(actor, input));
}

/**
 * Story 5.11a, a part's pages in a new order: input `{ collectionId, expectedVersion, part,
 * formatId, pageKeys }`, every page key of the part's document in that format. A
 * compare-and-set on the version. Call only after `authorize(actor, 'manage collections')`.
 * `INVALID_INPUT`, `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function setCollectionPageOrder(actor: Actor, input: unknown): Promise<Result<CollectionEditWrite>> {
  return seen(actor, input, () => collectionEditUseCases().setPageOrder(actor, input));
}

/**
 * The collection's summary post (owner, 2026-12-01): its status (`generating` | `ready` |
 * `failed`), its document, and the case ids and tags it was written from; null when it has
 * none yet (a collection made before posts). Call only after `authorize(actor, 'manage
 * collections')`. `COLLECTION_NOT_FOUND` for a malformed id.
 */
export function getCollectionPost(collectionId: unknown): Promise<Result<CollectionPost | null>> {
  return collectionPostUseCases().getPost(collectionId);
}

/**
 * **Rigenera post** / **Riprova**: input `{ collectionId, expectedVersion }`, a compare-and-set
 * on the version (not bumped). The post becomes `generating` (its text edits dropped) and a
 * `generate` job is queued; a job that can't be queued leaves it `failed`. Returns
 * `{ collectionId, version }`.
 * Call only after `authorize(actor, 'manage collections')`. `INVALID_INPUT`,
 * `COLLECTION_NOT_FOUND`, `STALE_COLLECTION`.
 */
export function requestCollectionPost(actor: Actor, input: unknown): Promise<Result<CollectionPostRequestWrite>> {
  return seen(actor, input, () => collectionPostUseCases().requestPost(actor, input));
}

/**
 * Worker only (the `generate` job): what a collection's post is written from, text only.
 * `COLLECTION_NOT_FOUND`.
 */
export function getCollectionPostSource(collectionId: string): Promise<Result<CollectionPostSource>> {
  return collectionPostUseCases().getSource(collectionId);
}

/**
 * Worker only (the `generate` job, as the system actor): writes the post of a request. Input
 * `{ collectionId, requestId, doc, caseIds, tags, model, promptVersion }`. `INVALID_INPUT`,
 * `COLLECTION_NOT_FOUND`, `STALE_POST` (a newer request took its place).
 */
export function saveCollectionPost(actor: Actor, input: unknown): Promise<Result<void>> {
  return collectionPostUseCases().savePost(actor, input);
}

/** Worker only: marks the post of a request failed. Input `{ collectionId, requestId, code }`. `INVALID_INPUT`. */
export function failCollectionPost(actor: Actor, input: unknown): Promise<Result<void>> {
  return collectionPostUseCases().failPost(actor, input);
}
