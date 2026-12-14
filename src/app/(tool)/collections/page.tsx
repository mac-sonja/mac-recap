import { PageHeader } from "@/app/_components/page-header";
import { ViewsToggle } from "@/app/_components/views-toggle";
import { requireSurface } from "@/app/_lib/surface";
import { can } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import { formatDateTime } from "@/shared/i18n/format";
import { it } from "@/shared/i18n/it";
import { log } from "@/shared/log";
import { clientLogos, collectionCoverOf, coverOf } from "../_lib/case-cover";
import { CoverArt } from "../library/_components/library-card";
import { CollectionsTable, type CollectionRow } from "./_components/collections-table";
import { approvedCandidates } from "./_lib/candidates";

/** AI writing runs in the background of this page's actions (AD-10 amended): up to 300 s. */
export const maxDuration = 300;

/**
 * The Raccolte list (Story 5.10a; laid out like Case history, owner 2026-12-01): every collection,
 * for every role (`manage collections`; admin included), newest update first, each with its
 * name, tags, number of cases, who created it and last update; searched, sorted, opened, renamed,
 * deleted. **Crea raccolta** sits on the toolbar, and on the empty card: its tags pick among
 * every approved case, read here with each client's industry. A failed list throws into the
 * error boundary; without the sector list an industry shows its key and can't be picked; without
 * the approved cases the dialog finds none (logged).
 */
export default async function CollectionsPage({ searchParams }: { searchParams?: Promise<{ view?: string | string[]; nuova?: string | string[] }> } = {}) {
  const shell = await requireSurface("manage collections");
  if (shell === null) return null;
  // Owner 2026-12-14: Galleria by default; ?view=table for the Tabella.
  const params = await searchParams;
  const view = params?.view === "table" ? "table" : "gallery";

  const [listed, sectors, candidates] = await Promise.all([collection.listCollections(shell.actor), caseStudy.listClientSectors(), approvedCandidates()]);
  if (!listed.ok) throw new Error(`Collections could not be listed: ${listed.error.code}`);
  if (!candidates.ok) log.warn(`collection candidates could not be listed: ${candidates.error.code}`);
  const now = new Date();
  const rows: CollectionRow[] = listed.value.map((c) => ({
    id: c.id,
    name: c.name,
    version: c.version,
    businessLines: caseStudy.BUSINESS_LINES.filter((line) => c.tags.businessLines.includes(line)),
    industries: c.tags.industries,
    caseCount: c.caseCount,
    createdBy: c.createdBy.name,
    updatedAt: c.updatedAt,
    updatedLabel: formatDateTime(c.updatedAt, now),
    draft: c.approvedAt === null,
  }));
  // The Editor's Raccolte (owner 2026-12-14): tag filters, search first, the Presentazione cover.
  const editorView = !can(shell.actor, "list cases");
  // The Galleria's covers: for the Editor each raccolta's Presentazione cover (with its own title);
  // otherwise its first case's cover, drawn as the case Galleria draws it.
  const logoOf = clientLogos();
  const coverFor = async (c: (typeof listed.value)[number]) => {
    if (editorView) {
      const edits = await collection.getCollectionEdits(c.id);
      return collectionCoverOf(edits.ok ? edits.value : null);
    }
    return c.firstCase == null ? null : await coverOf(c.firstCase, logoOf);
  };
  const covers =
    view === "gallery"
      ? Object.fromEntries(await Promise.all(listed.value.map(async (c) => [c.id, <CoverArt key={c.id} cover={await coverFor(c)} />] as const)))
      : {};
  const toggle = (
    <ViewsToggle
      current={view}
      views={[
        { key: "table", href: "/collections?view=table", label: it.caseViews.table },
        { key: "gallery", href: "/collections", label: it.caseViews.library },
      ]}
    />
  );
  const options = { businessLines: caseStudy.BUSINESS_LINES, sectors: sectors.ok ? sectors.value : [], sectorsFailed: !sectors.ok };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={it.collections.title} lead={it.collections.lead} action={toggle} />
      <CollectionsTable rows={rows} options={options} candidates={candidates.ok ? candidates.value : []} view={view} covers={covers} editorView={editorView} startCreating={params?.nuova === "1"} />
    </div>
  );
}
