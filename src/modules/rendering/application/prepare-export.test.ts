import { describe, expect, it, vi } from "vitest";
import { exportHtmlOf } from "@/modules/rendering/application/export-html";
import { makePrepareCollection, makePrepareExport, makePreparePack } from "@/modules/rendering/application/prepare-export";
import { CASE_ID, CASE_IMAGE, CLIENT_ID, CLIENT_IMAGE, COLLECTION_ID, collectionDeps, packDeps, sourceDeps } from "@/modules/rendering/application/export.fixtures";
import { err, ok } from "@/shared/result";

const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');

const drawDeps = () => ({
  listCaseMedia: vi.fn(async () => ok([{ id: CASE_IMAGE, kind: "image" }])),
  listClientMedia: vi.fn(async () => ok([{ id: CLIENT_IMAGE, kind: "image" }])),
  getRendition: vi.fn(async (id: string) => ok({ url: `https://storage.test/case/${id}.webp?token=a&b`, contentType: "image/webp" })),
  getClientRendition: vi.fn(async (id: string) => ok({ url: `https://storage.test/client/${id}.webp`, contentType: "image/webp" })),
  readClientLogo: vi.fn(async () => ok<{ bytes: Uint8Array; contentType: string } | null>({ bytes: SVG, contentType: "image/svg+xml" })),
  getVideoOriginal: vi.fn(async (id: string) => ok({ url: `https://storage.test/case/${id}.mp4` })),
  getClientVideoOriginal: vi.fn(async (id: string) => ok({ url: `https://storage.test/client/${id}.mp4` })),
});

describe("prepare an export for the browser (owner 2026-12-11)", () => {
  it("hands the pages' HTML with its files as tokens and their signed links, no fonts, the SVG logo as itself", async () => {
    const prepared = await makePrepareExport({ ...sourceDeps(), ...drawDeps() })({ caseId: CASE_ID, format: "presentazione_16_9" });
    if (!prepared.ok) throw new Error(prepared.error.code);
    const { fileName, drawings, links } = prepared.value;
    expect(fileName).toMatch(/\.pdf$/);
    expect(drawings).toHaveLength(1);
    const [drawing] = drawings;
    // As the browser renders it; and it crosses to the browser as plain data.
    const html = exportHtmlOf(JSON.parse(JSON.stringify(drawing!.input)), drawing!.size, "");
    expect(drawing).toMatchObject({ format: "presentazione_16_9", extension: "pdf", size: { width: 1920, height: 1080 } });
    expect(html.match(/<section class="mr-page[" ]/g)).toHaveLength(drawing!.pageCount);
    expect(links).toEqual([`https://storage.test/case/${CASE_IMAGE}.webp?token=a&b`, `https://storage.test/client/${CLIENT_IMAGE}.webp`]);
    expect(html).toContain("mr-asset-0-end");
    expect(html).toContain("mr-asset-1-end");
    expect(html).not.toContain("storage.test");
    expect(html).not.toContain("@font-face");
    expect(html).toContain(`data:image/svg+xml;base64,${Buffer.from(SVG).toString("base64")}`);
    expect(html).not.toContain("<script");
  });

  it("two formats: one ZIP named as a bundle, the PDF first, the Carosello's folder second", async () => {
    const prepared = await makePrepareExport({ ...sourceDeps(), ...drawDeps() })({ caseId: CASE_ID, formats: ["carosello_1_1", "presentazione_16_9"] });
    if (!prepared.ok) throw new Error(prepared.error.code);
    expect(prepared.value.fileName).toMatch(/\.zip$/);
    expect(prepared.value.drawings.map((d) => [d.format, d.extension])).toEqual([
      ["presentazione_16_9", "pdf"],
      ["carosello_1_1", "zip"],
    ]);
    expect(prepared.value.drawings[1]!.entryName).toBe("Carosello/");
  });

  it("refuses as the request does: a Video, or bad input, and a rendition not made yet", async () => {
    const prepare = makePrepareExport({ ...sourceDeps(), ...drawDeps() });
    expect((await prepare({ caseId: CASE_ID, format: "video_9_16" })).ok).toBe(false);
    expect(await prepare({ caseId: "nope", format: "presentazione_16_9" })).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
    const notReady = makePrepareExport({ ...sourceDeps(), ...drawDeps(), getRendition: vi.fn(async () => err({ code: "RENDITION_NOT_READY" as const, message: "x" })) });
    expect(await notReady({ caseId: CASE_ID, format: "presentazione_16_9" })).toMatchObject({ ok: false, error: { code: "RENDITION_NOT_READY" } });
  });

  it("a video whose poster isn't made (no worker) hands its original, marked for the browser to take a frame from", async () => {
    const deps = {
      ...sourceDeps(),
      ...drawDeps(),
      listCaseMedia: vi.fn(async () => ok([{ id: CASE_IMAGE, kind: "video" }])),
      getRendition: vi.fn(async () => err({ code: "RENDITION_NOT_READY" as const, message: "x" })),
    };
    const prepared = await makePrepareExport(deps)({ caseId: CASE_ID, format: "presentazione_16_9" });
    if (!prepared.ok) throw new Error(prepared.error.code);
    const i = prepared.value.links.indexOf(`https://storage.test/case/${CASE_IMAGE}.mp4`);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(prepared.value.frames).toEqual([i]);
    expect(deps.getVideoOriginal).toHaveBeenCalledWith(CASE_IMAGE);
  });

  it("a client's pack is named after the client", async () => {
    const prepared = await makePreparePack({ ...packDeps(), ...drawDeps() })({ clientId: CLIENT_ID, formats: ["presentazione_16_9"] });
    if (!prepared.ok) throw new Error(prepared.error.code);
    expect(prepared.value.fileName).toContain("Lumen");
    // As the browser draws it: MAC's intro reads "MAC per" the client, not "Our projects" (owner 2026-12-15).
    const [drawing] = prepared.value.drawings;
    const html = exportHtmlOf(JSON.parse(JSON.stringify(drawing!.input)), drawing!.size, "");
    expect(html).toContain("MAC per Lumen Srl");
    expect(html).not.toContain("Our projects");
  });

  it("a collection is named after it; a Presentazione per client group, each part drawn as plain data", async () => {
    const prepared = await makePrepareCollection({ ...collectionDeps(), ...drawDeps() })({ collectionId: COLLECTION_ID, formats: ["presentazione_16_9"] });
    if (!prepared.ok) throw new Error(prepared.error.code);
    expect(prepared.value.fileName).toBe("Presentazione – Pitch moda.pdf");
    const [drawing] = prepared.value.drawings;
    expect(drawing!.input.kind).toBe("parts");
    const html = exportHtmlOf(JSON.parse(JSON.stringify(drawing!.input)), drawing!.size, "");
    expect(html.match(/<section class="mr-page[" ]/g)).toHaveLength(drawing!.pageCount);
  });
});
