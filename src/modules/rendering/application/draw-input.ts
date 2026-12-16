import { BUSINESS_LINES, referencedAssetIds, type BusinessLine } from "@/modules/case-study";
import { composeParts, type ComposeOptions } from "@/modules/rendering/compose";
import type { DrawInput } from "@/modules/rendering/application/export-document";
import { composePartOf, type DrawPart, type ExportDrawing } from "@/modules/rendering/application/export-source";
import type { BoundValues, RenderAsset } from "@/modules/rendering/templates/types";
import { it } from "@/shared/i18n/it";
import { log } from "@/shared/log";
import { err, ok, type Result } from "@/shared/result";
import type { LogoFit } from "@/shared/logo-fit";

/** A case or client image or video, as its listing gives it. */
export interface MediaFile {
  id: string;
  kind: string;
}

/** A signed GET of a rendition (`material.getRendition` / `getClientRendition`). */
export type GetRendition = (assetId: string, specName: string) => Promise<Result<{ url: string; contentType: string }>>;

/** What drawing an export's HTML reads: the parts' files, their renditions and the clients' logos. */
export interface DrawInputDeps {
  /** `material.listAssets`: the case's live files. */
  listCaseMedia(caseId: string): Promise<Result<readonly MediaFile[]>>;
  /** `case-study.listClientMaterial`: the client's live files. */
  listClientMedia(clientId: string): Promise<Result<readonly MediaFile[]>>;
  getRendition: GetRendition;
  /** The client files' renditions (exports resolve client files through `client_rendition`). */
  getClientRendition: GetRendition;
  /** The client's current logo file, or `null` when it has none or its object is missing. */
  readClientLogo(clientId: string): Promise<Result<{ bytes: Uint8Array; contentType: string; fit?: LogoFit } | null>>;
}

/**
 * How the HTML carries its images. `inline` (the worker's Chromium, offline): each file's bytes
 * as a `data:` URL, an SVG logo rasterised. `links` (owner 2026-12-11: the browser makes the
 * file): each file as a token `mr-asset-{i}-end` with its signed GET in `links[i]`, for the
 * browser to fetch and put in; an SVG logo as itself, which the browser draws.
 */
export type DrawMode =
  | {
      kind: "inline";
      /** Downloads a signed URL's bytes; throws on failure. */
      fetchBytes(url: string, signal: AbortSignal): Promise<Uint8Array>;
      /** An SVG logo as PNG bytes, network off. */
      rasteriseSvg(bytes: Uint8Array): Promise<Result<Uint8Array>>;
    }
  | {
      kind: "links";
      links: string[];
      /**
       * Indexes of `links` that are a video's original, not an image: its frame is taken in the
       * browser (there is no worker to make a video's poster on the live site).
       */
      frames: number[];
      /** `material.getVideoOriginal` / `getClientVideoOriginal`: a video's upload, when its poster isn't made. */
      getVideoOriginal(assetId: string): Promise<Result<{ url: string }>>;
      getClientVideoOriginal(assetId: string): Promise<Result<{ url: string }>>;
    };

/** How many files' links are looked up at once. */
const LOOKUPS_AT_ONCE = 8;

/** `work` on every item, `limit` at a time; the results in the items' order. */
async function inBatches<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

/** The token a `links` drawing puts where file `i` goes. */
export const assetToken = (i: number) => `mr-asset-${i}-end`;

type Failure = { code: Uppercase<string>; message: string; retryable?: boolean };

/** The rendition a still export draws: an image's display copy, a video's poster frame. */
const STILL_SPEC: Readonly<Record<string, string>> = { image: "image.display", video: "video.poster" };

/**
 * A referenced file whose rendition is not made yet (or whose file just went): the export
 * waits and retries, so a stored file (reused for its hash forever) never misses an image.
 */
const NOT_READY = new Set(["RENDITION_NOT_READY", "NOT_FOUND"]);

/** Logo failures that asking again cannot fix: the pages are drawn without the logo. */
const LOGO_SKIPPED = new Set(["LOGO_UNSAFE", "LOGO_RASTERISE_FAILED"]);

const isBusinessLine = (line: string): line is BusinessLine => (BUSINESS_LINES as readonly string[]).includes(line);

