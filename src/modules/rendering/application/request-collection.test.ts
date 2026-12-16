import { describe, expect, it, vi } from "vitest";
import type { DocumentElement, Page } from "@/modules/generation";
import {
  ACTOR,
  CLIENT_ID,
  COLLECTION_ID,
  collectionCaseId,
  collectionDeps,
  collectionRevisionId,
  INTRO_ID,
  INTRO_REVISION_ID,
  OTHER_CLIENT_ID,
  revision,
  CASE_ID,
  CLIENT_IMAGE,
  collectionPost,
  collectionPostDoc,
  type CollectionCase,
} from "@/modules/rendering/application/export.fixtures";
import { bundleHashOfDrawings, readCollectionSources, readExportSource, readPackSources } from "@/modules/rendering/application/export-source";
import { freeTextIn, type CollectionEditSet } from "@/modules/rendering/collection-edits";
import { makeCollectionStatus, makeRequestCollection, type RequestCollectionDeps } from "@/modules/rendering/application/request-export";
import type { ExportFormatId, ExportPart, ExportRecord } from "@/modules/rendering/domain/export";
import { err, ok } from "@/shared/result";

const JOB_ID = "99999999-0000-4000-8000-000000000001";
const EXPORT_ID = "88888888-0000-4000-8000-000000000001";

const casePart = (key: CollectionCase): ExportPart => ({ subject: { kind: "case", id: collectionCaseId(key) }, revisionId: collectionRevisionId(key) });
const introPart: ExportPart = { subject: { kind: "client_intro", id: INTRO_ID }, revisionId: INTRO_REVISION_ID };

function deps(options: Parameters<typeof collectionDeps>[0] = {}, over: Partial<RequestCollectionDeps> = {}) {
  return {
    ...collectionDeps(options),
    exports: {
      findByHash: vi.fn(async (): Promise<ReturnType<typeof ok<ExportRecord | null>>> => ok(null)),
      findById: vi.fn(async (): Promise<ReturnType<typeof ok<ExportRecord | null>>> => ok(null)),
    },
    storage: { presignDownload: vi.fn(async () => ok("https://storage.test/signed")) },
    enqueue: vi.fn(async () => ok({ id: JOB_ID })),
    getJobsFor: vi.fn(async () =>
      ok([] as { id: string; kind: string; status: "queued" | "running" | "succeeded" | "failed"; inputHash: string }[]),
    ),
    recordEvent: vi.fn(async () => ok(null)),
    recordCollectionEvent: vi.fn(async () => ok(undefined)),
    ...over,
  };
}

async function collectionNow(d: ReturnType<typeof deps>, formats: ExportFormatId[] = ["presentazione_16_9"]) {
  const read = await readCollectionSources(d, COLLECTION_ID, formats);
  if (!read.ok) throw new Error(read.error.code);
  return read.value;
}

const record = (hash: string, parts: ExportPart[], over: Partial<ExportRecord> = {}): ExportRecord => ({
  id: EXPORT_ID,
  contentHash: hash,
  format: "presentazione_16_9",
  parts,
  path: `exports/${hash}/presentazione_16_9.pdf`,
  contentType: "application/pdf",
  sizeBytes: 1234,
  createdBy: ACTOR.id,
  createdAt: "2026-11-10T10:00:00Z",
  ...over,
});

/** The id of the free text of `page` that reads `text` (inside groups and rows too). */
function textElementId(page: Page, text: string): string {
  const walk = (elements: readonly DocumentElement[]): string | undefined => {
    for (const el of elements) {
      if (el.type === "text" && el.text === text) return el.elementId;
      if (el.type === "text_group" || el.type === "row") {
        const found = walk(el.items);
        if (found !== undefined) return found;
      }
    }
    return undefined;
  };
  const found = walk(page.blocks.flatMap((b) => b.elements));
  if (found === undefined) throw new Error(`no text ${text}`);
  return found;
}

/**
 * The collection's Presentazione hash at baseline 9eff76d, before Carosello drew the summary post: it must not change.
 * Changed on purpose: the case's name, then the case history's title, joined the hashed case fields (the title is the intro's); EXPORT_RENDER_VERSION 3 (owner 2026-12-15, a single case's MAC intro carries its title), then 4 (a client pack's intro reads "MAC per" the client), then 5 (a single case's MAC intro takes its intro page's own title), then 6 (a single case's MAC intro reads "MAC per" the client, owner 2026-12-16).
 */
