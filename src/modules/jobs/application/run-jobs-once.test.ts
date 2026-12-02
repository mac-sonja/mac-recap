import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/modules/access";
import { JOB_ABORTED, JOB_FAILED, JOB_RENEW_EVERY_MS, JOB_SHUTDOWN_GRACE_MS, type Job, type JobHandlers, type JobOutcome } from "@/modules/jobs/domain/job";
import type { JobRepository } from "@/modules/jobs/ports/job-repository";
import { err, ok, type Result } from "@/shared/result";
import { makeRunJobsOnce, type JobLoopDeps } from "./run-loop";

const system: Actor = { id: "00000000-0000-4000-8000-0000000000aa", email: "s@x.invalid", displayName: "System", role: "system" };
const CASE_ID = "cccccccc-0000-4000-8000-000000000001";

let seq = 0;
function job(over: Partial<Job> = {}): Job {
  seq += 1;
  return {
    id: `aaaaaaaa-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    kind: "generate",
    subjectId: CASE_ID,
    inputHash: "h",
    payload: {},
    status: "running",
    attempts: 1,
    maxAttempts: 3,
    lockedUntil: "2026-12-02T10:10:00Z",
    error: null,
    createdAt: "2026-12-02T10:00:00Z",
    updatedAt: "2026-12-02T10:00:00Z",
    finishedAt: null,
    ...over,
  };
}

/** A repository whose claim hands out `queue` in order, then nothing. */
function fakeRepo(queue: Array<Result<Job | null>> = []) {
  const claims = [...queue];
  const handedOut = new Map(queue.flatMap((r) => (r.ok && r.value ? [[r.value.id, r.value] as const] : [])));
  return {
    enqueue: vi.fn<JobRepository["enqueue"]>(),
    claim: vi.fn<JobRepository["claim"]>(async () => claims.shift() ?? ok(null)),
    renew: vi.fn<JobRepository["renew"]>(async () => ok(true)),
    finish: vi.fn<JobRepository["finish"]>(async () => ok(true)),
    fail: vi.fn<JobRepository["fail"]>(async (lease, { retryable, error }) =>
      ok({
        ...(handedOut.get(lease.id) ?? job({ id: lease.id })),
        attempts: lease.attempts,
        status: retryable && lease.attempts < 3 ? "queued" : "failed",
        error,
      }),
    ),
    release: vi.fn<JobRepository["release"]>(async () => ok(true)),
    listBySubject: vi.fn<JobRepository["listBySubject"]>(),
    liveSubjects: vi.fn<JobRepository["liveSubjects"]>(),
  };
}

function setup(repo: ReturnType<typeof fakeRepo>, over: Partial<JobLoopDeps> = {}) {
  const deps: JobLoopDeps = {
    jobs: repo,
    authorize: vi.fn(() => ok(undefined)),
    recordEvent: vi.fn(async () => ok({})),
    ...over,
  };
  return { deps, runJobsOnce: makeRunJobsOnce(deps) };
}

const ok_ = (): JobOutcome => ok(undefined);

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("runJobsOnce", () => {
  it("claims only the handlers' kinds, runs each job and stops when none is claimable", async () => {
    const a = job();
    const b = job();
    const repo = fakeRepo([ok(a), ok(b)]);
    const run = vi.fn<(job: Job) => Promise<JobOutcome>>(async () => ok_());
    const { deps, runJobsOnce } = setup(repo);
    const result = await runJobsOnce({ actor: system, handlers: { generate: { run } }, budgetMs: 240_000 });
    expect(result).toEqual({ ran: 2 });
    expect(repo.claim).toHaveBeenCalledTimes(3);
    expect(repo.claim).toHaveBeenCalledWith(["generate"]);
    expect(deps.authorize).toHaveBeenCalledWith(system, "job work");
    expect(run.mock.calls.map(([j]) => j.id)).toEqual([a.id, b.id]);
    expect(repo.finish.mock.calls.map(([lease]) => lease.id)).toEqual([a.id, b.id]);
  });

  it("returns at once with nothing claimable", async () => {
    const repo = fakeRepo();
    const { runJobsOnce } = setup(repo);
    expect(await runJobsOnce({ actor: system, handlers: { generate: { run: async () => ok_() } }, budgetMs: 1000 })).toEqual({ ran: 0 });
    expect(repo.claim).toHaveBeenCalledTimes(1);
  });

  it("never starts a job after the budget: 3 queued, 2 take 130 s each, the third is left queued", async () => {
    let clock = 0;
    const repo = fakeRepo([ok(job()), ok(job()), ok(job())]);
    const run = vi.fn(async () => {
      clock += 130_000;
      return ok_();
    });
    const { runJobsOnce } = setup(repo, { now: () => clock });
    const result = await runJobsOnce({ actor: system, handlers: { generate: { run } }, budgetMs: 240_000 });
    expect(result).toEqual({ ran: 2 });
    expect(run).toHaveBeenCalledTimes(2);
    expect(repo.claim).toHaveBeenCalledTimes(2);
  });

  it("stops on a claim error without throwing", async () => {
    const repo = fakeRepo([err({ code: "JOB_LOOKUP_FAILED", message: "down" })]);
    const { runJobsOnce } = setup(repo);
    expect(await runJobsOnce({ actor: system, handlers: { generate: { run: async () => ok_() } }, budgetMs: 1000 })).toEqual({ ran: 0 });
    repo.claim.mockImplementationOnce(async () => {
      throw new Error("network");
    });
    expect(await runJobsOnce({ actor: system, handlers: { generate: { run: async () => ok_() } }, budgetMs: 1000 })).toEqual({ ran: 0 });
  });

  it("records a failed attempt with backoff, so the job is retried later", async () => {
    const j = job({ attempts: 1 });
    const repo = fakeRepo([ok(j)]);
    const { deps, runJobsOnce } = setup(repo);
    await runJobsOnce({
      actor: system,
      handlers: { generate: { run: async () => err({ code: "AI_DOWN", message: "x" }) } },
      budgetMs: 1000,
    });
    expect(repo.fail).toHaveBeenCalledWith({ id: j.id, attempts: 1 }, expect.objectContaining({ retryable: true, retryAfterMs: expect.any(Number) }));
    expect(deps.recordEvent).not.toHaveBeenCalled();
  });

  it("on the last attempt writes job_failed and calls onPermanentFailure, as the loop does", async () => {
    const j = job({ attempts: 3 });
    const repo = fakeRepo([ok(j)]);
    const onPermanentFailure = vi.fn(async () => undefined);
    const handlers: JobHandlers = {
      generate: { run: async () => { throw new Error("boom"); }, caseIdOf: () => CASE_ID, onPermanentFailure },
    };
    const { deps, runJobsOnce } = setup(repo);
    await runJobsOnce({ actor: system, handlers, budgetMs: 1000 });
    expect(deps.recordEvent).toHaveBeenCalledWith(system, {
      caseId: CASE_ID,
      type: JOB_FAILED,
      data: { jobId: j.id, kind: "generate", code: "HANDLER_THREW" },
    });
    expect(onPermanentFailure).toHaveBeenCalledWith(expect.objectContaining({ id: j.id, status: "failed" }));
  });

  it("reports a job whose lease expired on its last attempt (claimed as failed) and goes on", async () => {
    const dead = job({ status: "failed", attempts: 3, error: { code: "LEASE_EXPIRED", message: "x" } });
    const repo = fakeRepo([ok(dead)]);
    const run = vi.fn(async () => ok_());
    const { deps, runJobsOnce } = setup(repo);
    const result = await runJobsOnce({ actor: system, handlers: { generate: { run, caseIdOf: () => CASE_ID } }, budgetMs: 1000 });
    expect(result).toEqual({ ran: 1 });
    expect(run).not.toHaveBeenCalled();
    expect(deps.recordEvent).toHaveBeenCalledWith(system, expect.objectContaining({ type: JOB_FAILED }));
  });

  it("renews the lease while the handler runs and discards the outcome once the lease is lost", async () => {
    vi.useFakeTimers();
    const j = job();
    const repo = fakeRepo([ok(j)]);
    repo.renew.mockImplementation(async () => ok(false));
    let signal: AbortSignal | undefined;
    const run = vi.fn(
      (_job: Job, s: AbortSignal) =>
        new Promise<JobOutcome>((resolve) => {
          signal = s;
          s.addEventListener("abort", () => resolve(err({ code: "ABORTED", message: "aborted" })));
        }),
    );
    const { runJobsOnce } = setup(repo);
    const done = runJobsOnce({ actor: system, handlers: { generate: { run } }, budgetMs: 240_000 });
    await vi.advanceTimersByTimeAsync(JOB_RENEW_EVERY_MS);
    expect(repo.renew).toHaveBeenCalledWith({ id: j.id, attempts: 1 });
    expect(signal?.aborted).toBe(true);
    await done;
    expect(repo.finish).not.toHaveBeenCalled();
    expect(repo.fail).not.toHaveBeenCalled();
  });

  describe("deadline", () => {
    it("aborts the running handler at the deadline and releases its job (attempt given back), starting no other", async () => {
      vi.useFakeTimers();
      const j = job();
      const repo = fakeRepo([ok(j), ok(job())]);
      let signal: AbortSignal | undefined;
      const run = vi.fn(
        (_job: Job, s: AbortSignal) =>
          new Promise<JobOutcome>((resolve) => {
            signal = s;
            s.addEventListener("abort", () => resolve(err({ code: JOB_ABORTED, message: "aborted" })));
          }),
      );
      const { runJobsOnce } = setup(repo);
      let result: unknown;
      void runJobsOnce({ actor: system, handlers: { generate: { run } }, budgetMs: 180_000, deadlineMs: 280_000 }).then((r) => (result = r));
      await vi.advanceTimersByTimeAsync(280_000 - 1);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(signal?.aborted).toBe(true);
      expect(result).toEqual({ ran: 1 });
      expect(repo.release).toHaveBeenCalledExactlyOnceWith({ id: j.id, attempts: 1 });
      expect(repo.fail).not.toHaveBeenCalled();
      expect(repo.finish).not.toHaveBeenCalled();
      expect(run).toHaveBeenCalledTimes(1);
      expect(repo.claim).toHaveBeenCalledTimes(1);
    });

    it("releases the job after the 10 s grace when the handler ignores the abort", async () => {
      vi.useFakeTimers();
      const j = job();
      const repo = fakeRepo([ok(j)]);
      const run = vi.fn(() => new Promise<JobOutcome>(() => undefined));
      const { runJobsOnce } = setup(repo);
      let done = false;
      void runJobsOnce({ actor: system, handlers: { generate: { run } }, budgetMs: 180_000, deadlineMs: 280_000 }).then(() => (done = true));
      await vi.advanceTimersByTimeAsync(280_000);
      expect(repo.release).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(JOB_SHUTDOWN_GRACE_MS);
      expect(done).toBe(true);
      expect(repo.release).toHaveBeenCalledExactlyOnceWith({ id: j.id, attempts: 1 });
      expect(repo.fail).not.toHaveBeenCalled();
    });

    it("changes nothing when the jobs finish before the deadline", async () => {
      const repo = fakeRepo([ok(job())]);
      const { runJobsOnce } = setup(repo);
      expect(await runJobsOnce({ actor: system, handlers: { generate: { run: async () => ok_() } }, budgetMs: 180_000, deadlineMs: 280_000 })).toEqual({ ran: 1 });
      expect(repo.finish).toHaveBeenCalledTimes(1);
      expect(repo.release).not.toHaveBeenCalled();
    });
  });

  it("does not run the handler when job work is not authorized", async () => {
    const repo = fakeRepo([ok(job())]);
    const run = vi.fn(async () => ok_());
    const { runJobsOnce } = setup(repo, { authorize: () => err({ code: "FORBIDDEN", message: "no" }) });
    await runJobsOnce({ actor: system, handlers: { generate: { run } }, budgetMs: 1000 });
    expect(run).not.toHaveBeenCalled();
    expect(repo.fail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ retryable: false }));
  });
});
