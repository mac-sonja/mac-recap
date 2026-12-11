import { describe, expect, it } from "vitest";
import type { CaseStudyDocument, Page } from "@/modules/generation";
import {
  applyCollectionEdits,
  applySummaryEdits,
  BRAND_INTRO,
  BRAND_INTRO_KEY,
  BRAND_OUTRO,
  BRAND_OUTRO_KEY,
  BRAND_PART_ID,
  BRAND_PART_KEY,
  BRAND_TITLE_ELEMENT_ID,
  collectionPartKey,
  freeTextIn,
  NO_COLLECTION_EDITS,
  orderedPages,
  wordedPage,
  type CollectionEditSet,
  type ComposePart,
  type FormatId,
} from "@/modules/rendering";

const P: FormatId = "presentazione_16_9";
const C: FormatId = "carosello_1_1";

const text = (elementId: string, words: string) => ({ elementId, type: "text", style: "body", text: words, provenance: "user" });
const bound = (elementId: string) => ({ elementId, type: "text", style: "body", binding: "client.name", provenance: "user" });

/** A page with a free text `title`, a bound text `name`, and a free text `deep` inside a row inside a Testi group. */
function page(pageKey: string, role: string): Page {
  return {
    pageKey,
    name: pageKey,
    role,
    section: "output",
    blocks: [
      {
        blockId: `${pageKey}-b`,
        elements: [
          text("title", `Titolo ${pageKey}`),
          bound("name"),
          { elementId: "group", type: "text_group", align: "top", items: [{ elementId: "row", type: "row", items: [text("deep", `Profondo ${pageKey}`)] }] },
        ],
      },
    ],
  } as unknown as Page;
}

const doc = (kind: "case_history" | "client_intro", pages: Page[]): CaseStudyDocument =>
  ({ schemaVersion: 2, kind, template: "mac-case@1", formats: { [P]: { pages }, [C]: { pages } } }) as unknown as CaseStudyDocument;

const VALUES = {
  client: { name: "", sector: "", description: "", logoUrl: null, results: [], testimonial: null },
  case: { name: "", title: "", year: null, services: [], results: [], testimonial: null },
};

/** Case `id` of client `client`: an intro page, two body pages and a closing. */
const casePart = (id: string, client = "k1"): ComposePart => ({
  kind: "case_history",
  caseId: id,
  clientId: client,
  doc: doc("case_history", [page(`${id}-intro`, "intro"), page(`${id}-1`, "body"), page(`${id}-2`, "body"), page(`${id}-end`, "outro")]),
  assets: {},
  values: VALUES,
});
const introPart = (client = "k1"): ComposePart => ({
  kind: "client_intro",
  clientId: client,
  doc: doc("client_intro", [page("hello", "intro"), page("bye", "outro")]),
  assets: {},
  values: VALUES,
});

const edits = (over: Partial<CollectionEditSet>): CollectionEditSet => ({ ...NO_COLLECTION_EDITS, ...over });
const keys = (file: { segments: readonly { pages: readonly Page[] }[] }) => file.segments.flatMap((s) => s.pages.map((p) => p.pageKey));
/** The parts' own page keys: without MAC's pages around a Presentazione file (they have their own tests below). */
const own = (file: { segments: readonly { pages: readonly Page[] }[] }) => keys(file).filter((key) => !key.startsWith("mac-brand-"));
/** A run of the file by its key. */
const run = (file: { segments: readonly { key: string; pages: readonly Page[] }[] }, key: string) => file.segments.find((s) => s.key === key)!;
const pagesOf = (part: ComposePart, formatId: FormatId) => (part.doc.formats as Record<string, { pages: Page[] }>)[formatId]!.pages;

