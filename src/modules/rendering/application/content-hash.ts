import { createHash } from "node:crypto";
import type { EffectivePartEdits } from "@/modules/rendering/collection-edits";
import {
  bundleHashInput,
  collectionHashInput,
  collectionPostHashInput,
  contentHashInput,
  packHashInput,
  type ExportCollection,
  type ExportCollectionPost,
  type ExportFormatId,
  type ExportPartContent,
  type PackClient,
} from "@/modules/rendering/domain/export";

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * An export's content hash (Story 5.3): the sha256 (64 hex characters) of
 * `contentHashInput`. The same hash reuses the stored file; any change to a part's
 * revision, client info or bound case fields, to the parts' order or to the format
 * gives a new one, so the next export renders again.
 */
export function contentHash(parts: readonly ExportPartContent[], format: ExportFormatId): string {
  return sha256(contentHashInput(parts, format));
}

/**
 * A bundle's content hash (Story 5.4): the sha256 of `bundleHashInput`, its formats
 * (sorted) with their own content hashes, `EXPORT_RENDER_VERSION` and the names of the
 * files inside (they carry the case's code and name).
 */
export function bundleHash(formats: readonly { format: ExportFormatId; contentHash: string }[], entryNames: readonly string[]): string {
  return sha256(bundleHashInput(formats, entryNames));
}

/**
 * A client pack's content hash (Story 5.9a): the sha256 of `packHashInput`, the client and
 * every part (subject, approved revision, bound values) in the pack's order, and the format.
 */
export function packHash(client: PackClient, parts: readonly ExportPartContent[], format: ExportFormatId): string {
  return sha256(packHashInput(client, parts, format));
}

/**
 * A collection's content hash (Story 5.10b): the sha256 of `collectionHashInput`, the
 * collection's id and name and every part (subject, approved revision, bound values) in the
 * file's order, the format, and (Story 5.11b) the collection's edits that take effect in it.
 */
export function collectionHash(
  collection: ExportCollection,
  parts: readonly ExportPartContent[],
  format: ExportFormatId,
  edits: readonly EffectivePartEdits[] = [],
): string {
  return sha256(collectionHashInput(collection, parts, format, edits));
}

/**
 * A collection's Carosello content hash (owner, 2026-12-01): the sha256 of
 * `collectionPostHashInput`, the collection, its summary post (written time, document, source
 * cases), the format and the post's edits that take effect. A regenerated or edited post gives
 * another one.
 */
export function collectionPostHash(
  collection: ExportCollection,
  post: ExportCollectionPost,
  format: ExportFormatId,
  edits: EffectivePartEdits | null,
): string {
  return sha256(collectionPostHashInput(collection, post, format, edits));
}
