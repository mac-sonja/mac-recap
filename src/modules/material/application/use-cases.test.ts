import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import type { Asset } from "@/modules/material/domain/asset";
import { MAX_FILE_BYTES } from "@/modules/material/domain/files";
import type { AssetRepository, NewAsset } from "@/modules/material/ports/asset-repository";
import type { DetailsFormRepository } from "@/modules/material/ports/details-form-repository";
import type { ObjectStorage, StoredObject } from "@/modules/material/ports/object-storage";
import type { RenditionRepository } from "@/modules/material/ports/rendition-repository";
import type { Rendition } from "@/modules/material/domain/rendition";
import { err, ok } from "@/shared/result";
import { makeConfirmUpload } from "./confirm-upload";
import { makeGetRendition } from "./get-rendition";
import { makeHasMaterial, makeLiveAssetIds } from "./has-material";
import { makeListAssets } from "./list-assets";
import type { CaseStudies, Jobs, MaterialDeps } from "./deps";
import { renditionInputHash, specHashOf } from "./spec-hash";
import { makePresignUpload } from "./presign-upload";
import { makeRemoveAsset } from "./remove-asset";
import { makeSetFavourite } from "./set-favourite";

const actor: Actor = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "dev-owner-designer@mac-recap.invalid",
  displayName: "Dev owner/designer",
  role: "owner_designer",
};

const CASE_ID = "aaaaaaaa-0000-4000-8000-000000000001";
const DELETED_CASE_ID = "aaaaaaaa-0000-4000-8000-000000000002";
const NEW_ASSET_ID = "bbbbbbbb-0000-4000-8000-000000000001";
const MB = 1024 * 1024;
const PNG = "image/png";

/**
 * In-memory material world: a live case and a soft-deleted one, assets that
 * mirror `create_asset` / `restore_asset` (cap of 20 non-deleted) and `has_material`, stored
 * objects by asset id, and the recorded events.
 */
function world({ live = 0, removed = 0 }: { live?: number; removed?: number } = {}) {
  const assets = new Map<string, Asset>();
  const objects = new Map<string, StoredObject>();
  const events: { caseId: string; type: string; data: Record<string, string | string[]>; actorId: string }[] = [];
  let n = 0;
  const seed = (deletedAt: string | null) => {
    const id = `cccccccc-0000-4000-8000-${String(++n).padStart(12, "0")}`;
    assets.set(id, {
      id,
      caseId: CASE_ID,
      kind: "image",
      originalFileName: `seed-${n}.png`,
      contentType: PNG,
      sizeBytes: 10,
      createdBy: actor.id,
      createdAt: "2026-10-13T10:00:00Z",
      deletedAt,
      isFavourite: false,
    });
    return id;
  };
  for (let i = 0; i < live; i++) seed(null);
  for (let i = 0; i < removed; i++) seed("2026-10-13T11:00:00Z");
  const liveCount = (caseId: string) => [...assets.values()].filter((a) => a.caseId === caseId && a.deletedAt === null).length;

  const repo = {
    listLive: vi.fn<AssetRepository["listLive"]>(async (caseId) =>
      ok([...assets.values()].filter((a) => a.caseId === caseId && a.deletedAt === null)),
    ),
    countLive: vi.fn<AssetRepository["countLive"]>(async (caseId) => ok(liveCount(caseId))),
    create: vi.fn<AssetRepository["create"]>(async (a: NewAsset) => {
      if (liveCount(a.caseId) >= 20) return err({ code: "FILE_LIMIT_REACHED", message: "cap" });
      if (assets.has(a.id)) return err({ code: "ASSET_ALREADY_CONFIRMED", message: "dup" });
      const row: Asset = { ...a, createdAt: "2026-10-13T12:00:00Z", deletedAt: null, isFavourite: false };
      assets.set(a.id, row);
      return ok(row);
    }),
    get: vi.fn<AssetRepository["get"]>(async (caseId, assetId) => {
      const row = assets.get(assetId);
      return ok(row && row.caseId === caseId && row.deletedAt === null ? row : null);
    }),
    getById: vi.fn<AssetRepository["getById"]>(async (assetId) => ok(assets.get(assetId) ?? null)),
    listLiveMediaPage: vi.fn<AssetRepository["listLiveMediaPage"]>(async () => ok([])),
    setFavourite: vi.fn<AssetRepository["setFavourite"]>(async (caseId, assetId, value) => {
      const row = assets.get(assetId);
      // Compare-and-set, like the adapter: only a live row currently holding !value.
      if (!row || row.caseId !== caseId || row.deletedAt !== null || row.isFavourite === value) return ok(false);
      // Mirrors asset_favourite_kind_check.
      if (value && row.kind !== "image" && row.kind !== "video") return err({ code: "ASSET_WRITE_FAILED", message: "check" });
      assets.set(assetId, { ...row, isFavourite: value });
      return ok(true);
    }),
    softDelete: vi.fn<AssetRepository["softDelete"]>(async (caseId, assetId) => {
      const row = assets.get(assetId);
      if (!row || row.caseId !== caseId || row.deletedAt !== null) return ok(false);
      assets.set(assetId, { ...row, deletedAt: "2026-10-13T13:00:00Z" });
      return ok(true);
    }),
    undoSoftDelete: vi.fn<AssetRepository["undoSoftDelete"]>(async (caseId, assetId) => {
      const row = assets.get(assetId);
      if (!row || row.caseId !== caseId) return err({ code: "NOT_FOUND", message: "none" });
      if (row.deletedAt === null) return ok(false);
      if (liveCount(caseId) >= 20) return err({ code: "FILE_LIMIT_REACHED", message: "cap" });
      assets.set(assetId, { ...row, deletedAt: null });
      return ok(true);
    }),
    hasMaterial: vi.fn<AssetRepository["hasMaterial"]>(async (caseId) => ok(caseId === CASE_ID && liveCount(caseId) > 0)),
  } satisfies AssetRepository;

  const storage = {
    presignUpload: vi.fn<ObjectStorage["presignUpload"]>(async (target, maxBytes) =>
      ok({ url: `https://storage.example/upload/${target.assetId}?max=${maxBytes}`, method: "PUT", headers: { "content-type": target.contentType, "x-upsert": "false" } }),
    ),
    presignDownload: vi.fn<ObjectStorage["presignDownload"]>(async (target, ttl) =>
      ok(`https://storage.example/${target.assetId}?ttl=${ttl}`),
    ),
    presignDownloads: vi.fn<ObjectStorage["presignDownloads"]>(async (targets, ttl) =>
      ok(targets.map((target) => `https://storage.example/${target.assetId}?ttl=${ttl}`)),
    ),
    head: vi.fn<ObjectStorage["head"]>(async (target) => ok(objects.get(target.assetId) ?? null)),
    presignKeys: vi.fn<ObjectStorage["presignKeys"]>(async (keys, ttl) => ok(keys.map((key) => `https://storage.example/${key}?ttl=${ttl}`))),
    download: vi.fn<ObjectStorage["download"]>(async () => ok(null)),
    upload: vi.fn<ObjectStorage["upload"]>(async () => ok(undefined)),
    copy: vi.fn<ObjectStorage["copy"]>(async () => ok(undefined)),
  } satisfies ObjectStorage;

  /** Rendition rows by `${assetId}/${specHash}`. */
  const renditionRows = new Map<string, Rendition>();
  const renditions = {
    listForAsset: vi.fn<RenditionRepository["listForAsset"]>(async (assetId) =>
      ok([...renditionRows.values()].filter((r) => r.assetId === assetId)),
    ),
    listFor: vi.fn<RenditionRepository["listFor"]>(async (assetIds, hashes) =>
      ok([...renditionRows.values()].filter((r) => assetIds.includes(r.assetId) && hashes.includes(r.specHash))),
    ),
    get: vi.fn<RenditionRepository["get"]>(async (assetId, hash) => ok(renditionRows.get(`${assetId}/${hash}`) ?? null)),
    upsert: vi.fn<RenditionRepository["upsert"]>(async (r) => {
      const saved = { ...r, createdAt: "2026-10-20T10:00:00Z" };
      renditionRows.set(`${r.assetId}/${r.specHash}`, saved);
      return ok(saved);
    }),
  } satisfies RenditionRepository;
  /** Adds the rendition row of `specName` for an asset (its path is opaque to use cases). */
  const addRendition = (assetId: string, specName: Parameters<typeof specHashOf>[0], over: Partial<Rendition> = {}) => {
    const specHash = specHashOf(specName);
    const video = specName === "video.display";
    renditionRows.set(`${assetId}/${specHash}`, {
      assetId,
      specHash,
      path: `cases/${CASE_ID}/assets/${assetId}/renditions/${specHash}.${video ? "mp4" : "webp"}`,
      contentType: video ? "video/mp4" : "image/webp",
      width: 480,
      height: 320,
      sizeBytes: 100,
      createdAt: "2026-10-20T10:00:00Z",
      ...over,
    });
  };

  /** Assets with a queued or running rendition job. */
  const liveJobs = new Set<string>();
  const jobs = {
    enqueue: vi.fn<Jobs["enqueue"]>(async (input) => ok({ id: "job", ...input })),
    liveSubjects: vi.fn<Jobs["liveSubjects"]>(async ({ subjectIds }) => ok(subjectIds.filter((id) => liveJobs.has(id)))),
  } satisfies Jobs;

  const cases = {
    get: vi.fn<CaseStudies["get"]>(async (id) =>
      id === CASE_ID ? ok({ id }) : err({ code: "NOT_FOUND", message: "No case study with this id." }),
    ),
    recordEvent: vi.fn<CaseStudies["recordEvent"]>(async (who, input) => {
      events.push({ ...input, actorId: who.id });
      return ok({});
    }),
  } satisfies CaseStudies;

  const deps: MaterialDeps = { assets: repo, renditions, jobs, form: unusedForm, storage, cases, newId: () => NEW_ASSET_ID };
  return { deps, repo, storage, cases, assets, objects, events, seed, renditions, renditionRows, addRendition, jobs, liveJobs };
}

