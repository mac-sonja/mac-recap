import type { PreparedDrawing, PreparedExport } from "@/modules/rendering";
import { canvasBytes, drawPages, fetchDataUrl, interFontCss, videoFrameDataUrl } from "./draw-pages";
import { drawingHtml } from "./export-html";
import { jpegPdf, type PdfPage } from "./pdf";
import { storeZip, type ZipEntry } from "./zip";

/** A Presentazione page's resolution in the PDF: 1.5× its pixels (2880 wide), sharp on screens and quick to make. */
const PDF_SCALE = 1.5;
const PDF_JPEG_QUALITY = 0.9;
/** How many files are fetched at once. */
const PARALLEL = 6;

/** The prepared HTML's tokens (`mr-asset-{i}-end`) replaced by the files themselves. */
export function inlineAssets(html: string, data: readonly string[]): string {
  return html.replace(/mr-asset-(\d+)-end/g, (token, i: string) => data[Number(i)] ?? token);
}

/** `01.png`, `02.png`…: at least two digits, as the worker names them. */
export function pngName(index: number, count: number): string {
  return `${String(index + 1).padStart(Math.max(2, String(count).length), "0")}.png`;
}

/** Each link's file as a `data:` URL; a video's original (`frames`) as its frame. */
async function fetchAll(links: readonly string[], frames: readonly number[], signal?: AbortSignal): Promise<string[]> {
  const videos = new Set(frames);
  const data = new Array<string>(links.length);
  let next = 0;
  const worker = async () => {
    while (next < links.length) {
      const i = next++;
      data[i] = videos.has(i) ? await videoFrameDataUrl(links[i]!) : await fetchDataUrl(links[i]!, signal);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, links.length) }, worker));
  return data;
}

/** One drawing as a PDF, or as its PNGs. Throws when its pages don't match `pageCount`. */
async function drawingFile(drawing: PreparedDrawing, html: string, data: readonly string[], fontCss: string, signal?: AbortSignal): Promise<{ pdf: Uint8Array } | { pngs: Uint8Array[] }> {
  // The files go in page by page: the whole HTML with every photo inline would be slow to parse and copy.
  const opts = { fontCss, inline: (markup: string) => inlineAssets(markup, data), ...(signal ? { signal } : {}) };
  if (drawing.extension === "pdf") {
    const pages: PdfPage[] = [];
    const count = await drawPages(html, drawing.size, { ...opts, scale: PDF_SCALE }, async (canvas) => {
      const jpeg = await canvasBytes(canvas, "image/jpeg", PDF_JPEG_QUALITY);
      pages.push({ jpeg, pixelWidth: canvas.width, pixelHeight: canvas.height, ...drawing.size });
    });
    if (count !== drawing.pageCount) throw new Error(`Drew ${count} of ${drawing.pageCount} pages.`);
    return { pdf: jpegPdf(pages) };
  }
  const pngs: Uint8Array[] = [];
  const count = await drawPages(html, drawing.size, { ...opts, scale: 1 }, async (canvas) => {
    pngs.push(await canvasBytes(canvas, "image/png"));
  });
  if (count !== drawing.pageCount) throw new Error(`Drew ${count} of ${drawing.pageCount} slides.`);
  return { pngs };
}

/**
 * The downloaded file of a prepared export, made in this browser (owner 2026-12-11): one
 * format is its PDF or its ZIP of PNGs; two or more one ZIP as the worker's bundle (a PDF at
 * the root, a Carosello's PNGs in its folder). Throws when a file can't be read or a page drawn.
 */
export async function makeExportFile(prepared: PreparedExport, signal?: AbortSignal): Promise<{ blob: Blob; fileName: string }> {
  const [data, fontCss] = await Promise.all([fetchAll(prepared.links, prepared.frames ?? [], signal), interFontCss()]);
  const files = [];
  for (const drawing of prepared.drawings) files.push(await drawingFile(drawing, drawingHtml(drawing), data, fontCss, signal));

  const single = files.length === 1 ? files[0]! : null;
  if (single !== null && "pdf" in single) return { blob: new Blob([single.pdf as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), fileName: prepared.fileName };
  const entries: ZipEntry[] = [];
  files.forEach((file, i) => {
    const drawing = prepared.drawings[i]!;
    if ("pdf" in file) entries.push({ name: drawing.entryName, bytes: file.pdf });
    // Alone, a Carosello's PNGs sit at the ZIP's root; in a bundle, in its folder.
    else file.pngs.forEach((bytes, p) => entries.push({ name: `${single === null ? drawing.entryName : ""}${pngName(p, file.pngs.length)}`, bytes }));
  });
  return { blob: new Blob([storeZip(entries)], { type: "application/zip" }), fileName: prepared.fileName };
}
