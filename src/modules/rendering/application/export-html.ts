import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Page } from "@/modules/generation";
import { composeParts, renderComposed, type ComposeOptions, type ComposePart } from "@/modules/rendering/compose";
import type { FormatId } from "@/modules/rendering/domain/formats";
import { renderFormat } from "@/modules/rendering/templates";
import { NO_BOUND_VALUES } from "@/modules/rendering/brand/pages";
import type { RenderAsset } from "@/modules/rendering/templates/types";

/**
 * The self-contained HTML of an export (Story 5.3): the parts drawn by the same renderer
 * as the preview (`renderComposed`, still: no animation, videos as their poster) with
 * `renderToStaticMarkup`, the inline fonts, and a page box of exactly the format's size.
 * Every `section.mr-page` is one PDF page or one PNG; nothing is loaded from elsewhere
 * (its images are `data:` URLs). No script. There is no print route.
 */
export function exportHtml(input: {
  parts: readonly ComposePart[];
  format: FormatId;
  size: { width: number; height: number };
  fontCss: string;
  /** How the parts are composed: a client pack's rule (Story 5.9a) or, left out, the default. */
  compose?: ComposeOptions;
}): string {
  return pageHtml(renderComposed(composeParts(input.parts, input.format, input.compose), { still: true }), input.size, input.fontCss);
}

/**
 * `exportHtml` for pages drawn by one template on their own, with no bound values (owner,
 * 2026-12-01: a collection's summary post in Carosello, not a case or client part).
 */
export function exportPagesHtml(input: {
  template: string;
  pages: readonly Page[];
  assets: Readonly<Record<string, RenderAsset>>;
  format: FormatId;
  size: { width: number; height: number };
  fontCss: string;
}): string {
  const body = renderFormat(input.template, input.format, { pages: input.pages, assets: input.assets, values: NO_BOUND_VALUES, options: { still: true } });
  return pageHtml(body, input.size, input.fontCss);
}

function pageHtml(element: ReactElement, size: { width: number; height: number }, fontCss: string): string {
  const { width, height } = size;
  const body = renderToStaticMarkup(element);
  const pageCss = [
    `@page{size:${width}px ${height}px;margin:0}`,
    `html,body{margin:0;padding:0;background:#FFFFFF}`,
    `body{width:${width}px;-webkit-print-color-adjust:exact;print-color-adjust:exact}`,
    // One page per slide: each slide starts a new page, except the very first.
    `section.mr-page{break-before:page;break-inside:avoid}`,
    `body>.mr-root:first-of-type>section.mr-page:first-of-type{break-before:auto}`,
  ].join("\n");
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${fontCss}</style><style>${pageCss}</style></head><body>${body}</body></html>`;
}
