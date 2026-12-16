import { boundValuesOf, pagesOfDocument, renderAssetsOf, type ClientLogoView } from "@/app/(wizard)/_lib/configurator-data";
import { viewEditsOf } from "@/app/(wizard)/collections/[collectionId]/collection-data";
import type { CollectionEdits } from "@/modules/collection";
import { BRAND_INTRO, BRAND_PART_KEY, BRAND_TEMPLATE, NO_BOUND_VALUES, wordedPage } from "@/modules/rendering";
import * as caseStudy from "@/modules/case-study";
import { referencedAssetIds, type ListedCaseStudy } from "@/modules/case-study";
import * as material from "@/modules/material";
import { log } from "@/shared/log";
import type { LibraryCover } from "../library/_components/library-card";

/** No logo: drawn without one. */
const NO_LOGO: ClientLogoView = { logoUrl: null };

/** A client's logo link, read once per client per request (several cards share a client). */
export type LogoOf = (clientId: string) => Promise<ClientLogoView>;

/**
 * A card's cover: page 1 of Presentazione 16:9 in the case's live (approved) revision, never
 * a working or superseded one; a case not approved yet (an owner's Galleria) draws its working head. Signs renditions only for the assets that page uses; one not
 * ready leaves an empty cell. `null` (a neutral placeholder) when the revision has no
 * Presentazione page; a cover that can't be read is logged and shows the placeholder too, so
 * one case never takes the library down.
 */
export async function coverOf(c: ListedCaseStudy, logoOf: LogoOf): Promise<LibraryCover | null> {
  try {
    // An owner's Galleria shows every status (owner 2026-12-14): a case not approved draws its working head.
    if (c.status !== "approved" && c.headRevisionId === null) return null;
    const revision = c.status === "approved" ? await caseStudy.getLiveRevision({ kind: "case", id: c.id }) : await caseStudy.getEditableRevision({ kind: "case", id: c.id });
    if (!revision.ok) throw new Error(revision.error.code);
    const doc = revision.value?.doc;
    if (doc === undefined) return null;
    const page = pagesOfDocument(doc.formats).presentazione_16_9[0];
    if (page === undefined) return null;

    const used = referencedAssetIds(page);
    const [info, form, listed] = await Promise.all([
      caseStudy.getClientInfoForCase(c.id),
      material.getDetailsForm({ caseId: c.id }),
      used.size === 0 ? Promise.resolve({ ok: true as const, value: [] }) : material.listAssets({ caseId: c.id }),
    ]);
    if (!info.ok) throw new Error(info.error.code);
    if (!form.ok) throw new Error(form.error.code);
    if (!listed.ok) throw new Error(listed.error.code);
    const [logo, assets] = await Promise.all([
      logoOf(info.value.clientId),
      renderAssetsOf(
        listed.value.filter((asset) => used.has(asset.id.toLowerCase())),
        (assetId, spec) => material.getRendition(assetId, spec),
        material.getVideoOriginal,
      ),
    ]);
    return { template: doc.template, page, assets, values: boundValuesOf(c, info.value, logo, form.value) };
  } catch (error) {
    log.warn(`library cover could not be read: ${error instanceof Error ? error.message : "unknown"}`, { caseId: c.id });
    return null;
  }
}

/** A logo lookup for one request: each client's logo is read once, however many covers share it. */
export function clientLogos(): LogoOf {
  const logos = new Map<string, Promise<ClientLogoView>>();
  return (clientId) => {
    let logo = logos.get(clientId);
    if (logo === undefined) {
      // A failed lookup draws the covers without the logo; it never blanks them.
      logo = caseStudy.getClient(clientId).then(
        (client) => {
          if (client.ok) return { logoUrl: client.value.logoUrl, logoFit: client.value.logoFit };
          log.warn(`library logo could not be read: ${client.error.code}`, { clientId });
          return NO_LOGO;
        },
        () => NO_LOGO,
      );
      logos.set(clientId, logo);
    }
    return logo;
  };
}

/**
 * A raccolta's Presentazione cover (owner 2026-12-14, the Editor's Raccolte Galleria): MAC's
 * "Our projects" page that opens its file, with the raccolta's own title when it changed it.
 */
export function collectionCoverOf(edits: CollectionEdits | null): LibraryCover {
  const texts =
    edits === null
      ? []
      : viewEditsOf(edits).texts.filter(
          (t) => t.partKey.toLowerCase() === BRAND_PART_KEY.toLowerCase() && t.formatId === "presentazione_16_9" && t.pageKey === BRAND_INTRO.pageKey,
        );
  return { template: BRAND_TEMPLATE, page: wordedPage(BRAND_INTRO, texts), assets: {}, values: NO_BOUND_VALUES };
}