/** Asset use cases never touch the details form. */
const unusedForm = new Proxy({} as DetailsFormRepository, {
  get: (_target, name) => () => {
    throw new Error(`asset use case called form.${String(name)}`);
  },
});

const codeOf = (result: { ok: boolean; error?: { code: string } }) => (result.ok ? "OK" : result.error?.code);

describe("presignUpload", () => {
  const input = { caseId: CASE_ID, contentType: PNG, sizeBytes: 2 * MB };

  it("returns { assetId, url, method, headers } for a draft case with 3 assets; nothing stored", async () => {
    const w = world({ live: 3 });
    const result = await makePresignUpload(w.deps)(actor, input);
    expect(result).toEqual(
      ok({
        assetId: NEW_ASSET_ID,
        url: `https://storage.example/upload/${NEW_ASSET_ID}?max=${MAX_FILE_BYTES}`,
        method: "PUT",
        headers: { "content-type": PNG, "x-upsert": "false" },
      }),
    );
    expect(w.storage.presignUpload).toHaveBeenCalledWith({ caseId: CASE_ID, assetId: NEW_ASSET_ID, contentType: PNG }, MAX_FILE_BYTES);
    expect(w.assets.size).toBe(3);
    expect(w.repo.create).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it("accepts exactly MAX_FILE_BYTES", async () => {
    expect(codeOf(await makePresignUpload(world().deps)(actor, { ...input, sizeBytes: MAX_FILE_BYTES }))).toBe("OK");
  });

  it.each([
    ["a bad type", { ...input, contentType: "application/zip" }, "FILE_TYPE_NOT_ALLOWED"],
    ["a declared 101 MB", { ...input, sizeBytes: 101 * MB }, "FILE_TOO_LARGE"],
    ["MAX_FILE_BYTES + 1 byte", { ...input, sizeBytes: MAX_FILE_BYTES + 1 }, "FILE_TOO_LARGE"],
    ["an empty file", { ...input, sizeBytes: 0 }, "INVALID_INPUT"],
    ["a malformed case id", { ...input, caseId: "nope" }, "INVALID_INPUT"],
    ["a soft-deleted case", { ...input, caseId: DELETED_CASE_ID }, "NOT_FOUND"],
  ])("%s → %s; no POST issued", async (_label, bad, code) => {
    const w = world();
    expect(codeOf(await makePresignUpload(w.deps)(actor, bad))).toBe(code);
    expect(w.storage.presignUpload).not.toHaveBeenCalled();
  });

  it("the 21st file → FILE_LIMIT_REACHED; removed assets don't count", async () => {
    const full = world({ live: 20 });
    expect(codeOf(await makePresignUpload(full.deps)(actor, input))).toBe("FILE_LIMIT_REACHED");
    expect(full.storage.presignUpload).not.toHaveBeenCalled();

    const withRemoved = world({ live: 19, removed: 5 });
    expect(codeOf(await makePresignUpload(withRemoved.deps)(actor, input))).toBe("OK");
  });

  it("returns STORAGE_NOT_CONFIGURED without querying when storage is not configured", async () => {
    const w = world();
    const result = await makePresignUpload({ ...w.deps, storage: null })(actor, input);
    expect(codeOf(result)).toBe("STORAGE_NOT_CONFIGURED");
    expect(w.cases.get).not.toHaveBeenCalled();
  });

  it("passes a presign failure through", async () => {
    const w = world();
    const failure = err({ code: "STORAGE_FAILED", message: "down" });
    w.storage.presignUpload.mockResolvedValueOnce(failure);
    expect(await makePresignUpload(w.deps)(actor, input)).toEqual(failure);
  });
});

describe("confirmUpload", () => {
  const input = { caseId: CASE_ID, assetId: NEW_ASSET_ID, contentType: PNG, fileName: " moodboard.png " };
  const uploaded = (w: ReturnType<typeof world>, object: StoredObject = { sizeBytes: 2 * MB, contentType: PNG }) =>
    w.objects.set(NEW_ASSET_ID, object);

  it("creates the asset and records asset_uploaded { assetId }; case status untouched", async () => {
    const w = world({ live: 3 });
    uploaded(w);
    const result = await makeConfirmUpload(w.deps)(actor, input);
    expect(result).toEqual(
      ok(
        expect.objectContaining({
          id: NEW_ASSET_ID,
          caseId: CASE_ID,
          kind: "image",
          originalFileName: "moodboard.png",
          contentType: PNG,
          sizeBytes: 2 * MB,
          createdBy: actor.id,
          deletedAt: null,
        }),
      ),
    );
    expect(w.events).toEqual([{ caseId: CASE_ID, type: "asset_uploaded", data: { assetId: NEW_ASSET_ID }, actorId: actor.id }]);
    expect(w.assets.size).toBe(4);
  });

  it("uses the size read back from storage", async () => {
    const w = world();
    uploaded(w, { sizeBytes: 1234, contentType: PNG });
    const result = await makeConfirmUpload(w.deps)(actor, { ...input, sizeBytes: 1 });
    expect(result.ok && result.value.sizeBytes).toBe(1234);
  });

  it("no object (HEAD 404) → UPLOAD_NOT_FOUND; no row, no event", async () => {
    const w = world();
    expect(codeOf(await makeConfirmUpload(w.deps)(actor, input))).toBe("UPLOAD_NOT_FOUND");
    expect(w.repo.create).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it.each([
    ["stored size over MAX_FILE_BYTES", { sizeBytes: MAX_FILE_BYTES + 1, contentType: PNG }],
    ["an empty object", { sizeBytes: 0, contentType: PNG }],
    ["another Content-Type", { sizeBytes: 10, contentType: "image/jpeg" }],
    ["no Content-Type", { sizeBytes: 10, contentType: null }],
  ])("%s → UPLOAD_REJECTED; no row", async (_label, object) => {
    const w = world();
    uploaded(w, object);
    expect(codeOf(await makeConfirmUpload(w.deps)(actor, input))).toBe("UPLOAD_REJECTED");
    expect(w.repo.create).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it("at the cap → FILE_LIMIT_REACHED (re-checked at confirm); no event", async () => {
    const w = world({ live: 20 });
    uploaded(w);
    expect(codeOf(await makeConfirmUpload(w.deps)(actor, input))).toBe("FILE_LIMIT_REACHED");
    expect(w.assets.size).toBe(20);
    expect(w.events).toEqual([]);
  });

  it("concurrent confirms at 19 assets: exactly one succeeds, the other FILE_LIMIT_REACHED", async () => {
    const w = world({ live: 19 });
    const other = "bbbbbbbb-0000-4000-8000-000000000002";
    w.objects.set(NEW_ASSET_ID, { sizeBytes: 10, contentType: PNG });
    w.objects.set(other, { sizeBytes: 10, contentType: PNG });
    const confirm = makeConfirmUpload(w.deps);
    const results = await Promise.all([confirm(actor, input), confirm(actor, { ...input, assetId: other })]);
    expect(results.map(codeOf).sort()).toEqual(["FILE_LIMIT_REACHED", "OK"]);
    expect(w.events).toHaveLength(1);
  });

  it.each([
    ["a bad type", { ...input, contentType: "application/zip" }, "FILE_TYPE_NOT_ALLOWED"],
    ["a blank file name", { ...input, fileName: "  " }, "INVALID_INPUT"],
    ["a malformed asset id", { ...input, assetId: "x" }, "INVALID_INPUT"],
    ["a soft-deleted case", { ...input, caseId: DELETED_CASE_ID }, "NOT_FOUND"],
  ])("%s → %s without a HEAD", async (_label, bad, code) => {
    const w = world();
    uploaded(w);
    expect(codeOf(await makeConfirmUpload(w.deps)(actor, bad))).toBe(code);
    expect(w.storage.head).not.toHaveBeenCalled();
    expect(w.repo.create).not.toHaveBeenCalled();
  });

  it("STORAGE_NOT_CONFIGURED when storage is not configured", async () => {
    expect(codeOf(await makeConfirmUpload({ ...world().deps, storage: null })(actor, input))).toBe("STORAGE_NOT_CONFIGURED");
  });

  it("if the event write fails, soft-deletes the new row and returns the error", async () => {
    const w = world();
    uploaded(w);
    const failure = err({ code: "CASE_EVENT_WRITE_FAILED", message: "down" });
    w.cases.recordEvent.mockResolvedValueOnce(failure);
    expect(await makeConfirmUpload(w.deps)(actor, input)).toEqual(failure);
    expect(w.repo.softDelete).toHaveBeenCalledWith(CASE_ID, NEW_ASSET_ID);
    expect(w.assets.get(NEW_ASSET_ID)?.deletedAt).not.toBeNull();
  });

  it("passes a HEAD failure through", async () => {
    const w = world();
    const failure = err({ code: "STORAGE_FAILED", message: "down" });
    w.storage.head.mockResolvedValueOnce(failure);
    expect(await makeConfirmUpload(w.deps)(actor, input)).toEqual(failure);
  });
});

describe("removeAsset", () => {
  it("soft-deletes a live asset and records asset_removed { assetId }", async () => {
    const w = world();
    const id = w.seed(null);
    expect(await makeRemoveAsset(w.deps)(actor, { caseId: CASE_ID, assetId: id })).toEqual(ok(undefined));
    expect(w.assets.get(id)?.deletedAt).not.toBeNull();
    expect(w.events).toEqual([{ caseId: CASE_ID, type: "asset_removed", data: { assetId: id }, actorId: actor.id }]);
  });

  it.each([
    ["an unknown asset", () => "dddddddd-0000-4000-8000-000000000009"],
    ["an already removed asset", (w: ReturnType<typeof world>) => w.seed("2026-10-13T11:00:00Z")],
  ])("%s → NOT_FOUND; no event", async (_label, pick) => {
    const w = world();
    const id = pick(w);
    expect(codeOf(await makeRemoveAsset(w.deps)(actor, { caseId: CASE_ID, assetId: id }))).toBe("NOT_FOUND");
    expect(w.events).toEqual([]);
  });

  it("a soft-deleted case → NOT_FOUND without touching assets", async () => {
    const w = world();
    const id = w.seed(null);
    expect(codeOf(await makeRemoveAsset(w.deps)(actor, { caseId: DELETED_CASE_ID, assetId: id }))).toBe("NOT_FOUND");
    expect(w.repo.softDelete).not.toHaveBeenCalled();
  });

  it("if the event write fails, undoes the soft delete and returns the error", async () => {
    const w = world();
    const id = w.seed(null);
    const failure = err({ code: "CASE_EVENT_WRITE_FAILED", message: "down" });
    w.cases.recordEvent.mockResolvedValueOnce(failure);
    expect(await makeRemoveAsset(w.deps)(actor, { caseId: CASE_ID, assetId: id })).toEqual(failure);
    expect(w.assets.get(id)?.deletedAt).toBeNull();
  });
});

describe("setFavourite", () => {
  const OTHER_CASE_ID = "aaaaaaaa-0000-4000-8000-000000000003";
  /** Seeds one live asset of `kind` (and `isFavourite`) and returns its id. */
  function put(w: ReturnType<typeof world>, over: Partial<Asset> = {}) {
    const id = w.seed(null);
    w.assets.set(id, { ...w.assets.get(id)!, ...over });
    return id;
  }
  const set = (w: ReturnType<typeof world>, input: unknown) => makeSetFavourite(w.deps)(actor, input);

  it("marks a live image and records asset_favourited { assetId }; never touches status", async () => {
    const w = world();
    const id = put(w);
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(ok(undefined));
    expect(w.assets.get(id)?.isFavourite).toBe(true);
    expect(w.events).toEqual([{ caseId: CASE_ID, type: "asset_favourited", data: { assetId: id }, actorId: actor.id }]);
    expect(w.repo.setFavourite).toHaveBeenCalledExactlyOnceWith(CASE_ID, id, true);
  });

  it("marks a live video", async () => {
    const w = world();
    const id = put(w, { kind: "video", contentType: "video/mp4" });
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(ok(undefined));
    expect(w.assets.get(id)?.isFavourite).toBe(true);
  });

  it("unmarks a favourite video and records asset_unfavourited { assetId }", async () => {
    const w = world();
    const id = put(w, { kind: "video", contentType: "video/mp4", isFavourite: true });
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: false })).toEqual(ok(undefined));
    expect(w.assets.get(id)?.isFavourite).toBe(false);
    expect(w.events).toEqual([{ caseId: CASE_ID, type: "asset_unfavourited", data: { assetId: id }, actorId: actor.id }]);
  });

  it("allows any number of favourites per case", async () => {
    const w = world();
    const ids = [put(w), put(w), put(w, { kind: "video", contentType: "video/mp4" })];
    for (const id of ids) expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(ok(undefined));
    expect(ids.map((id) => w.assets.get(id)?.isFavourite)).toEqual([true, true, true]);
    expect(w.events).toHaveLength(3);
  });

  it.each([true, false])("setting the current value (%s) again writes nothing and records no event", async (value) => {
    const w = world();
    const id = put(w, { isFavourite: value });
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: value })).toEqual(ok(undefined));
    expect(w.repo.setFavourite).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it.each([
    ["document", "application/pdf"],
    ["text", "text/plain"],
  ] as const)("a %s asset → NOT_FAVOURITABLE; unchanged, no event", async (kind, contentType) => {
    const w = world();
    const id = put(w, { kind, contentType: contentType as Asset["contentType"] });
    expect(codeOf(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true }))).toBe("NOT_FAVOURITABLE");
    expect(w.assets.get(id)?.isFavourite).toBe(false);
    expect(w.repo.setFavourite).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it("clearing a document (already false) is ok with no write and no event", async () => {
    const w = world();
    const id = put(w, { kind: "document", contentType: "application/pdf" });
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: false })).toEqual(ok(undefined));
    expect(w.repo.setFavourite).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it.each([
    ["an unknown asset", () => "dddddddd-0000-4000-8000-000000000009"],
    ["a removed asset", (w: ReturnType<typeof world>) => w.seed("2026-10-13T11:00:00Z")],
    ["another case's asset", (w: ReturnType<typeof world>) => put(w, { caseId: OTHER_CASE_ID })],
  ])("%s → NOT_FOUND; no write, no event", async (_label, pick) => {
    const w = world();
    w.cases.get.mockImplementation(async (id) =>
      id === CASE_ID || id === OTHER_CASE_ID ? ok({ id }) : err({ code: "NOT_FOUND", message: "none" }),
    );
    const id = pick(w);
    expect(codeOf(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true }))).toBe("NOT_FOUND");
    expect(w.repo.setFavourite).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it.each([DELETED_CASE_ID, "aaaaaaaa-0000-4000-8000-000000000009"])("case %s unknown or deleted → NOT_FOUND via cases.get", async (caseId) => {
    const w = world();
    const id = put(w);
    expect(codeOf(await set(w, { caseId, assetId: id, isFavourite: true }))).toBe("NOT_FOUND");
    expect(w.cases.get).toHaveBeenCalledWith(caseId);
    expect(w.repo.get).not.toHaveBeenCalled();
    expect(w.repo.setFavourite).not.toHaveBeenCalled();
  });

  it.each([
    [{ caseId: "nope", assetId: NEW_ASSET_ID, isFavourite: true }, ["caseId"]],
    [{ caseId: CASE_ID, assetId: "nope", isFavourite: true }, ["assetId"]],
    [{ caseId: CASE_ID, assetId: NEW_ASSET_ID, isFavourite: "true" }, ["isFavourite"]],
    [{ caseId: CASE_ID, assetId: NEW_ASSET_ID }, ["isFavourite"]],
  ])("malformed input %j → INVALID_INPUT naming %j, without a query", async (input, fields) => {
    const w = world();
    const result = await set(w, input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_INPUT");
      expect((result.error.details as { fields: string[] }).fields).toEqual(fields);
    }
    expect(w.cases.get).not.toHaveBeenCalled();
  });

  it("passes a lookup failure through without writing", async () => {
    const w = world();
    const failure = err({ code: "ASSET_LOOKUP_FAILED", message: "down" });
    w.repo.get.mockResolvedValueOnce(failure);
    expect(await set(w, { caseId: CASE_ID, assetId: NEW_ASSET_ID, isFavourite: true })).toEqual(failure);
    expect(w.repo.setFavourite).not.toHaveBeenCalled();
  });

  it("passes a write failure through without an event", async () => {
    const w = world();
    const id = put(w);
    const failure = err({ code: "ASSET_WRITE_FAILED", message: "down" });
    w.repo.setFavourite.mockResolvedValueOnce(failure);
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(failure);
    expect(w.events).toEqual([]);
  });

  it("an asset removed between read and write → NOT_FOUND without an event", async () => {
    const w = world();
    const id = put(w);
    w.repo.setFavourite.mockImplementationOnce(async () => {
      w.assets.set(id, { ...w.assets.get(id)!, deletedAt: "2026-10-13T13:00:00Z" });
      return ok(false);
    });
    expect(codeOf(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true }))).toBe("NOT_FOUND");
    expect(w.repo.get).toHaveBeenCalledTimes(2);
    expect(w.events).toEqual([]);
  });

  it("a concurrent request that already set the value → ok, no event (compare-and-set lost)", async () => {
    const w = world();
    const id = put(w);
    w.repo.setFavourite.mockImplementationOnce(async () => {
      w.assets.set(id, { ...w.assets.get(id)!, isFavourite: true });
      return ok(false);
    });
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(ok(undefined));
    expect(w.repo.get).toHaveBeenCalledTimes(2);
    expect(w.events).toEqual([]);
  });

  it("two concurrent identical requests record exactly one event", async () => {
    const w = world();
    const id = put(w);
    const results = await Promise.all([
      set(w, { caseId: CASE_ID, assetId: id, isFavourite: true }),
      set(w, { caseId: CASE_ID, assetId: id, isFavourite: true }),
    ]);
    expect(results).toEqual([ok(undefined), ok(undefined)]);
    expect(w.assets.get(id)?.isFavourite).toBe(true);
    expect(w.events).toHaveLength(1);
  });

  it("passes a re-read failure through after a lost compare-and-set", async () => {
    const w = world();
    const id = put(w);
    const failure = err({ code: "ASSET_LOOKUP_FAILED", message: "down" });
    w.repo.setFavourite.mockResolvedValueOnce(ok(false));
    w.repo.get.mockImplementationOnce(async () => ok(w.assets.get(id)!)).mockResolvedValueOnce(failure);
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(failure);
    expect(w.events).toEqual([]);
  });

  it.each([
    [false, true],
    [true, false],
  ])("if the event write fails, puts the flag back (%s → %s) and returns the error", async (before, after) => {
    const w = world();
    const id = put(w, { isFavourite: before });
    const failure = err({ code: "CASE_EVENT_WRITE_FAILED", message: "down" });
    w.cases.recordEvent.mockResolvedValueOnce(failure);
    expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: after })).toEqual(failure);
    expect(w.assets.get(id)?.isFavourite).toBe(before);
    expect(w.repo.setFavourite.mock.calls).toEqual([
      [CASE_ID, id, after],
      [CASE_ID, id, before],
    ]);
  });

  it("logs a failed compensation when the revert changes no row (a concurrent toggle) and returns the event error", async () => {
    const w = world();
    const id = put(w);
    const failure = err({ code: "CASE_EVENT_WRITE_FAILED", message: "down" });
    w.cases.recordEvent.mockImplementationOnce(async () => {
      // A concurrent request flips the flag back before the revert runs.
      w.assets.set(id, { ...w.assets.get(id)!, isFavourite: false });
      return failure;
    });
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(failure);
      expect(w.repo.setFavourite.mock.calls).toEqual([
        [CASE_ID, id, true],
        [CASE_ID, id, false],
      ]);
      expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({ level: "error", caseId: CASE_ID, actorId: actor.id });
    } finally {
      write.mockRestore();
    }
  });

  it("returns the event error even when the compensation fails", async () => {
    const w = world();
    const id = put(w);
    const failure = err({ code: "CASE_EVENT_WRITE_FAILED", message: "down" });
    w.cases.recordEvent.mockResolvedValueOnce(failure);
    w.repo.setFavourite.mockImplementationOnce(async () => ok(true)).mockResolvedValueOnce(err({ code: "ASSET_WRITE_FAILED", message: "x" }));
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      expect(await set(w, { caseId: CASE_ID, assetId: id, isFavourite: true })).toEqual(failure);
      expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({ level: "error", caseId: CASE_ID, actorId: actor.id });
    } finally {
      write.mockRestore();
    }
  });
});

