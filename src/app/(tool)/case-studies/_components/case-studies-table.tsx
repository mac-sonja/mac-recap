"use client";

import { ArrowDown, ArrowUp, FolderOpen, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from "react";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { CARD, SEARCH_FIELD, SEARCH_ICON, TH } from "@/app/_components/field-styles";
import { StatusBadge } from "@/app/_components/status-badge";
import { CaseStatusMenu } from "./case-status-menu";
import type { TagOptions } from "@/app/(tool)/collections/_components/collection-fields";
import { CreateCollectionDialog } from "@/app/(tool)/collections/_components/create-collection-dialog";
import { casesOfIds, type CreateCandidate } from "@/app/(tool)/collections/_components/create-steps";
import { PickedCasesBar, RowSelectBox, usePickedCases } from "@/app/(tool)/collections/_components/selection";
import { TagFacets } from "../../_components/tag-facets";
import { availableTags, BUSINESS_LINE_ORDER, matchesTags, NO_TAGS, toggleTag, type Tagged, type TagSelection } from "../../_lib/tag-filter";
import { CaseRowDownload } from "./case-row-download";
import { CaseRowActions } from "./case-row-actions";
import { caseEditHref, caseHref } from "@/app/_lib/routes";
import { CASE_STATUSES, GENERATING_REFRESH_MS } from "@/shared/case-status";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import {
  DEFAULT_SORT,
  REVIEW_QUEUE_SORT,
  filterRows,
  nextSort,
  sortRows,
  type CaseStudyRow,
  type SortKey,
  type SortState,
  type StatusFilter,
} from "./filter-sort";

export interface CaseStudiesTableProps {
  /** The scoped list, loaded once by the page; search and sort run here. */
  rows: CaseStudyRow[];
  /** Policy decision (`create case`): whether the empty state offers "Nuova case history". */
  canCreate: boolean;
  /**
   * Policy decision (`edit`): whether Da approvare rows open their detail page and rows show
   * **Modifica** (an Approvato row itself opens its detail page for every role). With it the
   * row's "⋯" menu offers **Rinomina** (`fill details` goes with `edit` in every role).
   */
  canEdit?: boolean;
  /**
   * Policy decision (`approve`): the Approvato badge opens a menu that takes the case back to
   * Bozza (owner, 2026-12-10). Without it the badge is plain.
   */
  canChangeStatus?: boolean;
  /** Policy decision (`delete case`): **Elimina** in a row's "⋯" menu (owner 2026-12-14). */
  canDelete?: boolean;
  /** Policy decision (`create link`): **Copia link** in an Approvato row's "⋯" menu (owner 2026-12-15). */
  canShare?: boolean;
  /** The empty-state line; defaults to the Case history page's. */
  emptyMessage?: string;
  /** Where the empty state's call to action goes; defaults to the wizard's step 0. */
  newHref?: string;
  /** The empty state's call to action label. */
  emptyAction?: string;
  /**
   * Shows **Crea case history** at the left of the toolbar (the Case history page, with `create case`).
   * A client's page leaves it out: its header already has its own call to action.
   */
  showCreate?: boolean;
  /** The search text to start with (the sidebar search's `?q=`). */
  initialQuery?: string;
  /**
   * The status filter to start with (the Case page's `?stato=`). Da approvare starts sorted by
   * Updated, oldest first: the To review queue (Story 4.1).
   */
  initialStatus?: StatusFilter;
  /** Keeps `?stato=` in the address in step with the filter (the Case page only), so reload and back keep it. */
  statusInUrl?: boolean;
  /** The status segments; off where every row is Approvato (owner 2026-12-14, the editor's list). */
  showStatusFilter?: boolean;
  /** Owner 2026-12-14: a **Scarica** column after Anno (the Editor's list, approved cases only). */
  showDownload?: boolean;
  /**
   * The Editor's list (owner 2026-12-14): the search on the left and the raccolte's tags as
   * filters under it, each case's industry by its id and each sector's label.
   */
  tagFilter?: { industryOf: Readonly<Record<string, string | null>>; sectorLabels: Readonly<Record<string, string>> };
  /**
   * With `manage collections` (the Case history page): Approvato rows get a tick box, shown on
   * hover, and the ticked cases go into a new collection with **Crea raccolta**, as in the Galleria.
   * `cases` are the approved cases a collection can hold.
   */
  selection?: { options: TagOptions; cases: readonly CreateCandidate[] };
}

export const SEARCH_DEBOUNCE_MS = 250;

const COLUMNS: ReadonlyArray<{ key: SortKey; label: string }> = [
  // Owner 2026-12-14: no ID column (its sort key still works, and the search still finds codes);
  // Stato comes first. Owner 2026-12-15: Stato, Case history, Cliente, Anno.
  { key: "status", label: it.caseStudies.table.columns.status },
  { key: "name", label: it.caseStudies.table.columns.name },
  { key: "client", label: it.caseStudies.table.columns.client },
  { key: "year", label: it.caseStudies.table.columns.year },
  // Servizi is hidden from the table (owner, 2026-11-10), and Aggiornata (owner, 2026-12-14): the
  // list still sorts by it, newest first, and its sort keys still work.
];

/** The longest name a row shows, in characters (owner 2026-12-14). */
export const ROW_NAME_MAX = 60;

/** A name as a row shows it (owner 2026-12-14): up to 60 characters, a longer one cut and ended with "…" (the table only). */
export function rowName(name: string): string {
  const chars = [...name];
  return chars.length <= ROW_NAME_MAX ? name : `${chars.slice(0, ROW_NAME_MAX - 1).join("").trimEnd()}…`;
}

/** The status filter's segments, in order: *Tutte*, then the lifecycle (plural labels). */
const FILTERS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: "all", label: it.caseStudies.filter.all },
  ...CASE_STATUSES.map((status) => ({ value: status, label: it.caseStudies.filter.statuses[status] })),
];

