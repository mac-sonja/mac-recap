import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import type { RunJobsOnceOptions, RunJobsOnceResult } from "@/modules/jobs";
import { err, ok } from "@/shared/result";
import { INLINE_PHOTO_BUDGET_MS, INLINE_PHOTO_DEADLINE_MS, kickPhotoJobs, runPendingPhotoJobs, type PhotoJobsDeps } from "./photo-jobs";

const system: Actor = { id: "00000000-0000-4000-8000-0000000000aa", email: "s@x.invalid", displayName: "System", role: "system" };
const rendition = { run: vi.fn() };

function deps(over: Partial<PhotoJobsDeps> = {}) {
  return {
    getSystemActor: vi.fn(async () => ok(system)),
    runImageRenditionJobsOnce: vi.fn<(options: RunJobsOnceOptions) => Promise<RunJobsOnceResult>>(async () => ({ ran: 1 })),
    handlers: vi.fn(async () => ({ rendition })),
    after: vi.fn((task: () => Promise<void>) => void task()),
    ...over,
  } satisfies PhotoJobsDeps;
}

const logged = () =>
  vi
    .mocked(process.stdout.write)
    .mock.calls.map(([chunk]) => JSON.parse(String(chunk)) as Record<string, unknown>);

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runPendingPhotoJobs", () => {
  it("runs image rendition jobs only, as the system actor, within the 180 s budget and the 280 s deadline", async () => {
    const d = deps();
    expect(await runPendingPhotoJobs(d)).toBe(true);
    expect(d.runImageRenditionJobsOnce).toHaveBeenCalledWith({ actor: system, handlers: { rendition }, budgetMs: INLINE_PHOTO_BUDGET_MS, deadlineMs: INLINE_PHOTO_DEADLINE_MS });
    expect(INLINE_PHOTO_BUDGET_MS).toBe(180_000);
    expect(INLINE_PHOTO_DEADLINE_MS).toBe(280_000);
    expect(Object.keys(vi.mocked(d.runImageRenditionJobsOnce).mock.calls[0]![0].handlers)).toEqual(["rendition"]);
  });

  it("runs at most once at a time per instance: a second trigger returns at once", async () => {
    let finish: () => void = () => undefined;
    const d = deps({
      runImageRenditionJobsOnce: vi.fn(
        () =>
          new Promise<RunJobsOnceResult>((resolve) => {
            finish = () => resolve({ ran: 0 });
          }),
      ),
    });
    const first = runPendingPhotoJobs(d);
    await vi.waitFor(() => expect(d.runImageRenditionJobsOnce).toHaveBeenCalledTimes(1));
    expect(await runPendingPhotoJobs(d)).toBe(false);
    finish();
    expect(await first).toBe(true);
    vi.mocked(d.runImageRenditionJobsOnce).mockResolvedValueOnce({ ran: 0 });
    expect(await runPendingPhotoJobs(d)).toBe(true);
    expect(d.runImageRenditionJobsOnce).toHaveBeenCalledTimes(2);
  });

  it("logs and swallows a missing system actor", async () => {
    const d = deps({ getSystemActor: vi.fn(async () => err({ code: "SYSTEM_ACTOR_MISSING", message: "no" })) });
    expect(await runPendingPhotoJobs(d)).toBe(false);
    expect(d.runImageRenditionJobsOnce).not.toHaveBeenCalled();
    expect(logged().map((l) => l.msg)).toContain("inline photo jobs: no system actor: SYSTEM_ACTOR_MISSING");
  });

  it("logs and swallows a throw, and frees the instance for the next trigger", async () => {
    const d = deps({ runImageRenditionJobsOnce: vi.fn(async () => Promise.reject(new Error("secret detail"))) });
    expect(await runPendingPhotoJobs(d)).toBe(false);
    expect(logged().map((l) => l.msg)).toContain("inline photo jobs threw");
    expect(JSON.stringify(logged())).not.toContain("secret detail");
    vi.mocked(d.runImageRenditionJobsOnce).mockResolvedValueOnce({ ran: 0 });
    expect(await runPendingPhotoJobs(d)).toBe(true);
  });
});

describe("kickPhotoJobs", () => {
  it("schedules a run after the response", async () => {
    const d = deps();
    kickPhotoJobs(d);
    expect(d.after).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(d.runImageRenditionJobsOnce).toHaveBeenCalledTimes(1));
  });

  it("never throws when it cannot schedule (outside a request)", () => {
    const d = deps({
      after: vi.fn(() => {
        throw new Error("outside a request scope");
      }),
    });
    expect(() => kickPhotoJobs(d)).not.toThrow();
    expect(d.runImageRenditionJobsOnce).not.toHaveBeenCalled();
    expect(logged().map((l) => l.msg)).toContain("inline photo jobs: could not schedule");
  });
});