const PRESENTAZIONE_HASH = "39a5681c96300096568e7b4c68ab3a25b1dc37e89c5e5e70e0e7bbab5237d6db";

const presentazione = () => revision().doc.formats.presentazione_16_9.pages;
/** MAC's intro and outro, around every Presentazione file. */
const MAC = 2;

describe("a collection's file (Story 5.10b)", () => {
  it("mixed: the intro of A and B's client, A and B without their own intros, its closing, then X whole; live revisions only", async () => {
    const d = deps();
    const file = await collectionNow(d);
    expect(file.parts).toEqual([introPart, casePart("A"), casePart("B"), casePart("X")]);
    expect(file.unavailable).toBe(0);
    for (const key of ["A", "B", "X"] as const) expect(d.getLiveRevision).toHaveBeenCalledWith({ kind: "case", id: collectionCaseId(key) });
    // The other client has one case: its intro isn't even asked for.
    expect(d.getClientIntro).toHaveBeenCalledExactlyOnceWith(CLIENT_ID);
    const keep = presentazione().filter((p) => p.role !== "intro").length;
    const [drawing] = file.drawings;
    // MAC's intro and outro around it all.
    expect(drawing.pageCount).toBe(MAC + 1 + 2 * keep + 1 + presentazione().length);
    expect(drawing.code).toBe("");
    expect(drawing.name).toBe("Pitch moda");
    expect(drawing.pack).toBe(false);
    // Each part draws its own client's info.
    expect(drawing.parts.map((p) => p.clientId)).toEqual([CLIENT_ID, CLIENT_ID, CLIENT_ID, OTHER_CLIENT_ID]);
  });

  it.each(["unapproved", "none"] as const)("intro not approved (%s): A, B and X whole", async (intro) => {
    const file = await collectionNow(deps({ intro }));
    expect(file.parts).toEqual([casePart("A"), casePart("B"), casePart("X")]);
    expect(file.drawings[0].pageCount).toBe(MAC + 3 * presentazione().length);
  });

  it("a client with one case (A alone) keeps its own intro and closing, even with an approved intro", async () => {
    const file = await collectionNow(deps({ items: ["A", "X"] }));
    expect(file.parts).toEqual([casePart("A"), casePart("X")]);
  });

  it("leaves out X when it lost its approval, A when deleted, and counts it", async () => {
    const file = await collectionNow(deps({ unavailable: ["X"] }));
    expect(file.parts).toEqual([introPart, casePart("A"), casePart("B")]);
    expect(file.unavailable).toBe(1);
    // Down to one available case: the client's intro no longer wraps it.
    const one = await collectionNow(deps({ unavailable: ["B"] }));
    expect(one.parts).toEqual([casePart("A"), casePart("X")]);
    const gone = deps();
    const live = vi.mocked(gone.getCase).getMockImplementation()!;
    vi.mocked(gone.getCase).mockImplementation(async (id) => (id === collectionCaseId("A") ? err({ code: "NOT_FOUND", message: "gone" }) : live(id)));
    expect((await collectionNow(gone)).parts).toEqual([casePart("B"), casePart("X")]);
  });

  it("draws Carosello from the summary post, not the cases' pages: cover, themes, Chiusura, its source cases' images", async () => {
    const d = deps();
    const file = await collectionNow(d, ["carosello_1_1"]);
    const [drawing] = file.drawings;
    expect(d.getCollectionPost).toHaveBeenCalledExactlyOnceWith(COLLECTION_ID);
    expect(drawing.parts).toEqual([]);
    expect(drawing.summary?.pages.map((p) => p.pageKey)).toEqual(["intro", "theme-1", "theme-2", "theme-3", "closing"]);
    expect(drawing.summary?.template).toBe("mac-collection@1");
    expect(drawing.summary?.caseIds).toEqual([CASE_ID]);
    expect(drawing.pageCount).toBe(5);
    expect(drawing.name).toBe("Pitch moda");
    // Presentazione alone never reads the post.
    const only = deps();
    await collectionNow(only);
    expect(only.getCollectionPost).not.toHaveBeenCalled();
  });

  it("lays the collection's summary edits over the post as the editor does: words, hidden pages, order; never all hidden", async () => {
    const part = `summary:${COLLECTION_ID}`;
    const theme1 = collectionPostDoc().formats.carosello_1_1.pages.find((p) => p.pageKey === "theme-1")!;
    const headId = textElementId(theme1, "Titolo 1");
    expect(freeTextIn(theme1, headId)).toBe("Titolo 1");
    const edits: CollectionEditSet = {
      texts: [{ partKey: part, formatId: "carosello_1_1", pageKey: "theme-1", elementId: headId, text: "Il nostro branding" }],
      hidden: [{ partKey: part, formatId: "carosello_1_1", pageKey: "theme-2" }],
      orders: [],
    };
    const base = await collectionNow(deps(), ["carosello_1_1"]);
    const d = deps({}, { getCollectionEdits: vi.fn(async () => ok(edits)) });
    const file = await collectionNow(d, ["carosello_1_1"]);
    const [drawing] = file.drawings;
    expect(drawing.summary?.pages.map((p) => p.pageKey)).toEqual(["intro", "theme-1", "theme-3", "closing"]);
    expect(freeTextIn(drawing.summary!.pages[1], headId)).toBe("Il nostro branding");
    expect(drawing.pageCount).toBe(4);
    expect(drawing.contentHash).not.toBe(base.drawings[0].contentHash);
    // The same words as the original take no effect: the same file.
    const same = deps({}, { getCollectionEdits: vi.fn(async () => ok({ ...edits, texts: [{ ...edits.texts[0], text: "Titolo 1" }], hidden: [] })) });
    expect((await collectionNow(same, ["carosello_1_1"])).drawings[0].contentHash).toBe(base.drawings[0].contentHash);
    // Every page hidden: none is.
    const keys = ["intro", "theme-1", "theme-2", "theme-3", "closing"];
    const all = deps({}, {
      getCollectionEdits: vi.fn(async () => ok({ texts: [], orders: [], hidden: keys.map((pageKey) => ({ partKey: part, formatId: "carosello_1_1", pageKey })) })),
    });
    const whole = (await collectionNow(all, ["carosello_1_1"])).drawings[0];
    expect(whole.pageCount).toBe(5);
    expect(whole.contentHash).toBe(base.drawings[0].contentHash);
    // A saved order is followed.
    const ordered = deps({}, {
      getCollectionEdits: vi.fn(async () => ok({ texts: [], hidden: [], orders: [{ partKey: part, formatId: "carosello_1_1", pageKeys: ["intro", "theme-3", "theme-1"] }] })),
    });
    const reordered = (await collectionNow(ordered, ["carosello_1_1"])).drawings[0];
    expect(reordered.summary?.pages.map((p) => p.pageKey)).toEqual(["intro", "theme-3", "theme-1", "theme-2", "closing"]);
    expect(reordered.contentHash).not.toBe(base.drawings[0].contentHash);
  });

  it("gives Carosello a new hash for a regenerated post (written again, another document, other cases)", async () => {
    const base = (await collectionNow(deps(), ["carosello_1_1"])).drawings[0].contentHash;
    expect((await collectionNow(deps(), ["carosello_1_1"])).drawings[0].contentHash).toBe(base);
    const postOf = (over: Parameters<typeof collectionPost>[0]) => deps({}, { getCollectionPost: vi.fn(async () => ok(collectionPost(over))) });
    expect((await collectionNow(postOf({ writtenAt: "2026-12-02T09:00:00Z" }), ["carosello_1_1"])).drawings[0].contentHash).not.toBe(base);
    expect((await collectionNow(postOf({ doc: collectionPostDoc([CLIENT_IMAGE]) }), ["carosello_1_1"])).drawings[0].contentHash).not.toBe(base);
    expect((await collectionNow(postOf({ caseIds: [CASE_ID, collectionCaseId("X")] }), ["carosello_1_1"])).drawings[0].contentHash).not.toBe(base);
    expect((await collectionNow(deps({ name: "Pitch lusso" }), ["carosello_1_1"])).drawings[0].contentHash).not.toBe(base);
  });

  it.each([
    ["generating", collectionPost({ status: "generating", doc: null, writtenAt: null })],
    ["failed", collectionPost({ status: "failed" })],
    ["missing", null],
  ] as const)("refuses Carosello while the post is %s (POST_NOT_READY); Presentazione is the same file", async (_, post) => {
    const d = deps({}, { getCollectionPost: vi.fn(async () => ok(post)) });
    const read = await readCollectionSources(d, COLLECTION_ID, ["carosello_1_1"]);
    expect(read).toMatchObject({ ok: false, error: { code: "POST_NOT_READY" } });
    expect((await collectionNow(d)).drawings[0].contentHash).toBe((await collectionNow(deps())).drawings[0].contentHash);
    const skipped = await readCollectionSources(d, COLLECTION_ID, ["presentazione_16_9", "carosello_1_1"], { skipMissingFormats: true });
    expect(skipped.ok && skipped.value.drawings.map((dr) => dr.format)).toEqual(["presentazione_16_9"]);
    expect(skipped.ok && skipped.value.leftOut).toEqual(["carosello_1_1"]);
  });

  it("keeps the Presentazione hash of before the summary post (export.collection.v2, same inputs)", async () => {
    expect((await collectionNow(deps())).drawings[0].contentHash).toBe(PRESENTAZIONE_HASH);
  });

  it("hashes apart from a case's own export and a client pack, and anew after a reorder, a rename or a newer approved version", async () => {
    const base = (await collectionNow(deps())).drawings[0].contentHash;
    expect((await collectionNow(deps())).drawings[0].contentHash).toBe(base);
    const solo = deps({ items: ["X"] });
    const single = await readExportSource(solo, collectionCaseId("X"), "presentazione_16_9");
    expect(single.ok && single.value.contentHash).not.toBe((await collectionNow(solo)).drawings[0].contentHash);
    const pair = deps({ items: ["A", "B"] });
    const pack = await readPackSources(pair, CLIENT_ID, ["presentazione_16_9"]);
    expect(pack.ok && pack.value.drawings[0].contentHash).not.toBe((await collectionNow(pair)).drawings[0].contentHash);
    expect((await collectionNow(deps({ items: ["X", "A", "B"] }))).drawings[0].contentHash).not.toBe(base);
    expect((await collectionNow(deps({ items: ["B", "A", "X"] }))).drawings[0].contentHash).not.toBe(base);
    expect((await collectionNow(deps({ name: "Pitch lusso" }))).drawings[0].contentHash).not.toBe(base);
    const updated = deps();
    const live = vi.mocked(updated.getLiveRevision).getMockImplementation()!;
    vi.mocked(updated.getLiveRevision).mockImplementation(async (subject) =>
      subject.kind === "case" && subject.id === collectionCaseId("X")
        ? ok(revision({ id: "eeeeeeee-0000-4000-8000-0000000000ab", caseId: collectionCaseId("X") }))
        : live(subject),
    );
    expect((await collectionNow(updated)).drawings[0].contentHash).not.toBe(base);
  });

  it("refuses a collection with no available case (NOT_APPROVED), enqueueing nothing", async () => {
    const d = deps({ unavailable: ["A", "B", "X"] });
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9"] })).toMatchObject({
      ok: false,
      error: { code: "NOT_APPROVED" },
    });
    expect(d.enqueue).not.toHaveBeenCalled();
  });
});

