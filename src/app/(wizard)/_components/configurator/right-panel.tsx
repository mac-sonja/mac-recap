"use client";

import { LayoutGrid, List, PanelRight, Search, Trash2 } from "lucide-react";
import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import { PRESSABLE } from "@/app/_components/button-styles";
import { SEARCH_FIELD, SEARCH_ICON } from "@/app/_components/field-styles";
import type { Page } from "@/modules/generation";
import type { ListedAsset } from "@/modules/material";
import { hasBrandPages, renderFormat, type BoundValues, type FormatId, type RenderAsset } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { pageAssetIds, type MediaUploadRules } from "./media-files";
import { MediaTab, type MediaRemoval } from "./media-tab";
import { isIntroPage } from "./client-file";
import { groupLabelOf, type PageGroups } from "./page-groups";
import { ASPECT, EYEBROW, ICON_BUTTON, SEG, SEG_BUTTON } from "./styles";
import type { Subject } from "./use-document";

/**
 * The pages in order, cut into runs of one group each, as the canvas groups them: a page
 * moved into another section's place (Story 4.13) keeps its own label, where it now is.
 * Client mode (Story 4.11a) groups by role: Introduzione, Chiusura.
 */
function runsOf<T extends { page: Page }>(items: readonly T[], groups: PageGroups): { label: string; items: T[] }[] {
  const runs: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const label = groupLabelOf(item.page, groups);
    const last = runs.at(-1);
    if (last !== undefined && last.label === label) last.items.push(item);
    else runs.push({ label, items: [item] });
  }
  return runs;
}

/** A Pagine thumbnail's drag data type (Story 4.13): its page key, in a type the canvas and the Media tab ignore. */
const PAGE_DRAG_TYPE = "application/x-mac-page";
/** A **Progetti del cliente** row's drag data type (Story 4.12b): its case's group key; pages and rows never mix. */
const PROJECT_DRAG_TYPE = "application/x-mac-project";

/** A run of Pagine thumbnails in the client's file (Story 4.12a): Introduzione or Chiusura, drawn with the intro's template and values. */
export interface PagineGroup {
  key: string;
  label: string;
  template: string;
  values: BoundValues;
  pages: readonly Page[];
  /** The number of its first page in the file. */
  start: number;
  /** Shown in place of the thumbnails when it has none (the intro isn't ready). */
  empty?: string;
}

/** One case in **Progetti del cliente** (Story 4.12a): its first page's thumbnail, its name, code and page count. */
export interface ProjectRow {
  /** The case's group key on the canvas. */
  key: string;
  name: string;
  code: string;
  template: string;
  values: BoundValues;
  first: Page | undefined;
  /** The number of its first page in the file. */
  start: number;
  count: number;
}

/** Pagine of the client's file: Introduzione thumbnails, a row per case, Chiusura thumbnails. */
export interface FilePagine {
  intro: PagineGroup;
  projects: readonly ProjectRow[];
  closing: PagineGroup;
}

/** The right panel's tabs. */
export type RightTab = "pages" | "media";