describe("applyCollectionEdits (Story 5.11b)", () => {
  it("leaves everything as it is with no edits: same pages, same objects, nothing effective", () => {
    const parts = [casePart("a")];
    const applied = applyCollectionEdits(parts, P, NO_COLLECTION_EDITS);
    expect(own(applied.file)).toEqual(["a-intro", "a-1", "a-2", "a-end"]);
    expect(run(applied.file, "case:a").pages[1]).toBe(pagesOf(parts[0]!, P)[1]);
    expect(applied.effective).toEqual([]);
  });

  it("puts the collection's words on free texts only, inside groups and rows too, in that format only", () => {
    const parts = [casePart("a")];
    const original = structuredClone(parts[0]!.doc);
    const applied = applyCollectionEdits(
      parts,
      P,
      edits({
        texts: [
          { partKey: "case:a", formatId: P, pageKey: "a-1", elementId: "title", text: "Nuovo titolo" },
          { partKey: "case:a", formatId: P, pageKey: "a-1", elementId: "deep", text: "Nuovo profondo" },
          { partKey: "case:a", formatId: P, pageKey: "a-1", elementId: "name", text: "Non un campo" },
          { partKey: "case:a", formatId: C, pageKey: "a-2", elementId: "title", text: "Solo Carosello" },
        ],
      }),
    );
    const edited = run(applied.file, "case:a").pages[1]!;
    expect(freeTextIn(edited, "title")).toBe("Nuovo titolo");
    expect(freeTextIn(edited, "deep")).toBe("Nuovo profondo");
    expect(JSON.stringify(edited)).toContain('"binding":"client.name"');
    expect(JSON.stringify(edited)).not.toContain("Non un campo");
    expect(freeTextIn(run(applied.file, "case:a").pages[2]!, "title")).toBe("Titolo a-2");
    // The originals are never changed.
    expect(parts[0]!.doc).toEqual(original);
    // Carosello: the Carosello edit only.
    const carosello = applyCollectionEdits(parts, C, edits({ texts: [{ partKey: "case:a", formatId: P, pageKey: "a-1", elementId: "title", text: "X" }] }));
    expect(freeTextIn(carosello.file.segments[0]!.pages[1]!, "title")).toBe("Titolo a-1");
    expect(applied.effective).toEqual([
      { partKey: "case:a", texts: [["a-1", "deep", "Nuovo profondo"], ["a-1", "title", "Nuovo titolo"]], hidden: [], order: null },
    ]);
  });

  it("keeps the collection's words when the original changed since", () => {
    // The edit was saved against "Titolo a-1"; the case was updated since and its page now says otherwise.
    const part = casePart("a");
    const updated = pagesOf(part, P).map((p) => (p.pageKey === "a-1" ? wordedPage(p, [{ elementId: "title", text: "Titolo aggiornato" }]) : p));
    const changed: ComposePart = { ...part, doc: { ...part.doc, formats: { ...part.doc.formats, [P]: { pages: updated } } } as CaseStudyDocument };
    expect(freeTextIn(pagesOf(changed, P)[1]!, "title")).toBe("Titolo aggiornato");
    const applied = applyCollectionEdits([changed], P, edits({ texts: [{ partKey: "case:a", formatId: P, pageKey: "a-1", elementId: "title", text: "Titolo a-1" }] }));
    expect(freeTextIn(run(applied.file, "case:a").pages[1]!, "title")).toBe("Titolo a-1");
    expect(applied.effective).toEqual([{ partKey: "case:a", texts: [["a-1", "title", "Titolo a-1"]], hidden: [], order: null }]);
  });

  it("follows the saved order first, then any page it doesn't name in the document's order", () => {
    const parts = [casePart("a")];
    const applied = applyCollectionEdits(parts, P, edits({ orders: [{ partKey: "case:a", formatId: P, pageKeys: ["a-2", "gone", "a-1"] }] }));
    expect(own(applied.file)).toEqual(["a-2", "a-1", "a-intro", "a-end"]);
    expect(applied.effective).toEqual([{ partKey: "case:a", texts: [], hidden: [], order: ["a-2", "a-1", "a-intro", "a-end"] }]);
    expect(orderedPages(pagesOf(parts[0]!, P), "case:A", P, { orders: [{ partKey: "case:a", formatId: P, pageKeys: ["a-end"] }] }).map((p) => p.pageKey)).toEqual([
      "a-end",
      "a-intro",
      "a-1",
      "a-2",
    ]);
  });

  it("leaves hidden pages out of the file, page numbers running on", () => {
    const parts = [casePart("a"), casePart("b", "k2")];
    const applied = applyCollectionEdits(parts, C, edits({ hidden: [{ partKey: "case:a", formatId: C, pageKey: "a-1" }] }));
    expect(keys(applied.file)).toEqual(["a-intro", "a-2", "a-end", "b-intro", "b-1", "b-2", "b-end"]);
    expect(applied.file.segments[1]!.startPage).toBe(4);
    // The page still lays it out, as a strip.
    expect(keys(applied.composed)).toContain("a-1");
    expect([...applied.hidden.get("case:a")!]).toEqual(["a-1"]);
    expect(applied.effective).toEqual([{ partKey: "case:a", texts: [], hidden: ["a-1"], order: null }]);
    // Hidden in Carosello only: Presentazione keeps it.
    expect(keys(applyCollectionEdits(parts, P, edits({ hidden: [{ partKey: "case:a", formatId: C, pageKey: "a-1" }] })).file)).toContain("a-1");
  });

  it("matches a client intro's edits by its client: its pages hidden, its words changed", () => {
    const parts = [introPart(), casePart("a"), casePart("b")];
    const applied = applyCollectionEdits(
      parts,
      P,
      edits({
        hidden: [{ partKey: "client_intro:K1", formatId: P, pageKey: "hello" }],
        texts: [{ partKey: "client_intro:k1", formatId: P, pageKey: "bye", elementId: "title", text: "Arrivederci" }],
      }),
    );
    expect(own(applied.file)).toEqual(["a-1", "a-2", "a-end", "b-1", "b-2", "b-end", "bye"]);
    expect(freeTextIn(run(applied.file, "client_closing:k1").pages[0]!, "title")).toBe("Arrivederci");
    expect(collectionPartKey(parts[0]!)).toBe("client_intro:k1");
    expect(applied.effective.map((e) => e.partKey)).toEqual(["client_intro:k1"]);
  });

  it("ignores a part's hides when every page it would show is hidden (never zero pages)", () => {
    // Wrapped by its client's intro, case a shows a-1, a-2 and a-end; its own intro page isn't shown.
    const parts = [introPart(), casePart("a"), casePart("b")];
    const hideAll = edits({ hidden: ["a-1", "a-2", "a-end"].map((pageKey) => ({ partKey: "case:a", formatId: P, pageKey })) });
    const applied = applyCollectionEdits(parts, P, hideAll);
    expect(own(applied.file)).toEqual(["hello", "a-1", "a-2", "a-end", "b-1", "b-2", "b-end", "bye"]);
    expect(applied.hidden.get("case:a")!.size).toBe(0);
    expect(applied.effective).toEqual([]);
    // Hiding its own intro page (not shown when wrapped) as well counts the same.
    const withIntro = edits({ hidden: [...hideAll.hidden, { partKey: "case:a", formatId: P, pageKey: "a-intro" }] });
    expect(keys(applyCollectionEdits(parts, P, withIntro).file)).toContain("a-1");
    // An intro with both its pages hidden keeps them.
    const intro = edits({ hidden: ["hello", "bye"].map((pageKey) => ({ partKey: "client_intro:k1", formatId: P, pageKey })) });
    expect(own(applyCollectionEdits(parts, P, intro).file)).toEqual(["hello", "a-1", "a-2", "a-end", "b-1", "b-2", "b-end", "bye"]);
  });

  it("counts as effective only what changes the file", () => {
    const parts = [introPart(), casePart("a"), casePart("b")];
    const applied = applyCollectionEdits(
      parts,
      P,
      edits({
        // Words on a page not shown (a's own intro, wrapped), and the original's own words.
        texts: [
          { partKey: "case:a", formatId: P, pageKey: "a-intro", elementId: "title", text: "Nascosto" },
          { partKey: "case:a", formatId: P, pageKey: "a-1", elementId: "title", text: "Titolo a-1" },
        ],
        // A page not shown.
        hidden: [{ partKey: "case:a", formatId: P, pageKey: "a-intro" }],
        // An order that only moves a page not shown.
        orders: [{ partKey: "case:b", formatId: P, pageKeys: ["b-1", "b-intro", "b-2", "b-end"] }],
      }),
    );
    expect(applied.effective).toEqual([]);
  });
});

