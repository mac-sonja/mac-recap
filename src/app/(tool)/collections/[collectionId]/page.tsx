import { redirect } from "next/navigation";
import { caseViewHref, collectionEditHref, collectionsHref } from "@/app/_lib/routes";
import { requireSurface } from "@/app/_lib/surface";
import { can } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import { it } from "@/shared/i18n/it";
import { collectionGroupsOf, exportCountsOf, viewEditsOf, viewPostOf } from "@/app/(wizard)/collections/[collectionId]/collection-data";
import { CollectionDetail } from "../_components/collection-detail";
import { collectionActivityLines } from "../_lib/activity-lines";

export interface CollectionDetailPageProps {
  params: Promise<{ collectionId: string }>;
}

/**
 * A collection's detail page (owner 2026-12-14): what a Raccolte row's name opens, in the tool
 * shell and laid out like a case's, read-only, for every role (`manage collections`). Its pages
 * are the cases' live approved revisions with the collection's own edits laid over, as in its
 * editor (now at `/collections/{id}/configurator`, **Modifica**). An unknown, malformed or
 * deleted collection goes back to Raccolte; any other load failure throws.
 */
export default async function CollectionDetailPage({ params }: CollectionDetailPageProps) {
  const shell = await requireSurface("manage collections");
  if (shell === null) return null;
  const { actor } = shell;

  const { collectionId } = await params;
  const found = await collection.getCollection(collectionId, actor);
  if (!found.ok) {
    if (found.error.code === "COLLECTION_NOT_FOUND") redirect(collectionsHref());
    throw new Error(`Collection could not be loaded: ${found.error.code}`);
  }
  const detail = found.value;
  const sectors = await caseStudy.listClientSectors();
  const sectorList = sectors.ok ? sectors.value : [];
  const [drawn, edits, post, activity] = await Promise.all([
    collectionGroupsOf(detail, sectorList),
    collection.getCollectionEdits(detail.id),
    collection.getCollectionPost(detail.id),
    collection.listCollectionActivity(actor, detail.id),
  ]);
  if (!drawn.ok) throw new Error(`Collection cases could not be loaded: ${drawn.error.code}`);
  if (!edits.ok) throw new Error(`Collection edits could not be loaded: ${edits.error.code}`);
  if (!post.ok) throw new Error(`Collection post could not be loaded: ${post.error.code}`);

  const tags = [
    ...caseStudy.BUSINESS_LINES.filter((line) => detail.tags.businessLines.includes(line)).map((line) => ({ label: it.businessLines[line], industry: false })),
    ...detail.tags.industries.map((key) => ({ label: sectorList.find((s) => s.key === key)?.label ?? key, industry: true })),
  ];
  // Every case shown is approved: its page opens for a role that may view an Approvato.
  const canView = can(actor, "view", { status: "approved" });
  const caseHrefs = canView ? Object.fromEntries(drawn.value.groups.flatMap((g) => g.cases.map((c) => [c.caseId, caseViewHref(c.caseId)]))) : {};

  return (
    <CollectionDetail
      key={`${detail.id}:${detail.version}`}
      id={detail.id}
      name={detail.name}
      tags={tags}
      groups={drawn.value.groups}
      edits={viewEditsOf(edits.value)}
      assets={drawn.value.assets}
      post={viewPostOf(post.value)}
      exportCounts={exportCountsOf(detail)}
      // Owner 2026-12-16: an approved raccolta can be shared by link (a draft is its creator's alone).
      canShare={detail.approvedAt !== null && can(actor, "create link", { status: "approved" })}
      editHref={collectionEditHref(detail.id)}
      caseHrefs={caseHrefs}
      // A log that can't be read leaves the page working: Attività says so.
      activity={activity.ok ? collectionActivityLines(activity.value, detail.name) : null}
      now={new Date().toISOString()}
    />
  );
}
