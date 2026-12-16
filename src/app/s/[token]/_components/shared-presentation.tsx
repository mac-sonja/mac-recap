"use client";

import { Maximize, Minimize } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from "react";
import { RenderedPage } from "@/app/(wizard)/_components/configurator/canvas";
import { NAV } from "@/app/(wizard)/_components/configurator/slideshow";
import type { Page } from "@/modules/generation";
import { getFormat, templateOfPage, type BoundValues, type FormatId, type RenderAsset } from "@/modules/rendering";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";

export interface SharedPresentationProps {
  name: string;
  formatId: FormatId;
  template: string;
  /** The format's pages, MAC's own intro and outro among them. */
  pages: readonly Page[];
  assets: Readonly<Record<string, RenderAsset>>;
  values: BoundValues;
  /**
   * A raccolta's pages (owner 2026-12-16): each page's own part's template and bound values, by
   * its key (a case's, a client intro's, MAC's); a page it doesn't name uses `template` and `values`.
   */
  parts?: Readonly<Record<string, { template: string; values: BoundValues }>>;
}

/** The room around the slide, in px (none in full screen). */
const PAD = 24;
/** The pager's band under the slide, in px. */
const PAGER = 72;
/** The smallest horizontal drag that pages, in px. */
const SWIPE_PX = 40;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const noSubscribe = () => () => {};

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia?.(REDUCED_MOTION);
  query?.addEventListener?.("change", onChange);
  return () => query?.removeEventListener?.("change", onChange);
}

/**
 * The shared link's presentation (Story 5.6): one slide at a time, as large as the window allows,
 * on a dark stage with no app chrome, nothing to edit and nothing to download. ‹ ›, the arrow keys
 * and a horizontal swipe page; full screen where the browser allows it. Each slide's text is in
 * the page for screen readers; with reduced motion the slides switch without a fade.
 */
export function SharedPresentation({ name, formatId, template, pages, assets, values, parts }: SharedPresentationProps) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const [index, setIndex] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [full, setFull] = useState(false);
  // The first slide shows at once; only a page change fades in (a fade on load can start late and leave it dull).
  const [moved, setMoved] = useState(false);
  const still = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia?.(REDUCED_MOTION).matches === true,
    () => false,
  );
  const canFull = useSyncExternalStore(
    noSubscribe,
    () => document.fullscreenEnabled === true,
    () => false,
  );

  const count = pages.length;
  const page = pages[Math.min(index, count - 1)];
  const atStart = index <= 0;
  const atEnd = index >= count - 1;

  const step = useCallback(
    (delta: -1 | 1) => {
      setMoved(true);
      setIndex((current) => Math.max(0, Math.min(count - 1, current + delta)));
    },
    [count],
  );

  useLayoutEffect(() => {
    const el = stage.current;
    if (el === null) return;
    const measure = () => setSize((was) => (was.width === el.clientWidth && was.height === el.clientHeight ? was : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === "ArrowRight" || event.key === "PageDown" || event.key === " ") {
        event.preventDefault();
        step(1);
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        step(-1);
      }
    }
    function onFullChange() {
      setFull(root.current !== null && document.fullscreenElement === root.current);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFullChange);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullChange);
    };
  }, [step]);

  function toggleFullscreen() {
    if (full) void document.exitFullscreen?.()?.catch?.(() => {});
    else void root.current?.requestFullscreen?.()?.catch?.(() => {});
  }

  function swipeStart(event: PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || event.pointerType === "mouse") return;
    swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function swipeEnd(event: PointerEvent<HTMLElement>) {
    const start = swipe.current;
    if (start === null || event.pointerId !== start.id) return;
    swipe.current = null;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return;
    step(dx < 0 ? 1 : -1);
  }

  // The widest slide that fits the stage at the format's aspect.
  const { width: w, height: h } = getFormat(formatId).pixelSize;
  const pad = full ? 0 : PAD;
  const slideWidth = Math.max(0, Math.floor(Math.min(size.width - 2 * pad, (size.height - 2 * pad) * (w / h))));

  const button = (delta: -1 | 1) => {
    const off = delta < 0 ? atStart : atEnd;
    const label = delta < 0 ? it.share.page.previous : it.share.page.next;
    return (
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-keyshortcuts={delta < 0 ? "ArrowLeft" : "ArrowRight"}
        aria-disabled={off}
        onClick={() => !off && step(delta)}
        className={cn(NAV, "size-11 text-[24px]")}
      >
        <span aria-hidden="true">{delta < 0 ? "‹" : "›"}</span>
      </button>
    );
  };

  return (
    <div ref={root} data-shared-presentation="" className="relative flex h-dvh w-full flex-col overflow-hidden bg-surface-inverse text-surface-inverse-foreground">
      <main
        ref={stage}
        aria-label={fill(it.share.page.label, { name })}
        onPointerDown={swipeStart}
        onPointerUp={swipeEnd}
        onPointerCancel={() => (swipe.current = null)}
        className="grid min-h-0 flex-1 touch-pan-y place-items-center"
      >
        {page !== undefined && slideWidth > 0 && (
          <div
            key={page.pageKey}
            data-slide={page.pageKey}
            className={cn("relative shrink-0 overflow-hidden", !full && "rounded-md shadow-page", !still && moved && "animate-enter")}
            style={{ width: slideWidth } as CSSProperties}
          >
            <RenderedPage
              formatId={formatId}
              template={templateOfPage(page, parts?.[page.pageKey]?.template ?? template)}
              page={page}
              number={index + 1}
              assets={assets}
              values={parts?.[page.pageKey]?.values ?? values}
              animateTexts={false}
            />
          </div>
        )}
      </main>
      <div className={cn("flex shrink-0 items-center justify-center gap-5 px-4", full ? "absolute inset-x-0 bottom-4" : "")} style={full ? undefined : { height: PAGER }}>
        {button(-1)}
        <p aria-live="polite" className="min-w-16 text-center font-label text-[13px] tabular-nums opacity-80">
          {fill(it.share.page.counter, {
            i: Math.min(index, count - 1) + 1,
            n: count,
          })}
        </p>
        {button(1)}
      </div>
      {canFull && (
        <button
          type="button"
          aria-label={full ? it.share.page.exitFullscreen : it.share.page.fullscreen}
          title={full ? it.share.page.exitFullscreen : it.share.page.fullscreen}
          onClick={toggleFullscreen}
          className="absolute top-4 right-4 grid size-10 place-items-center rounded-full text-surface-inverse-foreground opacity-70 transition-opacity duration-150 hover:opacity-100 max-lg:hidden"
        >
          {full ? <Minimize aria-hidden="true" className="size-4" /> : <Maximize aria-hidden="true" className="size-4" />}
        </button>
      )}
    </div>
  );
}