describe("hasMaterial", () => {
  it("none: no assets → false", async () => {
    expect(await makeHasMaterial(world().deps)(CASE_ID)).toEqual(ok(false));
  });

  it("one live asset → true", async () => {
    expect(await makeHasMaterial(world({ live: 1 }).deps)(CASE_ID)).toEqual(ok(true));
  });

  it("only removed files → false", async () => {
    expect(await makeHasMaterial(world({ removed: 2 }).deps)(CASE_ID)).toEqual(ok(false));
  });

  it("a malformed case id → INVALID_INPUT without a query", async () => {
    const w = world();
    expect(codeOf(await makeHasMaterial(w.deps)("nope"))).toBe("INVALID_INPUT");
    expect(w.repo.hasMaterial).not.toHaveBeenCalled();
  });

  it("passes a lookup failure through", async () => {
    const w = world();
    const failure = err({ code: "MATERIAL_LOOKUP_FAILED", message: "down" });
    w.repo.hasMaterial.mockResolvedValueOnce(failure);
    expect(await makeHasMaterial(w.deps)(CASE_ID)).toEqual(failure);
  });
});

describe("liveAssetIds", () => {
  it("lists the live assets' ids, oldest first, never the removed ones", async () => {
    const w = world({ live: 2, removed: 1 });
    const listed = await w.repo.listLive(CASE_ID);
    if (!listed.ok) throw new Error("seed");
    expect(listed.value).toHaveLength(2);
    expect(await makeLiveAssetIds(w.deps)(CASE_ID)).toEqual(ok(listed.value.map((a) => a.id)));
  });

  it("a malformed case id → INVALID_INPUT without a query", async () => {
    const w = world();
    expect(codeOf(await makeLiveAssetIds(w.deps)("nope"))).toBe("INVALID_INPUT");
    expect(w.repo.listLive).not.toHaveBeenCalled();
  });

  it("passes a lookup failure through", async () => {
    const w = world();
    const failure = err({ code: "ASSET_LOOKUP_FAILED", message: "down" });
    w.repo.listLive.mockResolvedValueOnce(failure);
    expect(await makeLiveAssetIds(w.deps)(CASE_ID)).toEqual(failure);
  });
});

