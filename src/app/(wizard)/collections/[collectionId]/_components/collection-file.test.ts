import { describe, expect, it } from "vitest";
import type { Page } from "@/modules/generation";
import {
  applySummaryEdits,
  BRAND_INTRO_KEY,
  BRAND_OUTRO_KEY,
  BRAND_PAGES,
  BRAND_PART_ID,
  BRAND_PART_KEY,
  BRAND_TEMPLATE,
  BRAND_TITLE_ELEMENT_ID,
  FORMAT_IDS,
  type FormatId,
} from "@/modules/rendering";
import {
  collectionSegments,
  EMPTY_VALUES,
  freeTextIn,
  isPostStale,
  matchesTags,
  NO_POST,
  NO_EDITS,
  originalText,
  partOfKey,
  partPagesOf,
  shownPagesOfPart,
  showsSummary,
  summaryPartKey,
  withCaseMoved,
  withAllTextsRestored,
  withGroupMoved,
  type CollectionGroup,
  type PartPages,
  type ViewEdits,
} from "./collection-file";

const page = (pageKey: string, role: string): Page => ({ pageKey, name: pageKey, role, section: "output", blocks: [] }) as unknown as Page;

/** A document with the same pages in every format. */
function part(pages: Page[]): PartPages {
  return {
    template: "mac-case@1",
    formats: Object.fromEntries(FORMAT_IDS.map((id) => [id, pages])) as unknown as Record<FormatId, readonly Page[]>,
    values: EMPTY_VALUES,
  };
}
const casePart = (id: string) => part([page(`${id}-intro`, "intro"), page(`${id}-body`, "body"), page("closing", "outro")]);
const introPart = () => part([page("hello", "intro"), page("bye", "outro")]);

const group = (clientId: string, cases: string[], intro: PartPages | null, unavailable: string[] = []): CollectionGroup => ({
  clientId,
  clientName: clientId.toUpperCase(),
  intro,
  cases: cases.map((caseId) => ({ caseId, name: caseId, code: caseId.toUpperCase(), part: unavailable.includes(caseId) ? null : casePart(caseId) })),
});

/** The clients' runs, without MAC's pages around Presentazione (they have their own tests below). */
const own = <T extends { kind: string }>(segments: readonly T[]) => segments.filter((s) => s.kind !== "brand_intro" && s.kind !== "brand_outro");
const shape = (groups: CollectionGroup[], formatId: FormatId = "presentazione_16_9") =>
  own(collectionSegments(groups, formatId)).map((s) => `${s.key}:${s.pages.map((p) => p.pageKey.split("|")[1]).join(",")}`);