export interface RightPanelProps {
  /** Hidden from its own bar; kept mounted so its state survives. */
  hidden?: boolean;
  formatId: FormatId;
  /** MAC's opening page comes first on the canvas, so the pages are numbered from 2 (as the canvas's `brand`). */
  brand?: boolean;
  template: string;
  pages: readonly Page[];
  assets: Readonly<Record<string, RenderAsset>>;
  values: BoundValues;
  /** The selected page, marked `aria-current`. */
  currentPageKey: string | undefined;
  onSelectPage: (pageKey: string) => void;
  /** A thumbnail dropped on another (Story 4.13); undefined: thumbnails don't drag. */
  onMovePage?: (from: string, to: string) => void;
  /** The bin shown on a thumbnail on hover (owner 2026-12-14): asks, then deletes that page; undefined: no bin. */
  onDeletePage?: (pageKey: string) => void;
  /** **+ Nuova pagina** after the last thumbnail (owner, 2026-12-02), as the canvas's + Aggiungi pagina; undefined: none. */
  onAddPage?: () => void;
  /** Whose Media the tab lists and uploads to: the case (Story 4.5a), or in client mode the intro's client (Story 4.11a). */
  subject: Subject;
  /** How Pagine groups the pages: by section (a case), or by role (client mode, Story 4.11a). */
  pageGroups?: PageGroups;
  /** Story 4.12a: the client's file; `pages` is then every page of the file, flattened. */
  file?: FilePagine;
  /** A **Progetti del cliente** row clicked: the canvas scrolls to that case. */
  onSelectGroup?: (key: string) => void;
  /**
   * Story 4.12b: a project row dropped on another (or moved with Alt+↑/↓) goes to that row's
   * position (from 0, among every row); undefined: the rows don't move.
   */
  onMoveProject?: (key: string, to: number, onRollback?: () => void) => void;
  /** The case's images and videos, oldest first; client mode: the client's. */
  media: readonly ListedAsset[];
  /** The client's images and videos, in position order: the Media tab's "Del cliente" group (Story 4.5c-2); client mode: its cases' ("Dalle sue case"). */
  clientMedia?: readonly ListedAsset[];
  mediaRules: MediaUploadRules;
  /** A message at the top of the canvas. */
  say: (text: string) => void;
  /** The tab shown; the configurator owns it, so **Sostituisci dai Media** can open Media (Story 4.5b). */
  tab: RightTab;
  onTab: (tab: RightTab) => void;
  /** The Media tab's button, focused when the left panel opens it. */
  mediaTabRef?: Ref<HTMLButtonElement>;
  /** A Media tile clicked (Story 4.5b); undefined while nothing can be placed. */
  onPickMedia?: (file: ListedAsset) => void;
  /** The case's images and videos as the Media tab read them again. */
  onMediaListed?: (files: readonly ListedAsset[]) => void;
  /** The Media tab's bin on its own files (owner 2026-12-04); undefined for a role that may not remove them. */
  mediaRemoval?: MediaRemoval;
  /** Bumped when a file reached the Media from elsewhere (a mockup's Inserisci): the tab reads its files again. */
  mediaRefresh?: number;
  onHide: () => void;
  hideRef: Ref<HTMLButtonElement>;
}

/**
 * A page's live thumbnail: the page itself, drawn by the format's renderer, still
 * (no animation, videos show their poster). Memoised: only a changed page redraws.
 */
const Thumbnail = memo(function Thumbnail({
  formatId,
  template,
  page,
  number,
  assets,
  values,
}: {
  formatId: FormatId;
  template: string;
  page: Page;
  number: number;
  assets: Readonly<Record<string, RenderAsset>>;
  values: BoundValues;
}) {
  return (
    <span aria-hidden="true" className={cn("pointer-events-none isolate block w-full overflow-hidden rounded-md bg-surface-raised shadow-card", ASPECT[formatId])}>
      {renderFormat(template, formatId, { pages: [page], assets, values, options: { still: true, startPage: number } })}
    </span>
  );
});

/**
 * The right panel (224 px, mockup `.pane-r`): the tabs **Pagine** and **Media** (Story
 * 4.5a, `MediaTab`), **Cerca** on Media only (filters the files by file name; owner, 2026-12-02)
 * and the grid or list view, shared by both tabs. Pagine lists the format's pages as live
 * thumbnails, grouped by section and labelled by number; clicking one selects that page and
 * brings it to the middle of the canvas. **+ Nuova pagina** is pinned under the list.
 */