describe("applyCollectionEdits, MAC's pages (Presentazione)", () => {
  const title = (text: string, formatId: FormatId = P) => ({ partKey: BRAND_PART_KEY, formatId, pageKey: BRAND_INTRO_KEY, elementId: BRAND_TITLE_ELEMENT_ID, text });

  it("opens and closes the file with them, as they are with no edit", () => {
    const applied = applyCollectionEdits([casePart("a")], P, NO_COLLECTION_EDITS);
    expect(keys(applied.file)).toEqual([BRAND_INTRO_KEY, "a-intro", "a-1", "a-2", "a-end", BRAND_OUTRO_KEY]);
    expect(run(applied.file, "brand_intro").pages[0]).toBe(BRAND_INTRO);
    expect(applied.brand).toEqual([BRAND_INTRO, BRAND_OUTRO]);
    expect(BRAND_PART_KEY).toBe(`brand:${BRAND_PART_ID}`);
    expect(collectionPartKey({ kind: "brand" })).toBe(BRAND_PART_KEY);
  });

  it("takes the collection's words for the title only, in this collection's file only", () => {
    const applied = applyCollectionEdits(
      [casePart("a")],
      P,
      edits({ texts: [title("I nostri progetti"), { ...title("Men"), elementId: "4d414300-0000-4000-8000-0000000000ff" }, { ...title("Altro"), pageKey: BRAND_OUTRO_KEY }] }),
    );
    expect(freeTextIn(run(applied.file, "brand_intro").pages[0]!, BRAND_TITLE_ELEMENT_ID)).toBe("I nostri progetti");
    expect(freeTextIn(applied.brand[0]!, BRAND_TITLE_ELEMENT_ID)).toBe("I nostri progetti");
    expect(applied.brand[1]).toEqual(BRAND_OUTRO);
    // The constants never change.
    expect(freeTextIn(BRAND_INTRO, BRAND_TITLE_ELEMENT_ID)).toBe("Our projects");
    expect(applied.effective).toEqual([{ partKey: BRAND_PART_KEY, texts: [[BRAND_INTRO_KEY, BRAND_TITLE_ELEMENT_ID, "I nostri progetti"]], hidden: [], order: null }]);
    // The original words are no edit.
    expect(applyCollectionEdits([casePart("a")], P, edits({ texts: [title("Our projects")] })).effective).toEqual([]);
  });

  it("leaves a hidden one out of the file, kept where it was for the page; never both", () => {
    const hideIntro = edits({ hidden: [{ partKey: BRAND_PART_KEY, formatId: P, pageKey: BRAND_INTRO_KEY }] });
    const applied = applyCollectionEdits([casePart("a")], P, hideIntro);
    expect(keys(applied.file)).toEqual(["a-intro", "a-1", "a-2", "a-end", BRAND_OUTRO_KEY]);
    expect(applied.file.segments[0]!.startPage).toBe(1);
    expect(keys(applied.composed)[0]).toBe(BRAND_INTRO_KEY);
    expect(applied.brand).toEqual([BRAND_OUTRO]);
    expect(applied.effective).toEqual([{ partKey: BRAND_PART_KEY, texts: [], hidden: [BRAND_INTRO_KEY], order: null }]);
    const both = edits({ hidden: [BRAND_INTRO_KEY, BRAND_OUTRO_KEY].map((pageKey) => ({ partKey: BRAND_PART_KEY, formatId: P, pageKey })) });
    expect(applyCollectionEdits([casePart("a")], P, both).brand).toEqual([BRAND_INTRO, BRAND_OUTRO]);
  });

  it("has none in the other formats: their edits there change nothing", () => {
    const applied = applyCollectionEdits([casePart("a")], C, edits({ texts: [title("X", C)], hidden: [{ partKey: BRAND_PART_KEY, formatId: C, pageKey: BRAND_INTRO_KEY }] }));
    expect(keys(applied.file)).toEqual(["a-intro", "a-1", "a-2", "a-end"]);
    expect(applied.effective).toEqual([]);
  });
});

