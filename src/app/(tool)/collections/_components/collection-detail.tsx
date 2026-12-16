"use client";

import { ChevronLeft, Pencil } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { PRIMARY_ACTION } from "@/app/_components/button-styles";
import { ActivityCard, type ActivityCardLine } from "@/app/(tool)/_components/activity-card";
import { CaseViewer } from "@/app/(tool)/case-studies/_components/case-viewer";
import { CollectionExportButton } from "@/app/(wizard)/collections/[collectionId]/_components/collection-export-button";
import {
  collectionSegments,
  summaryPartKey,
  type CollectionGroup,
  type ViewEdits,
  type ViewPost,
} from "@/app/(wizard)/collections/[collectionId]/_components/collection-file";
import type { Page } from "@/modules/generation";
import { CASE_TEMPLATE, NO_BOUND_VALUES, type FormatId, type RenderAsset } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";

export interface CollectionDetailProps {
  id: string;
  name: string;
  /** Its tags, already as labels (business lines, then industries), drawn as pills as in the Raccolte list (owner 2026-12-14). */
  tags: readonly { label: string; industry: boolean }[];
  groups: readonly CollectionGroup[];
  edits: ViewEdits;
  assets: Readonly<Record<string, RenderAsset>>;
  post: ViewPost;
  /** What **Scarica** puts in the file: the cases with an approved revision, and the ones it leaves out. */
  exportCounts: { available: number; unavailable: number };
  /** Owner 2026-12-16: approved, and the role may share by link: **Scarica** reads **Condividi**, with a Condividi link tab. */
  canShare?: boolean;
  /** Where **Modifica** goes (the collection's editor). */
  editHref: string;
  /** Each case's own page by its id; a case left out has no link. */
  caseHrefs: Readonly<Record<string, string>>;
  /** Its *Attività* (owner 2026-12-14), newest first; null when the log could not be read. */
  activity?: readonly ActivityCardLine[] | null;
  /** The server's clock, so "how long ago" reads the same on the server and in the browser. */
  now?: string;
}

/** A tag's pill, as in the Raccolte list; an industry's on the selected tint. */
const TAG_PILL = "inline-flex items-center rounded-full bg-surface-control px-2.5 py-0.5 font-label text-xs text-foreground";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia?.(REDUCED_MOTION);
  query?.addEventListener?.("change", onChange);
  return () => query?.removeEventListener?.("change", onChange);
}
const useReducedMotion = () =>
  useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia?.(REDUCED_MOTION).matches === true,
    () => false,
  );

/** A key press that belongs to a field being typed in, not to the slideshow. */
const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('input:not([type="checkbox"], [type="radio"]), textarea, select') !== null);

/**
 * A collection's detail page (owner 2026-12-14), laid out like a case's: back to Raccolte; the
 * name and its tags, with **Scarica** (the collection's export dialog) and **Modifica** (its
 * editor) on the right. Below them the preview, read-only: the pages the file would have, the
 * collection's own edits laid over (its words, hidden pages and orders), every format one slide
 * at a time (← →), Video and Carosello showing the summary post. Then the cases in it, each a
 * link to its own page ("Non disponibile" when it has no approved revision any more).
 */
