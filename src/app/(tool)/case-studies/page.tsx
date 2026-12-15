import { redirect } from "next/navigation";
import { listScopeFor } from "@/app/_lib/list-scope";
import { requireSurface } from "@/app/_lib/surface";
import { authorize, can } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import { PageHeader } from "@/app/_components/page-header";
import { it } from "@/shared/i18n/it";
import { formatDateTime } from "@/shared/i18n/format";
import { kickAiJobs } from "@/server/ai-jobs";
import { candidateOf } from "../collections/_lib/candidates";
import { CaseStudiesTable } from "./_components/case-studies-table";
import { editorTagFilter } from "../_lib/editor-tag-filter";
import { LibraryGallery } from "../library/library-gallery";
import type { SearchParams } from "../library/_lib/library-data";
import { CaseViewsToggle } from "./_components/case-views-toggle";
import { parseStatusFilter, type CaseStudyRow } from "./_components/filter-sort";

/** AI writing runs in the background of this page's requests and actions (AD-10 amended): up to 300 s. */
export const maxDuration = 300;

/**
 * The Case studies table. The scope comes from the `list cases` policy (every
 * status, or approved only) and is passed as is to `case-study.list`, so no scope
 * the policy denies is ever queried. The list loads once; search and sort run in
 * the browser. A failed load throws into Next's error boundary: no partial table.
 * `?stato=` starts the status filter on one status; `?stato=in_review` is the To review queue.
 * `?approvata=1` (the configurator's redirect after **Approva**, Story 4.8) says the case
 * is now in the library. The header's Tabella / Galleria switch (Story 5.1) leads to the library.
 */
export default async function CaseStudiesPage({
  searchParams,
}: { searchParams?: Promise<{ q?: string | string[]; stato?: string | string[]; approvata?: string | string[]; view?: string | string[] } & SearchParams> } = {}) {
  const params = await searchParams;
  // Owner 2026-12-14: Tabella / Galleria change the view, not the page.
  if (params?.view === "gallery") return LibraryGallery({ searchParams: Promise.resolve(params) });
  const q = params?.q;
  const initialStatus = parseStatusFilter(params?.stato);
  const justApproved = params?.approvata === "1";
  // The sidebar search lands here with `?q=`; the key restarts the table's search when it changes.
  const initialQuery = typeof q === "string" ? q.slice(0, 200) : "";
  // Owner 2026-12-14: the editor reaches it too, with the approved cases only (to view, download and collect).
  const shell = await requireSurface("list cases", { status: "approved" });
  if (shell === null) return null;
  const { actor, landing } = shell;

  const scope = listScopeFor(actor);
  if (scope === null || !authorize(actor, "list cases", scope).ok) redirect(landing);

  const listed = await caseStudy.list(scope);
  if (!listed.ok) throw new Error(`Case studies could not be listed: ${listed.error.code}`);
  // While a case is generating the table refreshes; each refresh also runs pending AI writing.
  if (listed.value.some((c) => c.status === "generating")) kickAiJobs();

  const rows: CaseStudyRow[] = listed.value.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    clientName: c.client.name,
    clientCode: c.client.code,
    year: c.year,
    status: c.status,
    hasPages: c.headRevisionId !== null,
    businessLines: c.businessLines,
    updatedAt: c.updatedAt,
    updatedLabel: formatDateTime(c.updatedAt),
    inReviewSince: c.inReviewSince,
  }));

  // Approvato rows can be ticked for a new collection, as in the Galleria, by a role that may manage
  // them. Picked cases need no industry; without the sector list the dialog offers none.
  const selectable = can(actor, "manage collections");
  const sectors = selectable ? await caseStudy.listClientSectors() : null;
  const sectorsRead = sectors?.ok === true && Array.isArray(sectors.value);
  const selection = selectable
    ? {
        options: { businessLines: caseStudy.BUSINESS_LINES, sectors: sectorsRead ? sectors.value : [], sectorsFailed: !sectorsRead },
        cases: listed.value.filter((c) => c.status === "approved").map((c) => candidateOf(c, {})),
      }
    : undefined;

  // The Editor's list (owner 2026-12-14): the raccolte's tags as filters, each case by its client's industry.
  const tagFilter = scope.status !== undefined ? await editorTagFilter(listed.value) : undefined;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={it.caseStudies.heading}
        lead={it.caseStudies.lead}
        // Tabella / Galleria (Story 5.1): for the roles that see every status, the owner/designer's.
        action={<CaseViewsToggle current="table" />}
      />
      {justApproved && (
        <p role="status" className="rounded-xl bg-surface-raised px-4 py-3 font-label text-[13.5px] font-medium text-foreground-strong shadow-card">
          {it.configurator.approval.done}
        </p>
      )}
      <CaseStudiesTable
        key={`${initialQuery}\u0000${initialStatus}`}
        rows={rows}
        canCreate={can(actor, "create case")}
        canEdit={can(actor, "edit")}
        canChangeStatus={can(actor, "approve")}
        // Owner 2026-12-14: Elimina in a row's "⋯" menu; each status is authorized again on delete.
        canDelete={can(actor, "delete case", { status: "draft" })}
        // Owner 2026-12-15: Copia link in an Approvato row's "⋯" menu.
        canShare={can(actor, "create link", { status: "approved" })}
        showCreate={can(actor, "create case")}
        initialQuery={initialQuery}
        initialStatus={initialStatus}
        statusInUrl
        // Only Approvato for a role that lists approved cases only: no status to filter by.
        showStatusFilter={scope.status === undefined}
        // Owner 2026-12-14: the Editor downloads a case straight from its row.
        tagFilter={tagFilter}
        showDownload={scope.status !== undefined && can(actor, "export", { status: "approved" })}
        selection={selection}
      />
    </div>
  );
}
