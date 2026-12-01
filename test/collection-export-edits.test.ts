// Story 5.11b: a collection's export applies the collection's own edits (words of free texts,
// hidden pages, page orders, a client intro's hides) by the rules its page uses, and its content
// hash covers them: the same edits give the stored file, a changed edit makes a running job and
// the status check answer EXPORT_STALE.
import { describe, expect, it, vi } from "vitest";
import type { Job } from "@/modules/jobs";
import { storeZip, readStoredZip } from "@/modules/rendering/adapters/zip/store-zip";
import { makeExportHandler, type ExportHandlerDeps } from "@/modules/rendering/application/export-handler";
import { collectionSegments, EMPTY_VALUES, type CollectionGroup, type PartPages, type ViewEdits } from "@/app/(wizard)/collections/[collectionId]/_components/collection-file";
import type { CaseStudyDocument, DocumentElement, Page } from "@/modules/generation";
import { BRAND_INTRO_KEY, BRAND_OUTRO_KEY, BRAND_PART_KEY, BRAND_TITLE_ELEMENT_ID, composeParts } from "@/modules/rendering";
import { composePartOf, readCollectionSources } from "@/modules/rendering/application/export-source";
import {
  ACTOR,
  CLIENT_ID,
  COLLECTION_ID,
  collectionDeps,
  introDoc,
  OTHER_CASE_ID,
  OTHER_CLIENT_ID,
  OTHER_REVISION_ID,
  PACK_CASES,
  packCaseRevision,
  revision,
  collectionPostDoc,
} from "@/modules/rendering/application/export.fixtures";
import { makeCollectionStatus, makeRequestCollection } from "@/modules/rendering/application/request-export";
import { NO_COLLECTION_EDITS, type CollectionEditSet } from "@/modules/rendering/collection-edits";
import type { ExportRecord, NewExport } from "@/modules/rendering/domain/export";
import type { ExportBrowser } from "@/modules/rendering/ports/export-browser";
import { err, ok } from "@/shared/result";

const P = "presentazione_16_9" as const;
const C = "carosello_1_1" as const;
/** X's intro page's free title in the fixture document ("Il titolo del progetto…"). */
const TITLE = "eeeeeeee-0000-4000-8000-000000000003";

