import { renderToStaticMarkup } from "react-dom/server";
import { exportElement, exportPageHtml, type PreparedDrawing } from "@/modules/rendering";

/**
 * A prepared drawing's HTML, rendered in this browser (owner 2026-12-11) by the preview's
 * renderer, as the worker renders it: Next refuses `react-dom/server` in server code. Its
 * files are still tokens; the fonts are laid in when its pages are drawn.
 */
export function drawingHtml(drawing: PreparedDrawing): string {
  return exportPageHtml(renderToStaticMarkup(exportElement(drawing.input)), drawing.size, "");
}
