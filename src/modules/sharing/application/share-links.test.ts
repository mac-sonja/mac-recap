import { describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import type { ShareLinkRepository } from "@/modules/sharing/ports/share-link-repository";
import { err, ok } from "@/shared/result";
import { makeShareLinkUseCases } from "./share-links";

const actor: Actor = { id: "00000000-0000-4000-8000-0000000000aa", email: "a@menatcode.it", displayName: "A", role: "owner_designer" };
const CASE = "11111111-1111-4111-8111-111111111111";
const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const COLLECTION = "22222222-2222-4222-8222-222222222222";

function setup(links: Partial<ShareLinkRepository> = {}) {
  const repo: ShareLinkRepository = {
    getOrCreate: vi.fn(async () => ok({ token: TOKEN, createdAt: "2026-12-15T10:00:00Z", created: true })),
    turnOff: vi.fn(async () => ok(true)),
    findLive: vi.fn(async () => ok(null)),
    open: vi.fn(async () => ok({ kind: "case" as const, caseId: CASE, format: "presentazione_16_9" as const })),
    getOrCreateForCollection: vi.fn(async () => ok({ token: TOKEN, createdAt: "2026-12-16T10:00:00Z", created: true })),
    turnOffForCollection: vi.fn(async () => ok(true)),
    findLiveForCollection: vi.fn(async () => ok(null)),
    kindOf: vi.fn(async () => ok("collection" as const)),
    ...links,
  };
  const recordEvent = vi.fn(async () => ok({}));
  const useCases = makeShareLinkUseCases({ links: repo, newToken: () => TOKEN, recordEvent, now: () => new Date("2026-12-15T12:00:00Z") });
  return { repo, recordEvent, useCases };
}

describe("share links", () => {
  it("creates a Presentazione link and records link_created", async () => {
    const { repo, recordEvent, useCases } = setup();
    const result = await useCases.getOrCreate(actor, { caseId: CASE.toUpperCase(), format: "presentazione_16_9" });
    expect(result).toEqual(ok({ token: TOKEN, createdAt: "2026-12-15T10:00:00Z" }));
    expect(repo.getOrCreate).toHaveBeenCalledWith(CASE, "presentazione_16_9", TOKEN, actor.id);
    expect(recordEvent).toHaveBeenCalledWith(actor, { caseId: CASE, type: "link_created", data: { format: "presentazione_16_9" } });
  });

  it("hands back the live link without a new event", async () => {
    const { recordEvent, useCases } = setup({ getOrCreate: vi.fn(async () => ok({ token: TOKEN, createdAt: "x", created: false })) });
    expect((await useCases.getOrCreate(actor, { caseId: CASE, format: "presentazione_16_9" })).ok).toBe(true);
    expect(recordEvent).not.toHaveBeenCalled();
  });

  it("refuses any format but Presentazione (owner 2026-12-15)", async () => {
    const { repo, useCases } = setup();
    for (const format of ["carosello_1_1", "video_9_16", undefined]) {
      const result = await useCases.getOrCreate(actor, { caseId: CASE, format });
      expect(result.ok ? null : result.error.code).toBe("INVALID_INPUT");
    }
    expect(repo.getOrCreate).not.toHaveBeenCalled();
  });

  it("passes NOT_APPROVED through and records nothing", async () => {
    const { recordEvent, useCases } = setup({ getOrCreate: vi.fn(async () => err({ code: "NOT_APPROVED", message: "no" })) });
    const result = await useCases.getOrCreate(actor, { caseId: CASE, format: "presentazione_16_9" });
    expect(result.ok ? null : result.error.code).toBe("NOT_APPROVED");
    expect(recordEvent).not.toHaveBeenCalled();
  });

  it("turns off the live link with link_turned_off, and nothing when none is live", async () => {
    const { recordEvent, useCases } = setup();
    expect((await useCases.turnOff(actor, { caseId: CASE, format: "presentazione_16_9" })).ok).toBe(true);
    expect(recordEvent).toHaveBeenCalledWith(actor, { caseId: CASE, type: "link_turned_off", data: { format: "presentazione_16_9" } });

    const none = setup({ turnOff: vi.fn(async () => ok(false)) });
    expect((await none.useCases.turnOff(actor, { caseId: CASE, format: "presentazione_16_9" })).ok).toBe(true);
    expect(none.recordEvent).not.toHaveBeenCalled();
  });

  it("opens a well-formed token only, and never asks the database about a malformed one", async () => {
    const { repo, useCases } = setup();
    expect(await useCases.open(TOKEN)).toEqual(ok({ kind: "case", caseId: CASE, format: "presentazione_16_9" }));
    for (const bad of ["short", "has/slash-and-is-long-enough-xx", 42, null]) expect(await useCases.open(bad)).toEqual(ok(null));
    expect(repo.open).toHaveBeenCalledTimes(1);
  });

  it("keeps the link working when its event can't be written", async () => {
    const { useCases } = setup();
    const failing = makeShareLinkUseCases({
      links: (useCases as unknown as { links?: ShareLinkRepository }).links ?? setup().repo,
      newToken: () => TOKEN,
      recordEvent: async () => err({ code: "WRITE_FAILED", message: "no" }),
      now: () => new Date(),
    });
    expect((await failing.getOrCreate(actor, { caseId: CASE, format: "presentazione_16_9" })).ok).toBe(true);
  });

  describe("a raccolta's link (owner 2026-12-16)", () => {
    it("creates or hands back the collection's Presentazione link, with no case event", async () => {
      const { repo, recordEvent, useCases } = setup();
      const result = await useCases.getOrCreateForCollection(actor, { collectionId: COLLECTION.toUpperCase(), format: "presentazione_16_9" });
      expect(result).toEqual(ok({ token: TOKEN, createdAt: "2026-12-16T10:00:00Z" }));
      expect(repo.getOrCreateForCollection).toHaveBeenCalledWith(COLLECTION, "presentazione_16_9", TOKEN, actor.id);
      expect(recordEvent).not.toHaveBeenCalled();
    });

    it("refuses a bad input before the database, and passes NOT_APPROVED through", async () => {
      const { repo, useCases } = setup({ getOrCreateForCollection: vi.fn(async () => err({ code: "NOT_APPROVED", message: "draft" })) });
      for (const input of [{ collectionId: "nope", format: "presentazione_16_9" }, { collectionId: COLLECTION, format: "video_9_16" }, { caseId: CASE, format: "presentazione_16_9" }]) {
        const refused = await useCases.getOrCreateForCollection(actor, input);
        expect(refused.ok ? null : refused.error.code).toBe("INVALID_INPUT");
      }
      expect(repo.getOrCreateForCollection).not.toHaveBeenCalled();
      const draft = await useCases.getOrCreateForCollection(actor, { collectionId: COLLECTION, format: "presentazione_16_9" });
      expect(draft.ok ? null : draft.error.code).toBe("NOT_APPROVED");
    });

    it("reads and turns off the collection's live link", async () => {
      const { repo, useCases } = setup();
      expect(await useCases.findLiveForCollection({ collectionId: COLLECTION, format: "presentazione_16_9" })).toEqual(ok(null));
      expect(repo.findLiveForCollection).toHaveBeenCalledWith(COLLECTION, "presentazione_16_9");
      expect((await useCases.turnOffForCollection(actor, { collectionId: COLLECTION, format: "presentazione_16_9" })).ok).toBe(true);
      expect(repo.turnOffForCollection).toHaveBeenCalledWith(COLLECTION, "presentazione_16_9", actor.id);
    });

    it("opens a collection's token as a collection", async () => {
      const opened = { kind: "collection" as const, collectionId: COLLECTION, format: "presentazione_16_9" as const };
      const { useCases } = setup({ open: vi.fn(async () => ok(opened)) });
      expect(await useCases.open(TOKEN)).toEqual(ok(opened));
    });
  });

  it("says what a token was made for, even turned off, and never asks about a malformed one (owner 2026-12-16)", async () => {
    const { repo, useCases } = setup();
    expect(await useCases.kindOf(TOKEN)).toEqual(ok("collection"));
    expect(repo.kindOf).toHaveBeenCalledWith(TOKEN);
    expect(await useCases.kindOf("short")).toEqual(ok(null));
    expect(repo.kindOf).toHaveBeenCalledTimes(1);
  });
});
