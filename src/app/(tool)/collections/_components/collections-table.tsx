"use client";

import { ArrowDown, ArrowUp, Copy, Layers, Pencil, PencilLine, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from "react";
import { DANGER_ACTION, PRESSABLE, PRIMARY_ACTION, ROW_PILL, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { Dialog } from "@/app/_components/dialog";
import { RowMenu } from "@/app/_components/row-menu";
import { StatusBadge } from "@/app/_components/status-badge";
import { CARD, SEARCH_FIELD, SEARCH_ICON, TH } from "@/app/_components/field-styles";
import { collectionEditHref, collectionHref } from "@/app/_lib/routes";
import { COVER_TAG, COVER_TAGS } from "../../_components/cover-tags";
import { TagFacets } from "../../_components/tag-facets";
import { availableTags, BUSINESS_LINE_ORDER, matchesTags, NO_TAGS, toggleTag, type TagSelection } from "../../_lib/tag-filter";
import { CollectionExportButton } from "@/app/(wizard)/collections/[collectionId]/_components/collection-export-button";
import { isTextField, SEARCH_DEBOUNCE_MS } from "@/app/(tool)/case-studies/_components/case-studies-table";
import { normalizeForSearch } from "@/app/(tool)/case-studies/_components/filter-sort";
import type { BusinessLine, ClientSector } from "@/modules/case-study";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { deleteCollection, duplicateCollection, renameCollection } from "../actions";
import { nameError, NameField, type TagOptions } from "./collection-fields";
import { CreateCollectionDialog } from "./create-collection-dialog";
import type { CreateCandidate } from "./create-steps";

/** One collection as the Raccolte list shows it (Story 5.10a). */
export interface CollectionRow {
  id: string;
  name: string;
  version: number;
  businessLines: BusinessLine[];
  industries: string[];
  caseCount: number;
  /** Who created it, or null when no longer known. */
  createdBy: string | null;
  updatedAt: string;
  /** `updatedAt` formatted for display (Europe/Rome, Italian). */
  updatedLabel: string;
  /** Not approved yet (owner 2026-12-14): only its creator sees it, marked Bozza. Absent: approved. */
  draft?: boolean;
}

export interface CollectionsTableProps {
  rows: readonly CollectionRow[];
  /** The tag pickers' lists (business lines, sectors): the dialog's, and the sector labels shown. */
  options: TagOptions;
  /** Every approved case, for **Crea raccolta** (its tags pick among them). */
  candidates: readonly CreateCandidate[];
  /** Owner 2026-12-14: the Galleria (cards) or the Tabella; the page's default is the Galleria. */
  view?: "table" | "gallery";
  /** The Galleria's covers by collection id, drawn on the server. */
  covers?: Readonly<Record<string, ReactNode>>;
  /**
   * The Editor's Raccolte (owner 2026-12-14): no Crea raccolta on the toolbar (the sidebar's
   * + Nuova raccolta). The search and the tag filters are on every role's page (owner 2026-12-15).
   */
  editorView?: boolean;
  /** Opened from the Editor's sidebar **+ Nuova raccolta** (`?nuova=1`): the create dialog starts open. */
  startCreating?: boolean;
  /** Owner 2026-12-16: the role may share by link: an approved raccolta's Scarica reads Condividi, with a Condividi link tab. */
  canShare?: boolean;
}

/** The sortable columns. */
export const COLLECTION_SORT_KEYS = ["name", "tags", "cases", "createdBy", "updated"] as const;
export type CollectionSortKey = (typeof COLLECTION_SORT_KEYS)[number];
export interface CollectionSort {
  key: CollectionSortKey;
  direction: "asc" | "desc";
}

/** Aggiornata, newest first. */
export const DEFAULT_COLLECTION_SORT: CollectionSort = { key: "updated", direction: "desc" };

/** Clicking a header sorts by it ascending; clicking the sorted header again reverses it. */
export const nextCollectionSort = (current: CollectionSort, key: CollectionSortKey): CollectionSort =>
  current.key !== key ? { key, direction: "asc" } : { key, direction: current.direction === "asc" ? "desc" : "asc" };

/** A row's tags as shown: business lines, then industries (their labels, or a key no longer listed). */
export const tagLabels = (row: Pick<CollectionRow, "businessLines" | "industries">, sectors: readonly ClientSector[]): string[] => [
  ...row.businessLines.map((line) => it.businessLines[line]),
  ...row.industries.map((key) => sectors.find((s) => s.key === key)?.label ?? key),
];

/**
 * The Raccolte search: whether the collection's name, one of its tag labels or its creator
 * contains `query`, case- and accent-insensitively. A blank query matches every row.
 */
export function matchesCollectionSearch(row: CollectionRow, query: string, sectors: readonly ClientSector[]): boolean {
  const needle = normalizeForSearch(query.trim());
  if (needle === "") return true;
  return [row.name, row.createdBy ?? "", ...tagLabels(row, sectors)].some((field) => normalizeForSearch(field).includes(needle));
}

const collator = new Intl.Collator("it", { sensitivity: "base", numeric: true });

/** The rows matching `query`, in `sort`'s order; ties keep the newest update first. */
export function visibleCollections(rows: readonly CollectionRow[], query: string, sort: CollectionSort, sectors: readonly ClientSector[]): CollectionRow[] {
  const compare = (a: CollectionRow, b: CollectionRow): number => {
    switch (sort.key) {
      case "name":
        return collator.compare(a.name, b.name);
      case "tags":
        return collator.compare(tagLabels(a, sectors).join(", "), tagLabels(b, sectors).join(", "));
      case "cases":
        return a.caseCount - b.caseCount;
      case "createdBy":
        return collator.compare(a.createdBy ?? "", b.createdBy ?? "");
      case "updated":
        return Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
    }
  };
  const sign = sort.direction === "asc" ? 1 : -1;
  // Nobody known sorts after every name, whichever the direction: decided before the sign.
  const unknownLast = (a: CollectionRow, b: CollectionRow) => (sort.key === "createdBy" ? Number(a.createdBy === null) - Number(b.createdBy === null) : 0);
  return rows
    .filter((row) => matchesCollectionSearch(row, query, sectors))
    .sort((a, b) => unknownLast(a, b) || sign * compare(a, b) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** A tag as a small read-only pill. */
const TAG = "inline-flex items-center rounded-full bg-surface-control px-2 py-0.5 font-label text-xs text-foreground";

const COLUMNS: ReadonlyArray<{ key: CollectionSortKey; label: string }> = [
  { key: "name", label: it.collections.table.columns.name },
  { key: "tags", label: it.collections.table.columns.tags },
  { key: "cases", label: it.collections.table.columns.cases },
  { key: "createdBy", label: it.collections.table.columns.createdBy },
  // No Aggiornata column (owner 2026-12-14), as on Case history: the list still sorts by it, newest first.
];

/**
 * The Raccolte list (owner 2026-12-01, laid out like the Case history table). The toolbar has
 * the search on the left and **Crea raccolta** on the right (the two-step dialog, its cases picked by the tags);
 * the search covers name, tag labels and creator (case- and accent-insensitive,
 * debounced; `/` focuses it unless focus is in a text field). Columns Raccolta, Tag, Case, Creata
 * da, the actions (no header text) and Aggiornata last, each sortable; default Aggiornata, newest
 * first. A click anywhere on a row opens the collection (as Case history: not on its links and
 * buttons, not with a modifier, not while selecting text). The actions are **Duplica** (after a
 * confirmation; an exact copy, whose editor then opens), **Rinomina** (1–120 characters) and
 * **Elimina** (after a confirmation; a soft delete). With no collection, the
 * empty card's action opens the same dialog.
 */
export function CollectionsTable({ rows, options, candidates, view = "table", covers = {}, editorView = false, startCreating = false, canShare = false }: CollectionsTableProps) {
  const copy = it.collections;
  const router = useRouter();
  const searchId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CollectionSort>(DEFAULT_COLLECTION_SORT);
  const [creating, setCreating] = useState(startCreating);
  // By id: after a refresh the dialog takes the row as read again (its new version).
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const renaming = renamingId === null ? null : (rows.find((r) => r.id === renamingId) ?? null);
  const [deleting, setDeleting] = useState<CollectionRow | null>(null);
  const [duplicating, setDuplicating] = useState<CollectionRow | null>(null);
  const sectors = options.sectors;

  useEffect(() => {
    if (input === query) return;
    const timer = setTimeout(() => setQuery(input), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input, query]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const search = searchRef.current;
      if (search === null || isTextField(document.activeElement)) return;
      event.preventDefault();
      search.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const [tags, setTags] = useState<TagSelection>(NO_TAGS);
  const searched = useMemo(() => visibleCollections(rows, query, sort, sectors), [rows, query, sort, sectors]);
  // The tag filters, for every role (owner 2026-12-15; the Editor's view had them first).
  const visible = useMemo(() => searched.filter((row) => matchesTags(row, tags)), [searched, tags]);

  // Mounted while open: each opening starts from step 1, empty.
  function closeCreate() {
    setCreating(false);
    // Opened from the sidebar: drop `?nuova=1`, so a reload doesn't open it again.
    if (startCreating) router.replace(view === "table" ? "/collections?view=table" : "/collections", { scroll: false });
  }
  const dialog = creating && <CreateCollectionDialog open onClose={closeCreate} source={{ kind: "tags", cases: candidates }} options={options} />;

  if (rows.length === 0) {
    return (
      <>
        <div className={cn(CARD, "flex flex-col items-center gap-4 px-8 py-14 text-center")}>
          <span className="flex size-11 items-center justify-center rounded-full bg-surface-control text-foreground-muted">
            <Layers aria-hidden="true" className="size-5" strokeWidth={1.75} />
          </span>
          <p className="max-w-sm font-body text-[15px] leading-snug text-foreground-muted">{copy.empty}</p>
          <button type="button" onClick={() => setCreating(true)} className={PRIMARY_ACTION}>
            {copy.emptyAction}
          </button>
        </div>
        {dialog}
      </>
    );
  }

  function clearSearch() {
    setInput("");
    setQuery("");
    setTags(NO_TAGS);
    searchRef.current?.focus();
  }

  function openRow(event: MouseEvent<HTMLTableRowElement>, href: string) {
    // Links and buttons (the name, Scarica, Modifica, the "⋯" menu) and their dialogs act on their own; modifier or non-primary
    // clicks and text selection do not navigate.
    if ((event.target as Element).closest("a, button, dialog")) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((window.getSelection()?.toString() ?? "") !== "") return;
    router.push(href);
  }

  /** Scarica, Modifica and the "⋯" menu: a table row's last cell, a Galleria card's footer. */
  /** `card`: a Galleria card's footer, Scarica and Modifica on the left, the "⋯" menu on the right (owner 2026-12-14). */
  function actionsOf(row: CollectionRow, layout: "row" | "card" = "row") {
    return (
      <div className={cn("flex items-center gap-1.5", layout === "card" ? "w-full" : "justify-end")}>
        <CollectionExportButton
          collectionId={row.id}
          name={row.name}
          availableCount={row.caseCount}
          unavailableCount={0}
          wording="download"
          share={canShare && row.draft !== true}
        />
        <Link
          href={collectionEditHref(row.id)}
          aria-label={fill(copy.editLabel, { name: row.name })}
          className={cn(ROW_PILL, PRESSABLE)}
        >
          <Pencil aria-hidden="true" className="size-3.5" />
          {copy.edit}
        </Link>
        <div className={cn("flex", layout === "card" && "ml-auto")}>
          <RowMenu
            label={fill(it.rowMenu.label, { name: row.name })}
            items={[
              { key: "rename", label: copy.rename.button, icon: PencilLine, onSelect: () => setRenamingId(row.id) },
              { key: "duplicate", label: copy.duplicate.button, icon: Copy, onSelect: () => setDuplicating(row) },
              { key: "delete", label: copy.delete.button, icon: Trash2, onSelect: () => setDeleting(row), danger: true },
            ]}
          />
        </div>
      </div>
    );
  }

  function sortHeader({ key, label }: (typeof COLUMNS)[number]) {
    const active = sort.key === key;
    const Arrow = sort.direction === "asc" ? ArrowUp : ArrowDown;
    return (
      <th key={key} scope="col" aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined} className={TH}>
        <button
          type="button"
          onClick={() => setSort((current) => nextCollectionSort(current, key))}
          className={cn("inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground", active && "text-foreground")}
        >
          {label}
          <Arrow aria-hidden="true" className={cn("size-3", !active && "invisible")} />
        </button>
      </th>
    );
  }

  const sectorLabel = (key: string) => sectors.find((s) => s.key === key)?.label ?? key;
  const createButton = (
    <button type="button" onClick={() => setCreating(true)} className={PRIMARY_ACTION}>
      {copy.add}
    </button>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* The search on the left, Crea raccolta on the right, on every list page (owner 2026-12-15). */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={searchId} className="sr-only">
            {copy.search.label}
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
              placeholder={copy.search.placeholder}
              className={SEARCH_FIELD}
            />
          </div>
        </div>
        {/* The Editor creates from the sidebar's + Nuova raccolta (owner 2026-12-14). */}
        {!editorView && <div className="ml-auto">{createButton}</div>}
      </div>

      <TagFacets
        available={availableTags(searched, tags, BUSINESS_LINE_ORDER, sectorLabel)}
        selected={tags}
        onToggle={(group, key) => setTags((t) => toggleTag(t, group, key))}
        industryLabel={sectorLabel}
        oneRow
      />

      {/* Always mounted, so screen readers announce the no-results message when it appears. */}
      <div role="status" className="font-body text-[15px] text-foreground empty:hidden">
        {visible.length === 0 ? fill(copy.noResults, { query: query.trim() }) : null}
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <button type="button" onClick={clearSearch} className={SECONDARY_ACTION}>
            {copy.clearSearch}
          </button>
        </div>
      ) : view === "gallery" ? (
        <ul aria-label={copy.table.caption} className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-[26px]">
          {visible.map((row) => (
            <li key={row.id} data-collection-id={row.id} className={cn(CARD, "group/card flex min-w-0 flex-col overflow-hidden")}>
              <div className="relative">
                <Link href={collectionHref(row.id)} tabIndex={-1} aria-hidden="true" className="block transition-opacity duration-150 hover:opacity-90">
                  {covers[row.id] ?? null}
                </Link>
                {/* The tags over the cover, always shown, for every role (owner 2026-12-14). */}
                {row.businessLines.length + row.industries.length > 0 && (
                  <ul
                    data-cover-tags=""
                    className={COVER_TAGS}
                  >
                    {row.businessLines.map((line) => (
                      <li key={line} className={COVER_TAG}>
                        {it.businessLines[line]}
                      </li>
                    ))}
                    {row.industries.map((key) => (
                      <li key={key} className={COVER_TAG}>
                        {sectorLabel(key)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2.5 border-t border-border px-4 py-3.5">
                <div className="flex min-w-0 items-center justify-between gap-3">
                  <Link
                    href={collectionHref(row.id)}
                    aria-label={fill(copy.openLabel, { name: row.name })}
                    className="truncate font-body text-[15px] font-medium text-foreground-strong underline-offset-2 hover:underline"
                  >
                    {row.name}
                  </Link>
                  {row.draft ? <StatusBadge status="draft" label={copy.status.draft} /> : <StatusBadge status="approved" label={copy.status.approved} />}
                </div>
                <p className="truncate font-label text-[13px] text-foreground-muted">
                  {fill(copy.caseCount, { n: row.caseCount })} · {row.createdBy ?? copy.unknownCreator}
                </p>
                <div className="mt-auto flex pt-1">{actionsOf(row, "card")}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className={cn(CARD, "overflow-x-auto")}>
          <table className="w-full border-collapse text-left font-body text-sm text-foreground">
            <caption className="sr-only">{copy.table.caption}</caption>
            <thead className="border-b border-border">
              <tr>
                <th scope="col" className={TH}>
                  {copy.table.columns.status}
                </th>
                {COLUMNS.map(sortHeader)}
                {/* Scarica, Modifica and the "⋯" menu (Rinomina, Duplica, Elimina), as on Case history: no header text. */}
                <th scope="col" className={TH}>
                  <span className="sr-only">{copy.table.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const href = collectionHref(row.id);
                return (
                  <tr
                    key={row.id}
                    data-collection-id={row.id}
                    onClick={(event) => openRow(event, href)}
                    className="cursor-pointer border-b border-border transition-colors duration-150 last:border-b-0 hover:bg-surface-hover"
                  >
                    <td className="px-4 py-3.5">
                      {row.draft ? <StatusBadge status="draft" label={copy.status.draft} /> : <StatusBadge status="approved" label={copy.status.approved} />}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-foreground-strong">
                      <Link href={href} aria-label={fill(copy.openLabel, { name: row.name })} className="underline-offset-2 hover:underline">
                        {row.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <ul className="flex max-w-xs flex-wrap gap-1">
                        {row.businessLines.map((line) => (
                          <li key={line} className={TAG}>
                            {it.businessLines[line]}
                          </li>
                        ))}
                        {row.industries.map((key) => (
                          <li key={key} className={cn(TAG, "bg-surface-selected")}>
                            {sectorLabel(key)}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-foreground-muted tabular-nums">{fill(copy.caseCount, { n: row.caseCount })}</td>
                    <td className="px-4 py-3.5 text-foreground">{row.createdBy ?? copy.unknownCreator}</td>
                    <td className="w-0 px-4 py-2">
                      {/* Owner 2026-12-14: Scarica and Modifica, then the same "⋯" menu as a case history row. */}
                      {actionsOf(row)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <RenameDialog key={renamingId ?? "none"} row={renaming} onClose={() => setRenamingId(null)} onDone={() => router.refresh()} />
      <DeleteDialog row={deleting} onClose={() => setDeleting(null)} onDone={() => router.refresh()} />
      <DuplicateDialog row={duplicating} onClose={() => setDuplicating(null)} onDone={(id) => router.push(collectionEditHref(id))} />
      {dialog}
    </div>
  );
}

/** **Rinomina**: the name, 1–120 characters; a compare-and-set on the collection's version. */
function RenameDialog({ row, onClose, onDone }: { row: CollectionRow | null; onClose: () => void; onDone: () => void }) {
  const copy = it.collections;
  const [name, setName] = useState(row?.name ?? "");
  const [error, setError] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const close = () => {
    if (!pending) onClose();
  };
  const save = async () => {
    if (row === null || pending) return;
    const wrong = nameError(name);
    setError(wrong);
    setFailure(null);
    if (wrong) return;
    setPending(true);
    try {
      const result = await renameCollection({ collectionId: row.id, expectedVersion: row.version, name });
      setPending(false);
      if (result.ok) {
        onClose();
        onDone();
        return;
      }
      if (result.error.code === "INVALID_INPUT") setError(true);
      else if (result.error.code === "STALE_COLLECTION" || result.error.code === "COLLECTION_NOT_FOUND") {
        setFailure(copy.stale);
        onDone();
      } else setFailure(copy.rename.failed);
    } catch {
      setPending(false);
      setFailure(copy.rename.failed);
    }
  };
  return (
    <Dialog
      open={row !== null}
      onClose={close}
      title={copy.rename.title}
      actions={
        <>
          <button type="button" onClick={close} className={SECONDARY_ACTION}>
            {copy.rename.cancel}
          </button>
          <button type="button" aria-disabled={pending || undefined} onClick={() => void save()} className={cn(PRIMARY_ACTION, "aria-disabled:opacity-60")}>
            {copy.rename.save}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <NameField value={name} onChange={setName} error={error} disabled={pending} />
        <p role="alert" className="font-body text-sm text-danger empty:hidden">
          {failure ?? ""}
        </p>
      </form>
    </Dialog>
  );
}

/** **Elimina**, after a confirmation: a soft delete; the cases stay where they are. */
function DeleteDialog({ row, onClose, onDone }: { row: CollectionRow | null; onClose: () => void; onDone: () => void }) {
  const copy = it.collections.delete;
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const close = () => {
    if (pending) return;
    setFailure(null);
    onClose();
  };
  const confirm = async () => {
    if (row === null || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const result = await deleteCollection({ collectionId: row.id });
      setPending(false);
      if (result.ok || result.error.code === "COLLECTION_NOT_FOUND") {
        onClose();
        onDone();
        return;
      }
      setFailure(copy.failed);
    } catch {
      setPending(false);
      setFailure(copy.failed);
    }
  };
  return (
    <Dialog
      open={row !== null}
      onClose={close}
      title={fill(copy.title, { name: row?.name ?? "" })}
      description={copy.description}
      actions={
        <>
          <button type="button" data-autofocus onClick={close} className={SECONDARY_ACTION}>
            {copy.cancel}
          </button>
          <button type="button" aria-disabled={pending || undefined} onClick={() => void confirm()} className={DANGER_ACTION}>
            {copy.confirm}
          </button>
        </>
      }
    >
      <p role="alert" className="font-body text-sm text-danger empty:hidden">
        {failure ?? ""}
      </p>
    </Dialog>
  );
}

/**
 * **Duplica**, after a confirmation (owner, 2026-12-01): an exact copy, "{name} (copia)". On
 * success the copy's editor opens; on failure the dialog stays open with the error.
 */
function DuplicateDialog({ row, onClose, onDone }: { row: CollectionRow | null; onClose: () => void; onDone: (collectionId: string) => void }) {
  const copy = it.collections.duplicate;
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const close = () => {
    if (pending) return;
    setFailure(null);
    onClose();
  };
  const confirm = async () => {
    if (row === null || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const result = await duplicateCollection({ collectionId: row.id });
      if (result.ok) {
        // Stays pending while the copy's editor loads: no second copy from a second click.
        onDone(result.value.collectionId);
        return;
      }
      setPending(false);
      setFailure(result.error.code === "COLLECTION_NOT_FOUND" ? copy.gone : copy.failed);
    } catch {
      setPending(false);
      setFailure(copy.failed);
    }
  };
  return (
    <Dialog
      open={row !== null}
      onClose={close}
      title={fill(copy.title, { name: row?.name ?? "" })}
      actions={
        <>
          <button type="button" onClick={close} className={SECONDARY_ACTION}>
            {copy.cancel}
          </button>
          <button type="button" data-autofocus aria-disabled={pending || undefined} onClick={() => void confirm()} className={cn(PRIMARY_ACTION, "aria-disabled:opacity-60")}>
            {copy.confirm}
          </button>
        </>
      }
    >
      <p role="alert" className="font-body text-sm text-danger empty:hidden">
        {failure ?? ""}
      </p>
    </Dialog>
  );
}
