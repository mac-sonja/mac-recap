import type { CollectionTags, StoredCollection } from "@/modules/collection/domain/collection";
import type { StoredCollectionEdits, StoredHiddenPage, StoredPageOrder, StoredTextEdit } from "@/modules/collection/domain/edits";
import type { StoredCollectionPost } from "@/modules/collection/domain/post";
import type { Result } from "@/shared/result";

/**
 * Reads and writes `collection`, `collection_item`, `collection_tag` and `collection_event`
 * (Story 5.10a). Every write goes through a security-definer function and, but for create and
 * delete, is a compare-and-set on the collection's `version`. Implemented by
 * `adapters/supabase/collection-repository.ts`.
 */
export interface CollectionRepository {
  /** Every live (non-deleted) collection, newest update first. `err` only when the read fails. */
  list(): Promise<Result<StoredCollection[]>>;
  /** One live collection; `ok(null)` when unknown or deleted. */
  find(id: string): Promise<Result<StoredCollection | null>>;
  /**
   * Creates a collection with its tags and cases (in order). `err INVALID_INPUT` /
   * `CASE_NOT_COLLECTABLE`; nothing is written on any `err`.
   */
  create(input: { name: string; tags: CollectionTags; caseIds: readonly string[] }, actorId: string): Promise<Result<{ id: string; version: number }>>;
  /**
   * **Duplica**: copies live collection `id` as a new one named `name` (its tags, its non-deleted
   * cases in order, its edits and, when ready, its post), at version 1. The source is only read.
   * `postCopied` false: the copy has no post yet. `err COLLECTION_NOT_FOUND` (unknown or deleted)
   * / `INVALID_INPUT`; nothing is written on any `err`.
   */
  duplicate(id: string, name: string, actorId: string): Promise<Result<{ id: string; version: number; postCopied: boolean }>>;
  /**
   * Replaces the cases (in order) if the version is still `expectedVersion`; returns the new
   * version. `err COLLECTION_NOT_FOUND` / `STALE_COLLECTION` / `INVALID_INPUT` / `CASE_NOT_COLLECTABLE`.
   */
  setItems(
    id: string,
    expectedVersion: number,
    caseIds: readonly string[],
    actorId: string,
    event: { type: string; data: Record<string, unknown> },
  ): Promise<Result<number>>;
  /** Renames it if the version is still `expectedVersion`; returns the new version. */
  rename(id: string, expectedVersion: number, name: string, actorId: string): Promise<Result<number>>;
  /** Replaces its tags if the version is still `expectedVersion`; returns the new version. */
  setTags(id: string, expectedVersion: number, tags: CollectionTags, actorId: string): Promise<Result<number>>;
  /** Soft-deletes it. `err COLLECTION_NOT_FOUND` when unknown or already deleted. */
  softDelete(id: string, actorId: string): Promise<Result<void>>;
  /**
   * **Approva** (owner, 2026-12-14): makes the creator's draft visible to everyone; returns when it
   * was approved (kept when it already was). `err COLLECTION_NOT_FOUND` when unknown, deleted, or
   * another person's draft; `INVALID_INPUT`.
   */
  approve(id: string, actorId: string): Promise<Result<string>>;
  /**
   * Logs one `collection_exported` event (Story 5.10b) at its current version, which it doesn't
   * bump. `err COLLECTION_NOT_FOUND` when unknown or deleted, `INVALID_INPUT`.
   */
  recordExported(id: string, actorId: string, exportId: string, format: string): Promise<Result<void>>;
  /**
   * Story 5.11a: every edit of a collection (text edits, hidden pages, page orders), whatever
   * its parts. `err` only when the read fails.
   */
  edits(id: string): Promise<Result<StoredCollectionEdits>>;
  /**
   * Sets the collection's words for one free text if the version is still `expectedVersion`;
   * returns the new version. `err COLLECTION_NOT_FOUND` / `STALE_COLLECTION` / `INVALID_INPUT`.
   */
  setTextEdit(id: string, expectedVersion: number, edit: StoredTextEdit, actorId: string): Promise<Result<number>>;
  /** Removes the collection's words for one free text (the original shows) if the version is still `expectedVersion`; returns the new version. */
  deleteTextEdit(id: string, expectedVersion: number, text: Omit<StoredTextEdit, "text" | "originalHash">, actorId: string): Promise<Result<number>>;
  /** Hides a page (`hidden`) or shows it again if the version is still `expectedVersion`; returns the new version. */
  setPageHidden(id: string, expectedVersion: number, page: StoredHiddenPage, hidden: boolean, actorId: string): Promise<Result<number>>;
  /** Sets a part's page order in a format if the version is still `expectedVersion`; returns the new version. */
  setPageOrder(id: string, expectedVersion: number, order: StoredPageOrder, actorId: string): Promise<Result<number>>;
  /** The collection's summary post, or `ok(null)` when it has none yet. `err` only when the read fails. */
  post(id: string): Promise<Result<StoredCollectionPost | null>>;
  /**
   * Asks for a new post (request `requestId`) if the version is still `expectedVersion`: the post
   * becomes `generating` and its text edits go. Returns the version (not bumped). `err
   * COLLECTION_NOT_FOUND` / `STALE_COLLECTION` / `INVALID_INPUT`.
   */
  requestPost(id: string, expectedVersion: number, requestId: string, actorId: string): Promise<Result<number>>;
  /**
   * Writes the post of request `requestId` (it becomes `ready`). `err STALE_POST` when a newer
   * request took its place, `COLLECTION_NOT_FOUND`, `INVALID_INPUT`.
   */
  savePost(
    id: string,
    input: {
      requestId: string;
      doc: unknown;
      caseIds: readonly string[];
      tags: { businessLines: readonly string[]; industries: readonly string[] };
      model: string | null;
      promptVersion: string | null;
    },
    actorId: string,
  ): Promise<Result<void>>;
  /** Marks the post of request `requestId` failed with `code`; nothing when a newer request took its place. */
  failPost(id: string, requestId: string, code: string, actorId: string): Promise<Result<void>>;
}
