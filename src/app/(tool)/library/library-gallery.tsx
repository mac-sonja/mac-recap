import { FolderOpen } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { SECONDARY_ACTION } from "@/app/_components/button-styles";
import { CARD } from "@/app/_components/field-styles";
import { PageHeader } from "@/app/_components/page-header";
import { requireSurface } from "@/app/_lib/surface";
import { listScopeFor } from "@/app/_lib/list-scope";
import { can } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import type { ListedCaseStudy, ListScope } from "@/modules/case-study";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { editorTagFilter } from "../_lib/editor-tag-filter";
import { availableTags, BUSINESS_LINE_ORDER } from "../_lib/tag-filter";
import { CaseViewsToggle } from "../case-studies/_components/case-views-toggle";
import { candidateOf } from "../collections/_lib/candidates";
import type { LibraryCardProps } from "./_components/library-card";
import { clientLogos, coverOf } from "../_lib/case-cover";
import { LibraryFilters } from "./_components/library-filters";
import { LibraryGrid } from "./_components/library-grid";
import { LibrarySelection } from "./_components/library-selection";
import {
  facetOptions,
  filterCases,
  paginate,
  parseLibraryState,
  sortByApproval,
  withKnownFacets,
  type LibraryCase,
  type SearchParams,
  EMPTY_STATE,
  libraryHref,
} from "./_lib/library-data";

/** The library lists approved cases only, for every role: the `list cases` scope it asks for. */
const APPROVED: ListScope = { status: "approved" };

const toLibraryCase = (c: ListedCaseStudy): LibraryCase => ({
  id: c.id,
  code: c.code,
  name: c.name,
  clientName: c.client.name,
  clientCode: c.client.code,
  year: c.year,
  businessLines: c.businessLines,
  approvedAt: c.approvedAt,
  updatedAt: c.updatedAt,
});

type SelectionProps = ComponentProps<typeof LibrarySelection>;

/** The library's content inside the selection mode (Story 5.10a) when `on`; as it is otherwise. */
function Selectable({ on, options, cases, children }: { on: boolean; options: SelectionProps["options"]; cases: SelectionProps["cases"]; children: ReactNode }) {
  return on ? (
    <LibrarySelection options={options} cases={cases}>
      {children}
    </LibrarySelection>
  ) : (
    <>{children}</>
  );
}

/**
 * The library of approved cases (Story 5.1): the account/sales/social landing, and the
 * owner/designer's **Galleria** view (with the Tabella / Galleria switch). A role that may not
 * list approved cases goes to its landing. Lists the approved cases only (the `list cases`
 * scope `{ status: "approved" }`), newest approval first, as cards of 24 per page. Search
 * (the table's rules), the Cliente and Anno facets and the page come from the address and
 * are applied here; only the cards shown read their covers (`getLiveRevision`). A failed list
 * throws into the error boundary.
 */
