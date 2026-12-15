import type { Metadata } from "next";
import { boundValuesOf, clientRenderAssetsOf, pagesOfDocument, renderAssetsOf } from "@/app/(wizard)/_lib/configurator-data";
import * as caseStudy from "@/modules/case-study";
import * as material from "@/modules/material";
import { CASE_TEMPLATE, caseIntroTitle, withBrandPages } from "@/modules/rendering";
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
async function resolve(token: string): Promise<SharedPresentationProps | null> {
  const opened = await sharing.openLink(token);
  if (!opened.ok) throw new Error(`Share link could not be opened: ${opened.error.code}`);
  if (opened.value === null) return null;
  const { caseId, format } = opened.value;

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
  // MAC's intro carries the case's title, as in its downloaded file.
  const formats = pagesOfDocument(doc.formats);
  const pages = withBrandPages(format, formats[format], caseIntroTitle(formats.presentazione_16_9, values.case.title));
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

export async function generateMetadata({ params }: SharedLinkPageProps): Promise<Metadata> {
  const { token } = await params;
  const opened = await sharing.openLink(token);
  if (!opened.ok || opened.value === null) return BASE_METADATA;
  const found = await caseStudy.get(opened.value.caseId);
  return found.ok && found.value.status === "approved" ? { ...BASE_METADATA, title: found.value.name } : BASE_METADATA;
}

/**
 * A shared link (Stories 5.6, 5.7): open to anyone with it, no sign-in (the proxy lets `/s/`
 * through), no app chrome. A live link shows its format of the case's live approved revision,
 * read-only, with the same renderer as the app. An unknown, turned-off or expired link, or one
 * whose case was deleted or is no longer approved, says the case isn't available any more.
 */
export default async function SharedLinkPage({ params }: SharedLinkPageProps) {
  const { token } = await params;
  const shown = await resolve(token);
  if (shown === null) {
    return (
      <main className="grid min-h-dvh place-items-center bg-surface px-6">
        <div className="flex max-w-md flex-col gap-3 text-center">
          <h1 className="font-display text-2xl font-semibold text-foreground-strong">{it.share.page.goneTitle}</h1>
          <p className="font-label text-sm text-foreground-muted">{it.share.page.goneBody}</p>
        </div>
      </main>
    );
  }
  return <SharedPresentation {...shown} />;
}