/**
 * The status filter (Story 2.17): a segmented control (DESIGN.md: a pill track
 * with the selected segment filled), single choice, as a radiogroup. Only the
 * selected segment is in the tab order; the arrow keys move and select, wrapping,
 * and Home and End go to the first and last.
 */
function StatusSegments({
  value,
  onChange,
  counts,
}: {
  value: StatusFilter;
  onChange: (value: StatusFilter) => void;
  /** Rows per segment under the current search. */
  counts: Readonly<Record<StatusFilter, number>>;
}) {
  const segments = useRef<Array<HTMLButtonElement | null>>([]);

  function pick(index: number) {
    segments.current[index]?.focus();
    onChange(FILTERS[index].value);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    const last = FILTERS.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = index === 0 ? last : index - 1;
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") next = index === last ? 0 : index + 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    pick(next);
  }

  return (
    <div role="radiogroup" aria-label={it.caseStudies.filter.label} className="inline-flex shrink-0 gap-0.5 rounded-full bg-surface-control p-[3px]">
      {FILTERS.map((filter, index) => (
        <button
          key={filter.value}
          ref={(element) => {
            segments.current[index] = element;
          }}
          type="button"
          role="radio"
          aria-checked={filter.value === value}
          tabIndex={filter.value === value ? 0 : -1}
          onClick={() => pick(index)}
          onKeyDown={(event) => onKeyDown(event, index)}
          className="inline-flex h-[30px] items-center gap-1.5 whitespace-nowrap rounded-full px-3 font-label text-[13px] text-foreground-muted transition-colors duration-150 hover:text-foreground aria-checked:bg-surface-raised aria-checked:font-medium aria-checked:text-foreground aria-checked:shadow-control"
        >
          {filter.label}
          <span className="font-mono text-[11px] text-foreground-muted tabular-nums"> {counts[filter.value]}</span>
        </button>
      ))}
    </div>
  );
}

/** Input types that do not take typed text: `/` there still focuses search. */
const NON_TEXT_INPUTS = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

export function isTextField(el: Element | null): boolean {
  if (el === null) return false;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") return !NON_TEXT_INPUTS.has((el as HTMLInputElement).type);
  return (el as HTMLElement).isContentEditable === true;
}

