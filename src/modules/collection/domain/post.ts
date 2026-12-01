import { z } from "zod";

/**
 * A collection's summary post (owner, 2026-12-01): one AI-written story of MAC's work across the
 * collection's cases, shown in Video and Carosello instead of the cases' own pages. Stored with
 * the collection (`collection_post`): its document, the case ids and tags it was written from,
 * its status, the model and prompt version. Written in the background by a `generate` job; each
 * request has its own id, so a job of an older request never writes.
 */

export const COLLECTION_POST_STATUSES = ["generating", "ready", "failed"] as const;
export type CollectionPostStatus = (typeof COLLECTION_POST_STATUSES)[number];

/** More event types the writers log (`collection_event.type`). */
export const COLLECTION_POST_EVENTS = {
  requested: "collection_post_requested",
  written: "collection_post_written",
  failed: "collection_post_failed",
} as const;

/** A post as stored; `doc` as read (checked by the use cases). */
export interface StoredCollectionPost {
  status: CollectionPostStatus;
  requestId: string;
  doc: unknown;
  caseIds: string[];
  tags: { businessLines: string[]; industries: string[] };
  model: string | null;
  promptVersion: string | null;
  errorCode: string | null;
  requestedAt: string;
  writtenAt: string | null;
}

const id = () => z.uuid().transform((value) => value.toLowerCase());

/** `requestCollectionPost`'s input (**Rigenera post**, **Riprova**): a compare-and-set on the collection's version. */
export const requestPostInputSchema = z.strictObject({
  collectionId: id(),
  expectedVersion: z.number().int().min(1),
});

/** A stored error code (`collection_post_error_code_check`). */
export const POST_ERROR_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;

/** `failCollectionPost`'s input (the worker). */
export const failPostInputSchema = z.strictObject({
  collectionId: id(),
  requestId: id(),
  code: z.string().regex(POST_ERROR_CODE),
});

/** `saveCollectionPost`'s input (the worker); the document is checked by the use case. */
export const savePostInputSchema = z.strictObject({
  collectionId: id(),
  requestId: id(),
  doc: z.unknown(),
  caseIds: z.array(id()).max(200),
  tags: z.strictObject({
    businessLines: z.array(z.string().min(1).max(48)).max(20),
    industries: z.array(z.string().min(1).max(48)).max(100),
  }),
  model: z.string().min(1).max(200).nullable(),
  promptVersion: z.string().min(1).max(100).nullable(),
});
