// The web app's only way into the generation worker entry (AD-10, amended 2026-12-02):
// on Vercel there is no always-on worker, so the web app runs queued `generate` jobs
// itself, in the background of a request, through the same queue, lease and handler
// as the worker. Never `rendition` or `export` (sharp, ffmpeg, Playwright stay in the worker).
import { after } from "next/server";
import { getSystemActor, type Actor } from "@/modules/access";
import { runJobsOnce, type JobHandlers, type RunJobsOnceOptions, type RunJobsOnceResult } from "@/modules/jobs";
import { getEnv } from "@/shared/env";
import { log } from "@/shared/log";
import type { Result } from "@/shared/result";

/** One inline run starts no job after this long. */
export const INLINE_JOB_BUDGET_MS = 180_000;
/**
 * At this point a job still running is aborted and released (attempt given back), so it is
 * claimable again at once rather than after its 10-minute lease: the routes that trigger a run
 * allow `maxDuration = 300`, and the release gets up to 10 s more before the host stops it.
 */
export const INLINE_JOB_DEADLINE_MS = 280_000;

/** What an inline run uses, injected so tests need no database, AI or Next.js request. */
export interface AiJobsDeps {
  apiKey: () => string | undefined;
  getSystemActor: () => Promise<Result<Actor>>;
  runJobsOnce: (options: RunJobsOnceOptions) => Promise<RunJobsOnceResult>;
  /** The handlers run inline: `generate` only. */
  handlers: () => Promise<JobHandlers>;
  /** `next/server` `after`: runs the callback once the response is sent. */
  after: (task: () => Promise<void>) => void;
}

// Wrapped, so a module is only touched when a run needs it.
const defaultDeps: AiJobsDeps = {
  apiKey: () => getEnv().ANTHROPIC_API_KEY,
  getSystemActor: () => getSystemActor(),
  runJobsOnce: (options) => runJobsOnce(options),
  // Loaded on the first run only, so pages and actions never load the AI SDK just to schedule one.
  handlers: async () => ({ generate: (await import("@/modules/generation/worker")).generateHandler() }),
  after: (task) => after(task),
};

/** At most one inline run per server instance at a time. */
let running = false;

/**
 * Runs pending `generate` jobs in this process as the `system` actor until none is
 * claimable or the budget has passed. Only with `ANTHROPIC_API_KEY` set (no test text on
 * the hosted app); returns at once when another run is in progress here. Never throws;
 * failures are logged with ids only. Resolves `true` when it ran (even with no job to run).
 */
export async function runPendingAiJobs(overrides: Partial<AiJobsDeps> = {}): Promise<boolean> {
  const deps = { ...defaultDeps, ...overrides };
  if (running) return false;
  running = true;
  try {
    let apiKey: string | undefined;
    try {
      apiKey = deps.apiKey();
    } catch {
      log.error("inline AI jobs: invalid environment");
      return false;
    }
    if (apiKey === undefined) return false;
    const actor = await deps.getSystemActor();
    if (!actor.ok) {
      log.error(`inline AI jobs: no system actor: ${actor.error.code}`);
      return false;
    }
    const { ran } = await deps.runJobsOnce({ actor: actor.value, handlers: await deps.handlers(), budgetMs: INLINE_JOB_BUDGET_MS, deadlineMs: INLINE_JOB_DEADLINE_MS });
    if (ran > 0) log.info(`inline AI jobs ran: ${ran}`, { actorId: actor.value.id });
    return true;
  } catch {
    log.error("inline AI jobs threw");
    return false;
  } finally {
    running = false;
  }
}

/**
 * Schedules `runPendingAiJobs` after the current response (Next.js `after()`), from a server
 * action that just queued a `generate` job or a page showing a subject being generated.
 * Never throws and never delays the request.
 */
export function kickAiJobs(overrides: Partial<AiJobsDeps> = {}): void {
  const deps = { ...defaultDeps, ...overrides };
  try {
    deps.after(async () => {
      await runPendingAiJobs(overrides);
    });
  } catch {
    log.error("inline AI jobs: could not schedule");
  }
}