export function CollectionDetail({ id, name, tags, groups, edits, assets, post, exportCounts, canShare = false, editHref, caseHrefs, activity = [], now }: CollectionDetailProps) {
  const [formatId, setFormatId] = useState<FormatId>("presentazione_16_9");
  const [slide, setSlide] = useState(0);
  const still = useReducedMotion();

  const postPart = post.status === "ready" ? post.part : null;
  const segments = useMemo(
    () => collectionSegments(groups, formatId, edits, { partKey: summaryPartKey(id), part: postPart }),
    [groups, formatId, edits, id, postPart],
  );
  const pages = useMemo<Page[]>(() => segments.flatMap((s) => s.pages), [segments]);
  // Each page draws with its own part's template and values (a case's, a client intro's, MAC's).
  const parts = useMemo(() => new Map(segments.flatMap((s) => s.pages.map((p) => [p.pageKey, { template: s.template, values: s.values }] as const))), [segments]);
  const partOf = useCallback((page: Page) => parts.get(page.pageKey), [parts]);

  function pickFormat(next: FormatId) {
    if (next === formatId) return;
    setFormatId(next);
    setSlide(0);
  }

  const step = useCallback(
    (delta: -1 | 1) => setSlide((current) => Math.max(0, Math.min(pages.length - 1, current + delta))),
    [pages.length],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || typing(event.target)) return;
      // The Scarica dialog owns its keys.
      if (event.target instanceof Element && event.target.closest("dialog") !== null) return;
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      step(event.key === "ArrowRight" ? 1 : -1);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [step]);

  const copy = it.collections.detail;
  const cases = groups.flatMap((g) => g.cases.map((c) => ({ ...c, clientName: g.clientName })));

  return (
    <div className="flex flex-col gap-8">
      <Link
        href="/collections"
        className="-ml-1 inline-flex w-fit items-center gap-0.5 rounded-sm font-label text-sm text-foreground-muted transition-colors hover:text-foreground"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        {copy.back}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="min-w-0 font-heading text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] break-words text-foreground-strong">{name}</h1>
          <p className="font-body text-sm text-foreground-muted">{fill(it.collections.caseCount, { n: cases.length })}</p>
          {tags.length > 0 && (
            <ul aria-label={it.collections.table.columns.tags} className="flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <li key={`${tag.industry ? "i" : "b"}:${tag.label}`} className={cn(TAG_PILL, tag.industry && "bg-surface-selected")}>
                  {tag.label}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex items-center gap-2">
          <CollectionExportButton
            collectionId={id}
            name={name}
            availableCount={exportCounts.available}
            unavailableCount={exportCounts.unavailable}
            currentFormat={formatId}
            wording="download"
            size="action"
            share={canShare}
          />
          <Link href={editHref} className={PRIMARY_ACTION}>
            <Pencil aria-hidden="true" className="size-4" />
            {it.collections.edit}
          </Link>
        </div>
      </div>

      {pages.length === 0 ? (
        <p className="flex h-[calc(100dvh-16rem)] min-h-[560px] items-center justify-center rounded-xl border border-border bg-surface font-label text-sm text-foreground-muted">
          {copy.noPages}
        </p>
      ) : (
        <CaseViewer
          formatId={formatId}
          onFormat={pickFormat}
          template={CASE_TEMPLATE}
          pages={pages}
          assets={assets}
          values={NO_BOUND_VALUES}
          partOf={partOf}
          trial={false}
          slide={Math.min(slide, pages.length - 1)}
          onStep={step}
          caption={name}
          reducedMotion={still}
        />
      )}

      <ActivityCard headingId="collection-activity-heading" empty={copy.activity.empty} lines={activity} now={now} />

      <section className="flex flex-col gap-4" aria-labelledby="collection-cases-heading">
        <h2 id="collection-cases-heading" className="font-heading text-lg font-semibold tracking-[-0.01em] text-foreground-strong">
          {copy.casesHeading}
        </h2>
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface">
          {cases.map((c) => {
            const href = c.part === null ? null : (caseHrefs[c.caseId] ?? null);
            return (
              <li key={c.caseId} className="flex items-center justify-between gap-4 px-4 py-3">
                <span className="min-w-0">
                  {href === null ? (
                    <span className="font-medium text-foreground-strong">{c.name}</span>
                  ) : (
                    <Link href={href} className="font-medium text-foreground-strong underline-offset-2 hover:underline">
                      {c.name}
                    </Link>
                  )}
                  <span className="ml-2 text-sm text-foreground-muted">{c.clientName}</span>
                </span>
                {c.part === null && <span className="shrink-0 font-label text-xs text-foreground-muted">{copy.unavailable}</span>}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