describe("every use case", () => {
  it.each([
    ["remove", makeRemoveAsset],
  ] as const)("%s returns STORAGE_NOT_CONFIGURED when storage is not configured", async (_label, make) => {
    const w = world();
    expect(codeOf(await make({ ...w.deps, storage: null })(actor, { caseId: CASE_ID, assetId: NEW_ASSET_ID }))).toBe(
      "STORAGE_NOT_CONFIGURED",
    );
    expect(w.cases.get).not.toHaveBeenCalled();
  });
});

describe("listAssets", () => {
  /** Puts one asset of `kind` into the world, created at `createdAt`. */
  function put(w: ReturnType<typeof world>, id: string, over: Partial<Asset>) {
    w.assets.set(id, {
      id,
      caseId: CASE_ID,
      kind: "image",
      originalFileName: `${id.slice(0, 4)}.png`,
      contentType: PNG,
      sizeBytes: 10,
      createdBy: actor.id,
      createdAt: "2026-10-13T10:00:00Z",
      deletedAt: null,
      isFavourite: false,
      ...over,
    });
  }
  const IMG = "dddddddd-0000-4000-8000-000000000001";
  const PDF = "dddddddd-0000-4000-8000-000000000002";
  const MOV = "dddddddd-0000-4000-8000-000000000003";
  const GONE = "dddddddd-0000-4000-8000-000000000004";

  function filled() {
    const w = world();
    put(w, IMG, {});
    put(w, PDF, { kind: "document", contentType: "application/pdf", originalFileName: "brief.pdf", sizeBytes: 2 * MB });
    put(w, MOV, { kind: "video", contentType: "video/quicktime", originalFileName: "spot.mov" });
    put(w, GONE, { deletedAt: "2026-10-13T11:00:00Z" });
    return w;
  }

  it("lists live assets with a 15-minute presigned GET for images only; removed ones are left out", async () => {
    const w = filled();
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((a) => [a.id, a.kind, a.thumbnailUrl])).toEqual([
      [IMG, "image", `https://storage.example/${IMG}?ttl=900`],
      [PDF, "document", null],
      [MOV, "video", null],
    ]);
    expect(result.value[1]).toEqual({
      id: PDF,
      kind: "document",
      originalFileName: "brief.pdf",
      contentType: "application/pdf",
      sizeBytes: 2 * MB,
      createdAt: "2026-10-13T10:00:00Z",
      isFavourite: false,
      thumbnailUrl: null,
      thumbnailPending: false,
    });
    expect(w.storage.presignDownloads).toHaveBeenCalledExactlyOnceWith([{ caseId: CASE_ID, assetId: IMG, contentType: PNG }], 900);
    expect(w.storage.presignDownload).not.toHaveBeenCalled();
  });

  it("carries isFavourite on each listed row", async () => {
    const w = filled();
    w.assets.set(MOV, { ...w.assets.get(MOV)!, isFavourite: true });
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.map((a) => [a.id, a.isFavourite])).toEqual([
      [IMG, false],
      [PDF, false],
      [MOV, true],
    ]);
  });

  it("keeps the repository's order (oldest first)", async () => {
    const w = filled();
    w.repo.listLive.mockResolvedValueOnce(ok([...w.assets.values()].filter((a) => a.deletedAt === null).reverse()));
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.map((a) => a.id)).toEqual([MOV, PDF, IMG]);
  });

  it("returns [] for a case without files", async () => {
    expect(await makeListAssets(world().deps)({ caseId: CASE_ID })).toEqual(ok([]));
  });

  it("still lists when storage isn't configured, with every thumbnailUrl null", async () => {
    const w = filled();
    const result = await makeListAssets({ ...w.deps, storage: null })({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.map((a) => a.thumbnailUrl)).toEqual([null, null, null]);
  });

  it("writes nothing and records no event", async () => {
    const w = filled();
    await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(w.repo.create).not.toHaveBeenCalled();
    expect(w.repo.softDelete).not.toHaveBeenCalled();
    expect(w.repo.undoSoftDelete).not.toHaveBeenCalled();
    expect(w.events).toEqual([]);
  });

  it("a soft-deleted case → NOT_FOUND without listing", async () => {
    const w = filled();
    const result = await makeListAssets(w.deps)({ caseId: DELETED_CASE_ID });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_FOUND");
    expect(w.repo.listLive).not.toHaveBeenCalled();
  });

  it.each([{ caseId: "nope" }, {}, "x", undefined])("malformed input %j → INVALID_INPUT without a query", async (input) => {
    const w = filled();
    const result = await makeListAssets(w.deps)(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_INPUT");
    expect(w.cases.get).not.toHaveBeenCalled();
  });

  it("passes a lookup failure through", async () => {
    const w = filled();
    w.repo.listLive.mockResolvedValueOnce(err({ code: "ASSET_LOOKUP_FAILED", message: "down" }));
    expect(await makeListAssets(w.deps)({ caseId: CASE_ID })).toEqual(err({ code: "ASSET_LOOKUP_FAILED", message: "down" }));
  });

  it("signs every image in one batch call, in listing order", async () => {
    const w = filled();
    const IMG2 = "dddddddd-0000-4000-8000-000000000005";
    put(w, IMG2, { createdAt: "2026-10-13T12:00:00Z" });
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.map((a) => a.thumbnailUrl)).toEqual([
      `https://storage.example/${IMG}?ttl=900`,
      null,
      null,
      `https://storage.example/${IMG2}?ttl=900`,
    ]);
    expect(w.storage.presignDownloads).toHaveBeenCalledOnce();
    expect(w.storage.presignDownloads.mock.calls[0][0].map((t) => t.assetId)).toEqual([IMG, IMG2]);
  });

  it("an image the batch could not sign gets a null thumbnailUrl; the others keep theirs", async () => {
    const w = filled();
    const IMG2 = "dddddddd-0000-4000-8000-000000000005";
    put(w, IMG2, { createdAt: "2026-10-13T12:00:00Z" });
    w.storage.presignDownloads.mockResolvedValueOnce(ok([null, "https://storage.example/two"]));
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.map((a) => a.thumbnailUrl)).toEqual([null, null, null, "https://storage.example/two"]);
  });

  it("does not call storage when there is no image", async () => {
    const w = world();
    put(w, PDF, { kind: "document", contentType: "application/pdf" });
    expect((await makeListAssets(w.deps)({ caseId: CASE_ID })).ok).toBe(true);
    expect(w.storage.presignDownloads).not.toHaveBeenCalled();
  });

  it("a signing failure still lists, with null thumbnails and a warning naming only the case", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const w = filled();
      w.storage.presignDownloads.mockResolvedValueOnce(err({ code: "STORAGE_FAILED", message: "down" }));
      const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value.map((a) => a.thumbnailUrl)).toEqual([null, null, null]);
      expect(write).toHaveBeenCalledOnce();
      const line = String(write.mock.calls[0][0]);
      expect(JSON.parse(line)).toMatchObject({ level: "warn", caseId: CASE_ID });
      expect(line).not.toContain(IMG);
    } finally {
      write.mockRestore();
    }
  });
});

