// Migrations 20261211180000_case_title_on_working_drafts and 20261211190000_case_history_title
// (owner, 2026-12-11). The first bound every working draft's intro title to the case's name;
// the second, once the title became its own field (Titolo della case history), puts each
// draft's title back as it was: the AI's, or the one typed by hand. The migrations ran on an
// empty table here, so this runs their files again, inside a transaction that is always
// rolled back, over drafts stored the old way (the title as own text).
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_ACTOR_ID } from "../helpers/db-actor";
import { createTestClient } from "../helpers/db-clients";
import { buildTestDraft, validateNewDocument, type CaseStudyDocument, type DocumentElement, type TextElement } from "@/modules/generation";

const DB_URL = process.env.SUPABASE_DB_URL;
if (!DB_URL) throw new Error("Missing SUPABASE_DB_URL: run the DB suite with `npm run test:db`.");

const MIGRATION = readFileSync(join(process.cwd(), "supabase/migrations/20261211180000_case_title_on_working_drafts.sql"), "utf8");
const RESTORE = readFileSync(join(process.cwd(), "supabase/migrations/20261211190000_case_history_title.sql"), "utf8");
const IMAGE = "aaaaaaaa-0000-4000-8000-000000000001";
const CASE_TITLE = { record: "case", field: "name" };

let pool: pg.Pool;
let clientId: string;

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: DB_URL, max: 2 });
  clientId = (await createTestClient(pool, TEST_ACTOR_ID)).id;
});

afterAll(async () => {
  await pool.end();
});

/** Every text of a document, groups and rows walked, with where it is. */
function texts(doc: CaseStudyDocument): { format: string; page: string; block: string; el: TextElement }[] {
  const out: { format: string; page: string; block: string; el: TextElement }[] = [];
  const walk = (els: readonly DocumentElement[], at: Omit<(typeof out)[number], "el">) => {
    for (const el of els) {
      if (el.type === "text") out.push({ ...at, el });
      if (el.type === "text_group" || el.type === "row") walk(el.items as readonly DocumentElement[], at);
    }
  };
  // Formats by name: jsonb stores an object's keys in its own order.
  for (const [format, { pages }] of Object.entries(doc.formats).sort(([a], [b]) => a.localeCompare(b))) {
    for (const p of pages) for (const b of p.blocks) walk(b.elements, { format, page: p.pageKey, block: b.name });
  }
  return out;
}

const isTitle = (t: { el: TextElement }) => t.el.binding?.record === "case" && t.el.binding.field === "name";
/** The intro's large titles: in a Progetto block, style xl. */
const isProgettoTitle = (t: { block: string; el: TextElement }) => t.block === "Progetto" && t.el.style === "xl";

/** A draft as generated before PR #220: the case's title an AI text citing the material; `edited` marks it typed over. */
function oldDraft(edited = false): CaseStudyDocument {
  const doc = buildTestDraft({
    images: [IMAGE],
    assetIds: [IMAGE],
    form: { context: "Il contesto.", solution: "La soluzione.", results: [{ label: "visite", value: "+30%" }], testimonialQuote: "Bravi." },
    newId: randomUUID,
  });
  for (const t of texts(doc).filter(isProgettoTitle)) {
    const el = t.el as TextElement & Record<string, unknown>;
    delete el.binding;
    el.text = edited ? "Un titolo scritto a mano" : "Il vecchio titolo dell'AI";
    el.provenance = edited ? "human_edited" : "generated";
    el.sourceRefs = [{ kind: "form_field", id: "context" }];
  }
  return doc;
}

