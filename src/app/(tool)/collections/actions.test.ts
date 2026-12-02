import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import { err, ok } from "@/shared/result";

const { getActor, createUseCase, duplicateUseCase, requestPostUseCase, kickAiJobs } = vi.hoisted(() => ({
  getActor: vi.fn(),
  createUseCase: vi.fn(),
  duplicateUseCase: vi.fn(),
  requestPostUseCase: vi.fn(),
  kickAiJobs: vi.fn(),
}));

// The real policy (`authorize`, `httpStatusFor`); only actor resolution is stubbed.
vi.mock("@/modules/access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/access")>()),
  getActor,
}));
vi.mock("@/modules/collection", () => ({
  createCollection: createUseCase,
  duplicateCollection: duplicateUseCase,
  requestCollectionPost: requestPostUseCase,
}));
vi.mock("@/modules/rendering/server", () => ({}));
vi.mock("@/server/ai-jobs", () => ({ kickAiJobs }));

const { createCollection, duplicateCollection } = await import("./actions");
const { regenerateCollectionPost } = await import("@/app/(wizard)/collections/[collectionId]/actions");

const owner: Actor = { id: "00000000-0000-4000-8000-000000000002", email: "o@x.invalid", displayName: "Owner", role: "owner_designer" };
const COLLECTION_ID = "c0c0c0c0-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.clearAllMocks();
  getActor.mockResolvedValue(ok(owner));
});

// AD-10 amended (2026-12-02): an action that queues a summary post kicks the web app's inline AI run.
describe("collection actions kick the inline AI run after queuing a post", () => {
  it.each([
    ["createCollection", () => createCollection({ name: "R" }), createUseCase, { collectionId: COLLECTION_ID, version: 1, caseIds: [] }],
    ["duplicateCollection", () => duplicateCollection({ collectionId: COLLECTION_ID }), duplicateUseCase, { collectionId: COLLECTION_ID, version: 1, postCopied: false }],
    ["regenerateCollectionPost", () => regenerateCollectionPost({ collectionId: COLLECTION_ID, expectedVersion: 1 }), requestPostUseCase, { collectionId: COLLECTION_ID, version: 2 }],
  ] as const)("%s kicks after a success only", async (_name, call, useCase, value) => {
    useCase.mockResolvedValue(ok(value));
    expect(await call()).toEqual({ ok: true, value });
    expect(kickAiJobs).toHaveBeenCalledTimes(1);
    expect(useCase.mock.invocationCallOrder[0]).toBeLessThan(kickAiJobs.mock.invocationCallOrder[0]);

    useCase.mockResolvedValue(err({ code: "INVALID_INPUT", message: "m" }));
    expect((await call()).ok).toBe(false);
    expect(kickAiJobs).toHaveBeenCalledTimes(1);
  });

  it("duplicateCollection does not kick when the copy kept its post (nothing queued)", async () => {
    duplicateUseCase.mockResolvedValue(ok({ collectionId: COLLECTION_ID, version: 1, postCopied: true }));
    expect((await duplicateCollection({ collectionId: COLLECTION_ID })).ok).toBe(true);
    expect(kickAiJobs).not.toHaveBeenCalled();
  });

  it("does not kick when the actor may not act", async () => {
    getActor.mockResolvedValue(err({ code: "UNAUTHENTICATED", message: "m" }));
    await createCollection({ name: "R" });
    expect(createUseCase).not.toHaveBeenCalled();
    expect(kickAiJobs).not.toHaveBeenCalled();
  });
});