describe("confirmUpload enqueues renditions (Story 3.2)", () => {
  const confirmInput = (contentType: string) => ({ caseId: CASE_ID, assetId: NEW_ASSET_ID, contentType, fileName: "file" });
  const stored = (w: ReturnType<typeof world>, contentType: string) => w.objects.set(NEW_ASSET_ID, { sizeBytes: 10, contentType });

  it.each([
    ["image/jpeg", "image"],
    ["image/png", "image"],
    ["video/mp4", "video"],
    ["video/quicktime", "video"],
  ] as const)("%s → one rendition job for the asset, after asset_uploaded", async (contentType, kind) => {
    const w = world();
    stored(w, contentType);
    w.jobs.enqueue.mockImplementationOnce(async (input) => {
      // The event is already recorded when the job is enqueued.
      expect(w.events.map((e) => e.type)).toEqual(["asset_uploaded"]);
      return ok({ id: "job", ...input });
    });
    expect((await makeConfirmUpload(w.deps)(actor, confirmInput(contentType))).ok).toBe(true);
    expect(w.jobs.enqueue).toHaveBeenCalledExactlyOnceWith({
      kind: "rendition",
      subjectId: NEW_ASSET_ID,
      inputHash: renditionInputHash(NEW_ASSET_ID, kind),
      payload: { caseId: CASE_ID },
    });
  });

  it.each(["application/pdf", "text/plain", "text/markdown", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"])(
    "%s → no job",
    async (contentType) => {
      const w = world();
      stored(w, contentType);
      expect((await makeConfirmUpload(w.deps)(actor, confirmInput(contentType))).ok).toBe(true);
      expect(w.jobs.enqueue).not.toHaveBeenCalled();
    },
  );

  it("the same asset enqueued twice uses the same input hash (idempotent enqueue)", async () => {
    expect(renditionInputHash(NEW_ASSET_ID, "image")).toBe(renditionInputHash(NEW_ASSET_ID, "image"));
  });

  it.each([
    ["answers an error", (w: ReturnType<typeof world>) => w.jobs.enqueue.mockResolvedValueOnce(err({ code: "JOB_ENQUEUE_FAILED", message: "down" }))],
    ["throws", (w: ReturnType<typeof world>) => w.jobs.enqueue.mockRejectedValueOnce(new Error("network"))],
  ])("an enqueue that %s is logged and never fails the confirm", async (_label, breakIt) => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const w = world();
      stored(w, PNG);
      breakIt(w);
      const result = await makeConfirmUpload(w.deps)(actor, confirmInput(PNG));
      expect(result).toEqual(ok(expect.objectContaining({ id: NEW_ASSET_ID, deletedAt: null })));
      expect(w.events).toHaveLength(1);
      expect(w.assets.get(NEW_ASSET_ID)?.deletedAt).toBeNull();
      const lines = write.mock.calls.map(([chunk]) => JSON.parse(String(chunk)) as Record<string, unknown>);
      expect(lines).toEqual([expect.objectContaining({ level: "error", caseId: CASE_ID, msg: expect.stringContaining("rendition job not enqueued") })]);
    } finally {
      write.mockRestore();
    }
  });

  it("a failed confirm enqueues nothing", async () => {
    const w = world();
    stored(w, PNG);
    w.cases.recordEvent.mockResolvedValueOnce(err({ code: "CASE_EVENT_WRITE_FAILED", message: "down" }));
    expect((await makeConfirmUpload(w.deps)(actor, confirmInput(PNG))).ok).toBe(false);
    expect(w.jobs.enqueue).not.toHaveBeenCalled();
  });
});