describe("a collection's pages (Story 5.10a)", () => {
  it("wraps a client with 2+ cases and an approved intro in its intro and closing, dropping the cases' own intros", () => {
    expect(shape([group("a", ["a1", "a2"], introPart()), group("b", ["b1"], introPart())])).toEqual([
      "client_intro:a:hello",
      "case:a1:a1-body,closing",
      "case:a2:a2-body,closing",
      "client_closing:a:bye",
      // B has one case: whole, with its own intro, and B's intro never shows.
      "case:b1:b1-intro,b1-body,closing",
    ]);
  });

  it("drops each case's own Chiusura in Carosello when wrapped", () => {
    expect(shape([group("a", ["a1", "a2"], introPart())], "carosello_1_1")).toEqual(["client_intro:a:hello", "case:a1:a1-body", "case:a2:a2-body", "client_closing:a:bye"]);
  });

  it("keeps each case whole without an approved intro", () => {
    expect(shape([group("a", ["a1", "a2"], null)])).toEqual(["case:a1:a1-intro,a1-body,closing", "case:a2:a2-intro,a2-body,closing"]);
  });

  it("lists a case with no approved revision where it sits, with no pages, and counts it out of the intro rule", () => {
    const segments = own(collectionSegments([group("a", ["a1", "a2"], introPart(), ["a2"])], "presentazione_16_9"));
    expect(segments.map((s) => `${s.key}:${s.kind}:${s.pages.length}`)).toEqual(["case:a1:case:3", "case:a2:unavailable:0"]);
  });

  it("prefixes page keys with their segment, so repeated keys stay unique", () => {
    const keys = collectionSegments([group("a", ["a1"], null), group("b", ["b1"], null)], "presentazione_16_9").flatMap((s) => s.pages.map((p) => p.pageKey));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("case:a1|closing");
    expect(keys).toContain("case:b1|closing");
  });

  it("moves a group, and a case only within its group", () => {
    const groups = [group("a", ["a1", "a2"], null), group("b", ["b1"], null)];
    expect(withGroupMoved(groups, "b", 0).map((g) => g.clientId)).toEqual(["b", "a"]);
    expect(withGroupMoved(groups, "a", 0)).toBe(groups);
    expect(withCaseMoved(groups, "a1", 1)[0]!.cases.map((c) => c.caseId)).toEqual(["a2", "a1"]);
    expect(withCaseMoved(groups, "a1", 5)[0]!.cases.map((c) => c.caseId)).toEqual(["a2", "a1"]);
    expect(withCaseMoved(groups, "b1", 0)).toBe(groups);
  });

  it("matches a candidate on a business line or its client's industry", () => {
    const candidate = { id: "x", name: "X", code: "X", clientName: "C", clientCode: "C", businessLines: ["video"] as const, industry: "moda" };
    expect(matchesTags(candidate, { businessLines: ["video"], industries: [] })).toBe(true);
    expect(matchesTags(candidate, { businessLines: [], industries: ["moda"] })).toBe(true);
    expect(matchesTags(candidate, { businessLines: ["branding"], industries: ["food"] })).toBe(false);
  });
});

