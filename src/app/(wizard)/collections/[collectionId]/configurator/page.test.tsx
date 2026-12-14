// Story 5.10a: one collection's page loads each case's live approved revision and its client's
// current info (never a working revision, never a copy), and a client's intro only with 2+ cases.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellActor } from "@/app/_lib/surface";
import type { CaseClientInfo, CaseStudyRevision, ClientDetail, ListedCaseStudy } from "@/modules/case-study";
import type { CollectionDetail } from "@/modules/collection";
import { buildCollectionPostDocument, caseHistoryV2 } from "@/modules/generation";
import { FORMAT_IDS } from "@/modules/rendering";
import { err, ok } from "@/shared/result";
import type { CollectionViewProps } from "../_components/collection-view";

const mocks = vi.hoisted(() => ({
  requireSurface: vi.fn(),
  getCollection: vi.fn(),
  getCollectionEdits: vi.fn(),
  getCollectionPost: vi.fn(),
  getClient: vi.fn(),
  getClientIntro: vi.fn(),
  getLiveRevision: vi.fn(),
  getEditableRevision: vi.fn(),
  getClientInfoForCase: vi.fn(),
  listClientMaterial: vi.fn(),
  listClientSectors: vi.fn(),
  list: vi.fn(),
  listClientIndustries: vi.fn(),
  getDetailsForm: vi.fn(),
  listAssets: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT ${path}`);
  },
}));
vi.mock("@/app/_lib/surface", () => ({ requireSurface: mocks.requireSurface }));
const kickAiJobs = vi.hoisted(() => vi.fn());
vi.mock("@/server/ai-jobs", () => ({ kickAiJobs }));
// The client intro is set aside (owner, 2026-12-09); the intro tests here turn it on.
const features = vi.hoisted(() => ({ CLIENT_INTRO_ENABLED: true }));
vi.mock("@/shared/features", () => features);
vi.mock("../actions", () => ({
  moveCollectionGroup: vi.fn(),
  moveCollectionItem: vi.fn(),
  addCollectionItems: vi.fn(),
  removeCollectionItems: vi.fn(),
  retagCollection: vi.fn(),
  setCollectionText: vi.fn(),
  restoreCollectionText: vi.fn(),
  setCollectionPageHidden: vi.fn(),
  setCollectionPageOrder: vi.fn(),
  regenerateCollectionPost: vi.fn(),
  approveCollection: vi.fn(),
}));
vi.mock("@/modules/collection", async () => {
  const actual = await vi.importActual<typeof import("@/modules/collection")>("@/modules/collection");
  return { groupsOf: actual.groupsOf, getCollection: mocks.getCollection, getCollectionEdits: mocks.getCollectionEdits, getCollectionPost: mocks.getCollectionPost };
});
vi.mock("@/modules/case-study", async () => {
  const actual = await vi.importActual<typeof import("@/modules/case-study")>("@/modules/case-study");
  return {
    BUSINESS_LINES: actual.BUSINESS_LINES,
    getClient: mocks.getClient,
    getClientIntro: mocks.getClientIntro,
    getLiveRevision: mocks.getLiveRevision,
    getEditableRevision: mocks.getEditableRevision,
    getClientInfoForCase: mocks.getClientInfoForCase,
    listClientMaterial: mocks.listClientMaterial,
    listClientSectors: mocks.listClientSectors,
    list: mocks.list,
    listClientIndustries: mocks.listClientIndustries,
  };
});
vi.mock("@/modules/material", () => ({
  getDetailsForm: mocks.getDetailsForm,
  listAssets: mocks.listAssets,
  getRendition: vi.fn(),
  getClientRendition: vi.fn(),
  getVideoOriginal: async () => ({ ok: false as const, error: { code: "NOT_FOUND", message: "No such file." } }),
  getClientVideoOriginal: async () => ({ ok: false as const, error: { code: "NOT_FOUND", message: "No such file." } }),
}));

const { default: CollectionPage } = await import("./page");

const ID = "c0000000-0000-4000-8000-000000000001";
const CLIENT_A = "a0000000-0000-4000-8000-00000000000a";
const CLIENT_B = "b0000000-0000-4000-8000-00000000000b";
const INTRO_A = "44444444-0000-4000-8000-00000000000a";

const listed = (id: string, clientId: string, name: string, status: ListedCaseStudy["status"] = "approved") =>
  ({ id, name, code: name.toUpperCase(), status, client: { id: clientId, name: clientId === CLIENT_A ? "Alfa" : "Beta", code: "X" }, businessLines: ["branding"], year: 2026 }) as unknown as ListedCaseStudy;
const revision = (kind: "case_history" | "client_intro" = "case_history") =>
  ({ id: "rev", status: "approved", doc: { ...caseHistoryV2(FORMAT_IDS), kind }, version: 1 }) as unknown as CaseStudyRevision;

function detail(items: CollectionDetail["items"]): CollectionDetail {
  return {
    id: ID,
    name: "Pitch moda",
    version: 4,
    tags: { businessLines: ["video", "branding"], industries: ["moda"] },
    createdBy: { id: "u", name: "Giulia" },
    approvedAt: "2026-11-10T10:00:00Z",
    createdAt: "2026-11-10T10:00:00Z",
    updatedAt: "2026-11-10T10:00:00Z",
    items,
  };
}

const params = () => Promise.resolve({ collectionId: ID });
const props = async () => ((await CollectionPage({ params: params() })) as unknown as { props: CollectionViewProps }).props;

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  features.CLIENT_INTRO_ENABLED = true;
  mocks.requireSurface.mockResolvedValue({ actor: { id: "u", email: "e", displayName: "G", role: "account_sales_social" }, landing: "/library" } satisfies ShellActor);
  mocks.getClient.mockImplementation(async (id: string) => ok({ id, name: id === CLIENT_A ? "Alfa" : "Beta", code: "X", industry: "moda", description: "d", logoId: null, logoUrl: null, brief: { context: "", solution: "", results: [], testimonialQuote: "", testimonialAuthor: "" } } as ClientDetail));
  mocks.getClientIntro.mockResolvedValue(ok({ id: INTRO_A, approvedRevisionId: "intro-rev", status: "approved" }));
  mocks.getLiveRevision.mockResolvedValue(ok(revision("client_intro")));
  mocks.getClientInfoForCase.mockResolvedValue(ok({ clientId: CLIENT_A, name: "Alfa", industry: null, description: null, logoId: null, brief: { context: "", solution: "", results: [], testimonialQuote: "", testimonialAuthor: "" } } as CaseClientInfo));
  mocks.listClientMaterial.mockResolvedValue(ok([]));
  mocks.listClientSectors.mockResolvedValue(ok([{ key: "moda", label: "Moda" }]));
  mocks.list.mockResolvedValue(ok([listed("a1", CLIENT_A, "a1"), listed("x1", CLIENT_B, "x1")]));
  mocks.listClientIndustries.mockResolvedValue(ok({ [CLIENT_B]: "food" }));
  mocks.getDetailsForm.mockResolvedValue(ok({ context: "", solution: "", results: [], testimonialQuote: "", testimonialAuthor: "" }));
  mocks.listAssets.mockResolvedValue(ok([]));
  mocks.getCollectionEdits.mockResolvedValue(ok({ textEdits: [], hiddenPages: [], pageOrders: [] }));
  mocks.getCollectionPost.mockResolvedValue(ok(null));
});

describe("CollectionPage (Story 5.10a)", () => {
  it("is for every role that may manage collections", async () => {
    mocks.getCollection.mockResolvedValue(ok(detail([{ case: listed("a1", CLIENT_A, "a1"), revision: revision() }])));
    await props();
    expect(mocks.requireSurface).toHaveBeenCalledWith("manage collections");
  });

  it("goes back to Raccolte for an unknown or deleted collection, and throws on any other failure", async () => {
    mocks.getCollection.mockResolvedValue(err({ code: "COLLECTION_NOT_FOUND", message: "m" }));
    await expect(CollectionPage({ params: params() })).rejects.toThrow("REDIRECT /collections");
    mocks.getCollection.mockResolvedValue(err({ code: "COLLECTION_LOOKUP_FAILED", message: "m" }));
    await expect(CollectionPage({ params: params() })).rejects.toThrow("COLLECTION_LOOKUP_FAILED");
  });

  it("with the client intro set aside: reads no client intro, so every case keeps its own intro and closing", async () => {
    features.CLIENT_INTRO_ENABLED = false;
    mocks.getCollection.mockResolvedValue(
      ok(
        detail([
          { case: listed("a1", CLIENT_A, "a1"), revision: revision() },
          { case: listed("a2", CLIENT_A, "a2"), revision: revision() },
        ]),
      ),
    );
    const view = await props();
    expect(view.groups.map((g) => [g.clientName, g.intro])).toEqual([["Alfa", null]]);
    expect(mocks.getClientIntro).not.toHaveBeenCalled();
  });

  it("groups the cases by client from their live revisions, reads an intro only for 2+ drawable cases, and offers the other approved cases", async () => {
    mocks.getCollection.mockResolvedValue(
      ok(
        detail([
          { case: listed("a1", CLIENT_A, "a1"), revision: revision() },
          { case: listed("a2", CLIENT_A, "a2"), revision: revision() },
          { case: listed("b1", CLIENT_B, "b1"), revision: revision() },
          { case: listed("b2", CLIENT_B, "b2"), revision: null },
        ]),
      ),
    );
    const view = await props();
    expect(view.groups.map((g) => [g.clientName, g.cases.map((c) => [c.caseId, c.part === null])])).toEqual([
      ["Alfa", [["a1", false], ["a2", false]]],
      ["Beta", [["b1", false], ["b2", true]]],
    ]);
    // Alfa has two drawable cases: its approved intro is read. Beta has one: none is.
    expect(view.groups[0]!.intro).not.toBeNull();
    expect(view.groups[1]!.intro).toBeNull();
    expect(mocks.getClientIntro).toHaveBeenCalledExactlyOnceWith(CLIENT_A);
    expect(mocks.getLiveRevision).toHaveBeenCalledExactlyOnceWith({ kind: "client_intro", id: INTRO_A });
    expect(mocks.getEditableRevision).not.toHaveBeenCalled();
    // Tags in display order; the candidates leave out the cases already in it.
    expect(view.tags).toEqual({ businessLines: ["branding", "video"], industries: ["moda"] });
    expect(mocks.list).toHaveBeenCalledWith({ status: "approved" });
    expect(view.candidates.map((c) => [c.id, c.industry])).toEqual([["x1", "food"]]);
    expect(view.version).toBe(4);
    // Story 5.10b: Esporta puts the three approved cases in the file and leaves b2 out.
    expect(view.exportCounts).toEqual({ available: 3, unavailable: 1 });
  });

  it("groups a client's cases together as the module does, even when they aren't next to each other", async () => {
    mocks.getCollection.mockResolvedValue(
      ok(
        detail([
          { case: listed("a1", CLIENT_A, "a1"), revision: revision() },
          { case: listed("b1", CLIENT_B, "b1"), revision: revision() },
          { case: listed("a2", CLIENT_A, "a2"), revision: revision() },
        ]),
      ),
    );
    const view = await props();
    expect(view.groups.map((g) => g.cases.map((c) => c.caseId))).toEqual([["a1", "a2"], ["b1"]]);
  });

  it("shows a case it can't read as not available, rather than failing the page", async () => {
    mocks.getCollection.mockResolvedValue(ok(detail([{ case: listed("a1", CLIENT_A, "a1"), revision: revision() }])));
    mocks.getDetailsForm.mockResolvedValue(err({ code: "MATERIAL_LOOKUP_FAILED", message: "m" }));
    const view = await props();
    expect(view.groups[0]!.cases[0]!.part).toBeNull();
  });

  it("loads the collection's own edits (Story 5.11a), keyed by part, and fails the page when they can't be read", async () => {
    mocks.getCollection.mockResolvedValue(ok(detail([{ case: listed("a1", CLIENT_A, "a1"), revision: revision() }])));
    const part = { kind: "case" as const, id: "a1" };
    mocks.getCollectionEdits.mockResolvedValue(
      ok({
        textEdits: [{ part, formatId: "presentazione_16_9", pageKey: "p1", elementId: "e1", text: "Mia", originalChanged: true }],
        hiddenPages: [{ part: { kind: "client_intro", id: CLIENT_A }, formatId: "presentazione_16_9", pageKey: "p2" }],
        pageOrders: [{ part, formatId: "carosello_1_1", pageKeys: ["b", "a"] }],
      }),
    );
    const view = await props();
    expect(view.edits).toEqual({
      texts: [{ partKey: "case:a1", formatId: "presentazione_16_9", pageKey: "p1", elementId: "e1", text: "Mia", originalChanged: true }],
      hidden: [{ partKey: `client_intro:${CLIENT_A}`, formatId: "presentazione_16_9", pageKey: "p2" }],
      orders: [{ partKey: "case:a1", formatId: "carosello_1_1", pageKeys: ["b", "a"] }],
    });
    mocks.getCollectionEdits.mockResolvedValue(err({ code: "COLLECTION_LOOKUP_FAILED", message: "m" }));
    await expect(CollectionPage({ params: params() })).rejects.toThrow("COLLECTION_LOOKUP_FAILED");
  });

  it("loads the collection's summary post (owner, 2026-12-01): its pages when ready, its status otherwise", async () => {
    mocks.getCollection.mockResolvedValue(ok(detail([{ case: listed("a1", CLIENT_A, "a1"), revision: revision() }])));
    expect((await props()).post).toEqual({ status: "missing", part: null, source: null });
    let n = 0;
    const doc = buildCollectionPostDocument({
      texts: { title: "T", subtitle: "S", themes: [{ label: "Branding", head: "H", body: "B" }, { label: "Moda", head: "H2", body: "B2" }] },
      images: [],
      newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
    });
    const source = { caseIds: ["a1"], tags: { businessLines: ["branding"], industries: ["moda"] } };
    const base = { model: null, promptVersion: null, errorCode: null, requestedAt: "2026-12-01T10:00:00Z" };
    mocks.getCollectionPost.mockResolvedValue(ok({ ...base, status: "ready", doc, source, writtenAt: "2026-12-01T10:01:00Z" }));
    kickAiJobs.mockClear();
    const ready = (await props()).post;
    expect(kickAiJobs).not.toHaveBeenCalled();
    expect(ready).toMatchObject({ status: "ready", source });
    expect(ready.part?.formats.carosello_1_1.map((p) => p.pageKey)).toEqual(["intro", "theme-1", "theme-2", "closing"]);
    mocks.getCollectionPost.mockResolvedValue(ok({ ...base, status: "generating", doc: null, source: { caseIds: [], tags: { businessLines: [], industries: [] } }, writtenAt: null }));
    expect((await props()).post).toEqual({ status: "generating", part: null, source: null, requestedAt: "2026-12-01T10:00:00Z" });
    // While the post is being written each refresh also runs pending AI writing (AD-10 amended).
    expect(kickAiJobs).toHaveBeenCalledTimes(1);
    mocks.getCollectionPost.mockResolvedValue(err({ code: "COLLECTION_LOOKUP_FAILED", message: "m" }));
    await expect(CollectionPage({ params: params() })).rejects.toThrow("COLLECTION_LOOKUP_FAILED");
  });
});