describe("getRendition (Story 3.2)", () => {
  const IMG = "eeeeeeee-0000-4000-8000-000000000001";
  const VID = "eeeeeeee-0000-4000-8000-000000000002";
  const DOC = "eeeeeeee-0000-4000-8000-000000000003";

  function media() {
    const w = world();
    const base = { caseId: CASE_ID, originalFileName: "f", sizeBytes: 10, createdBy: actor.id, createdAt: "2026-10-20T10:00:00Z", deletedAt: null, isFavourite: false };
    w.assets.set(IMG, { ...base, id: IMG, kind: "image", contentType: "image/jpeg" });
    w.assets.set(VID, { ...base, id: VID, kind: "video", contentType: "video/mp4" });
    w.assets.set(DOC, { ...base, id: DOC, kind: "document", contentType: "application/pdf" });
    return w;
  }

  it("returns a 15-minute signed URL with the rendition's size and type", async () => {
    const w = media();
    w.addRendition(IMG, "image.display", { width: 2048, height: 1365 });
    const result = await makeGetRendition(w.deps)(IMG, "image.display");
    const path = `cases/${CASE_ID}/assets/${IMG}/renditions/${specHashOf("image.display")}.webp`;
    expect(result).toEqual(ok({ url: `https://storage.example/${path}?ttl=900`, width: 2048, height: 1365, contentType: "image/webp" }));
    expect(w.storage.presignKeys).toHaveBeenCalledExactlyOnceWith([path], 900);
  });

  it("a video display copy is video/mp4", async () => {
    const w = media();
    w.addRendition(VID, "video.display", { width: 1920, height: 1080 });
    expect(await makeGetRendition(w.deps)(VID, "video.display")).toEqual(
      ok(expect.objectContaining({ width: 1920, height: 1080, contentType: "video/mp4" })),
    );
  });

  it("before the job ends → RENDITION_NOT_READY, nothing signed", async () => {
    const w = media();
    w.addRendition(IMG, "image.thumb");
    expect(codeOf(await makeGetRendition(w.deps)(IMG, "image.display"))).toBe("RENDITION_NOT_READY");
    expect(w.storage.presignKeys).not.toHaveBeenCalled();
  });

  it("a soft-deleted asset → NOT_FOUND even with renditions", async () => {
    const w = media();
    w.addRendition(IMG, "image.thumb");
    w.assets.set(IMG, { ...w.assets.get(IMG)!, deletedAt: "2026-10-20T11:00:00Z" });
    expect(codeOf(await makeGetRendition(w.deps)(IMG, "image.thumb"))).toBe("NOT_FOUND");
    expect(w.renditions.get).not.toHaveBeenCalled();
    expect(w.storage.presignKeys).not.toHaveBeenCalled();
  });

  it("an asset of a soft-deleted case → NOT_FOUND, nothing signed", async () => {
    const w = media();
    w.addRendition(IMG, "image.thumb");
    w.cases.get.mockResolvedValueOnce(err({ code: "NOT_FOUND", message: "No case study with this id." }));
    expect(codeOf(await makeGetRendition(w.deps)(IMG, "image.thumb"))).toBe("NOT_FOUND");
    expect(w.cases.get).toHaveBeenCalledWith(CASE_ID);
    expect(w.storage.presignKeys).not.toHaveBeenCalled();
  });

  it("a failed case lookup passes through", async () => {
    const w = media();
    w.addRendition(IMG, "image.thumb");
    w.cases.get.mockResolvedValueOnce(err({ code: "CASE_LOOKUP_FAILED", message: "down" }));
    expect(codeOf(await makeGetRendition(w.deps)(IMG, "image.thumb"))).toBe("CASE_LOOKUP_FAILED");
  });

  it.each([
    ["an unknown asset", "eeeeeeee-0000-4000-8000-000000000009", "image.thumb"],
    ["a document", DOC, "image.thumb"],
    ["a video spec of an image", IMG, "video.poster"],
    ["an image spec of a video", VID, "image.thumb"],
  ])("%s → NOT_FOUND", async (_label, id, spec) => {
    expect(codeOf(await makeGetRendition(media().deps)(id, spec))).toBe("NOT_FOUND");
  });

  it.each([
    ["a malformed id", "x", "image.thumb"],
    ["an unknown spec", IMG, "image.crop"],
    ["no spec", IMG, undefined],
  ])("%s → INVALID_INPUT without a lookup", async (_label, id, spec) => {
    const w = media();
    expect(codeOf(await makeGetRendition(w.deps)(id, spec))).toBe("INVALID_INPUT");
    expect(w.repo.getById).not.toHaveBeenCalled();
  });

  it("passes lookup and signing failures through", async () => {
    const w = media();
    w.addRendition(IMG, "image.thumb");
    w.renditions.get.mockResolvedValueOnce(err({ code: "RENDITION_LOOKUP_FAILED", message: "down" }));
    expect(codeOf(await makeGetRendition(w.deps)(IMG, "image.thumb"))).toBe("RENDITION_LOOKUP_FAILED");
    w.storage.presignKeys.mockResolvedValueOnce(ok([null]));
    expect(codeOf(await makeGetRendition(w.deps)(IMG, "image.thumb"))).toBe("STORAGE_FAILED");
  });

  it("STORAGE_NOT_CONFIGURED without storage", async () => {
    expect(codeOf(await makeGetRendition({ ...media().deps, storage: null })(IMG, "image.thumb"))).toBe("STORAGE_NOT_CONFIGURED");
  });
});

