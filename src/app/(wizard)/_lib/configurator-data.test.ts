import { describe, expect, it, vi } from "vitest";
import type { CaseClientInfo, CaseStudy } from "@/modules/case-study";
import type { DetailsForm, ListedAsset, RenditionLink } from "@/modules/material";
import { err, ok, type Result } from "@/shared/result";
import { clientRenderAssetsOf, editableFieldsOf, imagePoolOf, renderAssetsOf } from "./configurator-data";

const A = "bbbbbbbb-0000-4000-8000-00000000000a";
const B = "bbbbbbbb-0000-4000-8000-00000000000b";
const C = "bbbbbbbb-0000-4000-8000-00000000000c";
const V = "bbbbbbbb-0000-4000-8000-00000000000f";

const listed = (id: string, kind: ListedAsset["kind"]): ListedAsset => ({
  id,
  kind,
  originalFileName: `${id}.bin`,
  contentType: kind === "video" ? "video/mp4" : "image/png",
  sizeBytes: 1000,
  createdAt: "2026-10-14T10:00:00+00:00",
  isFavourite: false,
  thumbnailUrl: null,
  thumbnailPending: false,
});

describe("imagePoolOf", () => {
  it("keeps the case's images, oldest first, that either document references; never a video or an unused image", () => {
    const doc = { blocks: [{ background: { kind: "image", assetId: C.toUpperCase() } }] };
    const generated = { elements: [{ type: "animation", assetIds: [A, V] }] };
    expect(imagePoolOf([listed(A, "image"), listed(B, "image"), listed(C, "image"), listed(V, "video")], [doc, generated])).toEqual([A, C]);
    expect(imagePoolOf([listed(A, "image")], [])).toEqual([]);
  });
});

describe("editableFieldsOf (Story 4.3d)", () => {
  const info: CaseClientInfo = {
    clientId: "cccccccc-0000-4000-8000-000000000001",
    name: "Lumen Srl",
    industry: { key: "illuminazione", label: "Illuminazione" },
    description: "Luci",
    logoId: "eeeeeeee-0000-4000-8000-000000000001",
    brief: { context: "C", solution: "S", results: [{ label: "client", value: "1" }], testimonialQuote: "client", testimonialAuthor: "client" },
  };
  const form: DetailsForm = { title: "Una casa piena di luce", context: "", solution: "", results: [{ label: "Vendite", value: "+30%" }], testimonialQuote: "Bravi", testimonialAuthor: "Ada" };
  const caseStudy = { year: 2026, businessLines: ["branding", "video"] } as unknown as CaseStudy;

  it("holds every field updateClient needs and the case's own year, services, results and testimonial (never the client's)", () => {
    expect(editableFieldsOf(caseStudy, info, form)).toEqual({
      client: { id: info.clientId, name: "Lumen Srl", industry: "illuminazione", description: "Luci", logoId: info.logoId },
      case: { title: "Una casa piena di luce", year: 2026, businessLines: ["branding", "video"], results: [{ label: "Vendite", value: "+30%" }], testimonial: { quote: "Bravi", author: "Ada" } },
    });
  });

  it("a client without a sector, description or logo has null or empty ones", () => {
    expect(editableFieldsOf(caseStudy, { ...info, industry: null, description: null, logoId: null }, form).client).toMatchObject({
      industry: null,
      description: "",
      logoId: null,
    });
  });
});

describe("renderAssetsOf: a video before its display copy exists", () => {
  const link = (url: string): Result<RenditionLink> => ok({ url, width: 1, height: 1, contentType: "video/mp4" });
  const notReady = (): Result<RenditionLink> => err({ code: "RENDITION_NOT_READY", message: "m" });
  /** Renditions by `${assetId}/${spec}`; any other is not ready. */
  const renditions = (rows: Record<string, string>) =>
    vi.fn(async (assetId: string, spec: string) => (Object.hasOwn(rows, `${assetId}/${spec}`) ? link(rows[`${assetId}/${spec}`]!) : notReady()));
  const original = (result: Result<{ url: string }> = ok({ url: "https://s/original.mp4" })) => vi.fn(async () => result);

  it("no worker: plays from the signed original, with no poster", async () => {
    const getOriginal = original();
    expect(await renderAssetsOf([listed(V, "video")], renditions({}), getOriginal)).toEqual({ [V]: { url: "https://s/original.mp4", kind: "video" } });
    expect(getOriginal).toHaveBeenCalledExactlyOnceWith(V);
  });

  it("worker ran: the display copy and its poster win; the original is never read", async () => {
    const getOriginal = original();
    const read = renditions({ [`${V}/video.display`]: "https://s/display.mp4", [`${V}/video.poster`]: "https://s/poster.webp" });
    expect(await renderAssetsOf([listed(V, "video")], read, getOriginal)).toEqual({
      [V]: { url: "https://s/display.mp4", kind: "video", posterUrl: "https://s/poster.webp" },
    });
    expect(getOriginal).not.toHaveBeenCalled();
  });

  it("display copy not ready but poster ready: the original plays with the poster", async () => {
    const read = renditions({ [`${V}/video.poster`]: "https://s/poster.webp" });
    expect(await renderAssetsOf([listed(V, "video")], read, original())).toEqual({
      [V]: { url: "https://s/original.mp4", kind: "video", posterUrl: "https://s/poster.webp" },
    });
  });

  it("original gone (NOT_FOUND): the video is left out, the others stay", async () => {
    const read = renditions({ [`${A}/image.display`]: "https://s/a.webp" });
    const assets = await renderAssetsOf([listed(A, "image"), listed(V, "video")], read, original(err({ code: "NOT_FOUND", message: "m" })));
    expect(assets).toEqual({ [A]: { url: "https://s/a.webp", kind: "image" } });
  });

  it("any other original failure throws into the error boundary", async () => {
    await expect(renderAssetsOf([listed(V, "video")], renditions({}), original(err({ code: "STORAGE_FAILED", message: "m" })))).rejects.toThrow(
      "STORAGE_FAILED",
    );
  });

  it("without an original reader the video stays out, as before; images never read it", async () => {
    expect(await renderAssetsOf([listed(V, "video")], renditions({}))).toEqual({});
    const getOriginal = original();
    await renderAssetsOf([listed(A, "image")], renditions({}), getOriginal);
    expect(getOriginal).not.toHaveBeenCalled();
  });

  it("client files fall back to the client original too", async () => {
    const CLIENT = "cccccccc-0000-4000-8000-000000000001";
    const getOriginal = original(ok({ url: "https://s/client-original.mov" }));
    const files = [{ id: V, kind: "video" as const, clientId: CLIENT }];
    expect(await clientRenderAssetsOf(files, renditions({}), getOriginal)).toEqual({ [V]: { url: "https://s/client-original.mov", kind: "video" } });
    expect(getOriginal).toHaveBeenCalledExactlyOnceWith(V);
  });
});