export async function LibraryGallery({ searchParams }: { searchParams?: Promise<SearchParams> } = {}) {
  const shell = await requireSurface("list cases", APPROVED);
  if (shell === null) return null;
  const { actor } = shell;

  // The Editor's Galleria (owner 2026-12-14): approved cases only, the raccolte's tags as filters.
  // An owner's or admin's is the Case history in cards: every case, with its status.
  const editor = !can(actor, "list cases", {});
  const listed = await caseStudy.list(editor ? APPROVED : (listScopeFor(actor) ?? APPROVED));
  if (!listed.ok) throw new Error(`Case studies could not be listed: ${listed.error.code}`);
  // Approved only, whatever the list returns; newest approval first.
  const approved = sortByApproval(listed.value.filter((c) => c.status === "approved"));
  // Every case for an owner, newest update first, as the table.
  const shownCases = editor ? approved : [...listed.value].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  // Every role's cards show their tags over the cover; only the Editor filters by them.
  const tagData = await editorTagFilter(shownCases);
  const cases = shownCases.map((c) => {
    const industry = tagData.industryOf[c.id] ?? null;
    return { ...toLibraryCase(c), industries: industry === null ? [] : [industry] };
  });

  const options = facetOptions(cases);
  const state = withKnownFacets(parseLibraryState(await searchParams), options);
  const matching = new Set(filterCases(cases, state).map((c) => c.id));
  const shown = paginate(
    shownCases.filter((c) => matching.has(c.id)),
    state.page,
  );

  const logoOf = clientLogos();
  const cards: LibraryCardProps[] = await Promise.all(
    shown.items.map(async (c) => {
      const industry = tagData.industryOf[c.id] ?? null;
      // Every card carries its tags over the cover (owner 2026-12-14).
      const tags = [
        ...c.businessLines.map((line) => ({ label: it.businessLines[line], industry: false })),
        ...(industry === null ? [] : [{ label: tagData.sectorLabels[industry] ?? industry, industry: true }]),
      ];
      return {
        id: c.id,
        name: c.name,
        clientName: c.client.name,
        year: c.year,
        cover: await coverOf(c, logoOf),
        tags,
        // An owner's cards say their status; only an approved one can be picked for a raccolta.
        ...(editor ? {} : { status: c.status }),
      };
    }),
  );

  // Owner 2026-12-14: the Tabella / Galleria switch for every role (the Editor's Galleria is only reached here).
  const toggle = <CaseViewsToggle current="library" />;
  const query = state.q.trim();
  // Story 5.10a: cards can be picked for a collection by a role that may manage them (every role).
  // The industry list is a read `manage collections` allows; without it the dialog offers none.
  const selectable = can(actor, "manage collections");
  const sectors = selectable ? await caseStudy.listClientSectors() : null;
  const sectorsRead = sectors?.ok === true && Array.isArray(sectors.value);
  // The picked cases as **Crea raccolta**'s second step lists them; picked cases need no industry.
  const candidates = selectable ? approved.map((c) => candidateOf(c, {})) : [];
  const tagOptions = { businessLines: caseStudy.BUSINESS_LINES, sectors: sectorsRead ? sectors.value : [], sectorsFailed: selectable && !sectorsRead };

  return (
    <div className="flex flex-col gap-8">
      {/* Owner 2026-12-14: the Galleria is a view of Case history, under its own title. */}
      <PageHeader title={it.caseStudies.heading} lead={it.caseStudies.lead} action={toggle} />
      {cases.length === 0 ? (
        <div className={cn(CARD, "flex flex-col items-center gap-4 px-8 py-14 text-center")}>
          <span className="flex size-11 items-center justify-center rounded-full bg-surface-control text-foreground-muted">
            <FolderOpen aria-hidden="true" className="size-5" strokeWidth={1.75} />
          </span>
          <p className="max-w-sm font-body text-[15px] leading-snug text-foreground-muted">{it.library.empty}</p>
        </div>
      ) : (
        <Selectable on={selectable} options={tagOptions} cases={candidates}>
          <LibraryFilters
            state={{ ...state, page: shown.page }}
            options={options}
            {...(!editor
              ? {}
              : {
                  tags: {
                    // Only the tags that still find a case among the ones searched.
                    available: availableTags(
                      filterCases(cases, { ...state, businessLines: [], industries: [] }),
                      { businessLines: state.businessLines ?? [], industries: state.industries ?? [] },
                      BUSINESS_LINE_ORDER,
                      (key) => tagData.sectorLabels[key] ?? key,
                    ),
                    sectorLabels: tagData.sectorLabels,
                  },
                })}
          >
            <div className="flex flex-col gap-4">
              <p role="status" className={cn("font-body text-[15px] text-foreground", shown.total > 0 && "sr-only")}>
                {shown.total > 0
                  ? fill(it.library.count, { n: shown.total })
                  : query !== ""
                    ? fill(it.library.noResults, { query })
                    : it.library.noResultsFilters}
              </p>
              {shown.total === 0 ? (
                <div className="flex flex-col items-start">
                  <Link href={libraryHref(EMPTY_STATE)} className={SECONDARY_ACTION}>
                    {it.library.clearSearch}
                  </Link>
                </div>
              ) : (
                <LibraryGrid cards={cards} state={state} page={shown.page} pageCount={shown.pageCount} />
              )}
            </div>
          </LibraryFilters>
        </Selectable>
      )}
    </div>
  );
}
