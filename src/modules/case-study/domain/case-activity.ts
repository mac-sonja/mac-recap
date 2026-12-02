import { z } from "zod";
import { CASE_STATUSES } from "@/shared/case-status";

/**
 * The `case_event` types the Dashboard's *Attività* shows: the milestones only (owner,
 * 2026-12-02), a case created and its status moves. The steps of filling a case in
 * (`case_details_updated`, and the material module's `details_saved`, `asset_uploaded`,
 * `asset_removed`) are left out, as are favourite toggles and deletes: noise in a feed.
 */
export const ACTIVITY_TYPES = ["case_created", "transition"] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** One line of *Attività*: what happened, when, who did it, and to which case. */
export const caseActivitySchema = z.object({
  id: z.uuid(),
  type: z.enum(ACTIVITY_TYPES),
  at: z.string(),
  data: z.record(z.string(), z.json()),
  /** The actor's display name; `null` for the system (the generation worker). */
  actorName: z.string().nullable(),
  case: z.object({ id: z.uuid(), name: z.string(), code: z.string(), status: z.enum(CASE_STATUSES) }),
});
export type CaseActivity = z.infer<typeof caseActivitySchema>;

/** How many events *Attività* reads at most. */
export const ACTIVITY_LIMIT = 100;
