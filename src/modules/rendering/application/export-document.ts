import type { ReactElement } from "react";
import type { Page } from "@/modules/generation";
import { composeParts, renderComposed, type ComposeOptions, type ComposePart } from "@/modules/rendering/compose";
import type { ExportFormatId } from "@/modules/rendering/domain/export";
import type { FormatId } from "@/modules/rendering/domain/formats";
import { renderFormat } from "@/modules/rendering/templates";
import { NO_BOUND_VALUES } from "@/modules/rendering/brand/pages";
import type { RenderAsset } from "@/modules/rendering/templates/types";

/**
 * What an export draws, as plain data (owner 2026-12-11: the browser draws it too): the parts
 * composed by `composeParts`, or (a collection's summary post, owner 2026-12-01) pages drawn by
 * one template with no bound values.
 */
export type DrawInput =
  | { kind: "parts"; parts: ComposePart[]; format: FormatId; compose?: ComposeOptions }
  | { kind: "pages"; template: string; pages: Page[]; assets: Record<string, RenderAsset>; format: FormatId };

/** The export's pages as the preview's renderer draws them, still: no animation, videos as their poster. */
export function exportElement(input: DrawInput): ReactElement {
  if (input.kind === "pages") {
    return renderFormat(input.template, input.format, { pages: input.pages, assets: input.assets, values: NO_BOUND_VALUES, options: { still: true } });
  }
  return renderComposed(composeParts(input.parts, input.format, input.compose), { still: true });
}

/**
 * The self-contained page around `markup` (Story 5.3): the fonts, and a page box of exactly
 * the format's size. Every `section.mr-page` is one PDF page or one PNG. No script.
 */
export function exportPageHtml(markup: string, size: { width: number; height: number }, fontCss: string): string {
  const { width, height } = size;
  const pageCss = [
    `@page{size:${width}px ${height}px;margin:0}`,
    `html,body{margin:0;padding:0;background:#FFFFFF}`,
    `body{width:${width}px;-webkit-print-color-adjust:exact;print-color-adjust:exact}`,
    // One page per slide: each slide starts a new page, except the very first.
    `section.mr-page{break-before:page;break-inside:avoid}`,
    `body>.mr-root:first-of-type>section.mr-page:first-of-type{break-before:auto}`,
  ].join("\n");
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><style>${fontCss}</style><style>${pageCss}</style></head><body>${markup}</body></html>`;
}

/** One format's pages, ready for the browser to draw (owner 2026-12-11). */
export interface PreparedDrawing {
  format: ExportFormatId;
  /** `pdf` (one page per `section.mr-page`) or `zip` (one PNG each). */
  extension: "pdf" | "zip";
  /** Pixels of a page. */
  size: { width: number; height: number };
  /** How many pages the file has: what the browser checks its file against. */
  pageCount: number;
  /** In a bundle: the PDF's name at the root, or the folder (ending `/`) of the PNGs. */
  entryName: string;
  /** What to draw; its files as `mr-asset-{i}-end` tokens (`PreparedExport.links`). */
  input: DrawInput;
}

/**
 * An export as the browser makes it (owner 2026-12-11: no worker). One drawing is the file
 * itself (a PDF, or a ZIP of PNGs); two or more go in one ZIP as a bundle does (Story 5.4).
 */
export interface PreparedExport {
  fileName: string;
  drawings: PreparedDrawing[];
  /** Signed GETs (short-lived) of the renditions the drawings' tokens stand for, by index. */
  links: string[];
  /** Indexes of `links` that are a video's original: the browser takes its first frame as the poster. */
  frames?: number[];
  /** Formats asked for that the file leaves out (a collection's unready summary post). */
  leftOut?: ExportFormatId[];
}
