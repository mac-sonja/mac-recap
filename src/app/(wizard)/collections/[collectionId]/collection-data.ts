import * as caseStudy from "@/modules/case-study";
import type { ClientDetail, ClientSector } from "@/modules/case-study";
import { groupsOf, type CollectionDetail, type CollectionEdits, type CollectionItem, type CollectionPost } from "@/modules/collection";
import { NO_BOUND_VALUES } from "@/modules/rendering";
import * as material from "@/modules/material";
import type { RenderAsset } from "@/modules/rendering";
import { log } from "@/shared/log";
import { ok, type Result } from "@/shared/result";
import { CLIENT_INTRO_ENABLED } from "@/shared/features";
import { approvedCandidates } from "@/app/(tool)/collections/_lib/candidates";
import { boundValuesOf, clientBoundValuesOf, clientRenderAssetsOf, pagesOfDocument, renderAssetsOf } from "@/app/(wizard)/_lib/configurator-data";
import { NO_POST, type CollectionCandidate, type CollectionCase, type CollectionGroup, type PartPages, type ViewEdits, type ViewPost } from "./_components/collection-file";

// Story 5.10a, server only: a collection's groups and pages for its page. Each case is read from
// its live approved revision (`getLiveRevision`, never a working or superseded one) and each
// client's info as it is now: nothing is copied. The caller has authorized `manage collections`.

/** The collection's cases in groups, one per client, in order: the module's own grouping (`groupsOf`), so the page's group places are the ones a move names. */
function groupItems(items: readonly CollectionItem[]): { clientId: string; items: CollectionItem[] }[] {
  const byCase = new Map(items.map((item) => [item.case.id, item]));
  return groupsOf(items.map((item) => ({ caseId: item.case.id, clientId: item.case.client.id }))).map((group) => ({
    clientId: group.clientId,
    items: group.caseIds.map((caseId) => byCase.get(caseId)!),
  }));
}

/** A client's approved intro document as a part, or null (none approved, or not readable: logged). */
async function introOf(client: ClientDetail, sector: string): Promise<PartPages | null> {
  // The client intro is set aside: each case keeps its own intro and closing.
  if (!CLIENT_INTRO_ENABLED) return null;
  const intro = await caseStudy.getClientIntro(client.id);
  if (!intro.ok) {
    log.warn(`collection intro not read: ${intro.error.code}`, { clientId: client.id });
    return null;
  }
  if (intro.value === null || intro.value.approvedRevisionId === null) return null;
  const live = await caseStudy.getLiveRevision({ kind: "client_intro", id: intro.value.id });
  if (!live.ok) {
    log.warn(`collection intro revision not read: ${live.error.code}`, { clientId: client.id });
    return null;
  }
  if (live.value === null) return null;
  return { template: live.value.doc.template, formats: pagesOfDocument(live.value.doc.formats), values: clientBoundValuesOf(client, sector) };
}

/** A case's pages and render assets from its live revision; null when it can't be drawn (logged): it shows "Non disponibile". */
async function caseOf(item: CollectionItem, client: ClientDetail): Promise<{ part: PartPages; assets: Record<string, RenderAsset> } | null> {
  const revision = item.revision;
  if (revision === null) return null;
  const caseId = item.case.id;
  try {
    const [info, form, listed] = await Promise.all([caseStudy.getClientInfoForCase(caseId), material.getDetailsForm({ caseId }), material.listAssets({ caseId })]);
    const failed = !info.ok ? info.error : !form.ok ? form.error : !listed.ok ? listed.error : null;
    if (!info.ok || !form.ok || !listed.ok) {
      log.warn(`collection case not read: ${failed?.code}: ${failed?.message}`, { caseId });
      return null;
    }
    const assets = await renderAssetsOf(listed.value, (assetId, spec) => material.getRendition(assetId, spec), material.getVideoOriginal);
    return {
      part: { template: revision.doc.template, formats: pagesOfDocument(revision.doc.formats), values: boundValuesOf(item.case, info.value, client.logoUrl, form.value) },
      assets,
    };
  } catch (error) {
    log.warn(`collection case not read: threw: ${error instanceof Error ? error.message : "unknown"}`, { caseId });
    return null;
  }
}

/**
 * The collection's groups (one per client, each client's cases in order) and every render asset
 * their pages draw: each available case's own files and its client's. A client's approved intro
 * is read when 2 or more of its cases can be drawn (only then does it show). `err` only when a
 * client can't be read.
 */