describe("requestCollection (Story 5.10b)", () => {
  it("enqueues one export job for the collection with all its parts in order", async () => {
    const d = deps();
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9"] })).toEqual(
      ok({ status: "pending", jobId: JOB_ID }),
    );
    const file = await collectionNow(d);
    expect(d.enqueue).toHaveBeenCalledExactlyOnceWith({
      kind: "export",
      subjectId: COLLECTION_ID,
      inputHash: file.drawings[0].contentHash,
      payload: {
        subject: { kind: "collection", id: COLLECTION_ID },
        parts: [introPart, casePart("A"), casePart("B"), casePart("X")],
        format: "presentazione_16_9",
        requestedBy: ACTOR.id,
      },
    });
  });

  it("asks for two formats as one bundle job", async () => {
    const d = deps();
    await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9", "carosello_1_1"] });
    const file = await collectionNow(d, ["presentazione_16_9", "carosello_1_1"]);
    expect(d.enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        inputHash: bundleHashOfDrawings(file.drawings),
        payload: expect.objectContaining({ format: "bundle", formats: ["carosello_1_1", "presentazione_16_9"] }),
      }),
    );
  });

  it.each([
    ["generating", collectionPost({ status: "generating", doc: null, writtenAt: null })],
    ["failed", collectionPost({ status: "failed" })],
    ["missing", null],
  ] as const)("post %s: refuses Carosello alone (POST_NOT_READY); with Presentazione, its own file and Carosello left out", async (_, post) => {
    const d = deps({}, { getCollectionPost: vi.fn(async () => ok(post)) });
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["carosello_1_1"] })).toMatchObject({
      ok: false,
      error: { code: "POST_NOT_READY" },
    });
    expect(d.enqueue).not.toHaveBeenCalled();
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9", "carosello_1_1"] })).toEqual(
      ok({ status: "pending", jobId: JOB_ID, leftOut: ["carosello_1_1"] }),
    );
    const file = await collectionNow(d);
    expect(d.enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ inputHash: file.drawings[0].contentHash, payload: expect.objectContaining({ format: "presentazione_16_9" }) }),
    );
    // Stored already: handed out at once, still saying Carosello was left out.
    vi.mocked(d.exports.findByHash).mockResolvedValue(ok(record(file.drawings[0].contentHash, [...file.parts])));
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9", "carosello_1_1"] })).toMatchObject({
      ok: true,
      value: { status: "ready", fileName: "Presentazione – Pitch moda.pdf", leftOut: ["carosello_1_1"] },
    });
  });

  it("treats a failed post read as not ready when Carosello comes with Presentazione: its file, Carosello left out", async () => {
    const d = deps({}, { getCollectionPost: vi.fn(async () => err({ code: "COLLECTION_POST_READ_FAILED", message: "db" })) });
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9", "carosello_1_1"] })).toEqual(
      ok({ status: "pending", jobId: JOB_ID, leftOut: ["carosello_1_1"] }),
    );
    const file = await collectionNow(d);
    expect(d.enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ inputHash: file.drawings[0].contentHash, payload: expect.objectContaining({ format: "presentazione_16_9" }) }),
    );
    // Carosello alone: refused as not ready. A read that may not leave out (the job's) passes the error on.
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["carosello_1_1"] })).toMatchObject({
      ok: false,
      error: { code: "POST_NOT_READY" },
    });
    expect(await readCollectionSources(d, COLLECTION_ID, ["carosello_1_1"])).toMatchObject({ ok: false, error: { code: "COLLECTION_POST_READ_FAILED" } });
  });

  it("leaves out Carosello when the ready post has no Carosello pages, asked for with Presentazione; alone it is refused", async () => {
    const empty = collectionPostDoc();
    const doc = { ...empty, formats: { ...empty.formats, carosello_1_1: { pages: [] } } } as typeof empty;
    const d = deps({}, { getCollectionPost: vi.fn(async () => ok(collectionPost({ doc }))) });
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9", "carosello_1_1"] })).toEqual(
      ok({ status: "pending", jobId: JOB_ID, leftOut: ["carosello_1_1"] }),
    );
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["carosello_1_1"] })).toMatchObject({
      ok: false,
      error: { code: "POST_NOT_READY" },
    });
    expect(d.enqueue).toHaveBeenCalledOnce();
  });

  it("asks for Carosello alone from the ready post, with no leftOut", async () => {
    const d = deps();
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["carosello_1_1"] })).toEqual(ok({ status: "pending", jobId: JOB_ID }));
    const file = await collectionNow(d, ["carosello_1_1"]);
    expect(d.enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ inputHash: file.drawings[0].contentHash, payload: expect.objectContaining({ format: "carosello_1_1" }) }),
    );
  });

  it("reuses a stored file: no job, named after the collection, one collection_exported event", async () => {
    const d = deps();
    const file = await collectionNow(d);
    vi.mocked(d.exports.findByHash).mockResolvedValue(ok(record(file.drawings[0].contentHash, [...file.parts])));
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9"] })).toEqual(
      ok({ status: "ready", exportId: EXPORT_ID, url: "https://storage.test/signed", fileName: "Presentazione – Pitch moda.pdf" }),
    );
    expect(d.enqueue).not.toHaveBeenCalled();
    expect(d.recordCollectionEvent).toHaveBeenCalledExactlyOnceWith(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID, format: "presentazione_16_9" });
    expect(d.recordEvent).not.toHaveBeenCalled();
  });

  it("refuses bad input and Video before reading anything", async () => {
    const d = deps();
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: "x", formats: ["presentazione_16_9"] })).toMatchObject({
      ok: false,
      error: { code: "INVALID_INPUT", details: { fields: ["collectionId"] } },
    });
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["video_9_16"] })).toMatchObject({
      ok: false,
      error: { code: "FORMAT_NOT_EXPORTABLE" },
    });
    expect(d.getCollection).not.toHaveBeenCalled();
  });

  it("passes on an unknown collection (COLLECTION_NOT_FOUND)", async () => {
    const d = deps({}, { getCollection: vi.fn(async () => err({ code: "COLLECTION_NOT_FOUND", message: "No collection." })) });
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9"] })).toMatchObject({
      ok: false,
      error: { code: "COLLECTION_NOT_FOUND" },
    });
  });
});