describe("case title on working drafts (migration 20261211180000)", () => {
  it("binds the large title of every Progetto block of a working draft, keeps the rest, and moves its version on", async () => {
    const db = await pool.connect();
    try {
      await db.query("begin");
      const insertCase = async (name: string) =>
        (
          await db.query<{ id: string }>(
            "insert into public.case_study (name, client_id, number, code, year, locale, created_by) values ($1, $2, (select coalesce(max(number), 0) + 1 from public.case_study), $3, 2026, 'it', $4) returning id",
            [name, clientId, `T${randomUUID().slice(0, 6)}`, TEST_ACTOR_ID],
          )
        ).rows[0].id;
      const insertRevision = async (caseId: string, status: string, doc: CaseStudyDocument) =>
        (
          await db.query<{ id: string }>(
            "insert into public.revision (case_id, status, generated_doc, doc, schema_version, created_by) values ($1, $2, $3, $3, 2, $4) returning id",
            [caseId, status, JSON.stringify(doc), TEST_ACTOR_ID],
          )
        ).rows[0].id;

      const before = oldDraft();
      const editedBefore = oldDraft(true);
      const working = await insertRevision(await insertCase("Bozza"), "working", before);
      const edited = await insertRevision(await insertCase("Bozza ritoccata"), "working", editedBefore);
      const approved = await insertRevision(await insertCase("Approvata"), "approved", oldDraft());

      await db.query(MIGRATION);

      const read = async (id: string) =>
        (await db.query<{ doc: CaseStudyDocument; version: number }>("select doc, version from public.revision where id = $1", [id])).rows[0];

      for (const [id, old] of [
        [working, before],
        [edited, editedBefore],
      ] as const) {
        const row = await read(id);
        expect(row.version).toBe(1);
        expect(validateNewDocument(row.doc)).toMatchObject({ ok: true });
        const titles = texts(row.doc).filter(isTitle);
        // Presentazione intro, Carosello cover, Video intro and Video Risultati e testimonial.
        expect(titles.map((t) => `${t.format}/${t.page}`).sort()).toEqual(["carosello_1_1/intro", "presentazione_16_9/intro", "video_9_16/intro", "video_9_16/results"]);
        for (const { el } of titles) {
          expect(el.binding).toEqual(CASE_TITLE);
          expect(el.provenance).toBe("generated");
          expect(el.text).toBeUndefined();
          expect(el.sourceRefs).toBeUndefined();
        }
        // Nothing else moves: the same texts in the same order, ids and styles kept.
        const others = (doc: CaseStudyDocument) => texts(doc).filter((t) => !(t.block === "Progetto" && t.el.style === "xl"));
        expect(others(row.doc)).toEqual(others(old));
        expect(texts(row.doc).map((t) => [t.el.elementId, t.el.style, t.el.size])).toEqual(texts(old).map((t) => [t.el.elementId, t.el.style, t.el.size]));
        expect(texts(row.doc).some((t) => t.el.text === "Il vecchio titolo dell'AI" || t.el.text === "Un titolo scritto a mano")).toBe(false);
      }

      const kept = await read(approved);
      expect(kept.version).toBe(0);
      expect(texts(kept.doc).filter(isTitle)).toEqual([]);
      expect(texts(kept.doc).filter((t) => t.el.text === "Il vecchio titolo dell'AI")).toHaveLength(4);

      // The helpers are gone again.
      const left = await db.query("select 1 from pg_proc where proname like 'tmp_case_title_%'");
      expect(left.rowCount).toBe(0);
    } finally {
      await db.query("rollback").catch(() => undefined);
      db.release();
    }
  });
});

