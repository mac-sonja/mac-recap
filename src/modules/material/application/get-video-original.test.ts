import { describe, expect, it, vi } from "vitest";
import { assetKey, clientAssetKey } from "@/modules/material/adapters/asset-key";
import type { Asset } from "@/modules/material/domain/asset";
import type { AssetRepository } from "@/modules/material/ports/asset-repository";
import type { ObjectStorage } from "@/modules/material/ports/object-storage";
import { err, ok, type Result } from "@/shared/result";
import type { ClientMediaFile } from "./client-renditions";
import type { CaseStudies } from "./deps";
import { makeGetClientVideoOriginal, makeGetVideoOriginal } from "./get-video-original";

const CASE_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const CLIENT_ID = "cccccccc-0000-4000-8000-000000000001";
const VID = "eeeeeeee-0000-4000-8000-000000000001";
const MOV = "eeeeeeee-0000-4000-8000-000000000002";
const IMG = "eeeeeeee-0000-4000-8000-000000000003";
const GONE = "eeeeeeee-0000-4000-8000-000000000004";
const UNKNOWN = "eeeeeeee-0000-4000-8000-000000000009";

const codeOf = (result: Result<unknown>) => (result.ok ? "OK" : result.error.code);

const storage = () => ({
  presignKeys: vi.fn<ObjectStorage["presignKeys"]>(async (keys, ttl) => ok(keys.map((key) => `https://storage.example/${key}?ttl=${ttl}`))),
});

describe("getVideoOriginal (case video)", () => {
  function world() {
    const base = { caseId: CASE_ID, originalFileName: "f", sizeBytes: 10, createdBy: CASE_ID, createdAt: "t", deletedAt: null, isFavourite: false };
    const rows = new Map<string, Asset>([
      [VID, { ...base, id: VID, kind: "video", contentType: "video/mp4" }],
      [MOV, { ...base, id: MOV, kind: "video", contentType: "video/quicktime" }],
      [IMG, { ...base, id: IMG, kind: "image", contentType: "image/png" }],
      [GONE, { ...base, id: GONE, kind: "video", contentType: "video/mp4", deletedAt: "2026-12-01T00:00:00Z" }],
    ]);
    const assets = { getById: vi.fn(async (id: string) => ok(rows.get(id) ?? null)) } as unknown as AssetRepository;
    const cases = { get: vi.fn<CaseStudies["get"]>(async (id) => ok({ id })), recordEvent: vi.fn() } as unknown as CaseStudies & { get: ReturnType<typeof vi.fn> };
    const s = storage();
    const read = makeGetVideoOriginal({ assets, storage: s, cases }, (asset) => assetKey(asset.caseId, asset.id, asset.contentType));
    return { read, storage: s, cases };
  }

  it("signs a live video's original for 15 minutes", async () => {
    const w = world();
    const key = assetKey(CASE_ID, VID, "video/mp4");
    expect(await w.read(VID)).toEqual(ok({ url: `https://storage.example/${key}?ttl=900` }));
    expect(w.storage.presignKeys).toHaveBeenCalledExactlyOnceWith([key], 900);
    expect(await w.read(MOV)).toEqual(ok({ url: `https://storage.example/${assetKey(CASE_ID, MOV, "video/quicktime")}?ttl=900` }));
  });

  it.each([
    ["a removed video", GONE],
    ["an image", IMG],
    ["an unknown id", UNKNOWN],
  ])("%s → NOT_FOUND, nothing signed", async (_label, id) => {
    const w = world();
    expect(codeOf(await w.read(id))).toBe("NOT_FOUND");
    expect(w.storage.presignKeys).not.toHaveBeenCalled();
  });

  it("a video of a deleted case → NOT_FOUND; another case lookup failure passes through", async () => {
    const w = world();
    w.cases.get.mockResolvedValueOnce(err({ code: "NOT_FOUND", message: "m" }));
    expect(codeOf(await w.read(VID))).toBe("NOT_FOUND");
    w.cases.get.mockResolvedValueOnce(err({ code: "CASE_LOOKUP_FAILED", message: "m" }));
    expect(codeOf(await w.read(VID))).toBe("CASE_LOOKUP_FAILED");
    expect(w.storage.presignKeys).not.toHaveBeenCalled();
  });

  it("bad id → INVALID_INPUT; no storage → STORAGE_NOT_CONFIGURED; a null link → STORAGE_FAILED", async () => {
    const w = world();
    expect(codeOf(await w.read("x"))).toBe("INVALID_INPUT");
    w.storage.presignKeys.mockResolvedValueOnce(ok([null]));
    expect(codeOf(await w.read(VID))).toBe("STORAGE_FAILED");
    const none = makeGetVideoOriginal({ assets: {} as AssetRepository, storage: null, cases: {} as CaseStudies }, () => "k");
    expect(codeOf(await none(VID))).toBe("STORAGE_NOT_CONFIGURED");
  });
});

describe("getClientVideoOriginal (client video)", () => {
  function world() {
    const files = new Map<string, ClientMediaFile>([
      [VID, { id: VID, clientId: CLIENT_ID, kind: "video", contentType: "video/mp4", deletedAt: null }],
      [IMG, { id: IMG, clientId: CLIENT_ID, kind: "image", contentType: "image/png", deletedAt: null }],
      [GONE, { id: GONE, clientId: CLIENT_ID, kind: "video", contentType: "video/mp4", deletedAt: "2026-12-01T00:00:00Z" }],
    ]);
    const get = vi.fn(async (id: string): Promise<Result<ClientMediaFile | null>> => ok(files.get(id) ?? null));
    const s = storage();
    const read = makeGetClientVideoOriginal({ files: { get }, storage: s }, (file) => clientAssetKey(file.clientId, file.id, file.contentType));
    return { read, storage: s, get };
  }

  it("signs a live client video's original at its client key", async () => {
    const w = world();
    const key = clientAssetKey(CLIENT_ID, VID, "video/mp4");
    expect(await w.read(VID)).toEqual(ok({ url: `https://storage.example/${key}?ttl=900` }));
    expect(w.storage.presignKeys).toHaveBeenCalledExactlyOnceWith([key], 900);
  });

  it.each([
    ["a removed (or deleted client's) video", GONE],
    ["an image", IMG],
    ["an unknown id", UNKNOWN],
  ])("%s → NOT_FOUND", async (_label, id) => {
    const w = world();
    expect(codeOf(await w.read(id))).toBe("NOT_FOUND");
    expect(w.storage.presignKeys).not.toHaveBeenCalled();
  });

  it("passes a file lookup failure through", async () => {
    const w = world();
    w.get.mockResolvedValueOnce(err({ code: "CLIENT_LOOKUP_FAILED", message: "m" }));
    expect(codeOf(await w.read(VID))).toBe("CLIENT_LOOKUP_FAILED");
  });
});