export async function collectionGroupsOf(
  detail: CollectionDetail,
  sectors: readonly ClientSector[],
): Promise<Result<{ groups: CollectionGroup[]; assets: Record<string, RenderAsset> }>> {
  const assets: Record<string, RenderAsset> = {};
  const grouped = groupItems(detail.items);
  const read = await Promise.all(
    grouped.map(async ({ clientId, items }) => {
      const client = await caseStudy.getClient(clientId);
      if (!client.ok) return client;
      const sector = sectors.find((s) => s.key === client.value.industry)?.label ?? client.value.industry ?? "";
      const cases = await Promise.all(items.map((item) => caseOf(item, client.value)));
      const drawn = cases.filter((c) => c !== null).length;
      const [intro, clientMaterial] = await Promise.all([
        drawn >= 2 ? introOf(client.value, sector) : Promise.resolve(null),
        caseStudy.listClientMaterial({ clientId }),
      ]);
      // A case or the intro may show the client's images and videos; without them their cells stay empty.
      const clientAssets = clientMaterial.ok ? await clientRenderAssetsOf(clientMaterial.value, (assetId, spec) => material.getClientRendition(assetId, spec), material.getClientVideoOriginal) : {};
      Object.assign(assets, clientAssets, ...cases.map((c) => c?.assets ?? {}));
      const group: CollectionGroup = {
        clientId,
        clientName: client.value.name,
        intro,
        cases: items.map((item, i): CollectionCase => ({ caseId: item.case.id, name: item.case.name, code: item.case.code, part: cases[i]?.part ?? null })),
      };
      return ok(group);
    }),
  );
  const groups: CollectionGroup[] = [];
  for (const group of read) {
    if (!group.ok) return group;
    groups.push(group.value);
  }
  return ok({ groups, assets });
}

/**
 * The approved cases **Aggiungi casi** may offer: every approved, non-deleted case not in the
 * collection, newest update first, each with its client's industry (for the tag suggestions). A
 * failed industry read offers them without it (logged).
 */
export async function candidatesOf(detail: CollectionDetail): Promise<Result<CollectionCandidate[]>> {
  const approved = await approvedCandidates();
  if (!approved.ok) return approved;
  const inside = new Set(detail.items.map((i) => i.case.id.toLowerCase()));
  return ok(approved.value.filter((c) => !inside.has(c.id.toLowerCase())));
}

/**
 * Story 5.10b, what **Esporta** puts in the file: the cases with a live approved revision, and
 * the "Non disponibile" ones (no approved revision any more) it leaves out. A deleted case has
 * already left the collection.
 */
export function exportCountsOf(detail: CollectionDetail): { available: number; unavailable: number } {
  const available = detail.items.filter((item) => item.revision !== null).length;
  return { available, unavailable: detail.items.length - available };
}

/**
 * Story 5.11a, the collection's own edits as its page applies them: each keyed by its part
 * (`case:{caseId}`, `client_intro:{clientId}`).
 */
export function viewEditsOf(edits: CollectionEdits): ViewEdits {
  const keyOf = (part: { kind: string; id: string }) => `${part.kind}:${part.id}`;
  return {
    texts: edits.textEdits.map(({ part, ...rest }) => ({ partKey: keyOf(part), ...rest })),
    hidden: edits.hiddenPages.map(({ part, ...rest }) => ({ partKey: keyOf(part), ...rest })),
    orders: edits.pageOrders.map(({ part, ...rest }) => ({ partKey: keyOf(part), ...rest })),
  };
}

/**
 * The collection's summary post as its page reads it (owner, 2026-12-01): its status, its pages
 * (a ready post's, drawn with no bound values: it reads no client or case field) and what it was
 * written from. A collection made before posts has none (`missing`).
 */
export function viewPostOf(post: CollectionPost | null): ViewPost {
  if (post === null) return NO_POST;
  const part: PartPages | null =
    post.status === "ready" && post.doc !== null
      ? { template: post.doc.template, formats: pagesOfDocument(post.doc.formats), values: NO_BOUND_VALUES }
      : null;
  const written = post.writtenAt !== null && post.doc !== null;
  return { status: part === null && post.status === "ready" ? "failed" : post.status, part, source: written ? post.source : null, requestedAt: post.requestedAt };
}
