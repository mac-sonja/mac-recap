import { describe, expect, it, vi } from "vitest";
import { err, ok } from "@/shared/result";

vi.mock("@/modules/collection", () => ({ getCollection: vi.fn(), getCollectionEdits: vi.fn(), getCollectionPost: vi.fn() }));

const collection = await import("@/modules/collection");
const { readCollectionEdits, readCollectionPost } = await import("@/modules/rendering/adapters/collection/read-collection");

const CASE = "CCCCCCCC-0000-4000-8000-00000000000A";
const CLIENT = "DDDDDDDD-0000-4000-8000-000000000001";

describe("readCollectionEdits (Story 5.11b)", () => {
  it("maps every edit to a part key with the id in lower case, every field carried across", async () => {
    vi.mocked(collection.getCollectionEdits).mockResolvedValue(
      ok({
        textEdits: [
          { part: { kind: "case", id: CASE }, formatId: "presentazione_16_9", pageKey: "intro", elementId: "e-1", text: "Titolo", originalChanged: true },
          { part: { kind: "client_intro", id: CLIENT }, formatId: "carosello_1_1", pageKey: "closing", elementId: "e-2", text: "Ciao", originalChanged: false },
        ],
        hiddenPages: [
          { part: { kind: "case", id: CASE }, formatId: "carosello_1_1", pageKey: "risultati" },
          { part: { kind: "client_intro", id: CLIENT }, formatId: "presentazione_16_9", pageKey: "intro" },
        ],
        pageOrders: [
          { part: { kind: "case", id: CASE }, formatId: "presentazione_16_9", pageKeys: ["risultati", "intro"] },
          { part: { kind: "client_intro", id: CLIENT }, formatId: "carosello_1_1", pageKeys: ["closing", "intro"] },
        ],
      }),
    );
    expect(await readCollectionEdits("c0c0c0c0-0000-4000-8000-000000000001")).toEqual(
      ok({
        texts: [
          { partKey: `case:${CASE.toLowerCase()}`, formatId: "presentazione_16_9", pageKey: "intro", elementId: "e-1", text: "Titolo" },
          { partKey: `client_intro:${CLIENT.toLowerCase()}`, formatId: "carosello_1_1", pageKey: "closing", elementId: "e-2", text: "Ciao" },
        ],
        hidden: [
          { partKey: `case:${CASE.toLowerCase()}`, formatId: "carosello_1_1", pageKey: "risultati" },
          { partKey: `client_intro:${CLIENT.toLowerCase()}`, formatId: "presentazione_16_9", pageKey: "intro" },
        ],
        orders: [
          { partKey: `case:${CASE.toLowerCase()}`, formatId: "presentazione_16_9", pageKeys: ["risultati", "intro"] },
          { partKey: `client_intro:${CLIENT.toLowerCase()}`, formatId: "carosello_1_1", pageKeys: ["closing", "intro"] },
        ],
      }),
    );
    expect(collection.getCollectionEdits).toHaveBeenCalledWith("c0c0c0c0-0000-4000-8000-000000000001");
  });

  it("passes a failed read on", async () => {
    const failed = err({ code: "COLLECTION_NOT_FOUND", message: "gone" });
    vi.mocked(collection.getCollectionEdits).mockResolvedValue(failed);
    expect(await readCollectionEdits("x")).toEqual(failed);
  });
});

describe("readCollectionPost (owner, 2026-12-01)", () => {
  const COLLECTION = "c0c0c0c0-0000-4000-8000-000000000001";
  const stored = {
    status: "ready" as const,
    doc: { schemaVersion: 2, kind: "collection_post", template: "mac-collection@1", formats: {} } as never,
    source: { caseIds: [CASE.toLowerCase()], tags: { businessLines: ["branding"], industries: ["moda"] } },
    model: "m",
    promptVersion: "collection-post.v1",
    errorCode: null,
    requestedAt: "2026-12-01T08:00:00Z",
    writtenAt: "2026-12-01T09:00:00Z",
  };

  it("maps the post to its status, document, source cases and written time", async () => {
    vi.mocked(collection.getCollectionPost).mockResolvedValue(ok(stored));
    expect(await readCollectionPost(COLLECTION)).toEqual(
      ok({ status: "ready", doc: stored.doc, caseIds: [CASE.toLowerCase()], writtenAt: "2026-12-01T09:00:00Z" }),
    );
    expect(collection.getCollectionPost).toHaveBeenCalledWith(COLLECTION);
  });

  it("passes no post and a failed read on", async () => {
    vi.mocked(collection.getCollectionPost).mockResolvedValue(ok(null));
    expect(await readCollectionPost(COLLECTION)).toEqual(ok(null));
    const failed = err({ code: "COLLECTION_NOT_FOUND", message: "gone" });
    vi.mocked(collection.getCollectionPost).mockResolvedValue(failed);
    expect(await readCollectionPost("x")).toEqual(failed);
  });
});
