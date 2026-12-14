import type { CollectionActivity, CollectionActivityType } from "@/modules/collection";
import { fill, it } from "@/shared/i18n/it";
import type { ActivityCardLine, CollectionActivityKind } from "../../_components/activity-card";

const KIND: Readonly<Record<CollectionActivityType, CollectionActivityKind>> = {
  collection_created: "created",
  collection_approved: "approved",
  collection_items_added: "itemsAdded",
  collection_items_removed: "itemsRemoved",
  collection_renamed: "renamed",
  collection_retagged: "retagged",
  collection_exported: "exported",
};

/** Kinds whose runs read as one line: repeating them says nothing new. */
const MERGED: ReadonlySet<CollectionActivityKind> = new Set(["renamed", "retagged", "exported"]);

/**
 * A raccolta's log as *Attività* lines (owner 2026-12-14, as a case's): one per event, newest
 * first, with `{name}` left in for the raccolta's name in bold. A run of renames, tag changes or
 * downloads by the same person becomes one line. Without a name (the system) the actor reads as the app.
 */
export function collectionActivityLines(events: readonly CollectionActivity[], name: string): ActivityCardLine[] {
  const lines: ActivityCardLine[] = [];
  let last = null as { kind: CollectionActivityKind; actor: string } | null;
  for (const event of events) {
    const kind = KIND[event.type];
    const actor = event.actorName ?? it.app.name;
    if (MERGED.has(kind) && last?.kind === kind && last.actor === actor) continue;
    last = { kind, actor };
    const template = fill(it.collections.detail.activity[kind], { actor, n: event.count, name: "{name}" });
    lines.push({ id: event.id, kind, template, caseName: name, at: event.at, href: null });
  }
  return lines;
}