describe("a collection's own edits over its pages (Story 5.11a)", () => {
  const F: FormatId = "presentazione_16_9";
  const textPage = (pageKey: string): Page =>
    ({
      pageKey,
      name: pageKey,
      role: "body",
      section: "output",
      blocks: [
        {
          blockId: "b1",
          elements: [
            { elementId: "free", type: "text", text: "Originale" },
            { elementId: "bound", type: "text", binding: { record: "client", field: "name" } },
          ],
        },
      ],
    }) as unknown as Page;
  const words = (p: Page, id: string) => freeTextIn(p, id);

  it("lays the collection's words over free texts only, never touching the revision's page", () => {
    const original = textPage("x");
    const groups = [{ clientId: "a", clientName: "A", intro: null, cases: [{ caseId: "a1", name: "a1", code: "A1", part: part([original]) }] }];
    const edits: ViewEdits = {
      ...NO_EDITS,
      texts: [
        { partKey: "case:a1", formatId: F, pageKey: "x", elementId: "free", text: "Mia", originalChanged: false },
        { partKey: "case:a1", formatId: F, pageKey: "x", elementId: "bound", text: "Mai", originalChanged: false },
      ],
    };
    const [segment] = own(collectionSegments(groups, F, edits));
    expect(words(segment!.pages[0]!, "free")).toBe("Mia");
    expect(freeTextIn(segment!.pages[0]!, "bound")).toBeNull();
    expect(words(original, "free")).toBe("Originale");
    // Another format keeps the original words.
    expect(words(collectionSegments(groups, "carosello_1_1", edits)[0]!.pages[0]!, "free")).toBe("Originale");
    // The same edits give the same page object (an untouched page keeps its drawing).
    expect(own(collectionSegments(groups, F, edits))[0]!.pages[0]).toBe(segment!.pages[0]);
  });

  it("orders a part's pages as saved and keeps hidden pages as entries, out of the pages shown", () => {
    const groups = [group("a", ["a1", "a2"], introPart())];
    const edits: ViewEdits = {
      ...NO_EDITS,
      orders: [{ partKey: "case:a1", formatId: F, pageKeys: ["closing", "a1-body", "a1-intro"] }],
      hidden: [{ partKey: "client_intro:a", formatId: F, pageKey: "bye" }],
    };
    const segments = collectionSegments(groups, F, edits);
    const a1 = segments.find((s) => s.key === "case:a1")!;
    expect(a1.pages.map((p) => p.pageKey)).toEqual(["case:a1|closing", "case:a1|a1-body"]);
    const closing = segments.find((s) => s.key === "client_closing:a")!;
    expect(closing.partKey).toBe("client_intro:a");
    expect(closing.pages).toEqual([]);
    expect(closing.entries.map((e) => [e.pageKey, e.hidden])).toEqual([["bye", true]]);
    expect(shownPagesOfPart(segments, "client_intro:a")).toBe(1);
  });

  it("never shows a part with no page: when every page it would show is hidden, it shows them", () => {
    // A1's body and closing hidden: shown whole it keeps its intro; wrapped, it would show none.
    const edits: ViewEdits = {
      ...NO_EDITS,
      hidden: ["a1-body", "closing"].map((pageKey) => ({ partKey: "case:a1", formatId: F, pageKey })),
    };
    const whole = collectionSegments([group("a", ["a1"], null)], F, edits).find((s) => s.key === "case:a1")!;
    expect(whole.pages.map((p) => p.pageKey)).toEqual(["case:a1|a1-intro"]);
    const wrapped = collectionSegments([group("a", ["a1", "a2"], introPart())], F, edits).find((s) => s.key === "case:a1")!;
    expect(wrapped.pages.map((p) => p.pageKey)).toEqual(["case:a1|a1-body", "case:a1|closing"]);
    expect(wrapped.entries.every((e) => !e.hidden)).toBe(true);
  });

  it("restores every text at once, in every part and format, and lists what to restore", () => {
    const text = (partKey: string, formatId: string, pageKey: string, elementId: string) => ({ partKey, formatId, pageKey, elementId, text: "x", originalChanged: false });
    const edits: ViewEdits = {
      texts: [text("case:a1", F, "a1-body", "e1"), text("case:a1", "carosello_1_1", "a1-body", "e1"), text(BRAND_PART_KEY, F, BRAND_INTRO_KEY, BRAND_TITLE_ELEMENT_ID)],
      hidden: [{ partKey: "case:a1", formatId: F, pageKey: "closing" }],
      orders: [{ partKey: "case:a1", formatId: F, pageKeys: ["closing", "a1-body", "a1-intro"] }],
    };
    const { edits: next, restores } = withAllTextsRestored(edits);
    expect(next).toEqual({ ...edits, texts: [] });
    expect(restores).toEqual([
      { partKey: "case:a1", formatId: F, pageKey: "a1-body", elementId: "e1" },
      { partKey: "case:a1", formatId: "carosello_1_1", pageKey: "a1-body", elementId: "e1" },
      { partKey: BRAND_PART_KEY, formatId: F, pageKey: BRAND_INTRO_KEY, elementId: BRAND_TITLE_ELEMENT_ID },
    ]);
    expect(withAllTextsRestored(NO_EDITS).restores).toEqual([]);
  });

  it("names a part from its key", () => {
    expect(partOfKey("case:a1")).toEqual({ kind: "case", id: "a1" });
    expect(partOfKey("client_intro:c-1")).toEqual({ kind: "client_intro", id: "c-1" });
    expect(partOfKey(BRAND_PART_KEY)).toEqual({ kind: "brand", id: BRAND_PART_ID });
  });
});