/**
 * The Case studies table (owner, 2026-12-14): Status, Name (cut at 60 characters with "…"),
 * Client (its current name), Year, then the actions (no header text): **Modifica**, then the
 * "⋯" menu with Rinomina, Duplica and Elimina (the same menu as Raccolte's); no Scarica.
 * No ID or Aggiornata column. Default sort Updated newest first, with no column of its own; a header
 * click sorts by it, again reverses; ID sorts codes naturally. The toolbar above the table
 * holds the status filter (*Tutti* · Bozza · In elaborazione · Da approvare ·
 * Approvato, each with its count, default *Tutti*) and the search, which covers
 * name, client name, client code, case code and business line label (case- and
 * accent-insensitive, debounced); both apply together. `/` focuses the search unless
 * focus is already in a text field. A row opens where `caseHref` says (owner 2026-12-14):
 * a generated case (a Bozza with pages, a Da approvare with `edit`, an Approvato for every role)
 * its detail page; a Bozza still being filled in `/case-studies/new?caseId={id}`;
 * In elaborazione is not a link: a click on it says "Ancora in elaborazione" in the status region, and
 * the table refreshes itself every few seconds while any row is In elaborazione. With `edit`,
 * **Modifica** goes to the configurator (a Bozza without pages: the wizard). A draft is deleted from inside it (**Elimina bozza**,
 * owner 2026-10-22), not from the list.
 */