describe("applySummaryEdits (owner, 2026-12-01: the summary post in the editor and the Carosello export)", () => {
  const KEY = "summary:C0C0";
  const pages = [page("intro", "intro"), page("theme-1", "body"), page("theme-2", "body"), page("closing", "outro")];
  const edits = (over: Partial<CollectionEditSet>): CollectionEditSet => ({ ...NO_COLLECTION_EDITS, ...over });

  it("leaves an untouched post as it is: the same page objects, nothing takes effect", () => {
    const applied = applySummaryEdits(pages, KEY, C, NO_COLLECTION_EDITS);
    expect(applied.shown).toEqual(pages);
    applied.shown.forEach((p, i) => expect(p).toBe(pages[i]));
    expect(applied.effective).toBeNull();
  });

  it("orders, words and hides as the collection says, in its own format and part only (part ids in any case)", () => {
    const applied = applySummaryEdits(
      pages,
      KEY,
      C,
      edits({
        texts: [
          { partKey: "summary:c0c0", formatId: C, pageKey: "theme-1", elementId: "title", text: "Il nostro branding" },
          { partKey: KEY, formatId: C, pageKey: "theme-1", elementId: "name", text: "campo" },
          { partKey: KEY, formatId: P, pageKey: "intro", elementId: "title", text: "altro formato" },
          { partKey: "case:x", formatId: C, pageKey: "intro", elementId: "title", text: "altra parte" },
        ],
        hidden: [{ partKey: KEY, formatId: C, pageKey: "theme-2" }],
        orders: [{ partKey: KEY, formatId: C, pageKeys: ["theme-1", "gone"] }],
      }),
    );
    expect(applied.pages.map((p) => p.pageKey)).toEqual(["theme-1", "intro", "theme-2", "closing"]);
    expect(applied.shown.map((p) => p.pageKey)).toEqual(["theme-1", "intro", "closing"]);
    expect([...applied.hidden]).toEqual(["theme-2"]);
    expect(freeTextIn(applied.shown[0]!, "title")).toBe("Il nostro branding");
    expect(freeTextIn(applied.shown[1]!, "title")).toBe("Titolo intro");
    expect(freeTextIn(pages[1]!, "title")).toBe("Titolo theme-1");
    expect(applied.effective).toEqual({
      partKey: "summary:c0c0",
      texts: [["theme-1", "title", "Il nostro branding"]],
      hidden: ["theme-2"],
      order: ["theme-1", "intro", "closing"],
    });
  });

  it("never hides every page, and an edit equal to the original takes no effect", () => {
    const all = applySummaryEdits(pages, KEY, C, edits({ hidden: pages.map((p) => ({ partKey: KEY, formatId: C, pageKey: p.pageKey })) }));
    expect(all.shown.map((p) => p.pageKey)).toEqual(["intro", "theme-1", "theme-2", "closing"]);
    expect(all.hidden.size).toBe(0);
    expect(all.effective).toBeNull();
    const same = applySummaryEdits(pages, KEY, C, edits({ texts: [{ partKey: KEY, formatId: C, pageKey: "intro", elementId: "title", text: "Titolo intro" }] }));
    expect(same.effective).toBeNull();
    // Words on a hidden page don't count either.
    const onHidden = applySummaryEdits(
      pages,
      KEY,
      C,
      edits({ texts: [{ partKey: KEY, formatId: C, pageKey: "theme-2", elementId: "title", text: "X" }], hidden: [{ partKey: KEY, formatId: C, pageKey: "theme-2" }] }),
    );
    expect(onHidden.effective).toEqual({ partKey: "summary:c0c0", texts: [], hidden: ["theme-2"], order: null });
  });
});