describe("MAC's pages in a collection", () => {
  const F: FormatId = "presentazione_16_9";
  const groups = () => [group("a", ["a1", "a2"], introPart()), group("b", ["b1"], null)];
  const title = (text: string) => ({ partKey: BRAND_PART_KEY, formatId: F, pageKey: BRAND_INTRO_KEY, elementId: BRAND_TITLE_ELEMENT_ID, text, originalChanged: false });

  it("open the file once and close it once, in Presentazione only", () => {
    const segments = collectionSegments(groups(), F);
    expect(segments.map((s) => s.kind)).toEqual(["brand_intro", "intro", "case", "case", "closing", "case", "brand_outro"]);
    const [intro, outro] = [segments[0]!, segments.at(-1)!];
    expect([intro.partKey, intro.template, intro.clientId]).toEqual([BRAND_PART_KEY, BRAND_TEMPLATE, ""]);
    expect(intro.pages.map((p) => p.pageKey)).toEqual([`brand_intro|${BRAND_INTRO_KEY}`]);
    expect(outro.pages.map((p) => p.pageKey)).toEqual([`brand_outro|${BRAND_OUTRO_KEY}`]);
    for (const formatId of ["carosello_1_1", "video_9_16"] as const) {
      expect(collectionSegments(groups(), formatId).some((s) => s.partKey === BRAND_PART_KEY)).toBe(false);
    }
    // No case with pages: nothing around nothing.
    expect(collectionSegments([group("a", ["a1"], null, ["a1"])], F).map((s) => s.kind)).toEqual(["unavailable"]);
  });

  it("take the collection's words for the title only; the original stays MAC's", () => {
    const segments = collectionSegments(groups(), F, { ...NO_EDITS, texts: [title("I nostri progetti")] });
    expect(freeTextIn(segments[0]!.pages[0]!, BRAND_TITLE_ELEMENT_ID)).toBe("I nostri progetti");
    expect(originalText(groups(), BRAND_PART_KEY, F, BRAND_INTRO_KEY, BRAND_TITLE_ELEMENT_ID)).toBe("Our projects");
    // The company's name is fixed markup, not a text of the page.
    expect(originalText(groups(), BRAND_PART_KEY, F, BRAND_OUTRO_KEY, BRAND_TITLE_ELEMENT_ID)).toBeNull();
    expect(partPagesOf(groups(), BRAND_PART_KEY)?.formats.presentazione_16_9).toEqual(BRAND_PAGES);
  });

  it("hide like any page: out of the shown pages, still an entry; never both", () => {
    const hidden = (keys: string[]): ViewEdits => ({ ...NO_EDITS, hidden: keys.map((pageKey) => ({ partKey: BRAND_PART_KEY, formatId: F, pageKey })) });
    const segments = collectionSegments(groups(), F, hidden([BRAND_INTRO_KEY]));
    expect(segments[0]!.pages).toEqual([]);
    expect(segments[0]!.entries.map((e) => [e.pageKey, e.hidden])).toEqual([[BRAND_INTRO_KEY, true]]);
    expect(shownPagesOfPart(segments, BRAND_PART_KEY)).toBe(1);
    const both = collectionSegments(groups(), F, hidden([BRAND_INTRO_KEY, BRAND_OUTRO_KEY]));
    expect(shownPagesOfPart(both, BRAND_PART_KEY)).toBe(2);
  });
});

