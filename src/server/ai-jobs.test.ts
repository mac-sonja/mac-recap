import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import type { RunJobsOnceOptions, RunJobsOnceResult } from "@/modules/jobs";
import { err, ok } from "@/shared/result";
import { INLINE_JOB_BUDGET_MS, INLINE_JOB_DEADLINE_MS, kickAiJobs, runPendingAiJobs, type AiJobsDeps } from "./ai-jobs";

const system: Actor = { id: "00000000-0000-4000-8000-0000000000aa", email: "s@x.invalid", displayName: "System", role: "system" };
const generate = { run: vi.fn() };

function deps(over: Partial<AiJobsDeps> = {}) {
  return {
    apiKey: vi.fn(() => "sk-test"),
    getSystemActor: vi.fn(async () => ok(system)),
    runJobsOnce: vi.fn<(options: RunJobsOnceOptions) => Promise<RunJobsOnceResult>>(async () => ({ ran: 1 })),
    handlers: vi.fn(async () => ({ generate })),
    after: vi.fn((task: () => Promise<void>) => void task()),
    ...over,
  } satisfies AiJobsDeps;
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

describe("runPendingAiJobs", () => {
  it("runs generate jobs only, as the system actor, within the 180 s budget and the 280 s deadline", async () => {
    const d = deps();
    expect(await runPendingAiJobs(d)).toBe(true);
    expect(d.runJobsOnce).toHaveBeenCalledWith({ actor: system, handlers: { generate }, budgetMs: INLINE_JOB_BUDGET_MS, deadlineMs: INLINE_JOB_DEADLINE_MS });
    expect(INLINE_JOB_BUDGET_MS).toBe(180_000);
    expect(INLINE_JOB_DEADLINE_MS).toBe(280_000);
    expect(Object.keys(vi.mocked(d.runJobsOnce).mock.calls[0]![0].handlers)).toEqual(["generate"]);
  });

  it("does nothing without ANTHROPIC_API_KEY (no test text on the hosted app)", async () => {
    const d = deps({ apiKey: vi.fn(() => undefined) });
    expect(await runPendingAiJobs(d)).toBe(false);
    expect(d.getSystemActor).not.toHaveBeenCalled();
    expect(d.runJobsOnce).not.toHaveBeenCalled();
  });

  it("does nothing when the environment is invalid", async () => {
    const d = deps({
      apiKey: vi.fn(() => {
        throw new Error("bad env");
      }),
    });
    expect(await runPendingAiJobs(d)).toBe(false);
    expect(d.runJobsOnce).not.toHaveBeenCalled();
  });

  it("runs at most once at a time per instance: a second trigger returns at once", async () => {
    let finish: () => void = () => undefined;
    const d = deps({
      runJobsOnce: vi.fn(
        () =>
          new Promise<RunJobsOnceResult>((resolve) => {
            finish = () => resolve({ ran: 0 });
          }),
      ),
    });
    const first = runPendingAiJobs(d);
    await vi.waitFor(() => expect(d.runJobsOnce).toHaveBeenCalledTimes(1));
    expect(await runPendingAiJobs(d)).toBe(false);
    expect(d.runJobsOnce).toHaveBeenCalledTimes(1);
    finish();
    expect(await first).toBe(true);
    // Free again once the first run is over.
    vi.mocked(d.runJobsOnce).mockResolvedValueOnce({ ran: 0 });
    expect(await runPendingAiJobs(d)).toBe(true);
    expect(d.runJobsOnce).toHaveBeenCalledTimes(2);
  });

  it("logs and swallows a missing system actor", async () => {
    const d = deps({ getSystemActor: vi.fn(async () => err({ code: "SYSTEM_ACTOR_MISSING", message: "no" })) });
    expect(await runPendingAiJobs(d)).toBe(false);
    expect(d.runJobsOnce).not.toHaveBeenCalled();
    expect(logged().map((l) => l.msg)).toContain("inline AI jobs: no system actor: SYSTEM_ACTOR_MISSING");
  });

  it("logs and swallows a throw, and frees the instance for the next trigger", async () => {
    const d = deps({ runJobsOnce: vi.fn(async () => Promise.reject(new Error("secret detail"))) });
    expect(await runPendingAiJobs(d)).toBe(false);
    expect(logged().map((l) => l.msg)).toContain("inline AI jobs threw");
    expect(JSON.stringify(logged())).not.toContain("secret detail");
    vi.mocked(d.runJobsOnce).mockResolvedValueOnce({ ran: 0 });
    expect(await runPendingAiJobs(d)).toBe(true);
  });
});

describe("kickAiJobs", () => {
  it("schedules a run after the response", async () => {
    const d = deps();
    kickAiJobs(d);
    expect(d.after).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(d.runJobsOnce).toHaveBeenCalledTimes(1));
  });

  it("never throws when it cannot schedule (outside a request)", () => {
    const d = deps({
      after: vi.fn(() => {
        throw new Error("outside a request scope");
      }),
    });
    expect(() => kickAiJobs(d)).not.toThrow();
    expect(d.runJobsOnce).not.toHaveBeenCalled();
    expect(logged().map((l) => l.msg)).toContain("inline AI jobs: could not schedule");
  });
});