describe("collectionStatus (Story 5.10b)", () => {
  it("is pending while the collection's job runs, and ready with the stored file once it succeeded", async () => {
    const d = deps();
    const file = await collectionNow(d);
    const hash = file.drawings[0].contentHash;
    vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status: "running", inputHash: hash }]));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toEqual(ok({ status: "pending", jobId: JOB_ID }));
    expect(d.getJobsFor).toHaveBeenCalledWith(COLLECTION_ID);
    vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status: "succeeded", inputHash: hash }]));
    vi.mocked(d.exports.findByHash).mockResolvedValue(ok(record(hash, [...file.parts])));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toMatchObject({ ok: true, value: { status: "ready" } });
    expect(d.recordCollectionEvent).toHaveBeenCalledOnce();
  });

  it("refuses the file of the collection as it was: reordered (EXPORT_STALE), renamed (EXPORT_STALE)", async () => {
    const d = deps();
    const file = await collectionNow(d);
    vi.mocked(d.exports.findById).mockResolvedValue(ok(record(file.drawings[0].contentHash, [...file.parts])));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({ ok: true });
    const reordered = deps({ items: ["X", "A", "B"] });
    vi.mocked(reordered.exports.findById).mockResolvedValue(ok(record(file.drawings[0].contentHash, [...file.parts])));
    expect(await makeCollectionStatus(reordered)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({
      ok: false,
      error: { code: "EXPORT_STALE" },
    });
    const renamed = deps({ name: "Pitch lusso" });
    vi.mocked(renamed.exports.findById).mockResolvedValue(ok(record(file.drawings[0].contentHash, [...file.parts])));
    expect(await makeCollectionStatus(renamed)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({
      ok: false,
      error: { code: "EXPORT_STALE" },
    });
    expect(renamed.recordCollectionEvent).not.toHaveBeenCalled();
  });

  it("never hands out a case's own export or a client pack as the collection, even with the same parts", async () => {
    const solo = deps({ items: ["X"] });
    const single = await readExportSource(solo, collectionCaseId("X"), "presentazione_16_9");
    if (!single.ok) throw new Error(single.error.code);
    vi.mocked(solo.exports.findById).mockResolvedValue(ok(record(single.value.contentHash, [casePart("X")])));
    expect(await makeCollectionStatus(solo)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({
      ok: false,
      error: { code: "EXPORT_STALE" },
    });
    const pair = deps({ items: ["A", "B"] });
    const pack = await readPackSources(pair, CLIENT_ID, ["presentazione_16_9"]);
    if (!pack.ok) throw new Error(pack.error.code);
    vi.mocked(pair.exports.findById).mockResolvedValue(ok(record(pack.value.drawings[0].contentHash, [...pack.value.parts])));
    expect(await makeCollectionStatus(pair)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({
      ok: false,
      error: { code: "EXPORT_STALE" },
    });
    expect(solo.recordCollectionEvent).not.toHaveBeenCalled();
    expect(pair.recordCollectionEvent).not.toHaveBeenCalled();
  });

  it("refuses a file of none of its cases (NOT_FOUND)", async () => {
    const d = deps({ items: ["A", "B"] });
    vi.mocked(d.exports.findById).mockResolvedValue(ok(record("a".repeat(64), [casePart("X")])));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });

  it("finds a stored bundle by its hash, named after the collection", async () => {
    const d = deps();
    const file = await collectionNow(d, ["presentazione_16_9", "carosello_1_1"]);
    vi.mocked(d.exports.findById).mockResolvedValue(ok(record(bundleHashOfDrawings(file.drawings), [...file.parts], { format: "bundle" })));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({
      ok: true,
      value: { fileName: "Pitch moda.zip" },
    });
  });

  it("refuses a collection with no available case before looking a file up (NOT_APPROVED)", async () => {
    const d = deps({ unavailable: ["A", "B", "X"] });
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, exportId: EXPORT_ID })).toMatchObject({ ok: false, error: { code: "NOT_APPROVED" } });
    vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status: "succeeded", inputHash: "a".repeat(64) }]));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toMatchObject({ ok: false, error: { code: "NOT_APPROVED" } });
    expect(d.exports.findById).not.toHaveBeenCalled();
    expect(d.exports.findByHash).not.toHaveBeenCalled();
  });

  it("answers a queued, running or failed job from its state alone, reading no collection", async () => {
    const d = deps();
    for (const status of ["queued", "running"] as const) {
      vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status, inputHash: "a".repeat(64) }]));
      expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toEqual(ok({ status: "pending", jobId: JOB_ID }));
    }
    vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status: "failed", inputHash: "a".repeat(64) }]));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toEqual(ok({ status: "failed" }));
    expect(d.getCollection).not.toHaveBeenCalled();
    expect(d.getLiveRevision).not.toHaveBeenCalled();
  });

  it("reads the collection once to hand out a ready bundle, even when a part lacks a format", async () => {
    const d = deps();
    const file = await collectionNow(d, ["presentazione_16_9", "carosello_1_1"]);
    const hash = bundleHashOfDrawings(file.drawings);
    vi.mocked(d.getCollection).mockClear();
    vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status: "succeeded", inputHash: hash }]));
    vi.mocked(d.exports.findByHash).mockResolvedValue(ok(record(hash, [...file.parts], { format: "bundle" })));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toMatchObject({ ok: true, value: { status: "ready", fileName: "Pitch moda.zip" } });
    expect(d.getCollection).toHaveBeenCalledOnce();

    // The post is being written again: the stored Presentazione is still handed out, the bundle is stale.
    vi.mocked(d.getCollectionPost).mockResolvedValue(ok(collectionPost({ status: "generating", doc: null, writtenAt: null })));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toMatchObject({ ok: false, error: { code: "EXPORT_STALE" } });
    const single = file.drawings.find((dr) => dr.format === "presentazione_16_9")!.contentHash;
    vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status: "succeeded", inputHash: single }]));
    vi.mocked(d.exports.findByHash).mockResolvedValue(ok(record(single, [...file.parts])));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toMatchObject({ ok: true, value: { status: "ready" } });
  });

  it("hands out a finished Presentazione file when the post can't be read", async () => {
    const d = deps({}, { getCollectionPost: vi.fn(async () => err({ code: "COLLECTION_POST_READ_FAILED", message: "db" })) });
    const hash = (await collectionNow(d)).drawings[0].contentHash;
    const file = await collectionNow(d);
    vi.mocked(d.getJobsFor).mockResolvedValue(ok([{ id: JOB_ID, kind: "export", status: "succeeded", inputHash: hash }]));
    vi.mocked(d.exports.findByHash).mockResolvedValue(ok(record(hash, [...file.parts])));
    expect(await makeCollectionStatus(d)(ACTOR, { collectionId: COLLECTION_ID, jobId: JOB_ID })).toMatchObject({ ok: true, value: { status: "ready" } });
    expect(d.getCollectionPost).toHaveBeenCalled();
  });

  it("names files Raccolta when nothing of the collection's name is safe", async () => {
    const d = deps({ name: "/:/" });
    const file = await collectionNow(d);
    vi.mocked(d.exports.findByHash).mockResolvedValue(ok(record(file.drawings[0].contentHash, [...file.parts])));
    expect(await makeRequestCollection(d)(ACTOR, { collectionId: COLLECTION_ID, formats: ["presentazione_16_9"] })).toMatchObject({
      ok: true,
      value: { fileName: "Presentazione – Raccolta.pdf" },
    });
  });

  it("names the wrong fields", async () => {
    expect(await makeCollectionStatus(deps())(ACTOR, { collectionId: "x" })).toMatchObject({
      ok: false,
      error: { code: "INVALID_INPUT", details: { fields: ["collectionId", "jobId"] } },
    });
  });
});
