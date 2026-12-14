import { redirect } from "next/navigation";
import { collectionsHref } from "@/app/_lib/routes";
import { requireSurface } from "@/app/_lib/surface";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import { kickAiJobs } from "@/server/ai-jobs";
import {
  addCollectionItems,
  approveCollection,
  moveCollectionGroup,
  moveCollectionItem,
  regenerateCollectionPost,
  removeCollectionItems,
  restoreCollectionText,
  retagCollection,
  setCollectionPageHidden,
  setCollectionPageOrder,
  setCollectionText,
} from "../actions";
import { candidatesOf, collectionGroupsOf, exportCountsOf, viewEditsOf, viewPostOf } from "../collection-data";
import { CollectionView, type CollectionActions } from "../_components/collection-view";

/** AI writing runs in the background of this page's requests and actions (AD-10 amended): up to 300 s. */
export const maxDuration = 300;

export interface CollectionPageProps {
  params: Promise<{ collectionId: string }>;
}

/** The page's server actions, typed as the view calls them. */
const ACTIONS: CollectionActions = {
  moveGroup: moveCollectionGroup,
  moveItem: moveCollectionItem,
  addItems: addCollectionItems,
  removeItems: removeCollectionItems,
  retag: retagCollection,
  setText: setCollectionText,
  restoreText: restoreCollectionText,
  setPageHidden: setCollectionPageHidden,
  setPageOrder: setCollectionPageOrder,
  requestPost: regenerateCollectionPost,
  approve: approveCollection,
};

/**
 * One collection (Story 5.10a), full screen in the configurator's file view: for every role (`manage collections`; owner 2026-11-10: admin included).
 * Each case shows its live approved revision and its client's current info, never a copy; a case
 * with no approved revision any more is "Non disponibile". An unknown, malformed or deleted
 * collection goes back to Raccolte; any other load failure throws into the wizard group's error
 * boundary. Remounted on every new version, so a change read again (an added or removed case)
 * starts the view afresh. Its own edits (Story 5.11a: free texts' words, hidden pages, page
 * orders) are read with it and laid over the live pages; the originals are never written. **Esporta** (Story 5.10b) shows only while one of its cases has an
 * approved revision; its dialog counts the "Non disponibile" ones it leaves out. Its summary post
 * (owner, 2026-12-01) is read too: Video and Carosello show it instead of the cases' pages.
 */
export default async function CollectionPage({ params }: CollectionPageProps) {
  const shell = await requireSurface("manage collections");
  if (shell === null) return null;

  const { collectionId } = await params;
  const found = await collection.getCollection(collectionId, shell.actor);
  if (!found.ok) {
    if (found.error.code === "COLLECTION_NOT_FOUND") redirect(collectionsHref());
    throw new Error(`Collection could not be loaded: ${found.error.code}`);
  }
  const detail = found.value;
  const sectors = await caseStudy.listClientSectors();
  const sectorList = sectors.ok ? sectors.value : [];
  const [drawn, candidates, edits, post] = await Promise.all([
    collectionGroupsOf(detail, sectorList),
    candidatesOf(detail),
    collection.getCollectionEdits(detail.id),
    collection.getCollectionPost(detail.id),
  ]);
  if (!drawn.ok) throw new Error(`Collection cases could not be loaded: ${drawn.error.code}`);
  if (!candidates.ok) throw new Error(`Approved cases could not be listed: ${candidates.error.code}`);
  if (!edits.ok) throw new Error(`Collection edits could not be loaded: ${edits.error.code}`);
  if (!post.ok) throw new Error(`Collection post could not be loaded: ${post.error.code}`);
  // While the post is being written the page refreshes; each refresh also runs pending AI writing.
  if (post.value?.status === "generating") kickAiJobs();

  return (
    <CollectionView
      key={`${detail.id}:${detail.version}`}
      id={detail.id}
      name={detail.name}
      version={detail.version}
      tags={{ businessLines: caseStudy.BUSINESS_LINES.filter((line) => detail.tags.businessLines.includes(line)), industries: detail.tags.industries }}
      groups={drawn.value.groups}
      edits={viewEditsOf(edits.value)}
      assets={drawn.value.assets}
      candidates={candidates.value}
      tagOptions={{ businessLines: caseStudy.BUSINESS_LINES, sectors: sectorList, sectorsFailed: !sectors.ok }}
      actions={ACTIONS}
      exportCounts={exportCountsOf(detail)}
      post={viewPostOf(post.value)}
      approved={detail.approvedAt !== null}
    />
  );
}