describe("the old titles back (migration 20261211190000)", () => {
  it("restores each working draft's title from its generated pages, or the one typed by hand in the approved version; a draft with none gets the new field", async () => {
    const db = await pool.connect();
    try {
      await db.query("begin");
      const insertCase = async (name: string) =>
        (
          await db.query<{ id: string }>(
            "insert into public.case_study (name, client_id, number, code, year, locale, created_by) values ($1, $2, (select coalesce(max(number), 0) + 1 from public.case_study), $3, 2026, 'it', $4) returning id",
            [name, clientId, `T${randomUUID().slice(0, 6)}`, TEST_ACTOR_ID],
          )
        ).rows[0].id;
      const insertRevision = async (caseId: string, status: string, generated: CaseStudyDocument, doc: CaseStudyDocument = generated) =>
        (
          await db.query<{ id: string }>(
            "insert into public.revision (case_id, status, generated_doc, doc, schema_version, created_by) values ($1, $2, $3, $4, 2, $5) returning id",
            [caseId, status, JSON.stringify(generated), JSON.stringify(doc), TEST_ACTOR_ID],
          )
        ).rows[0].id;
      const read = async (id: string) =>
        (await db.query<{ doc: CaseStudyDocument; version: number }>("select doc, version from public.revision where id = $1", [id])).rows[0];
      const titlesOf = (doc: CaseStudyDocument) => texts(doc).filter(isProgettoTitle).map((t) => t.el);

      // A: an AI draft.
      const aiDraft = oldDraft();
      const ai = await insertRevision(await insertCase("Bozza"), "working", aiDraft);

      // B: a case approved with its title typed by hand, then opened again: same element ids.
      const base = oldDraft();
      const typed = structuredClone(base);
      for (const el of titlesOf(typed)) Object.assign(el, { text: "Un titolo scritto a mano", provenance: "human_edited" });
      const handCase = await insertCase("Ritoccata");
      const approvedId = await insertRevision(handCase, "approved", base, typed);
      await db.query("update public.case_study set approved_revision_id = $2 where id = $1", [handCase, approvedId]);
      const hand = await insertRevision(handCase, "working", base, typed);

      // C: a draft whose generated pages already bound the title: nothing to put back.
      const bound = buildTestDraft({ images: [IMAGE], assetIds: [IMAGE], form: { context: "Il contesto.", solution: "La soluzione.", results: [{ label: "visite", value: "+30%" }], testimonialQuote: "Bravi." }, newId: randomUUID });
      const boundCase = await insertCase("Senza titolo");
      const none = await insertRevision(boundCase, "working", bound, bound);
      await db.query(
        "update public.revision set doc = replace(doc::text, '\"field\": \"title\"', '\"field\": \"name\"')::jsonb where id = $1",
        [none],
      );

      await db.query(MIGRATION);
      for (const id of [ai, hand, none]) expect(titlesOf((await read(id)).doc).every((el) => el.binding?.field === "name")).toBe(true);
      await db.query(RESTORE);

      const aiNow = await read(ai);
      expect(aiNow.version).toBe(2);
      expect(validateNewDocument(aiNow.doc)).toMatchObject({ ok: true });
      expect(titlesOf(aiNow.doc)).toHaveLength(4);
      expect(titlesOf(aiNow.doc)).toEqual(titlesOf(aiDraft));
      expect(texts(aiNow.doc)).toEqual(texts(aiDraft));

      const handNow = await read(hand);
      expect(handNow.version).toBe(2);
      expect(titlesOf(handNow.doc)).toEqual(titlesOf(typed));
      expect(titlesOf(handNow.doc).every((el) => el.text === "Un titolo scritto a mano" && el.provenance === "human_edited")).toBe(true);
      // The approved version was never touched.
      expect((await read(approvedId)).version).toBe(0);

      const noneNow = await read(none);
      expect(validateNewDocument(noneNow.doc)).toMatchObject({ ok: true });
      expect(titlesOf(noneNow.doc).map((el) => el.binding)).toEqual(Array(4).fill({ record: "case", field: "title" }));

      // The new field, empty until someone writes it.
      expect((await db.query("select column_default, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'context_form' and column_name = 'title'")).rows).toEqual([
        { column_default: "''::text", is_nullable: "NO" },
      ]);
      const left = await db.query("select 1 from pg_proc where proname like 'tmp_%title%' or proname = 'tmp_progetto_texts'");
      expect(left.rowCount).toBe(0);
    } finally {
      await db.query("rollback").catch(() => undefined);
      db.release();
    }
  });
});
