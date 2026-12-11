import { concat } from "./zip";

/** One PDF page: a JPEG drawn over the whole page, and the page's size in CSS pixels. */
export interface PdfPage {
  jpeg: Uint8Array;
  /** The JPEG's own pixels (it may be drawn at a higher resolution than the page). */
  pixelWidth: number;
  pixelHeight: number;
  /** The page in CSS pixels (1920×1080 for Presentazione): 1 px = 0.75 pt, as Chromium prints. */
  width: number;
  height: number;
}

/**
 * A PDF of one full-page JPEG per page (owner 2026-12-11: made in the browser, no worker).
 * Uncompressed objects, no object streams: each page is a `/Type /Page` the worker's
 * `pdfPageCount` counts.
 */
export function jpegPdf(pages: readonly PdfPage[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk);
    length += chunk.length;
  };
  const text = (s: string) => push(encoder.encode(s));
  const object = (id: number, body: () => void) => {
    offsets[id] = length;
    text(`${id} 0 obj\n`);
    body();
    text("\nendobj\n");
  };

  text("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  // 1: catalog, 2: pages, then per page: page, content, image.
  const pageIds = pages.map((_, i) => 3 + i * 3);
  object(1, () => text("<< /Type /Catalog /Pages 2 0 R >>"));
  object(2, () => text(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`));
  pages.forEach((page, i) => {
    const [pageId, contentId, imageId] = [pageIds[i]!, pageIds[i]! + 1, pageIds[i]! + 2];
    const w = round(page.width * 0.75);
    const h = round(page.height * 0.75);
    object(pageId, () =>
      text(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`),
    );
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    object(contentId, () => text(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    object(imageId, () => {
      text(
        `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      );
      push(page.jpeg);
      text("\nendstream");
    });
  });
  const count = 3 + pages.length * 3;
  const xref = length;
  text(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) text(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  text(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return concat(chunks);
}

const round = (n: number) => Math.round(n * 100) / 100;
