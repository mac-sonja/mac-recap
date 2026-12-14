import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import type { CaseStudyRevision, ListedCaseStudy } from "@/modules/case-study";
import { buildCollectionPostDocument, caseHistoryV2, collectionPostGenerateJob, type CaseStudyDocument } from "@/modules/generation";
import type { StoredCollection } from "@/modules/collection/domain/collection";
import type { StoredCollectionPost } from "@/modules/collection/domain/post";
import type { CollectionRepository } from "@/modules/collection/ports/collection-repository";
import { FORMAT_IDS } from "@/modules/rendering";
import { err, ok, type Result } from "@/shared/result";
import { caseFreeTexts, makeCollectionPostUseCases } from "./post";

const actor: Actor = { id: "00000000-0000-4000-8000-0000000000a1", email: "a@menatcode.it", displayName: "A", role: "account_sales_social" };
const COLLECTION = "c0000000-0000-4000-8000-000000000001";
const CLIENT_A = "a0000000-0000-4000-8000-00000000000a";
const CLIENT_B = "b0000000-0000-4000-8000-00000000000b";
const A1 = "0000000a-0000-4000-8000-000000000001";
const A2 = "0000000a-0000-4000-8000-000000000002";
const B1 = "0000000a-0000-4000-8000-000000000003";
const REQUEST = "f0000000-0000-4000-8000-000000000001";

const caseHistory = caseHistoryV2(FORMAT_IDS);

const listed = (id: string, clientId: string, name: string, status = "approved") =>
  ({ id, status, businessLines: ["branding"], client: { id: clientId, name, code: "X" } }) as unknown as ListedCaseStudy;

const stored: StoredCollection = {
  id: COLLECTION,
  name: "Pitch moda",
  version: 2,
  tags: { businessLines: ["branding"], industries: ["moda"] },
  caseIds: [A1, A2, B1],
  createdBy: { id: actor.id, name: "A" },
  approvedAt: "2026-11-10T10:00:00Z",
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
};

const postDoc = (): CaseStudyDocument =>
  buildCollectionPostDocument({
    texts: { title: "T", subtitle: "S", themes: [{ label: "Branding", head: "H1", body: "B1" }, { label: "Moda", head: "H2", body: "B2" }] },
    images: [],
    newId: randomUUID,
  });

function setup({ post = null as StoredCollectionPost | null, enqueue = vi.fn(async (): Promise<Result<unknown>> => ok({})) } = {}) {
  const repo = {
    list: vi.fn(),
    find: vi.fn(async () => ok(stored)),
    create: vi.fn(),
    duplicate: vi.fn(),
    setItems: vi.fn(),
    rename: vi.fn(),
    setTags: vi.fn(),
    softDelete: vi.fn(),
    approve: vi.fn(),
    recordExported: vi.fn(),
    edits: vi.fn(),
    setTextEdit: vi.fn(),
    deleteTextEdit: vi.fn(),
    setPageHidden: vi.fn(),
    setPageOrder: vi.fn(),
    post: vi.fn(async (): Promise<Result<StoredCollectionPost | null>> => ok(post)),
    requestPost: vi.fn(async (_id: string, expected: number): Promise<Result<number>> => ok(expected + 1)),
    savePost: vi.fn(async (): Promise<Result<void>> => ok(undefined)),
    failPost: vi.fn(async (): Promise<Result<void>> => ok(undefined)),
  } satisfies CollectionRepository;
  const liveRevision = vi.fn(async (caseId: string) => ok(caseId === A2 ? null : ({ doc: caseHistory } as unknown as CaseStudyRevision)));
  const useCases = makeCollectionPostUseCases({
    collections: repo,
    listCases: async () => ok([listed(A1, CLIENT_A, "Alfa"), listed(A2, CLIENT_A, "Alfa", "in_review"), listed(B1, CLIENT_B, "Beta")]),
    liveRevision,
    listClientIndustries: async () => ok({ [CLIENT_A]: "moda", [CLIENT_B]: null }),
    listClientSectors: async () => ok([{ key: "moda", label: "Moda" }]),
    businessLineLabel: (line) => (line === "branding" ? "Branding" : line),
    enqueue,
    newId: () => REQUEST,
  });
  return { repo, useCases, enqueue, liveRevision };
}