export function RightPanel({
  hidden = false,
  formatId,
  brand = false,
  template,
  pages,
  assets,
  values,
  currentPageKey,
  onSelectPage,
  onMovePage,
  onDeletePage,
  onAddPage,
  subject,
  pageGroups = "section",
  file,
  onSelectGroup,
  onMoveProject,
  media,
  clientMedia,
  mediaRules,
  say,
  tab,
  onTab: setTab,
  mediaTabRef,
  onPickMedia,
  onMediaListed,
  mediaRemoval,
  mediaRefresh,
  onHide,
  hideRef,
}: RightPanelProps) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const searchId = useId();
  // As the canvas numbers them: in Presentazione MAC's intro is page 1, so the pages run on from 2.
  const offset = brand && hasBrandPages(formatId) && pages.length > 0 ? 1 : 0;
  const shown = pages.map((page, i) => ({ page, number: i + 1 + offset }));
  const onPage = useMemo(() => pageAssetIds(pages), [pages]);
  /** The thumbnail a dragged page would land on (marked with an accent line). */
  const [dropOn, setDropOn] = useState<string | null>(null);
  /** The page being dragged. */
  const [dragging, setDragging] = useState<string | null>(null);
  const indexOf = (pageKey: string) => pages.findIndex((p) => p.pageKey === pageKey);
  /** Story 4.12b: the project row being dragged, and the one it would land on. */
  const [draggingProject, setDraggingProject] = useState<string | null>(null);
  const [projectDropOn, setProjectDropOn] = useState<string | null>(null);
  const projectIndex = (key: string) => file?.projects.findIndex((row) => row.key === key) ?? -1;
  /** The row moved with the keyboard: it keeps the focus once it has moved. */
  const refocus = useRef<string | null>(null);
  const moveHintId = useId();
  const projectsRef = useRef<HTMLDivElement>(null);
  const projectOrder = file?.projects.map((row) => row.key).join(",");
  useLayoutEffect(() => {
    const key = refocus.current;
    if (key === null) return;
    refocus.current = null;
    const row = projectsRef.current?.querySelector<HTMLElement>(`[data-project="${key}"]`);
    if (row !== null && row !== undefined && document.activeElement !== row) row.focus();
  }, [projectOrder]);

  /** A page's thumbnail button: selects it; drags onto another to move it there (Story 4.13). */
  const thumb = (page: Page, number: number, template: string, values: BoundValues) => (
                  <div key={page.pageKey} className="group/thumb relative">
                  <button
                    type="button"
                    data-thumb={page.pageKey}
                    aria-current={page.pageKey === currentPageKey ? "true" : undefined}
                    onClick={() => onSelectPage(page.pageKey)}
                    draggable={onMovePage !== undefined}
                    onDragStart={(event) => {
                      setDragging(page.pageKey);
                      event.dataTransfer.setData(PAGE_DRAG_TYPE, page.pageKey);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setDropOn(null);
                    }}
                    onDragOver={(event) => {
                      if (onMovePage === undefined || !event.dataTransfer.types.includes(PAGE_DRAG_TYPE)) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      if (dropOn !== page.pageKey) setDropOn(page.pageKey);
                    }}
                    onDragLeave={() => setDropOn((current) => (current === page.pageKey ? null : current))}
                    onDrop={(event) => {
                      if (onMovePage === undefined || !event.dataTransfer.types.includes(PAGE_DRAG_TYPE)) return;
                      event.preventDefault();
                      setDropOn(null);
                      const from = event.dataTransfer.getData(PAGE_DRAG_TYPE) || dragging;
                      setDragging(null);
                      if (from && from !== page.pageKey) onMovePage(from, page.pageKey);
                    }}
                    // Where the page lands: above this one when it comes from below, below it when it comes from above.
                    data-drop={
                      dropOn === page.pageKey && dragging !== null && dragging !== page.pageKey
                        ? indexOf(dragging) > indexOf(page.pageKey)
                          ? "before"
                          : "after"
                        : undefined
                    }
                    className={cn(
                      "flex w-full rounded-lg p-1.5 text-left transition-colors duration-150 hover:bg-surface-hover aria-[current=true]:bg-surface-selected",
                      "data-[drop=before]:shadow-[0_-3px_0_var(--color-accent)] data-[drop=after]:shadow-[0_3px_0_var(--color-accent)]",
                      view === "grid" ? "flex-col gap-1.5" : "flex-row items-center gap-2.5",
                    )}
                  >
                    <span className={cn("block", view === "grid" ? "w-full" : "w-[52px] shrink-0")}>
                      <Thumbnail formatId={formatId} template={template} page={page} number={number} assets={assets} values={values} />
                    </span>
                    <small aria-hidden="true" className="min-w-0 truncate font-label text-[12.5px] text-foreground-muted">
                      {fill(it.configurator.canvas.pageLabel, { n: number })}
                    </small>
                    <span className="sr-only">{fill(it.configurator.canvas.pageName, { n: number, name: page.name })}</span>
                  </button>
                  {/* A sibling, not inside the thumbnail's button; shown on hover or when focused. The intro stays (owner, 2026-12-02). */}
                  {onDeletePage !== undefined && !isIntroPage(page.pageKey) && (
                    <button
                      type="button"
                      data-thumb-delete={page.pageKey}
                      onClick={() => onDeletePage(page.pageKey)}
                      aria-label={fill(it.configurator.pages.deleteLabel, { n: number })}
                      title={fill(it.configurator.pages.deleteLabel, { n: number })}
                      className={cn(
                        // Dark on any page (a white one hid it, owner 2026-12-14), above the thumbnail's own layers.
                        "absolute z-10 inline-flex size-7 items-center justify-center rounded-full bg-surface-inverse text-surface-inverse-foreground opacity-0 shadow-card transition-[opacity,background-color] duration-150 group-hover/thumb:opacity-100 hover:bg-danger hover:text-danger-foreground focus-visible:opacity-100",
                        PRESSABLE,
                        view === "grid" ? "top-2.5 right-2.5" : "top-1/2 right-1.5 -translate-y-1/2",
                      )}
                    >
                      <Trash2 aria-hidden="true" className="size-[15px]" />
                    </button>
                  )}
                  </div>
  );

  /** Story 4.12a: Introduzione or Chiusura of the client's file, as thumbnails. */
  const fileGroup = (group: PagineGroup) => {
    const items = group.pages.map((page, i) => ({ page, number: group.start + i }));
    return (
      <div key={group.key} className="mb-4 last:mb-0">
        <p className={EYEBROW}>{group.label}</p>
        {group.pages.length === 0 && group.empty !== undefined && <p className="font-label text-[12.5px] text-foreground-muted">{group.empty}</p>}
        <div className="flex flex-col gap-1.5">{items.map(({ page, number }) => thumb(page, number, group.template, group.values))}</div>
      </div>
    );
  };

  return (
    <aside aria-label={it.configurator.panels.right} hidden={hidden} className="col-start-3 row-start-1 flex min-h-0 flex-col border-l border-border bg-surface-sidebar">
      <div className="flex shrink-0 flex-col gap-2.5 border-b border-border p-3.5">
        <div className="flex items-center gap-1.5">
          <div role="group" aria-label={it.configurator.tabs.label} className={cn(SEG, "flex flex-1")}>
            <button type="button" aria-pressed={tab === "pages"} onClick={() => setTab("pages")} className={cn(SEG_BUTTON, "flex-1 px-1.5")}>
              {it.configurator.tabs.pages}
            </button>
            <button ref={mediaTabRef} type="button" aria-pressed={tab === "media"} onClick={() => setTab("media")} className={cn(SEG_BUTTON, "flex-1 px-1.5")}>
              {it.configurator.tabs.media}
            </button>
          </div>
          <button
            ref={hideRef}
            type="button"
            onClick={onHide}
            aria-label={it.configurator.panels.hideRight}
            title={it.configurator.panels.hide}
            className={ICON_BUTTON}
          >
            <PanelRight aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div className="flex justify-end gap-2">
          {/* Cerca on Media only (owner, 2026-12-02): Pagine has none. */}
          {tab === "media" && (
            <div className="relative min-w-0 flex-1">
              <label htmlFor={searchId} className="sr-only">
                {it.configurator.search.mediaLabel}
              </label>
              <Search aria-hidden="true" className={SEARCH_ICON} />
              <input
                id={searchId}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={it.configurator.search.placeholder}
                className={SEARCH_FIELD}
              />
            </div>
          )}
          <div role="group" aria-label={it.configurator.view.label} className={SEG}>
            <button type="button" aria-pressed={view === "grid"} aria-label={it.configurator.view.grid} title={it.configurator.view.grid} onClick={() => setView("grid")} className={cn(SEG_BUTTON, "px-2")}>
              <LayoutGrid aria-hidden="true" className="size-[15px]" />
            </button>
            <button type="button" aria-pressed={view === "list"} aria-label={it.configurator.view.list} title={it.configurator.view.list} onClick={() => setView("list")} className={cn(SEG_BUTTON, "px-2")}>
              <List aria-hidden="true" className="size-[15px]" />
            </button>
          </div>
        </div>
      </div>

      <div hidden={tab !== "pages"} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-3.5">
          {file !== undefined && (
            <>
              {fileGroup(file.intro)}
              <div className="mb-4 last:mb-0">
                <p className={EYEBROW}>{it.configurator.file.projects}</p>
                {onMoveProject !== undefined && (
                  <span id={moveHintId} hidden>
                    {it.configurator.file.projectMove}
                  </span>
                )}
                <div ref={projectsRef} className="flex flex-col gap-1.5">
                  {file.projects.map((row) => (
                      <button
                        key={row.key}
                        type="button"
                        data-project={row.key}
                        onClick={() => onSelectGroup?.(row.key)}
                        // Story 4.12b: dragged onto another row, or Alt+↑/↓, it moves to that place; saved at once.
                        draggable={onMoveProject === undefined ? undefined : true}
                        {...(onMoveProject === undefined
                          ? {}
                          : { title: it.configurator.file.projectMove, "aria-describedby": moveHintId, "aria-keyshortcuts": "Alt+ArrowUp Alt+ArrowDown" })}
                        onKeyDown={(event) => {
                          if (onMoveProject === undefined || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
                          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                          event.preventDefault();
                          const to = projectIndex(row.key) + (event.key === "ArrowUp" ? -1 : 1);
                          if (to < 0 || to >= file.projects.length) return;
                          refocus.current = row.key;
                          // A failed save puts the row back: it keeps the focus there too.
                          onMoveProject(row.key, to, () => {
                            refocus.current = row.key;
                          });
                        }}
                        onDragStart={(event) => {
                          if (onMoveProject === undefined) return;
                          setDraggingProject(row.key);
                          event.dataTransfer.setData(PROJECT_DRAG_TYPE, row.key);
                          event.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          setDraggingProject(null);
                          setProjectDropOn(null);
                        }}
                        onDragOver={(event) => {
                          if (onMoveProject === undefined || !event.dataTransfer.types.includes(PROJECT_DRAG_TYPE)) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          if (projectDropOn !== row.key) setProjectDropOn(row.key);
                        }}
                        onDragLeave={() => setProjectDropOn((current) => (current === row.key ? null : current))}
                        onDrop={(event) => {
                          if (onMoveProject === undefined || !event.dataTransfer.types.includes(PROJECT_DRAG_TYPE)) return;
                          event.preventDefault();
                          setProjectDropOn(null);
                          const from = event.dataTransfer.getData(PROJECT_DRAG_TYPE) || draggingProject;
                          setDraggingProject(null);
                          if (from && from !== row.key && projectIndex(from) >= 0) onMoveProject(from, projectIndex(row.key));
                        }}
                        // Where the case lands: above this row when it comes from below, below it when it comes from above.
                        data-drop={
                          projectDropOn === row.key && draggingProject !== null && draggingProject !== row.key
                            ? projectIndex(draggingProject) > projectIndex(row.key)
                              ? "before"
                              : "after"
                            : undefined
                        }
                        className={cn(
                          "flex rounded-lg p-1.5 text-left transition-colors duration-150 hover:bg-surface-hover",
                          "data-[drop=before]:shadow-[0_-3px_0_var(--color-accent)] data-[drop=after]:shadow-[0_3px_0_var(--color-accent)]",
                          view === "grid" ? "flex-col gap-1.5" : "flex-row items-center gap-2.5",
                        )}
                      >
                        <span className={cn("block", view === "grid" ? "w-full" : "w-[52px] shrink-0")}>
                          {row.first === undefined ? (
                            <span aria-hidden="true" className={cn("block w-full rounded-md bg-surface-raised shadow-card", ASPECT[formatId])} />
                          ) : (
                            <Thumbnail formatId={formatId} template={row.template} page={row.first} number={row.start} assets={assets} values={row.values} />
                          )}
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate font-label text-[12.5px] font-medium text-foreground">{row.name}</span>
                          <small className="truncate font-label text-[12px] text-foreground-muted">{fill(it.configurator.file.projectPages, { code: row.code, n: row.count })}</small>
                        </span>
                      </button>
                    ))}
                </div>
              </div>
              {fileGroup(file.closing)}
            </>
          )}
          {(file === undefined ? runsOf(shown, pageGroups) : []).map(({ label, items: inSection }, run) => {
            return (
              <div key={`${label}-${run}`} className="mb-4 last:mb-0">
                <p className={EYEBROW}>{label}</p>
                <div className="flex flex-col gap-1.5">
                  {inSection.map(({ page, number }) => thumb(page, number, template, values))}
                </div>
              </div>
            );
          })}
        </div>
        {/* Pinned at the foot, as the Media tab's drop zone (owner, 2026-12-11): it stays in view however long the list. */}
        {onAddPage !== undefined && (
          <div className="shrink-0 border-t border-border bg-surface-sidebar px-3.5 py-3">
            <button
              type="button"
              data-add-page-side
              onClick={onAddPage}
              className="h-9 w-full rounded-lg border-[1.5px] border-dashed border-border-strong font-label text-[12.5px] font-semibold text-foreground-muted transition-colors duration-150 hover:border-accent hover:text-foreground"
            >
              {it.configurator.pages.addSide}
            </button>
          </div>
        )}
      </div>
      <MediaTab
        hidden={tab !== "media"}
        subject={subject}
        initialFiles={media}
        clientFiles={clientMedia}
        rules={mediaRules}
        assets={assets}
        onPage={onPage}
        query={query}
        view={view}
        say={say}
        onPick={onPickMedia}
        onListed={onMediaListed}
        removal={mediaRemoval}
        {...(mediaRefresh === undefined ? {} : { refresh: mediaRefresh })}
      />
    </aside>
  );
}
