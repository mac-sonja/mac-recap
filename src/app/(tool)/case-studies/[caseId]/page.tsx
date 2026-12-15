import { redirect } from "next/navigation";
import { collectionHref, configuratorHref, wizardHref } from "@/app/_lib/routes";
import { requireSurface } from "@/app/_lib/surface";
import { can } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import * as material from "@/modules/material";
import { CASE_TEMPLATE } from "@/modules/rendering";
import { it } from "@/shared/i18n/it";
import { boundValuesOf, clientRenderAssetsOf, pagesOfDocument, renderAssetsOf, starterPagesOf } from "@/app/(wizard)/_lib/configurator-data";
import { activityLines } from "../../_lib/activity-lines";
import { CaseView } from "../_components/case-view";

export interface CaseViewPageProps {
  params: Promise<{ caseId: string }>;
}

/**
 * A case's detail page (Story 5.2, part; owner 2026-12-14: every generated case, not only an
 * approved one): in the tool shell, laid out like a client's page, read-only, for every role
 * that may `list cases` and `view` the case. A Bozza without pages (not generated yet) goes to
 * the wizard; a case the role may not view goes to the configurator for a role that may `edit`
 * a Da approvare, anything else (In elaborazione, and an unknown, malformed or deleted id) to
 * Case studies; any other load failure throws into the error boundary. An Approvato shows its
 * live revision (`getLiveRevision`), never the working head; a Bozza or Da approvare shows its
 * working head (`getEditableRevision`). With no revision, it shows the template's starter
 * pages with the *Bozza di prova* note, as the configurator does.
 * **Elimina** shows only to a role that may `delete case` an approved case (owner, 2026-10-28).
 * **Scarica** (Story 5.3) exports the live approved revision; with none it stays inactive.
 * **Attività** lists this case's events as Home does, without links; a log that can't be
 * read shows Home's failed line and the rest of the page still renders.
 */
export default async function CaseViewPage({ params }: CaseViewPageProps) {
  // Any role that may list approved cases: the sales role's `list cases` is approved only.
  const shell = await requireSurface("list cases", { status: "approved" });
  if (shell === null) return null;
  const { actor } = shell;

  const { caseId } = await params;
  const found = await caseStudy.get(caseId);
  if (!found.ok) {
    if (found.error.code === "NOT_FOUND") redirect("/case-studies");
    throw new Error(`Case study could not be loaded: ${found.error.code}`);
  }
  const current = found.value;
  const id = current.id;
  const canEdit = can(actor, "edit");
  // Not generated yet: the details are still being filled in, in the wizard.
  if (current.status === "draft" && current.headRevisionId === null) redirect(wizardHref(id));
  if (!can(actor, "view", { status: current.status })) {
    if (current.status === "draft") redirect(wizardHref(id));
    if (current.status === "in_review" && canEdit) redirect(configuratorHref(id));
    redirect("/case-studies");
  }

  const [revision, info, form, listed, activity, inCollections] = await Promise.all([
    current.status === "approved" ? caseStudy.getLiveRevision({ kind: "case", id }) : caseStudy.getEditableRevision({ kind: "case", id }),
    caseStudy.getClientInfoForCase(id),
    material.getDetailsForm({ caseId: id }),
    material.listAssets({ caseId: id }),
    // `view` is authorized above.
    caseStudy.listCaseActivity(id),
    // Owner 2026-12-14: the raccolte this person can see that hold the case.
    can(actor, "manage collections") ? collection.listCollectionsWithCase(actor, id) : Promise.resolve(null),
  ]);
  if (!revision.ok) throw new Error(`Revision could not be loaded: ${revision.error.code}`);
  if (!info.ok) throw new Error(`Client info could not be loaded: ${info.error.code}`);
  if (!form.ok) throw new Error(`Details could not be loaded: ${form.error.code}`);
  if (!listed.ok) throw new Error(`Material could not be loaded: ${listed.error.code}`);

  const [client, caseAssets, clientMaterial] = await Promise.all([
    caseStudy.getClient(info.value.clientId),
    renderAssetsOf(listed.value, (assetId, spec) => material.getRendition(assetId, spec), material.getVideoOriginal),
    // Story 4.5c-2: a page may show the client's images and videos; reading them is read-only.
    caseStudy.listClientMaterial({ clientId: info.value.clientId }),
  ]);
  if (!client.ok) throw new Error(`Client could not be loaded: ${client.error.code}`);
  // Without the client's files their cells stay empty; the rest of the page still draws.
  const clientAssets = clientMaterial.ok
    ? await clientRenderAssetsOf(clientMaterial.value, (assetId, spec) => material.getClientRendition(assetId, spec), material.getClientVideoOriginal)
    : {};
  const assets = { ...caseAssets, ...clientAssets };

  const doc = revision.value?.doc ?? null;
  const approved = current.status === "approved";
  // Elimina and Scarica stay an Approvato's: a Bozza or Da approvare is deleted from its configurator.
  const canDelete = approved && can(actor, "delete case", { status: "approved" });
  // A log that can't be read leaves the rest of the page working: Attività says so. No line links.
  const lines = activity.ok ? activityLines(activity.value).map((line) => ({ ...line, href: null })) : null;

  return (
    <CaseView
      header={{ name: current.name, code: current.code, status: current.status }}
      back={{ href: "/case-studies", label: it.caseView.back }}
      template={doc?.template ?? CASE_TEMPLATE}
      formats={doc === null ? starterPagesOf(listed.value, form.value) : pagesOfDocument(doc.formats)}
      assets={assets}
      values={boundValuesOf(current, info.value, client.value.logoUrl, form.value)}
      trial={doc === null}
      editHref={canEdit ? configuratorHref(id) : null}
      deleteCaseId={canDelete ? id : null}
      exportCaseId={approved && doc !== null && can(actor, "export", { status: "approved" }) ? id : null}
      // Owner 2026-12-15: Copia link beside Schermo intero, as Condividi's in the configurator.
      shareCaseId={approved && doc !== null && can(actor, "create link", { status: "approved" }) ? id : null}
      activity={lines}
      now={new Date().toISOString()}
      // A list that can't be read shows none rather than breaking the page.
      collections={inCollections?.ok === true ? inCollections.value.map((c) => ({ id: c.id, name: c.name, href: collectionHref(c.id), draft: c.approvedAt === null })) : []}
    />
  );
}
