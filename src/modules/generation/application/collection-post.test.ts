import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import {
  buildCollectionPostDocument,
  chooseCollectionPostImages,
  collectionPostTestTexts,
  type CollectionPostSource,
} from "@/modules/generation/application/collection-post-draft";
import { collectionPostRequest, makeCollectionPostTextSource } from "@/modules/generation/application/collection-post-text-source";
import { collectionPostGenerateJob, makeGenerateHandler, type CollectionPostGenerateDeps, type GenerateDeps } from "@/modules/generation/application/generate-case";
import { TEST_DRAFT_MARKER } from "@/modules/generation/application/test-draft";
import { collectionPostTestTextSource, type CollectionPostTextSource } from "@/modules/generation/application/text-source";
import { COLLECTION_POST_LIMITS, type CollectionPostTexts, type CollectionPostWriter } from "@/modules/generation/ports/collection-post-writer";
import { caseStudyDocumentSchema, validateNewDocument, type Page } from "@/modules/generation";
import { err, ok } from "@/shared/result";

const COLLECTION = "c0000000-0000-4000-8000-000000000001";
const REQUEST = "f0000000-0000-4000-8000-000000000001";
const A1 = "0000000a-0000-4000-8000-000000000001";
const B1 = "0000000a-0000-4000-8000-000000000003";
const IMG = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const SYSTEM = { id: "00000000-0000-4000-8000-0000000000aa", role: "system" } as unknown as Actor;
const SECRET = "Testo riservato del caso";
const live = new AbortController().signal;

const source: CollectionPostSource = {
  collectionId: COLLECTION,
  name: "Pitch moda",
  tags: { businessLines: ["branding"], industries: ["moda"] },
  tagLabels: { businessLines: ["Branding"], industries: ["Moda"] },
  caseIds: [A1, B1],
  cases: [
    { caseId: A1, clientName: "Alfa", clientSector: "Moda", businessLines: ["Branding"], texts: [{ label: "Progetto · Titolo", text: SECRET }] },
    { caseId: B1, clientName: "Beta", clientSector: null, businessLines: ["Video"], texts: [] },
  ],
};

const aiTexts: CollectionPostTexts = {
  title: "Moda e marchi",
  subtitle: "Come MAC dà forma ai marchi della moda.",
  themes: [
    { label: "Branding", head: "Marchi che si riconoscono", body: "Per Alfa abbiamo ridisegnato l'identità." },
    { label: "Moda", head: "Il racconto della moda", body: "Con Alfa e Beta abbiamo raccontato le collezioni." },
  ],
};

const job = { id: "dddddddd-0000-4000-8000-000000000001", subjectId: COLLECTION, payload: { subject: "collection_post", requestId: REQUEST } as Record<string, unknown> };

function make(post: Partial<CollectionPostGenerateDeps> = {}) {
  const postDeps = {
    getSource: vi.fn(async () => ok(source)),
    listCaseAssets: vi.fn(async (caseId: string) =>
      ok(
        caseId === A1
          ? [
              { id: IMG(1), kind: "image", isFavourite: false },
              { id: IMG(2), kind: "image", isFavourite: true },
            ]
          : [
              { id: IMG(3), kind: "document", isFavourite: true },
              { id: IMG(4), kind: "image", isFavourite: false },
            ],
      ),
    ),
    savePost: vi.fn(async () => ok(undefined)),
    failPost: vi.fn(async () => ok(undefined)),
    ...post,
  } satisfies CollectionPostGenerateDeps;
  const deps = {
    getSystemActor: vi.fn(async () => ok(SYSTEM)),
    getCase: vi.fn(),
    hasMaterial: vi.fn(),
    listGenerationAssets: vi.fn(),
    getDetailsForm: vi.fn(),
    transition: vi.fn(),
    createWorkingRevision: vi.fn(),
    recordEvent: vi.fn(),
    newId: randomUUID,
    post: postDeps,
  } satisfies GenerateDeps;
  return { deps, post: postDeps, handler: makeGenerateHandler(deps) };
}

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
});

