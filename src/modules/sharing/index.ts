// Public surface of the sharing module (Stories 5.5–5.7). Code outside this module imports only
// this file. The module owns `share_link` (AD-1): nobody else writes it. It reaches cases only
// through the case-study module's index, and a link never copies a case: `/s/{token}` resolves
// the case's live approved revision at every open.
import type { Actor } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import { createSupabaseShareLinkRepository } from "@/modules/sharing/adapters/supabase/share-link-repository";
import { makeShareLinkUseCases } from "@/modules/sharing/application/share-links";
import { randomBytes } from "node:crypto";
import type { OpenedShareLink, ShareLink, ShareLinkKind } from "@/modules/sharing/domain/share-link";
import type { Result } from "@/shared/result";

export { isShareFormat, LINK_CREATED, LINK_TURNED_OFF, SHARE_FORMATS } from "@/modules/sharing/domain/share-link";
export type { OpenedShareLink, ShareFormat, ShareLink, ShareLinkKind } from "@/modules/sharing/domain/share-link";

const shareLinks = () =>
  makeShareLinkUseCases({
    links: createSupabaseShareLinkRepository(),
    // 24 random bytes (192 bits): 32 URL-safe characters, as `shareTokenSchema` wants.
    newToken: () => randomBytes(24).toString("base64url"),
    recordEvent: caseStudy.recordEvent,
    now: () => new Date(),
  });

/** **Copia link**: input `{ caseId, format }`. Authorize `create link` on an approved case first. */
export function getOrCreateLink(actor: Actor, input: unknown): Promise<Result<ShareLink>> {
  return shareLinks().getOrCreate(actor, input);
}

/** The case's live link to a format, or null: input `{ caseId, format }`. Authorize `create link` first. */
export function findLiveLink(input: unknown): Promise<Result<ShareLink | null>> {
  return shareLinks().findLive(input);
}

/** **Disattiva**: input `{ caseId, format }`. Authorize `turn off link` first. */
export function turnOffLink(actor: Actor, input: unknown): Promise<Result<void>> {
  return shareLinks().turnOff(actor, input);
}

/** A raccolta's **Copia link**: input `{ collectionId, format }`. Authorize `create link` and check the actor may see it first. */
export function getOrCreateCollectionLink(actor: Actor, input: unknown): Promise<Result<ShareLink>> {
  return shareLinks().getOrCreateForCollection(actor, input);
}

/** A raccolta's live link to a format, or null: input `{ collectionId, format }`. */
export function findLiveCollectionLink(input: unknown): Promise<Result<ShareLink | null>> {
  return shareLinks().findLiveForCollection(input);
}

/** A raccolta's **Disattiva**: input `{ collectionId, format }`. Authorize `turn off link` first. */
export function turnOffCollectionLink(actor: Actor, input: unknown): Promise<Result<void>> {
  return shareLinks().turnOffForCollection(actor, input);
}

/** What a token opens, or null. Public: no actor. */
export function openLink(token: unknown): Promise<Result<OpenedShareLink | null>> {
  return shareLinks().open(token);
}

/** Whether a token, live or not, was made for a case or a raccolta; null for an unknown one. Public: no actor. */
export function linkKind(token: unknown): Promise<Result<ShareLinkKind | null>> {
  return shareLinks().kindOf(token);
}