export function CaseStudiesTable({
  rows,
  canCreate,
  canEdit = false,
  canChangeStatus = false,
  canDelete = false,
  canShare = false,
  emptyMessage = it.caseStudies.empty,
  newHref = "/case-studies/new",
  emptyAction = it.caseStudies.emptyAction,
  showCreate = false,
  initialQuery = "",
  initialStatus = "all",
  statusInUrl = false,
  showStatusFilter = true,
  showDownload = false,
  tagFilter,
  selection,
}: CaseStudiesTableProps) {
  const router = useRouter();
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<SortState>(initialStatus === "in_review" ? REVIEW_QUEUE_SORT : DEFAULT_SORT);
  const [status, setStatusState] = useState<StatusFilter>(initialStatus);
  /** Said politely in the status region when a click lands on an In elaborazione row. */
  const [rowNote, setRowNote] = useState<string | null>(null);
  /** Duplica (owner 2026-11-30): the copy just made, for the confirmation line above the table. */
  const [duplicated, setDuplicated] = useState<{ code: string; name: string } | null>(null);
  const picked = usePickedCases();
  const [creating, setCreating] = useState(false);
  const pickable = useMemo(() => new Set(selection?.cases.map((c) => c.id) ?? []), [selection]);

  // While a row is In elaborazione the list asks the server again every few seconds, and stops once none is.
  const anyGenerating = rows.some((row) => row.status === "generating");
  // The note belongs to the click that raised it: once nothing is generating it goes, so it cannot
  // come back for a row that starts generating later (reset while rendering, not in an effect).
  const [sawGenerating, setSawGenerating] = useState(anyGenerating);
  if (sawGenerating !== anyGenerating) {
    setSawGenerating(anyGenerating);
    if (!anyGenerating) setRowNote(null);
  }
  const refresh = useRef(router.refresh);
  useEffect(() => {
    refresh.current = router.refresh;
  });
  useEffect(() => {
    if (!anyGenerating) return;
    const timer = setInterval(() => refresh.current(), GENERATING_REFRESH_MS);
    return () => clearInterval(timer);
  }, [anyGenerating]);

  function setStatus(next: StatusFilter) {
    setStatusState(next);
    if (!statusInUrl) return;
    // replaceState, not the router: the list is already here, so no server round trip.
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("stato");
    else url.searchParams.set("stato", next);
    window.history.replaceState(window.history.state, "", url);
  }

  useEffect(() => {
    if (input === query) return;
    const timer = setTimeout(() => setQuery(input), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input, query]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) {
        return;
      }
      const search = searchRef.current;
      if (search === null || isTextField(document.activeElement)) return;
      event.preventDefault();
      search.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const [tags, setTags] = useState<TagSelection>(NO_TAGS);
  const taggedOf = useCallback(
    (row: CaseStudyRow): Tagged => {
      const industry = tagFilter?.industryOf[row.id] ?? null;
      return { businessLines: row.businessLines, industries: industry === null ? [] : [industry] };
    },
    [tagFilter],
  );
  const industryLabel = (key: string) => tagFilter?.sectorLabels[key] ?? key;
  const searched = useMemo(() => filterRows(rows, query, status), [rows, query, status]);
  const availableTagsNow = tagFilter === undefined ? NO_TAGS : availableTags(searched.map(taggedOf), tags, BUSINESS_LINE_ORDER, industryLabel);
  const visible = useMemo(
    () => sortRows(tagFilter === undefined ? searched : searched.filter((row) => matchesTags(taggedOf(row), tags)), sort),
    [searched, sort, tags, taggedOf, tagFilter],
  );
  const counts = useMemo(() => {
    const matching = filterRows(rows, query, "all");
    const byStatus: Record<StatusFilter, number> = { all: matching.length, draft: 0, generating: 0, in_review: 0, approved: 0 };
    for (const row of matching) byStatus[row.status] += 1;
    return byStatus;
  }, [rows, query]);

  if (rows.length === 0) {
    return (
      <div className={cn(CARD, "flex flex-col items-center gap-4 px-8 py-14 text-center")}>
        <span className="flex size-11 items-center justify-center rounded-full bg-surface-control text-foreground-muted">
          <FolderOpen aria-hidden="true" className="size-5" strokeWidth={1.75} />
        </span>
        <p className="max-w-sm font-body text-[15px] leading-snug text-foreground-muted">{emptyMessage}</p>
        {canCreate && (
          <Link href={newHref} className={PRIMARY_ACTION}>
            {emptyAction}
          </Link>
        )}
      </div>
    );
  }

  function clearSearch() {
    setInput("");
    setQuery("");
    setStatus("all");
    setTags(NO_TAGS);
    searchRef.current?.focus();
  }

  const noResults =
    status === "all"
      ? fill(it.caseStudies.noResults, { query: query.trim() })
      : query.trim() === ""
        ? fill(it.caseStudies.noResultsStatus, { status: it.caseStudies.filter.statuses[status] })
        : fill(it.caseStudies.noResultsQueryStatus, { query: query.trim(), status: it.caseStudies.filter.statuses[status] });

  function openRow(event: MouseEvent<HTMLTableRowElement>, href: string) {
    // Links and buttons (the name, Modifica, the "⋯" menu) and their dialogs act on their own; modifier or
    // non-primary clicks and text selection (copying an ID) do not navigate.
    if ((event.target as Element).closest("a, button, dialog, [role='menu'], [data-select-cell]")) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((window.getSelection()?.toString() ?? "") !== "") return;
    router.push(href);
  }

  function noteGenerating(event: MouseEvent<HTMLTableRowElement>) {
    // Links and buttons inside the row act on their own.
    if ((event.target as Element).closest("a, button, dialog, [role='menu']")) return;
    setRowNote(it.caseStudies.table.stillGenerating);
  }

  function sortHeader({ key, label }: (typeof COLUMNS)[number]) {
    const active = sort.key === key;
    const Arrow = sort.direction === "asc" ? ArrowUp : ArrowDown;
    return (
      <th key={key} scope="col" aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined} className={TH}>
        <button
          type="button"
          onClick={() => setSort((current) => nextSort(current, key))}
          className={cn("inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground", active && "text-foreground")}
        >
          {label}
          <Arrow aria-hidden="true" className={cn("size-3", !active && "invisible")} />
        </button>
      </th>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* The Editor's list puts its search first, on the left (owner 2026-12-14). */}
        {showCreate ? (
          <Link href={newHref} className={cn(PRIMARY_ACTION, "hidden lg:inline-flex")}>
            {it.caseStudies.add}
          </Link>
        ) : tagFilter !== undefined ? null : (
          <span />
        )}
        <div className={cn("flex flex-wrap items-center gap-3", tagFilter === undefined ? "ml-auto justify-end" : "justify-start")}>
          <label htmlFor={searchId} className="sr-only">
            {it.caseStudies.search.label}
          </label>
          <div className="relative w-72">
            <Search aria-hidden="true" className={SEARCH_ICON} />
            <input
              ref={searchRef}
              id={searchId}
              type="search"
              autoComplete="off"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={it.caseStudies.search.placeholder}
              className={SEARCH_FIELD}
            />
          </div>
          {showStatusFilter && <StatusSegments value={status} onChange={setStatus} counts={counts} />}
        </div>
      </div>

      {tagFilter !== undefined && <TagFacets available={availableTagsNow} selected={tags} onToggle={(group, key) => setTags((t) => toggleTag(t, group, key))} industryLabel={industryLabel} />}

      {selection !== undefined && picked.ids.length > 0 && (
        <PickedCasesBar count={picked.ids.length} full={picked.full} onClear={picked.clear} onCreate={() => setCreating(true)} />
      )}
      {/* Mounted while open: each opening starts from step 1, empty. */}
      {selection !== undefined && creating && (
        <CreateCollectionDialog
          open
          onClose={() => setCreating(false)}
          source={{ kind: "picked", cases: casesOfIds(picked.ids, selection.cases) }}
          options={selection.options}
        />
      )}

      {/* Duplica's confirmation (owner 2026-11-30), as the Approva one on this page. */}
      {duplicated !== null && (
        <p aria-live="polite" className="rounded-xl bg-surface-raised px-4 py-3 font-label text-[13.5px] font-medium text-foreground-strong shadow-card">
          {fill(it.caseStudies.duplicate.done, duplicated)}
        </p>
      )}

      {/* Always mounted, so screen readers announce the no-results message when it appears. */}
      <div role="status" className="font-body text-[15px] text-foreground empty:hidden">
        {visible.length === 0 ? noResults : anyGenerating ? rowNote : null}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <button type="button" onClick={clearSearch} className={SECONDARY_ACTION}>
            {it.caseStudies.clearSearch}
          </button>
        </div>
      ) : (
        <div className={cn(CARD, "overflow-x-auto ring-1 ring-border-strong")}>
          <table className="w-full border-collapse text-left font-body text-sm text-foreground">
            <caption className="sr-only">{it.caseStudies.table.caption}</caption>
            <thead className="border-b border-border-strong">
              <tr>
                {selection !== undefined && (
                  <th scope="col" className="w-0 py-3 pr-0 pl-4">
                    <span className="sr-only">{it.caseStudies.table.columns.select}</span>
                  </th>
                )}
                {COLUMNS.map(sortHeader)}
                {showDownload && (
                  <th scope="col" className={TH}>
                    <span className="sr-only">{it.caseStudies.table.columns.download}</span>
                  </th>
                )}
                {/* Modifica and the "⋯" menu: the buttons speak for themselves, so the header stays empty (owner, 2026-10-21). */}
                <th scope="col" className={TH}>
                  <span className="sr-only">{it.caseStudies.table.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const href = caseHref(row.id, row.status, canEdit, row.hasPages === true);
                return (
                  <tr
                    key={row.id}
                    data-case-id={row.id}
                    onClick={
                      href !== null ? (event) => openRow(event, href) : row.status === "generating" ? noteGenerating : undefined
                    }
                    className={cn(
                      "group border-b border-border-strong transition-colors duration-150 last:border-b-0",
                      href !== null && "cursor-pointer hover:bg-surface-hover",
                    )}
                  >
                    {selection !== undefined && (
                      <td data-select-cell="" className="w-0 py-3.5 pr-0 pl-4 align-middle">
                        {pickable.has(row.id) && (
                          <RowSelectBox
                            checked={picked.ids.includes(row.id)}
                            onChange={() => picked.toggle(row.id)}
                            label={fill(it.library.select.card, { name: row.name })}
                            shown={picked.ids.length > 0}
                            data={{ "data-select-case": row.id }}
                          />
                        )}
                      </td>
                    )}
                    {/* No nowrap here: the badge keeps its own, and the status menu's dialog wraps. */}
                    <td className="px-4 py-3.5">
                      {canChangeStatus && row.status === "approved" ? (
                        <CaseStatusMenu caseId={row.id} name={row.name} />
                      ) : (
                        <StatusBadge status={row.status} />
                      )}
                    </td>
                    {/* A long name is cut here only, the whole one in its tooltip and accessible name. */}
                    <td className="px-4 py-3.5 font-medium text-foreground-strong" title={rowName(row.name) === row.name ? undefined : row.name}>
                      {href === null ? (
                        rowName(row.name)
                      ) : (
                        <Link href={href} aria-label={rowName(row.name) === row.name ? undefined : row.name} className="underline-offset-2 hover:underline">
                          {rowName(row.name)}
                        </Link>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-foreground">{row.clientName}</td>
                    <td className="px-4 py-3.5 text-foreground-muted tabular-nums">{row.year}</td>
                    {showDownload && (
                      <td className="w-0 px-4 py-2">{row.status === "approved" && <CaseRowDownload caseId={row.id} name={row.name} />}</td>
                    )}
                    <td className="w-0 px-4 py-2">
                      {/* Owner 2026-12-14: Modifica, then the "⋯" menu (Rinomina, Duplica, Copia link, Elimina); no Scarica. */}
                      <CaseRowActions
                        caseId={row.id}
                        name={row.name}
                        status={row.status}
                        editHref={canEdit && row.status !== "generating" ? caseEditHref(row.id, row.status, row.hasPages === true) : null}
                        canRename={canEdit}
                        canDuplicate={canCreate}
                        onDuplicated={setDuplicated}
                        canDelete={canDelete}
                        canShare={canShare}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
