// The web app's only way into the photo rendition entry (AD-10, amended 2026-12-02): on
// Vercel there is no always-on worker, so the web app makes photo previews itself, in the
// background of a request, through the same queue, lease and handler as the worker.
// Images only: the claim (`jobs_claim_image_renditions`) never returns a video's job, and
// `export` jobs stay with the worker too (ffmpeg and Playwright are not reached from here).
import { after } from "next/server";
import { getSystemActor, type Actor } from "@/modules/access";
import { runImageRenditionJobsOnce, type JobHandlers, type RunJobsOnceOptions, type RunJobsOnceResult } from "@/modules/jobs";
import { log } from "@/shared/log";
import type { Result } from "@/shared/result";

/** One inline run starts no job after this long (as for AI writing, src/server/ai-jobs.ts). */
export const INLINE_PHOTO_BUDGET_MS = 180_000;
/** At this point a running job is aborted and released, before the 300 s `maxDuration` of the triggering routes. */
export const INLINE_PHOTO_DEADLINE_MS = 280_000;

/** What an inline run uses, injected so tests need no database, sharp or Next.js request. */
export interface PhotoJobsDeps {
  getSystemActor: () => Promise<Result<Actor>>;
  runImageRenditionJobsOnce: (options: RunJobsOnceOptions) => Promise<RunJobsOnceResult>;
  /** The handlers run inline: `rendition` only. */
  handlers: () => Promise<JobHandlers>;
  /** `next/server` `after`: runs the callback once the response is sent. */
  after: (task: () => Promise<void>) => void;
}

// Wrapped, so a module is only touched when a run needs it.
const defaultDeps: PhotoJobsDeps = {
  getSystemActor: () => getSystemActor(),
  runImageRenditionJobsOnce: (options) => runImageRenditionJobsOnce(options),
  // Loaded on the first run only, so pages and actions never load sharp just to schedule one.
  handlers: async () => ({ rendition: (await import("@/modules/material/photo-worker")).photoRenditionHandler() }),
  after: (task) => after(task),
};

/** At most one inline photo run per server instance at a time. */
let running = false;

/**
 * Makes pending photo previews in this process as the `system` actor until none is
 * claimable or the budget has passed; returns at once when another run is in progress
 * here. Never throws; failures are logged with ids only. Resolves `true` when it ran
 * (even with no job to run).
 */
export async function runPendingPhotoJobs(overrides: Partial<PhotoJobsDeps> = {}): Promise<boolean> {
  const deps = { ...defaultDeps, ...overrides };
  if (running) return false;
  running = true;
  try {
    const actor = await deps.getSystemActor();
    if (!actor.ok) {
      log.error(`inline photo jobs: no system actor: ${actor.error.code}`);
      return false;
    }
    const { ran } = await deps.runImageRenditionJobsOnce({
      actor: actor.value,
      handlers: await deps.handlers(),
      budgetMs: INLINE_PHOTO_BUDGET_MS,
      deadlineMs: INLINE_PHOTO_DEADLINE_MS,
    });
    if (ran > 0) log.info(`inline photo jobs ran: ${ran}`, { actorId: actor.value.id });
    return true;
  } catch {
    log.error("inline photo jobs threw");
    return false;
  } finally {
    running = false;
  }
}

/**
 * Schedules `runPendingPhotoJobs` after the current response (Next.js `after()`), from an
 * action that just queued a photo's rendition or a page or listing still waiting on one.
 * Never throws and never delays the request.
 */
export function kickPhotoJobs(overrides: Partial<PhotoJobsDeps> = {}): void {
  const deps = { ...defaultDeps, ...overrides };
  try {
    deps.after(async () => {
      await runPendingPhotoJobs(overrides);
    });
  } catch {
    log.error("inline photo jobs: could not schedule");
  }
}