describe("collectionPostGenerateJob", () => {
  it("is a generate job on the collection, one per request", () => {
    const one = collectionPostGenerateJob(COLLECTION.toUpperCase(), REQUEST);
    expect(one).toMatchObject({ kind: "generate", subjectId: COLLECTION, payload: { subject: "collection_post", requestId: REQUEST } });
    expect(one.inputHash).toBe(collectionPostGenerateJob(COLLECTION, REQUEST).inputHash);
    expect(one.inputHash).not.toBe(collectionPostGenerateJob(COLLECTION, randomUUID()).inputHash);
  });
});

describe("the post's document (mac-collection@1)", () => {
  const doc = buildCollectionPostDocument({ texts: aiTexts, images: [IMG(1), IMG(2)], newId: randomUUID });
  const words = (pages: readonly Page[]) => JSON.stringify(pages);

  it("is a valid collection_post document in every format, with no Presentazione page", () => {
    expect(validateNewDocument(doc).ok).toBe(true);
    expect(caseStudyDocumentSchema.parse(doc).kind).toBe("collection_post");
    expect(doc.formats.presentazione_16_9!.pages).toEqual([]);
  });

  it("Carosello: cover (title, subtitle, first image), one slide per theme, the usual Chiusura; free texts only", () => {
    const pages = doc.formats.carosello_1_1!.pages;
    expect(pages.map((p) => p.pageKey)).toEqual(["intro", "theme-1", "theme-2", "closing"]);
    expect(pages[0]!.blocks[0]!.background).toEqual({ kind: "image", assetId: IMG(1) });
    expect(words([pages[0]!])).toContain(aiTexts.title);
    expect(words([pages[1]!])).toContain(aiTexts.themes[0]!.body);
    expect(words(pages)).not.toMatch(/"binding|"logos"|"services"/);
  });

  it("Video: one Intro page with the animation of the images; with none, the info alone", () => {
    const pages = doc.formats.video_9_16!.pages;
    expect(pages).toHaveLength(1);
    expect(words(pages)).toContain(`"assetIds":["${IMG(1)}","${IMG(2)}"]`);
    const bare = buildCollectionPostDocument({ texts: aiTexts, images: [], newId: randomUUID }).formats.video_9_16!.pages;
    expect(bare).toHaveLength(1);
    expect(words(bare)).not.toContain("animation");
    expect(validateNewDocument(buildCollectionPostDocument({ texts: aiTexts, images: [], newId: randomUUID })).ok).toBe(true);
  });

  it("a third theme gets its own slide", () => {
    const three = buildCollectionPostDocument({ texts: { ...aiTexts, themes: [...aiTexts.themes, { label: "Video", head: "H", body: "B" }] }, images: [], newId: randomUUID });
    expect(three.formats.carosello_1_1!.pages.map((p) => p.pageKey)).toEqual(["intro", "theme-1", "theme-2", "theme-3", "closing"]);
  });
});

describe("chooseCollectionPostImages", () => {
  it("takes each case's first favourite image, else its first, in order, at most five, each once", () => {
    const img = (id: string, isFavourite = false) => ({ id, isFavourite });
    expect(chooseCollectionPostImages([{ caseId: A1, images: [img("a"), img("b", true)] }, { caseId: B1, images: [img("c")] }, { caseId: "x", images: [] }])).toEqual(["b", "c"]);
    const many = Array.from({ length: 7 }, (_, i) => ({ caseId: String(i), images: [img(`i${i}`)] }));
    expect(chooseCollectionPostImages(many)).toHaveLength(5);
  });
});

describe("the post's test text (no ANTHROPIC_API_KEY)", () => {
  it("is marked, fits the limits and has 2–3 themes from the tags", async () => {
    const texts = collectionPostTestTexts(source);
    expect(texts.title).toContain(TEST_DRAFT_MARKER);
    expect(texts.themes.map((t) => t.label)).toEqual(["Branding", "Moda"]);
    for (const t of texts.themes) {
      expect(Array.from(t.head).length).toBeLessThanOrEqual(COLLECTION_POST_LIMITS.themeHead);
      expect(Array.from(t.body).length).toBeLessThanOrEqual(COLLECTION_POST_LIMITS.themeBody);
    }
    expect(Array.from(texts.title).length).toBeLessThanOrEqual(COLLECTION_POST_LIMITS.title);
    expect(await collectionPostTestTextSource.texts(source)).toMatchObject({ ok: true, value: { meta: { model: null, promptVersion: null } } });
  });
});

describe("the AI text source", () => {
  const writer = (result: Awaited<ReturnType<CollectionPostWriter["write"]>>) => ({ write: vi.fn(async () => result) });
  const answer = (texts: CollectionPostTexts) => ok({ texts, model: "claude-opus-5-5", fellBack: false, promptVersion: "collection-post@1" });

  it("sends the name, tag labels and each case's client, sector, services and texts; no image or file", async () => {
    const w = writer(answer(aiTexts));
    expect(await makeCollectionPostTextSource({ writer: w }).texts(source)).toMatchObject({
      ok: true,
      value: { texts: aiTexts, meta: { model: "claude-opus-5-5", promptVersion: "collection-post@1" } },
    });
    expect(w.write).toHaveBeenCalledWith(collectionPostRequest(source));
    const request = collectionPostRequest(source);
    expect(request.collection).toEqual({ name: "Pitch moda", businessLines: ["Branding"], industries: ["Moda"] });
    expect(request.cases[0]).toEqual({ clientName: "Alfa", clientSector: "Moda", businessLines: ["Branding"], texts: [{ label: "Progetto · Titolo", text: SECRET }] });
    expect(JSON.stringify(request)).not.toContain(IMG(1));
  });

  it("refuses too few or too many themes, an empty or too long text (retryable)", async () => {
    const bad = [
      { ...aiTexts, themes: aiTexts.themes.slice(0, 1) },
      { ...aiTexts, themes: [...aiTexts.themes, ...aiTexts.themes] },
      { ...aiTexts, title: " " },
      { ...aiTexts, subtitle: "x".repeat(COLLECTION_POST_LIMITS.subtitle + 1) },
    ];
    for (const texts of bad) {
      expect(await makeCollectionPostTextSource({ writer: writer(answer(texts)) }).texts(source)).toMatchObject({ ok: false, error: { code: "LLM_OUTPUT_INVALID", retryable: true } });
    }
  });

  it("keeps the writer's code; a refusal is final; no available case fails for good without a call", async () => {
    expect(await makeCollectionPostTextSource({ writer: writer(err({ code: "LLM_REFUSAL", message: "x" })) }).texts(source)).toMatchObject({ ok: false, error: { code: "LLM_REFUSAL", retryable: false } });
    expect(await makeCollectionPostTextSource({ writer: writer(err({ code: "LLM_UNAVAILABLE", message: "x" })) }).texts(source)).toMatchObject({ ok: false, error: { code: "LLM_UNAVAILABLE", retryable: true } });
    const w = writer(answer(aiTexts));
    expect(await makeCollectionPostTextSource({ writer: w }).texts({ ...source, cases: [] })).toMatchObject({ ok: false, error: { code: "NO_AVAILABLE_CASE", retryable: false } });
    expect(w.write).not.toHaveBeenCalled();
  });
});

describe("generate handler: a collection's summary post", () => {
  it("writes the post from the collection now, with images chosen in code and the test text by default", async () => {
    const { post, handler } = make();
    expect(await handler.run(job, live)).toEqual(ok(undefined));
    expect(post.savePost).toHaveBeenCalledTimes(1);
    const [actor, input] = vi.mocked(post.savePost).mock.calls[0]!;
    expect(actor).toBe(SYSTEM);
    expect(input).toMatchObject({ collectionId: COLLECTION, requestId: REQUEST, caseIds: [A1, B1], tags: source.tags, model: null, promptVersion: null });
    expect(validateNewDocument(input.doc).ok).toBe(true);
    const doc = JSON.stringify(input.doc);
    expect(doc).toContain(TEST_DRAFT_MARKER);
    // A1's favourite, then B1's first image (its document is no image).
    expect(doc).toContain(`"assetIds":["${IMG(2)}","${IMG(4)}"]`);
  });

  it("uses the AI's texts and records the model and prompt version", async () => {
    const textSource: CollectionPostTextSource = { texts: vi.fn(async () => ok({ texts: aiTexts, meta: { model: "m", fellBack: false, promptVersion: "collection-post@1" } })) };
    const { post, handler } = make({ textSource });
    await handler.run(job, live);
    expect(textSource.texts).toHaveBeenCalledWith(source);
    expect(vi.mocked(post.savePost).mock.calls[0]![1]).toMatchObject({ model: "m", promptVersion: "collection-post@1" });
    expect(JSON.stringify(vi.mocked(post.savePost).mock.calls[0]![1].doc)).toContain(aiTexts.title);
  });

  it("ends quietly when a newer request took its place (STALE_POST)", async () => {
    const { handler } = make({ savePost: vi.fn(async () => err({ code: "STALE_POST", message: "x" })) });
    expect(await handler.run(job, live)).toEqual(ok(undefined));
  });

  it("fails for good for a collection gone, retries a failed read or write, and keeps a text source's failure", async () => {
    expect(await make({ getSource: vi.fn(async () => err({ code: "COLLECTION_NOT_FOUND", message: "x" })) }).handler.run(job, live)).toMatchObject({ ok: false, error: { code: "COLLECTION_NOT_FOUND", retryable: false } });
    expect(await make({ getSource: vi.fn(async () => err({ code: "CASE_STUDY_LOOKUP_FAILED", message: "x" })) }).handler.run(job, live)).toMatchObject({ ok: false, error: { retryable: true } });
    expect(await make({ savePost: vi.fn(async () => err({ code: "COLLECTION_WRITE_FAILED", message: "x" })) }).handler.run(job, live)).toMatchObject({ ok: false, error: { code: "POST_WRITE_FAILED", retryable: true } });
    const textSource: CollectionPostTextSource = { texts: async () => err({ code: "LLM_REFUSAL", message: "x", retryable: false }) };
    expect(await make({ textSource }).handler.run(job, live)).toMatchObject({ ok: false, error: { code: "LLM_REFUSAL", retryable: false } });
  });

  it("makes no AI call for an aborted job, and a case whose files can't be read lends no image", async () => {
    const textSource: CollectionPostTextSource = { texts: vi.fn(async () => ok({ texts: aiTexts, meta: { model: "m", fellBack: false, promptVersion: "p" } })) };
    const aborted = new AbortController();
    aborted.abort();
    expect(await make({ textSource }).handler.run(job, aborted.signal)).toMatchObject({ ok: false, error: { code: "ABORTED" } });
    expect(textSource.texts).not.toHaveBeenCalled();
    const { post, handler } = make({ listCaseAssets: vi.fn(async () => err({ code: "ASSET_LOOKUP_FAILED", message: "x" })) });
    expect(await handler.run(job, live)).toEqual(ok(undefined));
    expect(JSON.stringify(vi.mocked(post.savePost).mock.calls[0]![1].doc)).not.toContain("animation");
  });

  it("marks the post failed with the job's code after a failure for good; no case event", async () => {
    const { post, handler } = make();
    await handler.onPermanentFailure({ ...job, error: { code: "LLM_REFUSAL" } });
    expect(post.failPost).toHaveBeenCalledWith(SYSTEM, { collectionId: COLLECTION, requestId: REQUEST, code: "LLM_REFUSAL" });
    expect(handler.caseIdOf(job)).toBeNull();
    await handler.onPermanentFailure({ ...job, error: null });
    expect(vi.mocked(post.failPost).mock.calls[1]![1]).toMatchObject({ code: "GENERATION_FAILED" });
  });

  it("fails for good on a worker without the post side", async () => {
    const { deps } = make();
    const handler = makeGenerateHandler({ ...deps, post: undefined });
    expect(await handler.run(job, live)).toMatchObject({ ok: false, error: { code: "SUBJECT_NOT_SUPPORTED", retryable: false } });
  });
});
