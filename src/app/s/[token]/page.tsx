import type { Metadata } from "next";
import { boundValuesOf, clientRenderAssetsOf, pagesOfDocument, renderAssetsOf } from "@/app/(wizard)/_lib/configurator-data";
import { collectionSegments } from "@/app/(wizard)/collections/[collectionId]/_components/collection-file";
import { collectionGroupsOf, viewEditsOf } from "@/app/(wizard)/collections/[collectionId]/collection-data";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import * as material from "@/modules/material";
import { CASE_TEMPLATE, clientBrandTitle, NO_BOUND_VALUES, withBrandPages, type FormatId } from "@/modules/rendering";
import * as sharing from "@/modules/sharing";
import { it } from "@/shared/i18n/it";
import { SharedPresentation, type SharedPresentationProps } from "./_components/shared-presentation";

export interface SharedLinkPageProps {
  params: Promise<{ token: string }>;
}

/** Signed file links expire: every open reads afresh. */
export const dynamic = "force-dynamic";

/** Never in a search engine, never the referrer of a click away. */
const BASE_METADATA: Metadata = {
  title: it.share.page.goneTitle,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * What a token shows, or null: a live, unexpired link to a case that is still Approvato, not
 * deleted, and has an approved revision. The live approved revision is resolved now, so an
 * update of the approved version shows at the next open and a working copy never does.
 */
async function resolve(opened: sharing.OpenedShareLink): Promise<SharedPresentationProps | null> {
  if (opened.kind === "collection") return resolveCollection(opened.collectionId, opened.format);
  const { caseId, format } = opened;

  const found = await caseStudy.get(caseId);
  if (!found.ok) {
    if (found.error.code === "NOT_FOUND") return null;
    throw new Error(`Case study could not be loaded: ${found.error.code}`);
  }
  const current = found.value;
  if (current.status !== "approved" || current.approvedRevisionId === null) return null;

  const [revision, info, form, listed] = await Promise.all([
    caseStudy.getLiveRevision({ kind: "case", id: current.id }),
    caseStudy.getClientInfoForCase(current.id),
    material.getDetailsForm({ caseId: current.id }),
    material.listAssets({ caseId: current.id }),
  ]);
  if (!revision.ok) throw new Error(`Revision could not be loaded: ${revision.error.code}`);
  if (revision.value === null) return null;
  if (!info.ok) throw new Error(`Client info could not be loaded: ${info.error.code}`);
  if (!form.ok) throw new Error(`Details could not be loaded: ${form.error.code}`);
  if (!listed.ok) throw new Error(`Material could not be loaded: ${listed.error.code}`);

  const [client, caseAssets, clientMaterial] = await Promise.all([
    caseStudy.getClient(info.value.clientId),
    // Display renditions, by short-lived signed links, never the originals of photos.
    renderAssetsOf(listed.value, (assetId, spec) => material.getRendition(assetId, spec), material.getVideoOriginal),
    caseStudy.listClientMaterial({ clientId: info.value.clientId }),
  ]);
  if (!client.ok) throw new Error(`Client could not be loaded: ${client.error.code}`);
  const clientAssets = clientMaterial.ok
    ? await clientRenderAssetsOf(clientMaterial.value, (assetId, spec) => material.getClientRendition(assetId, spec), material.getClientVideoOriginal)
    : {};

  const doc = revision.value.doc;
  const values = boundValuesOf(current, info.value, client.value.logoUrl, form.value);
  // MAC's intro reads "MAC per" the client, as in its downloaded file.
  const formats = pagesOfDocument(doc.formats);
  const pages = withBrandPages(format, formats[format], clientBrandTitle(values.client.name));
  if (pages.length === 0) return null;
  return {
    name: current.name,
    formatId: format,
    template: doc.template ?? CASE_TEMPLATE,
    pages,
    assets: { ...caseAssets, ...clientAssets },
    values,
  };
}

/**
 * A raccolta's link (owner 2026-12-16): its Presentazione as the raccolta's page draws it now (its
 * cases' live approved revisions, the raccolta's own edits laid over, MAC's intro and outro), or
 * null when the raccolta was deleted, is not approved, or has no page to show.
 */
async function resolveCollection(collectionId: string, format: FormatId): Promise<SharedPresentationProps | null> {
  const found = await collection.getCollection(collectionId);
  if (!found.ok) {
    if (found.error.code === "COLLECTION_NOT_FOUND") return null;
    throw new Error(`Collection could not be loaded: ${found.error.code}`);
  }
  const detail = found.value;
  if (detail.approvedAt === null) return null;
  const sectors = await caseStudy.listClientSectors();
  const [drawn, edits] = await Promise.all([collectionGroupsOf(detail, sectors.ok ? sectors.value : []), collection.getCollectionEdits(detail.id)]);
  if (!drawn.ok) throw new Error(`Collection cases could not be loaded: ${drawn.error.code}`);
  if (!edits.ok) throw new Error(`Collection edits could not be loaded: ${edits.error.code}`);

  const segments = collectionSegments(drawn.value.groups, format, viewEditsOf(edits.value));
  const pages = segments.flatMap((segment) => segment.pages);
  if (pages.length === 0) return null;
  // Each page draws with its own part's template and values (a case's, a client intro's, MAC's).
  const parts = Object.fromEntries(segments.flatMap((segment) => segment.pages.map((page) => [page.pageKey, { template: segment.template, values: segment.values }] as const)));
  return {
    name: detail.name,
    formatId: format,
    template: CASE_TEMPLATE,
    pages,
    assets: drawn.value.assets,
    values: NO_BOUND_VALUES,
    parts,
  };
}

/** The opened link's name for the tab: the case's or the raccolta's, while it can be shown. */
async function titleOf(opened: sharing.OpenedShareLink): Promise<string | null> {
  if (opened.kind === "collection") {
    const found = await collection.getCollection(opened.collectionId);
    return found.ok && found.value.approvedAt !== null ? found.value.name : null;
  }
  const found = await caseStudy.get(opened.caseId);
  return found.ok && found.value.status === "approved" ? found.value.name : null;
}

/**
 * The "no longer available" title: a raccolta's when the token was made for one (live but not
 * shown, turned off or expired, owner 2026-12-16), a case's otherwise (an unknown token too).
 */
async function goneTitleOf(token: string, opened: sharing.OpenedShareLink | null): Promise<string> {
  const kind = opened !== null ? opened.kind : await sharing.linkKind(token).then((found) => (found.ok ? found.value : null));
  return kind === "collection" ? it.share.page.collectionGoneTitle : it.share.page.goneTitle;
}

export async function generateMetadata({ params }: SharedLinkPageProps): Promise<Metadata> {
  const { token } = await params;
  const opened = await sharing.openLink(token);
  if (!opened.ok) return BASE_METADATA;
  const title = opened.value === null ? null : await titleOf(opened.value);
  return { ...BASE_METADATA, title: title ?? (await goneTitleOf(token, opened.value)) };
}

/**
 * A shared link (Stories 5.6, 5.7): open to anyone with it, no sign-in (the proxy lets `/s/`
 * through), no app chrome. A live link shows its format of the case's live approved revision
 * (or of a raccolta, owner 2026-12-16), read-only, with the same renderer as the app. An unknown,
 * turned-off or expired link, or one whose case or raccolta can't be shown any more, says so,
 * naming a raccolta when the link was made for one.
 */
export default async function SharedLinkPage({ params }: SharedLinkPageProps) {
  const { token } = await params;
  const opened = await sharing.openLink(token);
  if (!opened.ok) throw new Error(`Share link could not be opened: ${opened.error.code}`);
  const shown = opened.value === null ? null : await resolve(opened.value);
  if (shown === null) {
    const goneTitle = await goneTitleOf(token, opened.value);
    return (
      <main className="grid min-h-dvh place-items-center bg-surface px-6">
        <div className="flex max-w-md flex-col gap-3 text-center">
          <h1 className="font-display text-2xl font-semibold text-foreground-strong">{goneTitle}</h1>
          <p className="font-label text-sm text-foreground-muted">{it.share.page.goneBody}</p>
        </div>
      </main>
    );
  }
  return <SharedPresentation {...shown} />;
}
