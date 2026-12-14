import { describe, expect, it } from "vitest";
import type { CollectionActivity } from "@/modules/collection";
import { collectionActivityLines } from "./activity-lines";

const event = (n: number, over: Partial<CollectionActivity>): CollectionActivity => ({
  id: `e${n}`,
  type: "collection_created",
  at: `2026-12-14T1${n}:00:00Z`,
  actorName: "Sonja Castillo",
  count: 0,
  ...over,
});

describe("collectionActivityLines (owner 2026-12-14)", () => {
  it("phrases each milestone, merges a run of tag changes by one person, and counts moved cases", () => {
    const lines = collectionActivityLines(
      [
        event(5, { type: "collection_retagged" }),
        event(4, { type: "collection_retagged" }),
        event(3, { type: "collection_items_added", count: 2 }),
        event(2, { type: "collection_approved", actorName: null }),
        event(1, {}),
      ],
      "Pitch",
    );
    expect(lines.map((l) => [l.kind, l.template, l.caseName])).toEqual([
      ["retagged", "Sonja Castillo ha cambiato i tag di {name}.", "Pitch"],
      ["itemsAdded", "Sonja Castillo ha aggiunto 2 case a {name}.", "Pitch"],
      ["approved", "MAC Recap ha approvato {name}.", "Pitch"],
      ["created", "Sonja Castillo ha creato {name}.", "Pitch"],
    ]);
    expect(lines.every((l) => l.href === null)).toBe(true);
  });
});
