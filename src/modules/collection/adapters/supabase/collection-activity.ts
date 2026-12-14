import { log } from "@/shared/log";
import { err, ok, type Result } from "@/shared/result";
import { createSupabaseAdminClient } from "./admin";

/** The collection events its *Attività* shows (owner 2026-12-14): milestones, not every text or page edit. */
export const COLLECTION_ACTIVITY_TYPES = [
  "collection_created",
  "collection_approved",
  "collection_items_added",
  "collection_items_removed",
  "collection_renamed",
  "collection_retagged",
  "collection_exported",
] as const;
export type CollectionActivityType = (typeof COLLECTION_ACTIVITY_TYPES)[number];

/** One event of a collection's log, as its *Attività* reads it. */
export interface CollectionActivity {
  id: string;
  type: CollectionActivityType;
  at: string;
  /** Who did it; null for the `system` role (or a profile gone). */
  actorName: string | null;
  /** How many cases an add or remove moved; 0 otherwise. */
  count: number;
}

const isType = (type: string): type is CollectionActivityType => (COLLECTION_ACTIVITY_TYPES as readonly string[]).includes(type);

/** The newest `limit` milestone events of collection `collectionId`, newest first. */
export async function readCollectionActivity(
  collectionId: string,
  limit: number,
  client = createSupabaseAdminClient(),
): Promise<Result<CollectionActivity[]>> {
  const { data, error } = await client
    .from("collection_event")
    .select("id, type, at, data, actor:profile!collection_event_actor_id_fkey(display_name, role)")
    .eq("collection_id", collectionId)
    .in("type", [...COLLECTION_ACTIVITY_TYPES])
    .order("at", { ascending: false })
    .order("id", { ascending: true })
    .limit(limit);
  if (error) {
    log.error(`collection activity failed: ${error.code}`, { collectionId });
    return err({ code: "COLLECTION_ACTIVITY_LOOKUP_FAILED", message: "Could not read the activity." });
  }
  const rows = data as unknown as { id: string; type: string; at: string; data: unknown; actor: { display_name: string; role: string } | null }[];
  return ok(
    rows.flatMap((row) => {
      if (!isType(row.type)) return [];
      const d = (row.data ?? {}) as Record<string, unknown>;
      const moved = row.type === "collection_items_added" ? d.added : row.type === "collection_items_removed" ? d.removed : null;
      return [
        {
          id: row.id,
          type: row.type,
          at: row.at,
          actorName: row.actor === null || row.actor.role === "system" ? null : row.actor.display_name,
          count: Array.isArray(moved) ? moved.length : 0,
        },
      ];
    }),
  );
}