describe("the collection's summary post (owner, 2026-12-01)", () => {
  const KEY = summaryPartKey("C1");
  const words = (elementId: string, text: string) =>
    ({
      pageKey: "intro",
      name: "Copertina",
      role: "intro",
      section: "intro",
      blocks: [{ blockId: "b", name: "B", background: { kind: "transparent" }, elements: [{ elementId, type: "text", style: "xl", text, provenance: "generated" }] }],
    }) as unknown as Page;
  const post = part([words("t1", "Titolo"), page("theme-1", "body"), page("closing", "outro")]);
  const summary = { partKey: KEY, part: post };
  const groups = [group("a", ["a1", "a2"], introPart())];

  it("replaces the cases in Video and Carosello only, with one `summary` run", () => {
    expect(showsSummary("presentazione_16_9")).toBe(false);
    expect(KEY).toBe("summary:c1");
    for (const formatId of ["carosello_1_1", "video_9_16"] as const) {
      const segments = collectionSegments(groups, formatId, NO_EDITS, summary);
      expect(segments.map((s) => [s.key, s.kind, s.partKey])).toEqual([["summary", "summary", KEY]]);
      expect(segments[0]!.pages.map((p) => p.pageKey)).toEqual(["summary|intro", "summary|theme-1", "summary|closing"]);
    }
    expect(collectionSegments(groups, "presentazione_16_9", NO_EDITS, summary).some((s) => s.kind === "summary")).toBe(false);
    // No post ready yet: nothing to draw.
    expect(collectionSegments(groups, "carosello_1_1", NO_EDITS, { partKey: KEY, part: null })).toEqual([]);
  });

  it("lays the collection's edits over it: words, order and hidden pages (never all of them)", () => {
    const F = "carosello_1_1";
    const edits: ViewEdits = {
      texts: [{ partKey: KEY, formatId: F, pageKey: "intro", elementId: "t1", text: "Mio titolo", originalChanged: false }],
      hidden: [{ partKey: KEY, formatId: F, pageKey: "theme-1" }],
      orders: [{ partKey: KEY, formatId: F, pageKeys: ["closing", "intro", "theme-1"] }],
    };
    const [run] = collectionSegments(groups, F, edits, summary);
    expect(run!.pages.map((p) => p.pageKey)).toEqual(["summary|closing", "summary|intro"]);
    expect(run!.entries.map((e) => [e.pageKey, e.hidden])).toEqual([
      ["closing", false],
      ["intro", false],
      ["theme-1", true],
    ]);
    expect(freeTextIn(run!.pages[1]!, "t1")).toBe("Mio titolo");
    expect(originalText(groups, KEY, F, "intro", "t1", post)).toBe("Titolo");
    expect(partOfKey(KEY)).toEqual({ kind: "summary", id: "c1" });
    expect(shownPagesOfPart([run!], KEY)).toBe(2);
    const allHidden: ViewEdits = { ...NO_EDITS, hidden: ["intro", "theme-1", "closing"].map((pageKey) => ({ partKey: KEY, formatId: F, pageKey })) };
    expect(collectionSegments(groups, F, allHidden, summary)[0]!.pages).toHaveLength(3);
  });

  it("shows the pages the Carosello export draws (one shared rule, `applySummaryEdits`)", () => {
    const F = "carosello_1_1";
    const edits: ViewEdits = {
      texts: [{ partKey: KEY, formatId: F, pageKey: "intro", elementId: "t1", text: "Mio titolo", originalChanged: false }],
      hidden: [{ partKey: KEY, formatId: F, pageKey: "theme-1" }],
      orders: [{ partKey: KEY, formatId: F, pageKeys: ["closing"] }],
    };
    const [run] = collectionSegments(groups, F, edits, summary);
    const file = applySummaryEdits(post.formats[F], KEY, F, edits);
    expect(run!.pages.map((p) => p.pageKey.slice("summary|".length))).toEqual(file.shown.map((p) => p.pageKey));
    expect(run!.pages.map((p) => freeTextIn(p, "t1"))).toEqual(file.shown.map((p) => freeTextIn(p, "t1")));
  });

  it("is stale once the collection's cases or tags changed since it was written; order doesn't count", () => {
    const tags = { businessLines: ["branding"], industries: ["moda"] };
    const ready = (caseIds: string[], t = tags) => ({ status: "ready" as const, part: post, source: { caseIds, tags: t } });
    expect(isPostStale(ready(["A2", "a1"]), groups, tags)).toBe(false);
    expect(isPostStale(ready(["a1"]), groups, tags)).toBe(true);
    expect(isPostStale(ready(["a1", "a2"], { ...tags, industries: ["food"] }), groups, tags)).toBe(true);
    expect(isPostStale(NO_POST, groups, tags)).toBe(false);
  });
});
