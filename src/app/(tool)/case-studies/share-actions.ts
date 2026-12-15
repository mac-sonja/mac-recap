"use server";

import { failure, type ActionResult } from "@/app/_lib/action-result";
import { authorize, getActor } from "@/modules/access";
import * as sharing from "@/modules/sharing";

/** A link as the Copia link popup gets it: the path `/s/{token}` (the browser adds its own origin). */
export interface ShareLinkView {
  path: string;
  createdAt: string;
}

const view = (link: sharing.ShareLink): ShareLinkView => ({
  path: `/s/${link.token}`,
  createdAt: link.createdAt,
});

/**
 * **Copia link** on an approved case (Story 5.5, owner 2026-12-15: Presentazione only): input
 * `{ caseId, format }`. The case's live link to the format, or a new one. 403 `FORBIDDEN` unless
 * the role may `create link` on an approved case; 400 `INVALID_INPUT`; 404 `NOT_FOUND`; 409
 * `NOT_APPROVED` (checked again by the database, whatever the role).
 */
export async function copyShareLink(input: unknown): Promise<ActionResult<ShareLinkView>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "create link", {
    status: "approved",
  });
  if (!decision.ok) return failure(decision.error);
  const link = await sharing.getOrCreateLink(actor.value, input);
  return link.ok ? { ok: true, value: view(link.value) } : failure(link.error);
}

/** The case's live link to a format, or null, for the popup to open on: input `{ caseId, format }`. */
export async function getShareLink(input: unknown): Promise<ActionResult<ShareLinkView | null>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "create link", {
    status: "approved",
  });
  if (!decision.ok) return failure(decision.error);
  const link = await sharing.findLiveLink(input);
  return link.ok ? { ok: true, value: link.value === null ? null : view(link.value) } : failure(link.error);
}

/**
 * **Disattiva** (Story 5.7): input `{ caseId, format }`. The live link stops working ("non più
 * disponibile"); the next Copia link makes a new one. 403 `FORBIDDEN` unless the role may
 * `turn off link`; 400 `INVALID_INPUT`.
 */
export async function turnOffShareLink(input: unknown): Promise<ActionResult<null>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  const decision = authorize(actor.value, "turn off link");
  if (!decision.ok) return failure(decision.error);
  const done = await sharing.turnOffLink(actor.value, input);
  return done.ok ? { ok: true, value: null } : failure(done.error);
}