const sections = (html: string) => html.match(/<section class="mr-page[" ]/g)?.length ?? 0;
/** Each page's key, in the file's order. */
const pageKeys = (html: string) => [...html.matchAll(/<section class="mr-page[^"]*"[^>]*?data-page-key="([^"]+)"/g)].map((m) => m[1]);
const pageNumbers = (html: string) => [...html.matchAll(/data-page-number="(\d+)"/g)].map((m) => Number(m[1]));
const signal = () => new AbortController().signal;

/** MAC's title in this collection's words, and MAC's outro hidden. */
const BRAND_WORDS = { partKey: BRAND_PART_KEY, formatId: P, pageKey: BRAND_INTRO_KEY, elementId: BRAND_TITLE_ELEMENT_ID, text: "I nostri progetti" };
const BRAND_OUTRO_HIDDEN = { partKey: BRAND_PART_KEY, formatId: P, pageKey: BRAND_OUTRO_KEY };

/** The edits the matrix names, all at once. */
const EDITED: CollectionEditSet = {
  texts: [{ partKey: `case:${OTHER_CASE_ID}`, formatId: P, pageKey: "intro", elementId: TITLE, text: "Titolo della raccolta" }],
  hidden: [
    { partKey: `case:${PACK_CASES.A}`, formatId: P, pageKey: "contenuti-4" },
    { partKey: `client_intro:${CLIENT_ID}`, formatId: P, pageKey: "intro" },
  ],
  orders: [{ partKey: `case:${OTHER_CASE_ID}`, formatId: P, pageKeys: ["risultati", "contenuti-4", "intro"] }],
};

/** The collection A, B (client CLIENT_ID, wrapped by its intro), X (another client), with `edits`; a request, a status check and the handler on one export table. */
function rig(edits: CollectionEditSet = EDITED) {
  const seen: string[] = [];
  const browser = {
    pdf: vi.fn(async (html: string) => {
      seen.push(html);
      return new TextEncoder().encode(`%PDF-fake << /Type /Pages >> ${"<< /Type /Page >> ".repeat(sections(html))}`);
    }),
    pngs: vi.fn(async (html: string) => {
      seen.push(html);
      return Array.from({ length: sections(html) }, (_, i) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, i]));
    }),
  } satisfies ExportBrowser;
  const rows: ExportRecord[] = [];
  const files = new Map<string, Uint8Array>();
  const exports = {
    rows,
    findByHash: vi.fn(async (hash: string) => ok(rows.find((r) => r.contentHash === hash) ?? null)),
    findById: vi.fn(async (id: string) => ok(rows.find((r) => r.id === id) ?? null)),
    insert: vi.fn(async (r: NewExport) => {
      const record = { ...r, id: `88888888-0000-4000-8000-${String(rows.length + 1).padStart(12, "0")}`, createdAt: "2026-11-11T10:00:00Z" } as ExportRecord;
      rows.push(record);
      return ok(record);
    }),
  };
  const getCollectionEdits = vi.fn(async () => ok<CollectionEditSet>(edits));
  const all: ExportHandlerDeps = {
    ...collectionDeps({}, { getCollectionEdits }),
    exports,
    storage: {
      upload: vi.fn(async ({ contentHash, format }: { contentHash: string; format: string }, bytes: Uint8Array) => {
        const path = `exports/${contentHash}/${format}`;
        files.set(path, bytes);
        return ok({ path });
      }),
      read: vi.fn(async (path: string) => (files.has(path) ? ok(files.get(path)!) : err({ code: "STORAGE_FAILED", message: "Missing." }))),
    },
    listCaseMedia: vi.fn(async () => ok([])),
    listClientMedia: vi.fn(async () => ok([])),
    getRendition: vi.fn(async () => err({ code: "NOT_FOUND", message: "none" })),
    getClientRendition: vi.fn(async () => err({ code: "NOT_FOUND", message: "none" })),
    readClientLogo: vi.fn(async () => ok(null)),
    fetchBytes: vi.fn(async () => new Uint8Array()),
    rasteriseSvg: vi.fn(async () => ok(new Uint8Array())),
    fontCss: vi.fn(async () => ""),
    browser,
    zip: vi.fn(storeZip),
    unzip: vi.fn(readStoredZip),
  };
  const jobs: Job[] = [];
  const requestDeps = {
    ...all,
    exports,
    storage: { presignDownload: vi.fn(async (path: string) => ok(`https://storage.test/signed/${path}`)) },
    enqueue: vi.fn(async (input: { subjectId: string; inputHash: string; payload: unknown }) => {
      const job = {
        id: `99999999-0000-4000-8000-00000000000${jobs.length + 1}`,
        kind: "export",
        subjectId: input.subjectId,
        inputHash: input.inputHash,
        payload: input.payload,
        status: "running",
        attempts: 1,
        maxAttempts: 3,
        lockedUntil: null,
        error: null,
        createdAt: "2026-11-11T10:00:00Z",
        updatedAt: "2026-11-11T10:00:00Z",
        finishedAt: null,
      } as Job;
      jobs.push(job);
      return ok({ id: job.id });
    }),
    getJobsFor: vi.fn(async () => ok(jobs)),
    recordEvent: vi.fn(async () => ok(null)),
    recordCollectionEvent: vi.fn(async () => ok(undefined)),
  };
  return {
    all,
    seen,
    rows,
    jobs,
    getCollectionEdits,
    request: makeRequestCollection(requestDeps),
    status: makeCollectionStatus(requestDeps),
    handler: makeExportHandler(all),
  };
}

