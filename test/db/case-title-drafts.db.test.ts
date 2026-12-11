// Migration 20261211180000_case_title_on_working_drafts (owner, 2026-12-11): every working
// draft of a case gets the case's title as the intro's large title (the `case.name` binding).
// The migration ran on an empty table here, so this runs its file again, inside a transaction
// that is always rolled back, over drafts stored the old way (the title as own text).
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

/** A draft as generated before PR #220: the case's title an AI text citing the material; `edited` marks it typed over. */
function oldDraft(edited = false): CaseStudyDocument {
  const doc = buildTestDraft({
    images: [IMAGE],
    assetIds: [IMAGE],
    form: { context: "Il contesto.", solution: "La soluzione.", results: [{ label: "visite", value: "+30%" }], testimonialQuote: "Bravi." },
    newId: randomUUID,
  });
  for (const t of texts(doc).filter(isTitle)) {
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
