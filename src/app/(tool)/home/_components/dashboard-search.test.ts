import { describe, expect, it } from "vitest";
import { matchItems, type SearchItem } from "./dashboard-search";

const items: SearchItem[] = [
  { id: "1", type: "case", title: "Stessa famiglia, tre modi", keywords: "Lumen Srl LUM-2026-01", href: "/a" },
  { id: "2", type: "client", title: "Lumen Srl", keywords: "LUM", href: "/b" },
  { id: "3", type: "collection", title: "Città e persone", href: "/c" },
];

describe("matchItems", () => {
  it("finds nothing for an empty query", () => {
    expect(matchItems(items, "  ")).toEqual([]);
  });

  it("matches titles and keywords, case and accents ignored", () => {
    expect(matchItems(items, "lumen").map((i) => i.id)).toEqual(["1", "2"]);
    expect(matchItems(items, "citta").map((i) => i.id)).toEqual(["3"]);
    expect(matchItems(items, "lum-2026").map((i) => i.id)).toEqual(["1"]);
  });

  it("needs every word to match", () => {
    expect(matchItems(items, "famiglia lumen").map((i) => i.id)).toEqual(["1"]);
    expect(matchItems(items, "famiglia città")).toEqual([]);
  });

  it("shows at most eight results", () => {
    const many = Array.from({ length: 12 }, (_, n) => ({ ...items[0], id: String(n) }));
    expect(matchItems(many, "famiglia")).toHaveLength(8);
  });
});