const dataUrl = (contentType: string, bytes: Uint8Array) => `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;

/**
 * The clients a drawing's parts draw, each once, in order: the drawing's own client first (a
 * case's or a pack's only one), then any other a collection's parts belong to (Story 5.10b).
 */
function clientsOf(drawing: ExportDrawing): { id: string; logoId: string | null }[] {
  const clients = [drawing.client];
  for (const part of drawing.parts) {
    if (clients.some((c) => c.id.toLowerCase() === part.clientId.toLowerCase())) continue;
    clients.push({ id: part.clientId, logoId: part.content.client.logoId });
  }
  return clients;
}

/** How a drawing's parts are composed: a pack's rule, and a collection's own copies of MAC's pages. */
export function composeOptionsOf(drawing: ExportDrawing): ComposeOptions {
  return { ...(drawing.pack ? { pack: true } : {}), ...(drawing.brand === undefined ? {} : { brand: drawing.brand }) };
}

/** A client's logo as the pages draw it: its URL (or none) and, when measured, its drawing. */
interface DrawnLogo {
  url: string | null;
  fit: LogoFit | null;
}

const NO_LOGO: DrawnLogo = { url: null, fit: null };

function valuesOf(part: DrawPart, logo: DrawnLogo): BoundValues {
  const { client, case: c } = part.content;
  return {
    client: {
      name: client.name,
      sector: client.sector,
      description: client.description,
      logoUrl: logo.url,
      logoFit: logo.fit,
      results: client.results,
      testimonial: client.testimonial,
    },
    case: { name: c.name, title: c.title, year: c.year, services: c.services.filter(isBusinessLine).map((line) => it.businessLines[line]), results: c.results, testimonial: c.testimonial },
  };
}

/**
 * What one drawing draws (Story 5.3), as plain data the worker prints or (`links`) the browser
 * draws: its parts with each client's logo and the referenced case and client renditions, or a
 * collection's summary post. A referenced rendition not made yet is `RENDITION_NOT_READY`
 * (retryable).
 */
export function makeDrawInput(deps: DrawInputDeps, mode: DrawMode) {
  async function url(link: { url: string; contentType: string }, signal: AbortSignal): Promise<string> {
    if (mode.kind === "inline") return dataUrl(link.contentType, await mode.fetchBytes(link.url, signal));
    mode.links.push(link.url);
    return assetToken(mode.links.length - 1);
  }

  async function mediaAssets(drawing: ExportDrawing, signal: AbortSignal): Promise<Result<Record<string, RenderAsset>, Failure>> {
    const wanted = new Set<string>();
    if (drawing.summary !== undefined) {
      // A collection's summary post (owner, 2026-12-01): only its shown pages.
      for (const id of referencedAssetIds({ pages: drawing.summary.pages })) wanted.add(id);
    } else {
      // Only the pages the file draws: a pack drops each case's own intro and Carosello Chiusura.
      const composed = composeParts(
        drawing.parts.map((part) => composePartOf(part)),
        drawing.format,
        composeOptionsOf(drawing),
      );
      for (const segment of composed.segments) for (const id of referencedAssetIds({ pages: segment.pages })) wanted.add(id);
    }
    if (wanted.size === 0) return ok({});
    // A summary post's images are the files of the cases it was written from; it draws no client file.
    const caseIds =
      drawing.summary !== undefined ? [...drawing.summary.caseIds] : drawing.parts.flatMap((part) => (part.caseId === null ? [] : [part.caseId]));
    // Each part's client's files: one client for a case or a pack, several for a collection (5.10b).
    const clientIds = drawing.summary !== undefined ? [] : clientsOf(drawing).map((client) => client.id);
    const [caseLists, clientLists] = await Promise.all([
      Promise.all(caseIds.map((id) => deps.listCaseMedia(id))),
      Promise.all(clientIds.map((id) => deps.listClientMedia(id))),
    ]);
    const caseFiles: MediaFile[] = [];
    for (const listed of caseLists) {
      // A post's case deleted since it was written: its images draw as placeholders.
      if (!listed.ok && drawing.summary !== undefined && listed.error.code === "NOT_FOUND") continue;
      if (!listed.ok) return listed;
      caseFiles.push(...listed.value);
    }
    const clientFiles: MediaFile[] = [];
    for (const listed of clientLists) {
      if (!listed.ok) return listed;
      clientFiles.push(...listed.value);
    }
    type Source = [MediaFile, GetRendition, "case" | "client"];
    const sources: Source[] = [
      ...caseFiles.map((file): Source => [file, deps.getRendition, "case"]),
      ...clientFiles.map((file): Source => [file, deps.getClientRendition, "client"]),
    ].filter(([file]) => wanted.has(file.id.toLowerCase()) && Object.hasOwn(STILL_SPEC, file.kind));

    // Each file once; its links looked up a few at a time (each is several database reads).
    const unique = sources.filter(([file], i) => sources.findIndex(([other]) => other.id === file.id) === i);
    const looked = await inBatches(unique, LOOKUPS_AT_ONCE, async ([file, getRendition, owner]) => {
      signal.throwIfAborted();
      const link = await getRendition(file.id, STILL_SPEC[file.kind]);
      if (!link.ok && link.error.code === "RENDITION_NOT_READY" && file.kind === "video" && mode.kind === "links") {
        // No poster without the worker: the browser takes the frame from the video itself.
        const original = await (owner === "case" ? mode.getVideoOriginal(file.id) : mode.getClientVideoOriginal(file.id));
        return { file, link, original };
      }
      return { file, link, original: null };
    });

    const assets: Record<string, RenderAsset> = {};
    for (const { file, link, original } of looked) {
      signal.throwIfAborted();
      if (original !== null && mode.kind === "links") {
        if (!original.ok) return original;
        mode.links.push(original.value.url);
        mode.frames.push(mode.links.length - 1);
        const src = assetToken(mode.links.length - 1);
        assets[file.id] = { url: src, kind: "video", posterUrl: src };
        continue;
      }
      if (!link.ok) {
        if (NOT_READY.has(link.error.code)) {
          return err({ code: "RENDITION_NOT_READY", message: "A display copy is not ready yet.", retryable: true });
        }
        return link;
      }
      const src = await url(link.value, signal);
      assets[file.id] = file.kind === "video" ? { url: src, kind: "video", posterUrl: src } : { url: src, kind: "image" };
    }
    return ok(assets);
  }

  async function logoOf(drawing: ExportDrawing, client: { id: string; logoId: string | null }): Promise<Result<DrawnLogo>> {
    const url = await logoUrl(drawing, client);
    if (!url.ok) return url;
    if (url.value.url === null) return ok(NO_LOGO);
    return ok({ url: url.value.url, fit: url.value.fit });
  }

  async function logoUrl(drawing: ExportDrawing, client: { id: string; logoId: string | null }): Promise<Result<{ url: string | null; fit: LogoFit | null }>> {
    if (client.logoId === null) return ok(NO_LOGO);
    const logo = await deps.readClientLogo(client.id);
    if (!logo.ok) return logo;
    if (logo.value === null || logo.value.bytes.length === 0) return ok(NO_LOGO);
    const fit = logo.value.fit ?? null;
    // In the browser an SVG is drawn as an image: no script of it runs.
    if (logo.value.contentType === "image/svg+xml" && mode.kind === "inline") {
      const png = await mode.rasteriseSvg(logo.value.bytes);
      if (png.ok) return ok({ url: dataUrl("image/png", png.value), fit });
      if (!LOGO_SKIPPED.has(png.error.code)) return png;
      // A case of this client: a collection's parts belong to several.
      const caseId = drawing.parts.find((p) => p.caseId !== null && p.clientId.toLowerCase() === client.id.toLowerCase())?.caseId ?? undefined;
      log.warn(`export drawn without the logo: ${png.error.code}`, { caseId, clientId: client.id });
      return ok(NO_LOGO);
    }
    return ok({ url: dataUrl(logo.value.contentType, logo.value.bytes), fit });
  }

  /** Each client's logo as the pages draw it, by client id (lower case). */
  async function logoUrls(drawing: ExportDrawing): Promise<Result<Map<string, DrawnLogo>>> {
    const logos = new Map<string, DrawnLogo>();
    for (const client of clientsOf(drawing)) {
      const logo = await logoOf(drawing, client);
      if (!logo.ok) return logo;
      logos.set(client.id.toLowerCase(), logo.value);
    }
    return ok(logos);
  }

  return async function drawInput(drawing: ExportDrawing, signal: AbortSignal): Promise<Result<DrawInput, Failure>> {
    const { format, summary } = drawing;
    // A summary post binds no client field: no logo is read.
    const [assets, logos] = await Promise.all([
      mediaAssets(drawing, signal),
      summary !== undefined ? Promise.resolve(ok(new Map<string, DrawnLogo>())) : logoUrls(drawing),
    ]);
    if (!assets.ok) return assets;
    if (!logos.ok) return logos;
    if (summary !== undefined) {
      // Owner, 2026-12-01: the post's pages by its own template, not `composeParts` (it composes case and intro parts only).
      return ok({ kind: "pages", template: summary.template, pages: [...summary.pages], assets: assets.value, format });
    }
    return ok({
      kind: "parts",
      parts: drawing.parts.map((part) => composePartOf(part, valuesOf(part, logos.value.get(part.clientId.toLowerCase()) ?? NO_LOGO), assets.value)),
      format,
      compose: composeOptionsOf(drawing),
    });
  };
}
