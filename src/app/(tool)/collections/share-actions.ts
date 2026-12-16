"use server";

import { failure, type ActionResult } from "@/app/_lib/action-result";
import { authorize, getActor, type Actor } from "@/modules/access";
import * as collection from "@/modules/collection";
import * as sharing from "@/modules/sharing";
import type { ShareLinkView } from "../case-studies/share-actions";

const view = (link: sharing.ShareLink): ShareLinkView => ({
  path: `/s/${link.token}`,
  createdAt: link.createdAt,
});

const NOT_FOUND = { code: "NOT_FOUND", message: "No collection with this id." } as const;

/** The collection `input` names, when `actor` may see it (another person's draft reads as unknown). */
async function visible(actor: Actor, input: unknown): Promise<ActionResult<null>> {
  const id = typeof input === "object" && input !== null && "collectionId" in input ? input.collectionId : null;
  const seen = await collection.canSeeCollection(actor, id);
  if (!seen.ok) return failure(seen.error);
  return seen.value ? { ok: true, value: null } : failure(NOT_FOUND);
}

/**
 * A raccolta's **Copia link** (owner 2026-12-16, Presentazione only): input `{ collectionId,
 * format }`. Its live link to the format, or a new one. 403 `FORBIDDEN` unless the role may
 * `manage collections` and `create link`; 400 `INVALID_INPUT`; 404 `NOT_FOUND`; 409
 * `NOT_APPROVED` (a draft: checked by the database).
 */
export async function copyCollectionShareLink(input: unknown): Promise<ActionResult<ShareLinkView>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  for (const decision of [authorize(actor.value, "manage collections"), authorize(actor.value, "create link", { status: "approved" })])
    if (!decision.ok) return failure(decision.error);
  const seen = await visible(actor.value, input);
  if (!seen.ok) return seen;
  const link = await sharing.getOrCreateCollectionLink(actor.value, input);
  return link.ok ? { ok: true, value: view(link.value) } : failure(link.error);
}

/** A raccolta's live link to a format, or null, for the popup to open on: input `{ collectionId, format }`. */
export async function getCollectionShareLink(input: unknown): Promise<ActionResult<ShareLinkView | null>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  for (const decision of [authorize(actor.value, "manage collections"), authorize(actor.value, "create link", { status: "approved" })])
    if (!decision.ok) return failure(decision.error);
  const seen = await visible(actor.value, input);
  if (!seen.ok) return seen;
  const link = await sharing.findLiveCollectionLink(input);
  return link.ok ? { ok: true, value: link.value === null ? null : view(link.value) } : failure(link.error);
}

/**
 * A raccolta's **Disattiva**: input `{ collectionId, format }`. The live link stops working ("non
 * più disponibile"); the next Copia link makes a new one. 403 `FORBIDDEN` unless the role may
 * `manage collections` and `turn off link`; 400 `INVALID_INPUT`.
 */
export async function turnOffCollectionShareLink(input: unknown): Promise<ActionResult<null>> {
  const actor = await getActor();
  if (!actor.ok) return failure(actor.error);
  for (const decision of [authorize(actor.value, "manage collections"), authorize(actor.value, "turn off link")])
    if (!decision.ok) return failure(decision.error);
  const seen = await visible(actor.value, input);
  if (!seen.ok) return seen;
  const done = await sharing.turnOffCollectionLink(actor.value, input);
  return done.ok ? { ok: true, value: null } : failure(done.error);
}
