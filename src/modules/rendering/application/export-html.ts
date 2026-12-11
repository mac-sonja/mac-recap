import { renderToStaticMarkup } from "react-dom/server";
import type { Page } from "@/modules/generation";
import type { ComposeOptions, ComposePart } from "@/modules/rendering/compose";
import { exportElement, exportPageHtml, type DrawInput } from "@/modules/rendering/application/export-document";
import type { FormatId } from "@/modules/rendering/domain/formats";
import type { RenderAsset } from "@/modules/rendering/templates/types";

/**
 * The self-contained HTML of an export (Story 5.3), for the worker's Chromium: `input` drawn by
 * the preview's renderer (`exportElement`) with `renderToStaticMarkup`, the inline fonts and a
 * page box of exactly the format's size. Its images are `data:` URLs: nothing is loaded from
 * elsewhere. No script. There is no print route. Worker only: Next refuses `react-dom/server`
 * in web server code (the browser renders it itself, owner 2026-12-11).
 */
export function exportHtmlOf(input: DrawInput, size: { width: number; height: number }, fontCss: string): string {
  return exportPageHtml(renderToStaticMarkup(exportElement(input)), size, fontCss);
}

/** `exportHtmlOf` for parts, composed by default or with `compose` (a client pack's rule, Story 5.9a). */
export function exportHtml(input: {
  parts: readonly ComposePart[];
  format: FormatId;
  size: { width: number; height: number };
  fontCss: string;
  compose?: ComposeOptions;
}): string {
  return exportHtmlOf(
    { kind: "parts", parts: [...input.parts], format: input.format, ...(input.compose === undefined ? {} : { compose: input.compose }) },
    input.size,
    input.fontCss,
  );
}

/** `exportHtmlOf` for pages drawn by one template on their own (owner, 2026-12-01: a collection's summary post). */
export function exportPagesHtml(input: {
  template: string;
  pages: readonly Page[];
  assets: Readonly<Record<string, RenderAsset>>;
  format: FormatId;
  size: { width: number; height: number };
  fontCss: string;
}): string {
  return exportHtmlOf({ kind: "pages", template: input.template, pages: [...input.pages], assets: { ...input.assets }, format: input.format }, input.size, input.fontCss);
}
