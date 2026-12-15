import type { OpenedShareLink, ShareFormat, ShareLink } from "@/modules/sharing/domain/share-link";
import type { Result } from "@/shared/result";

export interface ShareLinkRepository {
  /** The live link, or a new one with `token`; `created` says which. */
  getOrCreate(caseId: string, format: ShareFormat, token: string, actorId: string): Promise<Result<ShareLink & { created: boolean }>>;
  /** Turns off the live link; false when there was none. */
  turnOff(caseId: string, format: ShareFormat, actorId: string): Promise<Result<boolean>>;
  findLive(caseId: string, format: ShareFormat): Promise<Result<ShareLink | null>>;
  /** What a live, unexpired token opens; null for an unknown, turned-off or expired one. */
  open(token: string, now: Date): Promise<Result<OpenedShareLink | null>>;
}