describe("requestCollectionPost", () => {
  it("asks for a post with the collection's version and queues its generate job", async () => {
    const { repo, useCases, enqueue } = setup();
    expect(await useCases.requestPost(actor, { collectionId: COLLECTION, expectedVersion: 2 })).toEqual({ ok: true, value: { collectionId: COLLECTION, version: 3 } });
    expect(repo.requestPost).toHaveBeenCalledWith(COLLECTION, 2, REQUEST, actor.id);
    expect(enqueue).toHaveBeenCalledWith(collectionPostGenerateJob(COLLECTION, REQUEST));
    expect(repo.failPost).not.toHaveBeenCalled();
  });

  it("marks the post failed when its job can't be queued (the page offers Riprova)", async () => {
    const { repo, useCases } = setup({ enqueue: vi.fn(async () => err({ code: "JOB_WRITE_FAILED", message: "x" })) });
    expect(await useCases.requestPost(actor, { collectionId: COLLECTION, expectedVersion: 2 })).toMatchObject({ ok: true });
    expect(repo.failPost).toHaveBeenCalledWith(COLLECTION, REQUEST, "ENQUEUE_FAILED", actor.id);
  });

  it("passes a stale version on and queues nothing; refuses a bad input", async () => {
    const { repo, useCases, enqueue } = setup();
    repo.requestPost.mockResolvedValueOnce(err({ code: "STALE_COLLECTION", message: "x" }));
    expect(await useCases.requestPost(actor, { collectionId: COLLECTION, expectedVersion: 1 })).toMatchObject({ ok: false, error: { code: "STALE_COLLECTION" } });
    expect(await useCases.requestPost(actor, {})).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe("getCollectionPost", () => {
  const ready = (doc: unknown): StoredCollectionPost => ({
    status: "ready",
    requestId: REQUEST,
    doc,
    caseIds: [A1],
    tags: { businessLines: ["branding"], industries: ["moda"] },
    model: "m",
    promptVersion: "collection-post@1",
    errorCode: null,
    requestedAt: "2026-12-01T10:00:00Z",
    writtenAt: "2026-12-01T10:01:00Z",
  });

  it("is null without a post, and reads a ready one with what it was written from", async () => {
    expect(await setup().useCases.getPost(COLLECTION)).toEqual({ ok: true, value: null });
    const doc = postDoc();
    expect(await setup({ post: ready(doc) }).useCases.getPost(COLLECTION)).toMatchObject({
      ok: true,
      value: { status: "ready", doc, source: { caseIds: [A1], tags: { businessLines: ["branding"], industries: ["moda"] } } },
    });
  });

  it("shows a ready post whose document can't be read as failed", async () => {
    expect(await setup({ post: ready({ kind: "nope" }) }).useCases.getPost(COLLECTION)).toMatchObject({ ok: true, value: { status: "failed", doc: null } });
    expect(await setup({ post: ready(caseHistory) }).useCases.getPost(COLLECTION)).toMatchObject({ ok: true, value: { status: "failed" } });
  });
});

describe("getCollectionPostSource", () => {
  it("reads the name, tags with their labels, every case, and the approved ones' clients, sectors, services and free texts", async () => {
    const { useCases } = setup();
    const source = await useCases.getSource(COLLECTION);
    expect(source).toMatchObject({
      ok: true,
      value: {
        collectionId: COLLECTION,
        name: "Pitch moda",
        tags: { businessLines: ["branding"], industries: ["moda"] },
        tagLabels: { businessLines: ["Branding"], industries: ["Moda"] },
        caseIds: [A1, A2, B1],
        cases: [
          { caseId: A1, clientName: "Alfa", clientSector: "Moda", businessLines: ["Branding"] },
          { caseId: B1, clientName: "Beta", clientSector: null, businessLines: ["Branding"] },
        ],
      },
    });
    if (source.ok) expect(source.value.cases[0]!.texts.length).toBeGreaterThan(0);
  });

  it("is COLLECTION_NOT_FOUND for a malformed or unknown id", async () => {
    const { repo, useCases } = setup();
    expect(await useCases.getSource("nope")).toMatchObject({ ok: false, error: { code: "COLLECTION_NOT_FOUND" } });
    repo.find.mockResolvedValueOnce(ok(null as never));
    expect(await useCases.getSource(COLLECTION)).toMatchObject({ ok: false, error: { code: "COLLECTION_NOT_FOUND" } });
  });
});

describe("caseFreeTexts", () => {
  it("takes each free text once with where it sits; no label, field or fixed closing", () => {
    const texts = caseFreeTexts(caseHistory);
    expect(new Set(texts.map((t) => t.text)).size).toBe(texts.length);
    expect(texts.every((t) => / · /.test(t.label))).toBe(true);
    expect(texts.some((t) => t.text.startsWith("Non perderti i nostri progetti"))).toBe(false);
  });
});

describe("saveCollectionPost / failCollectionPost (the worker)", () => {
  const save = { collectionId: COLLECTION, requestId: REQUEST, caseIds: [A1], tags: { businessLines: ["branding"], industries: ["moda"] }, model: null, promptVersion: null };

  it("writes a collection_post document with what it was written from", async () => {
    const { repo, useCases } = setup();
    const doc = postDoc();
    expect(await useCases.savePost(actor, { ...save, doc })).toEqual({ ok: true, value: undefined });
    expect(repo.savePost).toHaveBeenCalledWith(COLLECTION, { requestId: REQUEST, doc, caseIds: [A1], tags: save.tags, model: null, promptVersion: null }, actor.id);
  });

  it("refuses another kind of document, writing nothing", async () => {
    const { repo, useCases } = setup();
    expect(await useCases.savePost(actor, { ...save, doc: caseHistory })).toMatchObject({ ok: false, error: { code: "INVALID_INPUT", details: { fields: ["doc"] } } });
    expect(repo.savePost).not.toHaveBeenCalled();
  });

  it("marks a request failed with its code", async () => {
    const { repo, useCases } = setup();
    expect(await useCases.failPost(actor, { collectionId: COLLECTION, requestId: REQUEST, code: "LLM_REFUSAL" })).toMatchObject({ ok: true });
    expect(repo.failPost).toHaveBeenCalledWith(COLLECTION, REQUEST, "LLM_REFUSAL", actor.id);
    expect(await useCases.failPost(actor, { collectionId: COLLECTION, requestId: REQUEST, code: "bad code" })).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
  });
});
