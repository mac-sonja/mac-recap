import type { OpenedShareLink, ShareFormat, ShareLink, ShareLinkKind } from "@/modules/sharing/domain/share-link";
import type { Result } from "@/shared/result";

export interface ShareLinkRepository {
  /** The live link, or a new one with `token`; `created` says which. */
  getOrCreate(caseId: string, format: ShareFormat, token: string, actorId: string): Promise<Result<ShareLink & { created: boolean }>>;
  /** Turns off the live link; false when there was none. */
  turnOff(caseId: string, format: ShareFormat, actorId: string): Promise<Result<boolean>>;
  findLive(caseId: string, format: ShareFormat): Promise<Result<ShareLink | null>>;
  /** As `getOrCreate`, for a collection (owner 2026-12-16). */
  getOrCreateForCollection(collectionId: string, format: ShareFormat, token: string, actorId: string): Promise<Result<ShareLink & { created: boolean }>>;
  /** As `turnOff`, for a collection. */
  turnOffForCollection(collectionId: string, format: ShareFormat, actorId: string): Promise<Result<boolean>>;
  /** As `findLive`, for a collection. */
  findLiveForCollection(collectionId: string, format: ShareFormat): Promise<Result<ShareLink | null>>;
  /** What a live, unexpired token opens; null for an unknown, turned-off or expired one. */
  open(token: string, now: Date): Promise<Result<OpenedShareLink | null>>;
  /** Whether a token, live or not (turned off, expired), was made for a case or a collection; null for an unknown one. */
  kindOf(token: string): Promise<Result<ShareLinkKind | null>>;
}