describe("listAssets thumbnails from renditions (Story 3.2)", () => {
  const IMG = "ffffffff-0000-4000-8000-000000000001";
  const IMG2 = "ffffffff-0000-4000-8000-000000000002";
  const VID = "ffffffff-0000-4000-8000-000000000003";
  const VID2 = "ffffffff-0000-4000-8000-000000000004";
  const DOC = "ffffffff-0000-4000-8000-000000000005";

  function media() {
    const w = world();
    const base = { caseId: CASE_ID, originalFileName: "f", sizeBytes: 10, createdBy: actor.id, createdAt: "2026-10-20T10:00:00Z", deletedAt: null, isFavourite: false };
    w.assets.set(IMG, { ...base, id: IMG, kind: "image", contentType: "image/jpeg" });
    w.assets.set(IMG2, { ...base, id: IMG2, kind: "image", contentType: "image/png" });
    w.assets.set(VID, { ...base, id: VID, kind: "video", contentType: "video/mp4" });
    w.assets.set(VID2, { ...base, id: VID2, kind: "video", contentType: "video/mp4" });
    w.assets.set(DOC, { ...base, id: DOC, kind: "document", contentType: "application/pdf" });
    return w;
  }
  const rendition = (id: string, hashName: Parameters<typeof specHashOf>[0]) =>
    `https://storage.example/cases/${CASE_ID}/assets/${id}/renditions/${specHashOf(hashName)}.webp?ttl=900`;

  it("uses image.thumb / video.poster when they exist; else the image original, the video nothing", async () => {
    const w = media();
    w.liveJobs.add(IMG2);
    w.liveJobs.add(VID2);
    w.addRendition(IMG, "image.thumb");
    w.addRendition(IMG, "image.display");
    w.addRendition(VID, "video.poster");
    w.addRendition(VID2, "video.display");
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((a) => [a.id, a.thumbnailUrl, a.thumbnailPending])).toEqual([
      [IMG, rendition(IMG, "image.thumb"), false],
      [IMG2, `https://storage.example/${IMG2}?ttl=900`, true],
      [VID, rendition(VID, "video.poster"), false],
      [VID2, null, true],
      [DOC, null, false],
    ]);
    expect(w.renditions.listFor).toHaveBeenCalledExactlyOnceWith([IMG, IMG2, VID, VID2], [specHashOf("image.thumb"), specHashOf("video.poster")]);
    expect(w.jobs.liveSubjects).toHaveBeenCalledExactlyOnceWith({ kind: "rendition", subjectIds: [IMG2, VID2] });
    expect(w.storage.presignKeys).toHaveBeenCalledOnce();
    expect(w.storage.presignDownloads).toHaveBeenCalledExactlyOnceWith([{ caseId: CASE_ID, assetId: IMG2, contentType: "image/png" }], 900);
  });

  it("a video's poster is never taken for an image (spec of the other kind ignored)", async () => {
    const w = media();
    w.liveJobs.add(IMG);
    w.addRendition(IMG, "video.poster");
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    if (result.ok) expect(result.value[0]).toMatchObject({ thumbnailUrl: `https://storage.example/${IMG}?ttl=900`, thumbnailPending: true });
  });

  it("a failed rendition read falls back to the originals (pending only with a live job), with a warning", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const w = media();
      w.liveJobs.add(IMG);
      w.addRendition(IMG, "image.thumb");
      w.renditions.listFor.mockResolvedValueOnce(err({ code: "RENDITION_LOOKUP_FAILED", message: "down" }));
      const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value[0]).toMatchObject({ thumbnailUrl: `https://storage.example/${IMG}?ttl=900`, thumbnailPending: true });
      }
      expect(w.storage.presignKeys).not.toHaveBeenCalled();
      expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({ level: "warn", caseId: CASE_ID });
    } finally {
      write.mockRestore();
    }
  });

  it("without a live rendition job (failed job, failed enqueue, file from before renditions) nothing is pending", async () => {
    const w = media();
    const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((a) => [a.id, a.thumbnailUrl, a.thumbnailPending])).toEqual([
      [IMG, `https://storage.example/${IMG}?ttl=900`, false],
      [IMG2, `https://storage.example/${IMG2}?ttl=900`, false],
      [VID, null, false],
      [VID2, null, false],
      [DOC, null, false],
    ]);
  });

  it("a failed job read lists nothing as pending, with a warning", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const w = media();
      w.liveJobs.add(VID);
      w.jobs.liveSubjects.mockResolvedValueOnce(err({ code: "JOB_LOOKUP_FAILED", message: "down" }));
      const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
      if (result.ok) expect(result.value.every((a) => !a.thumbnailPending)).toBe(true);
      expect(JSON.parse(String(write.mock.calls[0][0]))).toMatchObject({ level: "warn", caseId: CASE_ID });
    } finally {
      write.mockRestore();
    }
  });

  it("does not read jobs when every image and video has its thumbnail", async () => {
    const w = media();
    for (const id of [IMG, IMG2]) w.addRendition(id, "image.thumb");
    for (const id of [VID, VID2]) w.addRendition(id, "video.poster");
    expect((await makeListAssets(w.deps)({ caseId: CASE_ID })).ok).toBe(true);
    expect(w.jobs.liveSubjects).not.toHaveBeenCalled();
  });

  it.each([
    ["the signing call fails", (w: ReturnType<typeof world>) => w.storage.presignKeys.mockResolvedValueOnce(err({ code: "STORAGE_FAILED", message: "down" }))],
    ["the key comes back unsigned", (w: ReturnType<typeof world>) => w.storage.presignKeys.mockResolvedValueOnce(ok([null, null]))],
  ])("an image whose thumb exists but %s falls back to its original; a video to the icon", async (_label, breakIt) => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const w = media();
      w.addRendition(IMG, "image.thumb");
      w.addRendition(VID, "video.poster");
      breakIt(w);
      const result = await makeListAssets(w.deps)({ caseId: CASE_ID });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value[0]).toMatchObject({ id: IMG, thumbnailUrl: `https://storage.example/${IMG}?ttl=900`, thumbnailPending: false });
      expect(result.value[2]).toMatchObject({ id: VID, thumbnailUrl: null, thumbnailPending: false });
      expect(w.storage.presignDownloads.mock.calls[0][0].map((t) => t.assetId)).toEqual([IMG, IMG2]);
    } finally {
      write.mockRestore();
    }
  });

  it("does not read renditions when there is no image or video", async () => {
    const w = world();
    expect(await makeListAssets(w.deps)({ caseId: CASE_ID })).toEqual(ok([]));
    expect(w.renditions.listFor).not.toHaveBeenCalled();
  });
});
