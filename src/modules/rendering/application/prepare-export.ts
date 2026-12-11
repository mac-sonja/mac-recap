import { makeDrawInput, type DrawInputDeps } from "@/modules/rendering/application/draw-input";
import {
  drawingOfCase,
  postNotReady,
  readCollectionSources,
  readExportSources,
  readPackSources,
  type CollectionSourceDeps,
  type ExportDrawing,
  type PackSourceDeps,
} from "@/modules/rendering/application/export-source";
import { fieldsOf, formatsOf, invalid } from "@/modules/rendering/application/request-export";
import {
  bundleEntryName,
  collectionFileName,
  EXPORT_BUNDLE,
  EXPORT_FILES,
  EXPORT_FORMAT_IDS,
  EXPORT_MAX_PARTS,
  EXPORT_TOO_LARGE,
  recordFileName,
  requestCollectionInputSchema,
  requestExportInputSchema,
  requestPackInputSchema,
} from "@/modules/rendering/domain/export";
import type { PreparedDrawing, PreparedExport } from "@/modules/rendering/application/export-document";
import { getFormat } from "@/modules/rendering/domain/formats";
import { err, ok, type Result } from "@/shared/result";

export type { PreparedDrawing, PreparedExport } from "@/modules/rendering/application/export-document";

const NEVER = new AbortController().signal;

/** The drawings' HTML and their files' links, in the picker's order (the order of a bundle's ZIP). */
/** A video's upload (`material.getVideoOriginal` / `getClientVideoOriginal`), when its poster isn't made. */
export interface VideoOriginals {
  getVideoOriginal(assetId: string): Promise<Result<{ url: string }>>;
  getClientVideoOriginal(assetId: string): Promise<Result<{ url: string }>>;
}

async function prepare(deps: DrawInputDeps & VideoOriginals, drawings: readonly ExportDrawing[], code: string, name: string): Promise<Result<PreparedExport>> {
  const links: string[] = [];
  const frames: number[] = [];
  const drawInput = makeDrawInput(deps, {
    kind: "links",
    links,
    frames,
    getVideoOriginal: deps.getVideoOriginal,
    getClientVideoOriginal: deps.getClientVideoOriginal,
  });
  const ordered = EXPORT_FORMAT_IDS.flatMap((format) => drawings.filter((d) => d.format === format));
  const prepared: PreparedDrawing[] = [];
  for (const drawing of ordered) {
    const input = await drawInput(drawing, NEVER);
    if (!input.ok) return input;
    prepared.push({
      format: drawing.format,
      extension: EXPORT_FILES[drawing.format].extension === "pdf" ? "pdf" : "zip",
      size: { ...getFormat(drawing.format).pixelSize },
      pageCount: drawing.pageCount,
      entryName: bundleEntryName(drawing.code, drawing.name, drawing.format),
      input: input.value,
    });
  }
  const fileName = recordFileName(code, name, prepared.length > 1 ? EXPORT_BUNDLE : prepared[0].format);
  return ok({ fileName, drawings: prepared, links, ...(frames.length > 0 ? { frames } : {}) });
}

export type PrepareCaseDeps = Parameters<typeof readExportSources>[0] & DrawInputDeps & VideoOriginals;
export type PreparePackDeps = PackSourceDeps & DrawInputDeps & VideoOriginals;
export type PrepareCollectionDeps = CollectionSourceDeps & DrawInputDeps & VideoOriginals;

/**
 * **Scarica** on one approved case, made in the browser (owner 2026-12-11): input as
 * `requestExport` (`{ caseId, format }` or `{ caseId, formats }`), checked the same way, live
 * approved revision only. Nothing is stored or enqueued. Authorize `export` first. Errors:
 * `INVALID_INPUT`, `FORMAT_NOT_EXPORTABLE`, `FORMAT_NOT_IN_REVISION`, `NOT_FOUND`,
 * `NOT_APPROVED`, `RENDITION_NOT_READY`, the reads'.
 */
export function makePrepareExport(deps: PrepareCaseDeps) {
  return async function prepareExport(input: unknown): Promise<Result<PreparedExport>> {
    const parsed = requestExportInputSchema(input).safeParse(input);
    if (!parsed.success) return invalid(fieldsOf(parsed.error.issues));
    const formats = formatsOf(parsed.data);
    if (!formats.ok) return formats;
    const sources = await readExportSources(deps, parsed.data.caseId, formats.value);
    if (!sources.ok) return sources;
    const [{ caseStudy }] = sources.value;
    return prepare(deps, sources.value.map(drawingOfCase), caseStudy.code, caseStudy.name);
  };
}

/** A client's pack (Story 5.9a), made in the browser: as `requestPack`, nothing stored or enqueued. */
export function makePreparePack(deps: PreparePackDeps) {
  return async function preparePack(input: unknown): Promise<Result<PreparedExport>> {
    const parsed = requestPackInputSchema(input).safeParse(input);
    if (!parsed.success) return invalid(fieldsOf(parsed.error.issues));
    const formats = formatsOf(parsed.data);
    if (!formats.ok) return formats;
    const read = await readPackSources(deps, parsed.data.clientId, formats.value);
    if (!read.ok) return read;
    const { client, parts, drawings } = read.value;
    if (parts.length > EXPORT_MAX_PARTS) {
      return err({ code: EXPORT_TOO_LARGE, message: "This pack holds more cases than one file can.", details: { clientId: client.id } });
    }
    return prepare(deps, drawings, client.code, client.name);
  };
}

/**
 * A collection (Story 5.10b), made in the browser: as `requestCollection` (Carosello alone while
 * its summary post isn't ready is `POST_NOT_READY`; with other formats it is left out and said).
 */
export function makePrepareCollection(deps: PrepareCollectionDeps) {
  return async function prepareCollection(input: unknown): Promise<Result<PreparedExport>> {
    const parsed = requestCollectionInputSchema(input).safeParse(input);
    if (!parsed.success) return invalid(fieldsOf(parsed.error.issues));
    const formats = formatsOf(parsed.data);
    if (!formats.ok) return formats;
    const read = await readCollectionSources(deps, parsed.data.collectionId.toLowerCase(), formats.value, { leaveOutUnreadyPost: true });
    if (!read.ok) return read;
    const { collection, parts, drawings, leftOut } = read.value;
    if (drawings.length === 0) return postNotReady(collection.id);
    if (parts.length > EXPORT_MAX_PARTS) {
      return err({ code: EXPORT_TOO_LARGE, message: "This collection holds more parts than one file can.", details: { collectionId: collection.id } });
    }
    const prepared = await prepare(deps, drawings, "", collectionFileName(collection.name));
    if (!prepared.ok) return prepared;
    return ok(leftOut.length > 0 ? { ...prepared.value, leftOut: [...leftOut] } : prepared.value);
  };
}
