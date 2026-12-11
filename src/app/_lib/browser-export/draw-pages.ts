/**
 * Draws an export's pages in the browser (owner 2026-12-11: downloads are made here, no
 * worker). Each `section.mr-page` of the export HTML is laid into an SVG `foreignObject` with
 * the page's styles and the fonts inline, drawn on a canvas and taken as an image. Every image
 * the HTML references must already be a `data:` URL (an SVG drawn as an image loads nothing).
 */

const XHTML = "http://www.w3.org/1999/xhtml";

/** The file `blob` as a `data:` URL. */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

/** `url`'s bytes as a `data:` URL; throws when it can't be read. */
export async function fetchDataUrl(url: string, signal?: AbortSignal): Promise<string> {
  const response = await fetch(url, { mode: "cors", credentials: "omit", ...(signal ? { signal } : {}) });
  if (!response.ok) throw new Error(`fetch ${response.status}`);
  return blobToDataUrl(await response.blob());
}

/** How long a video may take to give its frame. */
const FRAME_TIMEOUT_MS = 30_000;
/** A taken frame's widest side, in pixels: a Presentazione page is 1920 wide. */
const FRAME_MAX = 1920;

/**
 * A video's frame at 0.1 s as a JPEG `data:` URL: its poster, when the worker that makes
 * posters isn't there (owner 2026-12-11). Throws when the video can't be read in time.
 */
export function videoFrameDataUrl(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const done = (fn: () => void) => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      fn();
    };
    const timer = setTimeout(() => done(() => reject(new Error("The video took too long."))), FRAME_TIMEOUT_MS);
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onerror = () => done(() => reject(new Error("The video could not be read.")));
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.1, Number.isFinite(video.duration) ? video.duration / 2 : 0.1);
    };
    video.onseeked = () => {
      try {
        const ratio = Math.min(1, FRAME_MAX / Math.max(video.videoWidth, video.videoHeight, 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
        canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
        const context = canvas.getContext("2d");
        if (context === null) throw new Error("No canvas.");
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/jpeg", 0.9);
        done(() => resolve(data));
      } catch (error) {
        done(() => reject(error instanceof Error ? error : new Error("The frame could not be taken.")));
      }
    };
    video.src = url;
  });
}

let interCss: Promise<string> | undefined;

/**
 * Inter as `@font-face` rules named `Inter` (the templates' family), the files inline: the
 * faces the page already loads (next/font names them `__Inter_…`). Empty when none is found:
 * the pages then fall back as the preview does.
 */
export function interFontCss(): Promise<string> {
  interCss ??= (async () => {
    const rules: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      let list: CSSRuleList;
      try {
        list = sheet.cssRules;
      } catch {
        continue; // Another origin's sheet.
      }
      for (const rule of Array.from(list)) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        const family = rule.style.getPropertyValue("font-family");
        if (!/inter/i.test(family) || /fallback/i.test(family)) continue;
        const src = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(rule.style.getPropertyValue("src"))?.[1];
        if (src === undefined) continue;
        try {
          const data = await fetchDataUrl(new URL(src, sheet.href ?? document.baseURI).href);
          const weight = rule.style.getPropertyValue("font-weight") || "100 900";
          const style = rule.style.getPropertyValue("font-style") || "normal";
          const range = rule.style.getPropertyValue("unicode-range");
          rules.push(`@font-face{font-family:"Inter";src:url("${data}");font-weight:${weight};font-style:${style};font-display:block;${range ? `unicode-range:${range};` : ""}}`);
        } catch {
          // A face that can't be read is left out.
        }
      }
    }
    return rules.join("\n");
  })();
  return interCss;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The page could not be drawn."));
    img.src = src;
  });
}


/**
 * Each page of `html` (one `section.mr-page` each, in order) drawn at `size` × `scale`,
 * handed to `take` as a canvas before the next is drawn (one canvas in memory at a time).
 * Throws when a page can't be drawn or `signal` aborts.
 */
export async function drawPages(
  html: string,
  size: { width: number; height: number },
  options: {
    scale: number;
    fontCss: string;
    signal?: AbortSignal;
    /** Puts the files in one page's markup (`html` keeps them as tokens: small to parse and copy). */
    inline?: (markup: string) => string;
  },
  take: (canvas: HTMLCanvasElement, index: number) => Promise<void>,
): Promise<number> {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const styles = Array.from(doc.head.querySelectorAll("style"), (style) => style.textContent ?? "").join("\n");
  const count = doc.querySelectorAll("section.mr-page").length;
  const serializer = new XMLSerializer();
  const inline = options.inline ?? ((markup: string) => markup);
  const { width, height } = size;

  for (let index = 0; index < count; index++) {
    options.signal?.throwIfAborted();
    // The body with only this page: its wrappers (and their styles) stay.
    const body = doc.body.cloneNode(true) as HTMLElement;
    body.querySelectorAll("section.mr-page").forEach((section, i) => {
      if (i !== index) section.remove();
    });
    const root = doc.createElementNS(XHTML, "div");
    root.setAttribute("style", `width:${width}px;height:${height}px;overflow:hidden;margin:0;background:#FFFFFF`);
    const style = doc.createElementNS(XHTML, "style");
    style.textContent = `${options.fontCss}\n${styles}`;
    root.append(style, ...Array.from(body.childNodes));
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<foreignObject x="0" y="0" width="${width}" height="${height}">${inline(serializer.serializeToString(root))}</foreignObject></svg>`;
    // A `data:` URL, not a blob: Chrome taints a canvas drawn from a blob SVG with a foreignObject.
    const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * options.scale);
    canvas.height = Math.round(height * options.scale);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("No canvas.");
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Safari decodes an SVG's inner images and fonts on the first draw: decode, then draw twice.
    await image.decode().catch(() => undefined);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    await take(canvas, index);
  }
  return count;
}

/** A canvas as a file of `type`. */
export function canvasBytes(canvas: HTMLCanvasElement, type: "image/png" | "image/jpeg", quality?: number): Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) reject(new Error("The page could not be saved."));
        else void blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject);
      },
      type,
      quality,
    );
  });
}