describe("collection export with the collection's edits (Story 5.11b)", () => {
  it("draws the edited text, leaves out the hidden pages (the client intro's too), follows the saved order, numbered on", async () => {
    const r = rig();
    expect(await r.request(ACTOR, { collectionId: COLLECTION_ID, formats: [P] })).toMatchObject({ ok: true, value: { status: "pending" } });
    expect(await r.handler.run(r.jobs[0]!, signal())).toEqual(ok(undefined));
    const html = r.seen[0]!;
    // Unedited: MAC's intro, intro (client), A contenuti-4, A risultati, B contenuti-4, B risultati, closing, X intro, X contenuti-4, X risultati, MAC's outro.
    expect(pageKeys(html)).toEqual([BRAND_INTRO_KEY, "risultati", "contenuti-4", "risultati", "closing", "risultati", "contenuti-4", "intro", BRAND_OUTRO_KEY]);
    expect(pageNumbers(html)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(html).toContain("Titolo della raccolta");
    // Only X's title changed: A's and B's own intro pages aren't drawn (wrapped), so the original shows nowhere.
    expect(html).not.toContain("Il titolo del progetto");
    // The edits read the collection only (the originals are never written: the export has no writer for them).
    expect(r.getCollectionEdits).toHaveBeenCalledWith(COLLECTION_ID);
  });

  it("draws MAC's title in the collection's words and leaves its hidden outro out, in this collection's file only", async () => {
    const r = rig({ ...EDITED, texts: [...EDITED.texts, BRAND_WORDS], hidden: [...EDITED.hidden, BRAND_OUTRO_HIDDEN] });
    await r.request(ACTOR, { collectionId: COLLECTION_ID, formats: [P] });
    expect(await r.handler.run(r.jobs[0]!, signal())).toEqual(ok(undefined));
    const html = r.seen[0]!;
    expect(pageKeys(html)).toEqual([BRAND_INTRO_KEY, "risultati", "contenuti-4", "risultati", "closing", "risultati", "contenuti-4", "intro"]);
    expect(html).toContain("I nostri progetti");
    expect(html).not.toContain(">Our projects<");
    // Another hash than the same collection without MAC's edits: a new file.
    const plain = await readCollectionSources(rig().all, COLLECTION_ID, [P]);
    if (!plain.ok) throw new Error(plain.error.code);
    expect(r.jobs[0]!.inputHash).not.toBe(plain.value.drawings[0]!.contentHash);
    expect(plain.value.drawings[0]!.pageCount).toBe(9);
  });

  it("applies the edits in their own format only: Carosello (the summary post) unchanged", async () => {
    const r = rig();
    const read = await readCollectionSources(r.all, COLLECTION_ID, [C]);
    if (!read.ok) throw new Error(read.error.code);
    const [drawing] = read.value.drawings;
    const plain = await readCollectionSources({ ...r.all, getCollectionEdits: async () => ok(NO_COLLECTION_EDITS) }, COLLECTION_ID, [C]);
    if (!plain.ok) throw new Error(plain.error.code);
    expect(drawing!.pageCount).toBe(plain.value.drawings[0]!.pageCount);
    expect(drawing!.contentHash).toBe(plain.value.drawings[0]!.contentHash);
  });

  it("exports a part whose every shown page is hidden as if none were hidden", async () => {
    const everyX: CollectionEditSet = {
      ...NO_COLLECTION_EDITS,
      hidden: ["intro", "contenuti-4", "risultati"].map((pageKey) => ({ partKey: `case:${OTHER_CASE_ID}`, formatId: P, pageKey })),
    };
    const read = await readCollectionSources(rig(everyX).all, COLLECTION_ID, [P]);
    const plain = await readCollectionSources(rig(NO_COLLECTION_EDITS).all, COLLECTION_ID, [P]);
    if (!read.ok || !plain.ok) throw new Error("read");
    expect(read.value.drawings[0]!.pageCount).toBe(plain.value.drawings[0]!.pageCount);
    // Nothing takes effect: the same file as with no edits.
    expect(read.value.drawings[0]!.contentHash).toBe(plain.value.drawings[0]!.contentHash);
  });

  it("hands out the stored file for the same edits, and a new one after an edit (the old one stale)", async () => {
    const r = rig();
    await r.request(ACTOR, { collectionId: COLLECTION_ID, formats: [P] });
    await r.handler.run(r.jobs[0]!, signal());
    const [row] = r.rows;
    // Again, no edit change: the stored file, no new job.
    expect(await r.request(ACTOR, { collectionId: COLLECTION_ID, formats: [P] })).toMatchObject({ ok: true, value: { status: "ready", exportId: row!.id } });
    expect(r.jobs).toHaveLength(1);
    expect(await r.status(ACTOR, { collectionId: COLLECTION_ID, exportId: row!.id })).toMatchObject({ ok: true, value: { status: "ready" } });

    // An edit saved after the export: the old file is stale, a request makes a new one.
    r.getCollectionEdits.mockResolvedValue(ok({ ...EDITED, texts: [{ ...EDITED.texts[0]!, text: "Un altro titolo" }] }));
    expect(await r.status(ACTOR, { collectionId: COLLECTION_ID, exportId: row!.id })).toMatchObject({ ok: false, error: { code: "EXPORT_STALE" } });
    expect(await r.request(ACTOR, { collectionId: COLLECTION_ID, formats: [P] })).toMatchObject({ ok: true, value: { status: "pending" } });
    expect(r.jobs).toHaveLength(2);
    expect(r.jobs[1]!.inputHash).not.toBe(r.jobs[0]!.inputHash);
  });

  it("refuses a running job with EXPORT_STALE when an edit is saved meanwhile", async () => {
    for (const changed of [
      { ...EDITED, hidden: EDITED.hidden.slice(1) },
      { ...EDITED, orders: [] },
      { ...EDITED, texts: [] },
    ]) {
      const r = rig();
      await r.request(ACTOR, { collectionId: COLLECTION_ID, formats: [P, C] });
      r.getCollectionEdits.mockResolvedValue(ok(changed));
      expect(await r.handler.run(r.jobs[0]!, signal())).toMatchObject({ ok: false, error: { code: "EXPORT_STALE", retryable: false } });
      expect(r.rows).toEqual([]);
    }
  });

  it("fails the read when the edits can't be read", async () => {
    const r = rig();
    r.getCollectionEdits.mockResolvedValue(err({ code: "COLLECTION_NOT_FOUND", message: "gone" }) as never);
    expect(await r.request(ACTOR, { collectionId: COLLECTION_ID, formats: [P] })).toMatchObject({ ok: false, error: { code: "COLLECTION_NOT_FOUND" } });
    expect(r.jobs).toEqual([]);
  });
});

describe("the collection page and its export show the same pages (Story 5.11b)", () => {
  /** EDITED in both formats, and MAC's title changed and its outro hidden. */
  const BOTH: CollectionEditSet = {
    texts: [P, C].flatMap((formatId) => [...EDITED.texts, BRAND_WORDS].map((t) => ({ ...t, formatId }))),
    hidden: [P, C].flatMap((formatId) => [...EDITED.hidden, BRAND_OUTRO_HIDDEN].map((h) => ({ ...h, formatId }))),
    orders: [P, C].flatMap((formatId) => EDITED.orders.map((o) => ({ ...o, formatId }))),
  };
  const view: ViewEdits = { ...BOTH, texts: BOTH.texts.map((t) => ({ ...t, originalChanged: false })) };

  const partPages = (doc: CaseStudyDocument): PartPages => ({
    template: doc.template,
    formats: Object.fromEntries(Object.entries(doc.formats).map(([id, entry]) => [id, (entry as { pages: Page[] }).pages])) as unknown as PartPages["formats"],
    values: EMPTY_VALUES,
  });
  /** The same collection as `collectionDeps()`: A, B of CLIENT_ID wrapped by its approved intro, then X of another client. */
  const groups: CollectionGroup[] = [
    {
      clientId: CLIENT_ID,
      clientName: "Lumen Srl",
      intro: partPages(introDoc()),
      cases: (["A", "B"] as const).map((key) => ({ caseId: PACK_CASES[key], name: `Caso ${key}`, code: key, part: partPages(packCaseRevision(key).doc) })),
    },
    {
      clientId: OTHER_CLIENT_ID,
      clientName: "Oro Spa",
      intro: null,
      cases: [{ caseId: OTHER_CASE_ID, name: "Caso X", code: "X", part: partPages(revision({ id: OTHER_REVISION_ID, caseId: OTHER_CASE_ID }).doc) }],
    },
  ];

  /** A page as compared: its key and every free text's words. */
  const shape = (page: Page) => {
    const words: string[] = [];
    const walk = (elements: readonly DocumentElement[]) => {
      for (const el of elements) {
        if (el.type === "text" && el.text !== undefined && el.binding === undefined && el.bindings === undefined) words.push(`${el.elementId}=${el.text}`);
        if (el.type === "text_group" || el.type === "row") walk(el.items);
      }
    };
    for (const block of page.blocks) walk(block.elements);
    return [page.pageKey.slice(page.pageKey.indexOf("|") + 1), words];
  };

  /** The summary post as the page reads it, and its edits in Carosello: theme-1's head in the collection's words, theme-2 hidden, theme-3 first. */
  const postDoc = collectionPostDoc();
  const SUMMARY = `summary:${COLLECTION_ID}`;
  const headId = (() => {
    const theme1 = postDoc.formats[C].pages.find((p) => p.pageKey === "theme-1")!;
    const walk = (elements: readonly DocumentElement[]): string | undefined => {
      for (const el of elements) {
        if (el.type === "text" && el.text === "Titolo 1") return el.elementId;
        if (el.type === "text_group" || el.type === "row") {
          const found = walk(el.items);
          if (found !== undefined) return found;
        }
      }
      return undefined;
    };
    return walk(theme1.blocks.flatMap((b) => b.elements))!;
  })();
  const POST_EDITS: CollectionEditSet = {
    texts: [...BOTH.texts, { partKey: SUMMARY, formatId: C, pageKey: "theme-1", elementId: headId, text: "Il nostro branding" }],
    hidden: [...BOTH.hidden, { partKey: SUMMARY, formatId: C, pageKey: "theme-2" }],
    orders: [...BOTH.orders, { partKey: SUMMARY, formatId: C, pageKeys: ["theme-3"] }],
  };
  const postView: ViewEdits = { ...POST_EDITS, texts: POST_EDITS.texts.map((t) => ({ ...t, originalChanged: false })) };

  it("in carosello_1_1: the summary post's pages, in the same order, with the same words (owner, 2026-12-01)", async () => {
    const onPage = collectionSegments(groups, C, postView, { partKey: SUMMARY, part: partPages(postDoc) }).flatMap((s) => s.pages.map(shape));

    const read = await readCollectionSources(rig(POST_EDITS).all, COLLECTION_ID, [C]);
    if (!read.ok) throw new Error(read.error.code);
    const [drawing] = read.value.drawings;
    const inFile = drawing!.summary!.pages.map(shape);

    expect(inFile).toEqual(onPage);
    expect(drawing!.pageCount).toBe(onPage.length);
    expect(inFile.map(([key]) => key)).toEqual(["theme-3", "intro", "theme-1", "closing"]);
    expect(JSON.stringify(inFile)).toContain("Il nostro branding");
  });

  it.each([P])("in %s: the same pages, in the same order, with the same words", async (format) => {
    const onPage = collectionSegments(groups, format, view).flatMap((s) => s.pages.map(shape));

    const read = await readCollectionSources(rig(BOTH).all, COLLECTION_ID, [format]);
    if (!read.ok) throw new Error(read.error.code);
    const [drawing] = read.value.drawings;
    const file = composeParts(
      drawing!.parts.map((part) => composePartOf(part)),
      format,
      drawing!.brand === undefined ? {} : { brand: drawing!.brand },
    );
    const inFile = file.segments.flatMap((s) => s.pages.map(shape));

    expect(inFile).toEqual(onPage);
    expect(drawing!.pageCount).toBe(onPage.length);
    // The edits took effect: the text, the order, the hidden pages (the client intro's too).
    expect(JSON.stringify(inFile)).toContain("Titolo della raccolta");
    // MAC's pages open and close Presentazione; MAC's outro hidden, only its intro.
    const own = inFile.filter(([key]) => !String(key).startsWith("mac-brand-"));
    expect(own.at(-1)![0]).toBe("intro");
    expect(own[0]![0]).not.toBe("intro");
    expect(inFile.length - own.length).toBe(1);
    expect(inFile[0]).toEqual([BRAND_INTRO_KEY, [`${BRAND_TITLE_ELEMENT_ID}=I nostri progetti`]]);
  });
});
