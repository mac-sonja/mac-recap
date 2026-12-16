// Story 5.10a: collections (`collection`, `collection_item`, `collection_tag`, `collection_event`
// and their security-definer writers) and the module's use cases against the local Supabase
// stack. Run with `npm run test:db`. Clients and cases are never deleted, so every test uses its
// own clients.
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TEST_ACTOR_ID } from "../helpers/db-actor";
import { createTestClient, TEST_INDUSTRY } from "../helpers/db-clients";
import { BRAND_INTRO_KEY, BRAND_OUTRO_KEY, BRAND_PART_ID, BRAND_TITLE_ELEMENT_ID } from "@/modules/rendering";

const REQUIRED = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_DB_URL"] as const;
const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing ${missing.join(", ")}: run the DB suite with \`npm run test:db\` (start the stack with \`npm run db:start\`).`);
}
const env = Object.fromEntries(REQUIRED.map((name) => [name, process.env[name] as string])) as Record<(typeof REQUIRED)[number], string>;

let pool: pg.Pool;

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: env.SUPABASE_DB_URL, max: 2 });
  await pool.query("update public.profile set role = 'owner_designer' where id = $1", [TEST_ACTOR_ID]);
});

afterAll(async () => {
  await pool.end();
});

async function actor() {
  const { getActor } = await import("@/modules/access");
  const result = await getActor();
  if (!result.ok) throw new Error(`signed-in test actor did not resolve: ${result.error.code}`);
  return result.value;
}

const collection = () => import("@/modules/collection");

/** A committed case of `clientId`; walked to Approvato through the repository's transitions when `approved`. */
async function caseOf(clientId: string, name: string, approved = true) {
  const { create } = await import("@/modules/case-study");
  const created = await create(await actor(), { name, clientId, year: 2026, businessLines: ["branding"] });
  if (!created.ok) throw new Error(`setup create failed: ${created.error.code}`);
  if (approved) {
    const { createSupabaseCaseStudyRepository } = await import("@/modules/case-study/adapters/supabase/case-study-repository");
    const repo = createSupabaseCaseStudyRepository();
    for (const [event, from, to] of [
      ["generate", "draft", "generating"],
      ["generation_succeeded", "generating", "in_review"],
      ["approve", "in_review", "approved"],
    ] as const) {
      const moved = await repo.transition({ caseId: created.value.id, event, from, to, actorId: TEST_ACTOR_ID });
      if (!moved.ok) throw new Error(`setup ${event} failed: ${moved.error.code}`);
    }
  }
  return created.value.id;
}

const tags = { businessLines: ["branding"], industries: [TEST_INDUSTRY] };
const itemsOf = async (id: string) =>
  (await pool.query("select case_id from public.collection_item where collection_id = $1 order by position", [id])).rows.map((r) => r.case_id as string);

async function created(caseIds: string[], name = "Pitch moda") {
  const { createCollection } = await collection();
  const result = await createCollection(await actor(), { name, ...tags, caseIds });
  if (!result.ok) throw new Error(`create failed: ${result.error.code}`);
  return result.value;
}

describe("collections (Story 5.10a)", () => {
  it("creates grouped by client, lists, renames, retags and deletes, logging each change", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const b = await createTestClient(pool, TEST_ACTOR_ID);
    const a1 = await caseOf(a.id, "A1");
    const b1 = await caseOf(b.id, "B1");
    const a2 = await caseOf(a.id, "A2");
    const made = await created([a1, b1, a2]);
    expect(made.caseIds).toEqual([a1, a2, b1]);
    expect(await itemsOf(made.collectionId)).toEqual([a1, a2, b1]);

    const { listCollections, renameCollection, retagCollection, deleteCollection, getCollection } = await collection();
    const listed = await listCollections(await actor());
    if (!listed.ok) throw new Error(listed.error.code);
    const row = listed.value.find((c) => c.id === made.collectionId);
    expect(row).toMatchObject({ name: "Pitch moda", caseCount: 3, tags, version: 1 });
    expect(row?.createdBy.id).toBe(TEST_ACTOR_ID);

    const renamed = await renameCollection(await actor(), { collectionId: made.collectionId, expectedVersion: 1, name: "Pitch lusso" });
    expect(renamed).toMatchObject({ ok: true, value: { version: 2, name: "Pitch lusso" } });
    // The same version again is stale.
    expect(await renameCollection(await actor(), { collectionId: made.collectionId, expectedVersion: 1, name: "X" })).toMatchObject({ ok: false, error: { code: "STALE_COLLECTION" } });
    const retagged = await retagCollection(await actor(), { collectionId: made.collectionId, expectedVersion: 2, businessLines: ["video"], industries: [TEST_INDUSTRY] });
    expect(retagged).toMatchObject({ ok: true, value: { version: 3 } });
    expect(await retagCollection(await actor(), { collectionId: made.collectionId, expectedVersion: 3, businessLines: ["video"], industries: ["no_such_sector_x"] })).toMatchObject({
      ok: false,
      error: { code: "INVALID_INPUT", details: { fields: ["businessLines", "industries"] } },
    });

    // The creation logs the initial tags with the name and cases.
    const createdData = (await pool.query("select data from public.collection_event where collection_id = $1 and type = 'collection_created'", [made.collectionId])).rows[0]?.data;
    expect(createdData).toEqual({ name: "Pitch moda", ...tags, caseIds: [a1, a2, b1] });
    const events = (await pool.query("select type, version from public.collection_event where collection_id = $1 and type not like 'collection_post_%' order by version", [made.collectionId])).rows;
    expect(events).toEqual([
      { type: "collection_created", version: 1 },
      { type: "collection_renamed", version: 2 },
      { type: "collection_retagged", version: 3 },
    ]);

    expect(await deleteCollection(await actor(), { collectionId: made.collectionId })).toEqual({ ok: true, value: undefined });
    expect(await getCollection(made.collectionId)).toMatchObject({ ok: false, error: { code: "COLLECTION_NOT_FOUND" } });
    const after = await listCollections(await actor());
    expect(after.ok && after.value.some((c) => c.id === made.collectionId)).toBe(false);
  });

  it("adds, moves and removes with compare-and-set, keeping cases in their client's group", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const b = await createTestClient(pool, TEST_ACTOR_ID);
    const a1 = await caseOf(a.id, "A1");
    const a2 = await caseOf(a.id, "A2");
    const b1 = await caseOf(b.id, "B1");
    const b2 = await caseOf(b.id, "B2");
    const draft = await caseOf(b.id, "Draft", false);
    const made = await created([a1, a2, b1]);
    const { addCollectionItems, moveCollectionGroup, moveCollectionItem, removeCollectionItems } = await collection();
    const id = made.collectionId;

    expect(await addCollectionItems(await actor(), { collectionId: id, expectedVersion: 1, caseIds: [b2] })).toMatchObject({ ok: true, value: { version: 2, caseIds: [a1, a2, b1, b2] } });
    expect(await addCollectionItems(await actor(), { collectionId: id, expectedVersion: 2, caseIds: [draft] })).toMatchObject({ ok: false, error: { code: "CASE_NOT_COLLECTABLE" } });
    expect(await moveCollectionGroup(await actor(), { collectionId: id, expectedVersion: 1, clientId: b.id, to: 0 })).toMatchObject({ ok: false, error: { code: "STALE_COLLECTION" } });
    expect(await moveCollectionGroup(await actor(), { collectionId: id, expectedVersion: 2, clientId: b.id, to: 0 })).toMatchObject({ ok: true, value: { version: 3, caseIds: [b1, b2, a1, a2] } });
    expect(await moveCollectionItem(await actor(), { collectionId: id, expectedVersion: 3, caseId: a1, to: 1 })).toMatchObject({ ok: true, value: { version: 4, caseIds: [b1, b2, a2, a1] } });
    expect(await removeCollectionItems(await actor(), { collectionId: id, expectedVersion: 4, caseIds: [b1, b2, a2] })).toMatchObject({ ok: true, value: { caseIds: [a1] } });
    expect(await removeCollectionItems(await actor(), { collectionId: id, expectedVersion: 5, caseIds: [a1] })).toMatchObject({ ok: false, error: { code: "COLLECTION_LAST_ITEM" } });
    expect(await itemsOf(id)).toEqual([a1]);
  });

  it("refuses scattered groups, repeats and unapproved cases straight at the writer, writing nothing", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const b = await createTestClient(pool, TEST_ACTOR_ID);
    const a1 = await caseOf(a.id, "A1");
    const a2 = await caseOf(a.id, "A2");
    const b1 = await caseOf(b.id, "B1");
    const draft = await caseOf(b.id, "Draft", false);
    const made = await created([a1, a2, b1]);
    const call = (ids: string[]) =>
      pool.query("select public.set_collection_items($1, 1, $2, $3, 'collection_item_moved', '{}'::jsonb)", [made.collectionId, ids, TEST_ACTOR_ID]);
    await expect(call([a1, b1, a2])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(call([a1, a1])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(call([a1, a2, b1, draft])).rejects.toMatchObject({ message: "CASE_NOT_COLLECTABLE" });
    await expect(call([])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(pool.query("select public.create_collection('  ', $1, $2, $3, $4)", [tags.businessLines, tags.industries, [a1], TEST_ACTOR_ID])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(pool.query("select public.create_collection('P', '{}', $1, $2, $3)", [tags.industries, [a1], TEST_ACTOR_ID])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    expect(await itemsOf(made.collectionId)).toEqual([a1, a2, b1]);
  });

  it("takes a collection with no Settori (owner 2026-12-16), on create and on retag", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const a1 = await caseOf(a.id, "A1");
    const { rows } = await pool.query<{ made: { id: string; version: number } }>(
      "select public.create_collection('Senza settori', $1, '{}', $2, $3) as made",
      [tags.businessLines, [a1], TEST_ACTOR_ID],
    );
    const id = rows[0]!.made.id;
    const industries = async () =>
      (await pool.query<{ key: string }>("select key from public.collection_tag where collection_id = $1 and kind = 'industry'", [id])).rows;
    expect(await industries()).toEqual([]);
    await pool.query("select public.set_collection_tags($1, 1, $2, $3, $4)", [id, tags.businessLines, tags.industries, TEST_ACTOR_ID]);
    await pool.query("select public.set_collection_tags($1, 2, $2, '{}', $3)", [id, tags.businessLines, TEST_ACTOR_ID]);
    expect(await industries()).toEqual([]);
  });

  it("keeps a case that lost its approval (Non disponibile), and drops a deleted one from reads", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const a1 = await caseOf(a.id, "A1");
    const a2 = await caseOf(a.id, "A2");
    const a3 = await caseOf(a.id, "A3");
    const made = await created([a1, a2, a3]);
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [a3]);
    const { getCollection, listCollections, moveCollectionItem } = await collection();
    const detail = await getCollection(made.collectionId);
    if (!detail.ok) throw new Error(detail.error.code);
    expect(detail.value.items.map((i) => i.case.id)).toEqual([a1, a2]);
    // No approved revision was ever written for these test cases: each is "Non disponibile".
    expect(detail.value.items.every((i) => i.revision === null)).toBe(true);
    const listed = await listCollections(await actor());
    expect(listed.ok && listed.value.find((c) => c.id === made.collectionId)?.caseCount).toBe(2);
    // The next write leaves the deleted case out.
    expect(await moveCollectionItem(await actor(), { collectionId: made.collectionId, expectedVersion: 1, caseId: a2, to: 0 })).toMatchObject({ ok: true, value: { caseIds: [a2, a1] } });
    expect(await itemsOf(made.collectionId)).toEqual([a2, a1]);
  });

  it("refuses a stale version straight at the rename and tags writers, writing nothing", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const made = await created([await caseOf(a.id, "A1")]);
    await expect(pool.query("select public.rename_collection($1, 2, 'X', $2)", [made.collectionId, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "STALE_COLLECTION" });
    await expect(pool.query("select public.set_collection_tags($1, 2, $2, $3, $4)", [made.collectionId, tags.businessLines, tags.industries, TEST_ACTOR_ID])).rejects.toMatchObject({
      message: "STALE_COLLECTION",
    });
    const row = (await pool.query("select name, version from public.collection where id = $1", [made.collectionId])).rows[0];
    expect(row).toEqual({ name: "Pitch moda", version: 1 });
  });

  it("accepts exactly BUSINESS_LINES as business-line tags", async () => {
    const { BUSINESS_LINES } = await import("@/modules/case-study");
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const made = await created([await caseOf(a.id, "A1")]);
    const { retagCollection } = await collection();
    expect(await retagCollection(await actor(), { collectionId: made.collectionId, expectedVersion: 1, businessLines: [...BUSINESS_LINES], industries: [TEST_INDUSTRY] })).toMatchObject({ ok: true, value: { version: 2 } });
    // An unknown key, straight at the writer (the use case refuses it before).
    await expect(pool.query("select public.set_collection_tags($1, 2, $2, $3, $4)", [made.collectionId, ["no_such_line"], tags.industries, TEST_ACTOR_ID])).rejects.toMatchObject({
      message: "INVALID_INPUT",
    });
  });

  it("reads each live client's sector key, leaving a deleted client out (listClientIndustries)", async () => {
    const kept = await createTestClient(pool, TEST_ACTOR_ID);
    const gone = await createTestClient(pool, TEST_ACTOR_ID);
    await pool.query("update public.client set deleted_at = now() where id = $1", [gone.id]);
    const { listClientIndustries } = await import("@/modules/case-study");
    const read = await listClientIndustries();
    if (!read.ok) throw new Error(read.error.code);
    expect(read.value[kept.id]).toBe(TEST_INDUSTRY);
    expect(gone.id in read.value).toBe(false);
  });

  it("denies anon and authenticated every table and writer", async () => {
    const anon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    for (const table of ["collection", "collection_item", "collection_tag", "collection_event", "collection_post"] as const) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
    const { error } = await anon.rpc("delete_collection", { p_collection_id: "11111111-1111-4111-8111-111111111111", p_actor_id: TEST_ACTOR_ID });
    expect(error).not.toBeNull();
    const grants = await pool.query(
      "select has_function_privilege('authenticated', 'public.set_collection_items(uuid, integer, uuid[], uuid, text, jsonb)', 'execute') as auth, has_table_privilege('service_role', 'public.collection', 'insert') as insert",
    );
    expect(grants.rows[0]).toEqual({ auth: false, insert: false });
  });
});

describe("collection exports (Story 5.10b)", () => {
  it("logs collection_exported at the current version without bumping it; refuses a deleted collection", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const made = await created([await caseOf(a.id, "A1")]);
    const { recordCollectionExported, deleteCollection } = await collection();
    const exportId = "11111111-1111-4111-8111-111111111111";
    expect(await recordCollectionExported(await actor(), { collectionId: made.collectionId, exportId, format: "presentazione_16_9" })).toEqual({ ok: true, value: undefined });
    const events = await pool.query("select type, version, data from public.collection_event where collection_id = $1 and type = 'collection_exported'", [made.collectionId]);
    expect(events.rows).toEqual([{ type: "collection_exported", version: 1, data: { exportId, format: "presentazione_16_9" } }]);
    expect((await pool.query("select version from public.collection where id = $1", [made.collectionId])).rows[0]).toEqual({ version: 1 });

    expect(await deleteCollection(await actor(), { collectionId: made.collectionId })).toMatchObject({ ok: true });
    expect(await recordCollectionExported(await actor(), { collectionId: made.collectionId, exportId, format: "bundle" })).toMatchObject({
      ok: false,
      error: { code: "COLLECTION_NOT_FOUND" },
    });
    const grants = await pool.query(
      "select has_function_privilege('authenticated', 'public.record_collection_exported(uuid, uuid, uuid, text)', 'execute') as auth, has_function_privilege('service_role', 'public.record_collection_exported(uuid, uuid, uuid, text)', 'execute') as service",
    );
    expect(grants.rows[0]).toEqual({ auth: false, service: true });
  });
});

describe("collection edits (Story 5.11a)", () => {
  const F = "presentazione_16_9";

  /** An approved case of `clientId` whose live approved revision is the reference v2 case history. */
  async function caseWithRevision(clientId: string, name: string) {
    const caseId = await caseOf(clientId, name);
    const { caseHistoryV2 } = await import("@/modules/generation");
    const { FORMAT_IDS } = await import("@/modules/rendering");
    const doc = caseHistoryV2(FORMAT_IDS);
    const { rows } = await pool.query(
      `insert into public.revision (case_id, status, generated_doc, doc, schema_version, created_by) values ($1, 'approved', $2, $2, 2, $3) returning id`,
      [caseId, JSON.stringify(doc), TEST_ACTOR_ID],
    );
    await pool.query("update public.case_study set approved_revision_id = $2 where id = $1", [caseId, rows[0].id]);
    const pages = doc.formats[F]!.pages;
    type El = { elementId: string; type: string; text?: string; binding?: unknown; bindings?: unknown; items?: El[] };
    const all = (els: El[]): El[] => els.flatMap((el) => [el, ...all(el.items ?? [])]);
    const page = pages.find((p) => p.blocks.some((b) => all(b.elements as El[]).some((el) => el.type === "text" && el.text !== undefined)))!;
    const free = page.blocks.flatMap((b) => all(b.elements as El[])).find((el) => el.type === "text" && el.text !== undefined)!;
    return { caseId, pageKeys: pages.map((p) => p.pageKey), pageKey: page.pageKey, elementId: free.elementId, original: free.text! };
  }

  /** Every row of the originals a collection must never write: the case's revisions and row, the client and its intro. */
  async function originals(caseId: string, clientId: string) {
    const q = async (sql: string, id: string) => (await pool.query(sql, [id])).rows;
    return {
      revisions: await q("select id, status, doc, updated_at from public.revision where case_id = $1 order by id", caseId),
      caseRow: await q("select * from public.case_study where id = $1", caseId),
      client: await q("select * from public.client where id = $1", clientId),
      intros: await q("select * from public.client_intro where client_id = $1", clientId),
      introRevisions: await q("select r.id, r.updated_at from public.revision r join public.client_intro i on i.id = r.client_intro_id where i.client_id = $1", clientId),
    };
  }

  it("NFR7 guardrail: edits, restores, hides and reorders with compare-and-set, logging each, and never writes a revision, client or intro", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const { caseId, pageKeys, pageKey, elementId, original } = await caseWithRevision(a.id, "A1");
    const made = await created([caseId]);
    const id = made.collectionId;
    const before = await originals(caseId, a.id);
    const m = await collection();
    const part = { kind: "case", id: caseId };
    const ref = { collectionId: id, part, formatId: F, pageKey };

    expect(await m.setCollectionText(await actor(), { ...ref, expectedVersion: 1, elementId, text: "Parole della raccolta" })).toMatchObject({ ok: true, value: { version: 2 } });
    const stored = (await pool.query("select text, original_hash from public.collection_text_edit where collection_id = $1", [id])).rows;
    const { createHash } = await import("node:crypto");
    expect(stored).toEqual([{ text: "Parole della raccolta", original_hash: createHash("sha256").update(original, "utf8").digest("hex") }]);
    // Stale.
    expect(await m.setCollectionText(await actor(), { ...ref, expectedVersion: 1, elementId, text: "X" })).toMatchObject({ ok: false, error: { code: "STALE_COLLECTION" } });

    const edits = await m.getCollectionEdits(id);
    expect(edits).toMatchObject({ ok: true, value: { textEdits: [{ part, formatId: F, pageKey, elementId, text: "Parole della raccolta", originalChanged: false }] } });

    expect(await m.restoreCollectionText(await actor(), { ...ref, expectedVersion: 2, elementId })).toMatchObject({ ok: true, value: { version: 3 } });
    expect((await pool.query("select count(*)::int as n from public.collection_text_edit where collection_id = $1", [id])).rows[0].n).toBe(0);

    expect(await m.setCollectionPageHidden(await actor(), { ...ref, expectedVersion: 3, pageKey: pageKeys[0], hidden: true })).toMatchObject({ ok: true, value: { version: 4 } });
    // Hide every page but the last; the last is refused.
    let version = 4;
    for (const key of pageKeys.slice(1, -1)) {
      expect(await m.setCollectionPageHidden(await actor(), { ...ref, expectedVersion: version, pageKey: key, hidden: true })).toMatchObject({ ok: true });
      version += 1;
    }
    expect(await m.setCollectionPageHidden(await actor(), { ...ref, expectedVersion: version, pageKey: pageKeys.at(-1), hidden: true })).toMatchObject({ ok: false, error: { code: "COLLECTION_LAST_PAGE" } });
    expect(await m.setCollectionPageHidden(await actor(), { ...ref, expectedVersion: version, pageKey: pageKeys[0], hidden: false })).toMatchObject({ ok: true, value: { version: version + 1 } });
    version += 1;

    const reversed = [...pageKeys].reverse();
    expect(await m.setCollectionPageOrder(await actor(), { collectionId: id, expectedVersion: version, part, formatId: F, pageKeys: reversed })).toMatchObject({ ok: true, value: { version: version + 1 } });
    version += 1;
    expect(await m.setCollectionPageOrder(await actor(), { collectionId: id, expectedVersion: version, part, formatId: F, pageKeys: reversed.slice(1) })).toMatchObject({
      ok: false,
      error: { code: "INVALID_INPUT", details: { fields: ["pageKeys"] } },
    });
    const read = await m.getCollectionEdits(id);
    if (!read.ok) throw new Error(read.error.code);
    expect(read.value.pageOrders).toEqual([{ part, formatId: F, pageKeys: reversed }]);
    expect(read.value.hiddenPages.map((h) => h.pageKey).sort()).toEqual(pageKeys.slice(1, -1).sort());

    const types = (await pool.query("select type from public.collection_event where collection_id = $1 and type not like 'collection_post_%' order by version", [id])).rows.map((r) => r.type);
    expect(types.slice(0, 4)).toEqual(["collection_created", "collection_text_edited", "collection_text_restored", "collection_page_hidden"]);
    expect(types).toContain("collection_page_restored");
    expect(types.at(-1)).toBe("collection_pages_moved");

    // The originals are exactly as they were.
    expect(await originals(caseId, a.id)).toEqual(before);
  });

  it("shows the original changed when the case's approved text is updated after the edit", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const { caseId, pageKey, elementId } = await caseWithRevision(a.id, "A1");
    const made = await created([caseId]);
    const m = await collection();
    const part = { kind: "case", id: caseId };
    expect(await m.setCollectionText(await actor(), { collectionId: made.collectionId, expectedVersion: 1, part, formatId: F, pageKey, elementId, text: "Mia" })).toMatchObject({ ok: true });
    // A newer approved version with other words in that text.
    const { rows } = await pool.query("select doc from public.revision where case_id = $1", [caseId]);
    const doc = JSON.parse(JSON.stringify(rows[0].doc).replaceAll(`"elementId":"${elementId}"`, `"elementId":"${elementId}","__mark":1`));
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node !== null && typeof node === "object") {
        const o = node as Record<string, unknown>;
        if (o.__mark === 1) {
          delete o.__mark;
          o.text = "Nuove parole approvate";
        }
        Object.values(o).forEach(walk);
      }
    };
    walk(doc);
    const next = await pool.query(
      `insert into public.revision (case_id, status, generated_doc, doc, schema_version, created_by) values ($1, 'approved', $2, $2, 2, $3) returning id`,
      [caseId, JSON.stringify(doc), TEST_ACTOR_ID],
    );
    await pool.query("update public.case_study set approved_revision_id = $2 where id = $1", [caseId, next.rows[0].id]);
    expect(await m.getCollectionEdits(made.collectionId)).toMatchObject({ ok: true, value: { textEdits: [{ elementId, text: "Mia", originalChanged: true }] } });
  });

  it("refuses a part not in the collection straight at the writers, and a bound text in the module", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const b = await createTestClient(pool, TEST_ACTOR_ID);
    const { caseId, pageKey } = await caseWithRevision(a.id, "A1");
    const other = await caseOf(b.id, "B1");
    const made = await created([caseId]);
    const m = await collection();
    // The client's intro part is the client of a case in it.
    expect(await m.setCollectionPageHidden(await actor(), { collectionId: made.collectionId, expectedVersion: 1, part: { kind: "client_intro", id: a.id }, formatId: F, pageKey: "x", hidden: false })).toMatchObject({
      ok: true,
    });
    await expect(pool.query("select public.set_collection_page_hidden($1, 2, 'case', $2, $3, 'x', true, $4)", [made.collectionId, other, F, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(pool.query("select public.set_collection_page_hidden($1, 2, 'client_intro', $2, $3, 'x', true, $4)", [made.collectionId, b.id, F, TEST_ACTOR_ID])).rejects.toMatchObject({
      message: "INVALID_INPUT",
    });
    await expect(pool.query("select public.set_collection_page_order($1, 1, 'case', $2, $3, $4, $5)", [made.collectionId, caseId, F, [pageKey], TEST_ACTOR_ID])).rejects.toMatchObject({
      message: "STALE_COLLECTION",
    });
    await expect(
      pool.query("select public.set_collection_text_edit($1, 2, 'case', $2, $3, $4, gen_random_uuid(), $5, $6, $7)", [made.collectionId, caseId, F, pageKey, "x".repeat(5001), "0".repeat(64), TEST_ACTOR_ID]),
    ).rejects.toMatchObject({ message: "INVALID_INPUT" });
    expect((await pool.query("select version from public.collection where id = $1", [made.collectionId])).rows[0]).toEqual({ version: 2 });
  });

  it("takes MAC's pages as a part: the title's words and a hidden page, by the sentinel id only", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const { caseId } = await caseWithRevision(a.id, "A1");
    const made = await created([caseId]);
    const m = await collection();
    const part = { kind: "brand", id: BRAND_PART_ID };
    const ref = { collectionId: made.collectionId, part, formatId: F, pageKey: BRAND_INTRO_KEY };
    expect(await m.setCollectionText(await actor(), { ...ref, expectedVersion: 1, elementId: BRAND_TITLE_ELEMENT_ID, text: "I nostri progetti" })).toMatchObject({ ok: true, value: { version: 2 } });
    expect(await m.setCollectionPageHidden(await actor(), { ...ref, expectedVersion: 2, pageKey: BRAND_OUTRO_KEY, hidden: true })).toMatchObject({ ok: true, value: { version: 3 } });
    // Never both of MAC's pages; any other MAC text is fixed.
    expect(await m.setCollectionPageHidden(await actor(), { ...ref, expectedVersion: 3, hidden: true })).toMatchObject({ ok: false, error: { code: "COLLECTION_LAST_PAGE" } });
    expect(await m.setCollectionText(await actor(), { ...ref, expectedVersion: 3, pageKey: BRAND_OUTRO_KEY, elementId: BRAND_TITLE_ELEMENT_ID, text: "x" })).toMatchObject({
      ok: false,
      error: { code: "TEXT_NOT_EDITABLE" },
    });
    expect(await m.getCollectionEdits(made.collectionId)).toMatchObject({
      ok: true,
      value: {
        textEdits: [{ part, formatId: F, pageKey: BRAND_INTRO_KEY, elementId: BRAND_TITLE_ELEMENT_ID, text: "I nostri progetti", originalChanged: false }],
        hiddenPages: [{ part, formatId: F, pageKey: BRAND_OUTRO_KEY }],
      },
    });
    // The writers take MAC's part by its sentinel only, and the tables hold no other id for it.
    await expect(pool.query("select public.set_collection_page_hidden($1, 3, 'brand', $2, $3, 'x', true, $4)", [made.collectionId, caseId, F, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(
      pool.query("insert into public.collection_hidden_page (collection_id, part_kind, part_id, format, page_key) values ($1, 'brand', $2, $3, 'x')", [made.collectionId, caseId, F]),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      pool.query("insert into public.collection_hidden_page (collection_id, part_kind, part_id, format, page_key) values ($1, 'other', $2, $3, 'x')", [made.collectionId, BRAND_PART_ID, F]),
    ).rejects.toMatchObject({ code: "23514" });
    expect((await pool.query("select version from public.collection where id = $1", [made.collectionId])).rows[0]).toEqual({ version: 3 });
  });

  it("denies anon and authenticated the edit tables and writers", async () => {
    const anon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
    for (const table of ["collection_text_edit", "collection_hidden_page", "collection_page_order"] as const) {
      const { data, error } = await anon.from(table).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
    const grants = await pool.query(
      `select has_function_privilege('authenticated', 'public.set_collection_text_edit(uuid, integer, text, uuid, text, text, uuid, text, text, uuid)', 'execute') as text_auth,
              has_function_privilege('anon', 'public.set_collection_page_order(uuid, integer, text, uuid, text, text[], uuid)', 'execute') as order_anon,
              has_function_privilege('service_role', 'public.set_collection_page_hidden(uuid, integer, text, uuid, text, text, boolean, uuid)', 'execute') as hidden_service,
              has_table_privilege('service_role', 'public.collection_text_edit', 'insert') as insert`,
    );
    expect(grants.rows[0]).toEqual({ text_auth: false, order_anon: false, hidden_service: true, insert: false });
  });

  /** Client `clientId`'s intro, approved, its live revision the reference v2 client intro (set straight in the tables). */
  async function approvedIntro(clientId: string) {
    const intro = (await pool.query("select id from public.create_client_intro($1, $2)", [clientId, TEST_ACTOR_ID])).rows[0].id as string;
    const { clientIntroV2 } = await import("@/modules/generation");
    const { FORMAT_IDS } = await import("@/modules/rendering");
    const doc = clientIntroV2(FORMAT_IDS);
    const db = await pool.connect();
    try {
      await db.query("begin");
      const rev = await db.query(
        `insert into public.revision (client_intro_id, status, generated_doc, doc, schema_version, created_by) values ($1, 'approved', $2, $2, 2, $3) returning id`,
        [intro, JSON.stringify(doc), TEST_ACTOR_ID],
      );
      await db.query("set local mac_recap.intro_transition = 'on'");
      await db.query("update public.client_intro set status = 'approved', approved_revision_id = $2 where id = $1", [intro, rev.rows[0].id]);
      await db.query("commit");
    } catch (error) {
      await db.query("rollback");
      throw error;
    } finally {
      db.release();
    }
    type El = { elementId: string; type: string; text?: string; binding?: unknown; items?: El[] };
    const all = (els: El[]): El[] => els.flatMap((el) => [el, ...all(el.items ?? [])]);
    const pages = doc.formats[F]!.pages;
    const introPage = pages.find((p) => p.role === "intro" && p.blocks.some((b) => all(b.elements as El[]).some((el) => el.type === "text" && el.text !== undefined)))!;
    const free = introPage.blocks.flatMap((b) => all(b.elements as El[])).find((el) => el.type === "text" && el.text !== undefined)!;
    return { intro, pages, pageKey: introPage.pageKey, elementId: free.elementId, introKeys: pages.filter((p) => p.role === "intro").map((p) => p.pageKey) };
  }

  it("edits a text and hides a page of a real approved client intro, writing no intro, revision or client row", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const one = await caseWithRevision(a.id, "A1");
    const two = await caseWithRevision(a.id, "A2");
    const intro = await approvedIntro(a.id);
    const made = await created([one.caseId, two.caseId]);
    const m = await collection();
    const part = { kind: "client_intro", id: a.id };
    const before = { one: await originals(one.caseId, a.id), two: await originals(two.caseId, a.id) };
    expect(await m.setCollectionText(await actor(), { collectionId: made.collectionId, expectedVersion: 1, part, formatId: F, pageKey: intro.pageKey, elementId: intro.elementId, text: "Intro della raccolta" })).toMatchObject({
      ok: true,
      value: { version: 2 },
    });
    // Hide every shown intro-side page but one; the last shown is refused (the intro shows only its intro and closing pages).
    const shown = intro.pages.filter((p) => p.role === "intro" || p.role === "outro").map((p) => p.pageKey);
    let version = 2;
    for (const key of shown.slice(0, -1)) {
      expect(await m.setCollectionPageHidden(await actor(), { collectionId: made.collectionId, expectedVersion: version, part, formatId: F, pageKey: key, hidden: true })).toMatchObject({ ok: true });
      version += 1;
    }
    expect(await m.setCollectionPageHidden(await actor(), { collectionId: made.collectionId, expectedVersion: version, part, formatId: F, pageKey: shown.at(-1), hidden: true })).toMatchObject({
      ok: false,
      error: { code: "COLLECTION_LAST_PAGE" },
    });
    const edits = await m.getCollectionEdits(made.collectionId);
    expect(edits).toMatchObject({ ok: true, value: { textEdits: [{ part, elementId: intro.elementId, originalChanged: false }] } });
    expect(edits.ok && edits.value.hiddenPages.length).toBe(shown.length - 1);
    expect({ one: await originals(one.caseId, a.id), two: await originals(two.caseId, a.id) }).toEqual(before);
  });

  it("still loads once an edited case is deleted: its edits drop out of the read", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const one = await caseWithRevision(a.id, "A1");
    const two = await caseWithRevision(a.id, "A2");
    const made = await created([one.caseId, two.caseId]);
    const m = await collection();
    const part = { kind: "case", id: one.caseId };
    expect(await m.setCollectionText(await actor(), { collectionId: made.collectionId, expectedVersion: 1, part, formatId: F, pageKey: one.pageKey, elementId: one.elementId, text: "Mia" })).toMatchObject({ ok: true });
    expect(await m.setCollectionPageHidden(await actor(), { collectionId: made.collectionId, expectedVersion: 2, part, formatId: F, pageKey: one.pageKeys[0], hidden: true })).toMatchObject({ ok: true });
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [one.caseId]);
    expect(await m.getCollection(made.collectionId)).toMatchObject({ ok: true });
    expect(await m.getCollectionEdits(made.collectionId)).toEqual({ ok: true, value: { textEdits: [], hiddenPages: [], pageOrders: [] } });
  });

  it("removing a case drops its edits (and its client intro's with its last case): added back, nothing returns", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const b = await createTestClient(pool, TEST_ACTOR_ID);
    const one = await caseWithRevision(a.id, "A1");
    const two = await caseWithRevision(b.id, "B1");
    const made = await created([one.caseId, two.caseId]);
    const m = await collection();
    const id = made.collectionId;
    const part = { kind: "case", id: one.caseId };
    const count = async () =>
      (
        await pool.query(
          `select (select count(*) from public.collection_text_edit where collection_id = $1)::int as texts,
                  (select count(*) from public.collection_hidden_page where collection_id = $1)::int as hidden,
                  (select count(*) from public.collection_page_order where collection_id = $1)::int as orders`,
          [id],
        )
      ).rows[0];
    let v = 1;
    const step = async (call: Promise<unknown>) => {
      expect(await call).toMatchObject({ ok: true });
      v += 1;
    };
    await step(m.setCollectionText(await actor(), { collectionId: id, expectedVersion: v, part, formatId: F, pageKey: one.pageKey, elementId: one.elementId, text: "Mia" }));
    await step(m.setCollectionPageHidden(await actor(), { collectionId: id, expectedVersion: v, part, formatId: F, pageKey: one.pageKeys[0], hidden: true }));
    await step(m.setCollectionPageOrder(await actor(), { collectionId: id, expectedVersion: v, part, formatId: F, pageKeys: [...one.pageKeys].reverse() }));
    // Straight at the writer: the intro part is the client of a case in it, whatever its intro.
    await pool.query("select public.set_collection_page_hidden($1, $2, 'client_intro', $3, $4, 'x', true, $5)", [id, v, a.id, F, TEST_ACTOR_ID]);
    v += 1;
    // A move rewrites every item: nothing is dropped.
    await step(m.moveCollectionGroup(await actor(), { collectionId: id, expectedVersion: v, clientId: b.id, to: 0 }));
    expect(await count()).toEqual({ texts: 1, hidden: 2, orders: 1 });

    await step(m.removeCollectionItems(await actor(), { collectionId: id, expectedVersion: v, caseIds: [one.caseId] }));
    expect(await count()).toEqual({ texts: 0, hidden: 0, orders: 0 });
    await step(m.addCollectionItems(await actor(), { collectionId: id, expectedVersion: v, caseIds: [one.caseId] }));
    expect(await count()).toEqual({ texts: 0, hidden: 0, orders: 0 });
    expect(await m.getCollectionEdits(id)).toEqual({ ok: true, value: { textEdits: [], hiddenPages: [], pageOrders: [] } });
  });

  it("restoring a text with no edit writes nothing: no new version, no event", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const one = await caseWithRevision(a.id, "A1");
    const made = await created([one.caseId]);
    const m = await collection();
    expect(
      await m.restoreCollectionText(await actor(), { collectionId: made.collectionId, expectedVersion: 1, part: { kind: "case", id: one.caseId }, formatId: F, pageKey: one.pageKey, elementId: one.elementId }),
    ).toEqual({ ok: true, value: { collectionId: made.collectionId, version: 1 } });
    // Still compare-and-set.
    await expect(
      pool.query("select public.delete_collection_text_edit($1, 2, 'case', $2, $3, $4, $5, $6)", [made.collectionId, one.caseId, F, one.pageKey, one.elementId, TEST_ACTOR_ID]),
    ).rejects.toMatchObject({ message: "STALE_COLLECTION" });
    expect((await pool.query("select version from public.collection where id = $1", [made.collectionId])).rows[0]).toEqual({ version: 1 });
    expect((await pool.query("select count(*)::int as n from public.collection_event where collection_id = $1 and type not like 'collection_post_%'", [made.collectionId])).rows[0].n).toBe(1);
  });

  it("counts text length in UTF-16 units, as the document does", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const one = await caseWithRevision(a.id, "A1");
    const made = await created([one.caseId]);
    const m = await collection();
    const ref = { collectionId: made.collectionId, part: { kind: "case", id: one.caseId }, formatId: F, pageKey: one.pageKey, elementId: one.elementId };
    expect(await m.setCollectionText(await actor(), { ...ref, expectedVersion: 1, text: "😀".repeat(2501) })).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
    expect(await m.setCollectionText(await actor(), { ...ref, expectedVersion: 1, text: "😀".repeat(2500) })).toMatchObject({ ok: true, value: { version: 2 } });
  });
});


describe("the collection's summary post (owner, 2026-12-01)", () => {
  const postRow = async (id: string) =>
    (await pool.query("select status, request_id, doc, case_ids, error_code from public.collection_post where collection_id = $1", [id])).rows[0] as
      | { status: string; request_id: string; doc: unknown; case_ids: string[]; error_code: string | null }
      | undefined;
  const postJobs = async (id: string) =>
    (await pool.query("select payload from public.job where subject_id = $1 and kind = 'generate'", [id])).rows.map((r) => r.payload as { subject: string; requestId: string });

  it("creation asks for a post (generating, its job queued) without bumping the version", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const made = await created([await caseOf(a.id, "A1")]);
    expect(made.version).toBe(1);
    const row = await postRow(made.collectionId);
    expect(row).toMatchObject({ status: "generating", doc: null });
    const jobs = await postJobs(made.collectionId);
    expect(jobs).toEqual([{ subject: "collection_post", requestId: row!.request_id }]);
    const m = await collection();
    expect(await m.getCollectionPost(made.collectionId)).toMatchObject({ ok: true, value: { status: "generating", doc: null } });
  });

  it("writes, fails and re-requests a post; an older request never writes; Rigenera drops the post's text edits", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const caseId = await caseOf(a.id, "A1");
    const made = await created([caseId]);
    const m = await collection();
    const { buildCollectionPostDocument } = await import("@/modules/generation");
    const { randomUUID } = await import("node:crypto");
    const doc = buildCollectionPostDocument({
      texts: { title: "Titolo", subtitle: "Sotto", themes: [{ label: "Branding", head: "H1", body: "B1" }, { label: "Moda", head: "H2", body: "B2" }] },
      images: [],
      newId: randomUUID,
    });
    const first = (await postRow(made.collectionId))!.request_id;
    const save = { collectionId: made.collectionId, requestId: first, doc, caseIds: [caseId], tags, model: null, promptVersion: null };
    expect(await m.saveCollectionPost(await actor(), save)).toEqual({ ok: true, value: undefined });
    expect(await postRow(made.collectionId)).toMatchObject({ status: "ready", case_ids: [caseId] });
    // Read back through the real repository: what it was written from, and when.
    const read = await m.getCollectionPost(made.collectionId);
    expect(read).toMatchObject({ ok: true, value: { status: "ready", source: { caseIds: [caseId], tags } } });
    expect(read.ok && read.value?.writtenAt).toBeTruthy();
    expect((await pool.query("select version from public.collection where id = $1", [made.collectionId])).rows[0]).toEqual({ version: 1 });

    // A text edit of the post, as any collection text.
    const cover = doc.formats.carosello_1_1!.pages[0]!;
    const all = (els: readonly import("@/modules/generation").DocumentElement[]): import("@/modules/generation").DocumentElement[] =>
      els.flatMap((el) => [el, ...(el.type === "text_group" || el.type === "row" ? all(el.items) : [])]);
    const title = cover.blocks.flatMap((b) => all(b.elements)).find((el) => el.type === "text" && el.text === "Titolo")!;
    const part = { kind: "summary" as const, id: made.collectionId };
    expect(
      await m.setCollectionText(await actor(), { collectionId: made.collectionId, expectedVersion: 1, part, formatId: "carosello_1_1", pageKey: cover.pageKey, elementId: title.elementId, text: "Mio" }),
    ).toMatchObject({ ok: true, value: { version: 2 } });
    expect((await m.getCollectionEdits(made.collectionId)).ok && (await m.getCollectionEdits(made.collectionId))).toMatchObject({ value: { textEdits: [{ part, text: "Mio" }] } });

    // A page of the post hidden and an order saved: they go with a new request too (page keys repeat).
    expect(
      await m.setCollectionPageHidden(await actor(), { collectionId: made.collectionId, expectedVersion: 2, part, formatId: "carosello_1_1", pageKey: "theme-1", hidden: true }),
    ).toMatchObject({ ok: true, value: { version: 3 } });
    const order = doc.formats.carosello_1_1!.pages.map((p) => p.pageKey).reverse();
    expect(await m.setCollectionPageOrder(await actor(), { collectionId: made.collectionId, expectedVersion: 3, part, formatId: "carosello_1_1", pageKeys: order })).toMatchObject({
      ok: true,
      value: { version: 4 },
    });
    // Rigenera: compare-and-set, the edits go, a new request.
    expect(await m.requestCollectionPost(await actor(), { collectionId: made.collectionId, expectedVersion: 2 })).toMatchObject({ ok: false, error: { code: "STALE_COLLECTION" } });
    expect(await m.requestCollectionPost(await actor(), { collectionId: made.collectionId, expectedVersion: 4 })).toEqual({ ok: true, value: { collectionId: made.collectionId, version: 4 } });
    for (const table of ["collection_text_edit", "collection_hidden_page", "collection_page_order"]) {
      expect((await pool.query(`select count(*)::int as n from public.${table} where collection_id = $1 and part_kind = 'summary'`, [made.collectionId])).rows[0].n, table).toBe(0);
    }
    const second = (await postRow(made.collectionId))!.request_id;
    expect(second).not.toBe(first);
    // The older request's job never writes, nor fails the newer one.
    expect(await m.saveCollectionPost(await actor(), save)).toMatchObject({ ok: false, error: { code: "STALE_POST" } });
    await m.failCollectionPost(await actor(), { collectionId: made.collectionId, requestId: first, code: "LLM_REFUSAL" });
    expect(await postRow(made.collectionId)).toMatchObject({ status: "generating" });
    await m.failCollectionPost(await actor(), { collectionId: made.collectionId, requestId: second, code: "LLM_REFUSAL" });
    expect(await postRow(made.collectionId)).toMatchObject({ status: "failed", error_code: "LLM_REFUSAL" });
    const types = (await pool.query("select type from public.collection_event where collection_id = $1 and type like 'collection_post_%' order by at", [made.collectionId])).rows.map((r) => r.type);
    expect(types).toEqual(["collection_post_requested", "collection_post_written", "collection_post_requested", "collection_post_failed"]);
  });

  it("denies authenticated the post's writers", async () => {
    const grants = await pool.query(
      "select has_function_privilege('authenticated', 'public.request_collection_post(uuid, integer, uuid, uuid)', 'execute') as req, has_function_privilege('authenticated', 'public.save_collection_post(uuid, uuid, jsonb, uuid[], text[], text[], uuid, text, text)', 'execute') as save, has_table_privilege('service_role', 'public.collection_post', 'insert') as insert",
    );
    expect(grants.rows[0]).toEqual({ req: false, save: false, insert: false });
  });
});

describe("Duplica: an exact copy of a collection (owner, 2026-12-01)", () => {
  const F = "presentazione_16_9";
  const HASH = "0".repeat(64);
  const rows = async (sql: string, id: string) => (await pool.query(sql, [id])).rows;
  /** Every row a collection owns, but for its id and the actor: what a copy must match and a source must keep. */
  async function snapshot(id: string) {
    return {
      collection: await rows("select name, version, deleted_at, updated_at from public.collection where id = $1", id),
      items: await rows("select case_id, position from public.collection_item where collection_id = $1 order by position", id),
      tags: await rows("select kind, key from public.collection_tag where collection_id = $1 order by kind, key", id),
      texts: await rows(
        "select part_kind, part_id, format, page_key, element_id, text, original_hash, updated_by from public.collection_text_edit where collection_id = $1 order by part_kind, page_key",
        id,
      ),
      hidden: await rows("select part_kind, part_id, format, page_key from public.collection_hidden_page where collection_id = $1 order by part_kind, part_id, page_key", id),
      orders: await rows("select part_kind, part_id, format, page_keys from public.collection_page_order where collection_id = $1 order by part_kind, part_id", id),
      post: await rows(
        "select status, request_id, doc, case_ids, business_lines, industries, model, prompt_version, requested_at, written_at from public.collection_post where collection_id = $1",
        id,
      ),
      events: await rows("select type, version, data from public.collection_event where collection_id = $1 order by at, version", id),
    };
  }
  const postJobs = async (id: string) => (await pool.query("select payload from public.job where subject_id = $1 and kind = 'generate'", [id])).rows;

  it("copies the name, tags, cases in order (a deleted one left out), every edit and a ready post, at version 1, never touching the source", async () => {
    const { randomUUID } = await import("node:crypto");
    const { buildCollectionPostDocument } = await import("@/modules/generation");
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const b = await createTestClient(pool, TEST_ACTOR_ID);
    const a1 = await caseOf(a.id, "A1");
    const b1 = await caseOf(b.id, "B1");
    const a2 = await caseOf(a.id, "A2");
    const b3 = await caseOf(b.id, "B3");
    // Client C's only case is deleted later: C leaves the copy, with its intro's edits.
    const c = await createTestClient(pool, TEST_ACTOR_ID);
    const c1 = await caseOf(c.id, "C1");
    const made = await created([a1, b1, a2, b3, c1], "Moda 2026");
    const id = made.collectionId;
    const m = await collection();
    const at = async () => (await pool.query("select version from public.collection where id = $1", [id])).rows[0].version as number;

    const el = () => randomUUID();
    const text = async (kind: string, part: string, format: string, words: string) =>
      pool.query("select public.set_collection_text_edit($1, $2, $3, $4, $5, 'cover', $6, $7, $8, $9)", [id, await at(), kind, part, format, el(), words, HASH, TEST_ACTOR_ID]);
    const hide = async (kind: string, part: string, format: string) =>
      pool.query("select public.set_collection_page_hidden($1, $2, $3, $4, $5, 'intro', true, $6)", [id, await at(), kind, part, format, TEST_ACTOR_ID]);
    const order = async (kind: string, part: string, format: string, keys: string[]) =>
      pool.query("select public.set_collection_page_order($1, $2, $3, $4, $5, $6, $7)", [id, await at(), kind, part, format, keys, TEST_ACTOR_ID]);
    // Kept: A1's text, A's intro page, MAC's order.
    await text("case", a1, F, "Parole di A1");
    await hide("client_intro", a.id, F);
    await order("brand", BRAND_PART_ID, F, [BRAND_OUTRO_KEY, BRAND_INTRO_KEY]);
    // Left behind: B3's (deleted) text and page; C's intro text, page and order (C keeps no case).
    await text("case", b3, F, "Parole di B3");
    await hide("case", b3, F);
    await text("client_intro", c.id, F, "Parole di C");
    await hide("client_intro", c.id, F);
    await order("client_intro", c.id, F, ["outro", "intro"]);
    // The post, written and then edited as a `summary` part: a text, a hidden page, an order.
    const requestId = (await pool.query("select request_id from public.collection_post where collection_id = $1", [id])).rows[0].request_id as string;
    const doc = buildCollectionPostDocument({
      texts: { title: "Titolo", subtitle: "Sotto", themes: [{ label: "Branding", head: "H1", body: "B1" }, { label: "Moda", head: "H2", body: "B2" }] },
      images: [],
      newId: randomUUID,
    });
    expect(await m.saveCollectionPost(await actor(), { collectionId: id, requestId, doc, caseIds: [a1, a2, b1, b3, c1], tags, model: "m", promptVersion: "collection-post.v1" })).toMatchObject({
      ok: true,
    });
    await text("summary", id, "carosello_1_1", "Mio titolo");
    await hide("summary", id, "carosello_1_1");
    await order("summary", id, "carosello_1_1", doc.formats.carosello_1_1!.pages.map((p) => p.pageKey).reverse());
    await pool.query("update public.case_study set deleted_at = now() where id = any ($1)", [[b3, c1]]);
    const before = await snapshot(id);
    const gone = [b3, c.id];
    for (const rowsOf of [before.texts, before.hidden, before.orders]) expect(rowsOf.some((r) => gone.includes(r.part_id))).toBe(true);
    for (const rowsOf of [before.texts, before.hidden, before.orders]) expect(rowsOf.some((r) => r.part_kind === "summary")).toBe(true);

    const copied = await m.duplicateCollection(await actor(), { collectionId: id });
    if (!copied.ok) throw new Error(copied.error.code);
    expect(copied.value).toMatchObject({ version: 1, postCopied: true });
    const copyId = copied.value.collectionId;
    expect(copyId).not.toBe(id);

    // The source is unchanged.
    expect(await snapshot(id)).toEqual(before);

    const copy = await snapshot(copyId);
    expect(copy.collection).toMatchObject([{ name: "Moda 2026 (copia)", version: 1, deleted_at: null }]);
    expect(copy.items).toEqual([
      { case_id: a1, position: 0 },
      { case_id: a2, position: 1 },
      { case_id: b1, position: 2 },
    ]);
    expect(copy.tags).toEqual(before.tags);
    // B3's and C's edits stay behind; the post's take the copy's id; the actor wrote the texts.
    const expected = <R extends { part_kind: string; part_id: string }>(list: R[]) =>
      list.filter((r) => !gone.includes(r.part_id)).map((r) => (r.part_kind === "summary" ? { ...r, part_id: copyId } : r));
    const sorted = <R extends { part_kind: string; part_id: string }>(list: R[]) =>
      [...list].sort((x, y) => `${x.part_kind}${x.part_id}`.localeCompare(`${y.part_kind}${y.part_id}`));
    expect(sorted(copy.texts)).toEqual(sorted(expected(before.texts).map((r) => ({ ...r, updated_by: TEST_ACTOR_ID }))));
    expect(copy.texts.map((r) => r.text).sort()).toEqual(["Mio titolo", "Parole di A1"]);
    expect(sorted(copy.hidden)).toEqual(sorted(expected(before.hidden)));
    expect(copy.hidden.map((r) => r.part_kind).sort()).toEqual(["client_intro", "summary"]);
    expect(sorted(copy.orders)).toEqual(sorted(expected(before.orders)));
    expect(copy.orders.map((r) => r.part_kind).sort()).toEqual(["brand", "summary"]);
    for (const rowsOf of [copy.texts, copy.hidden, copy.orders]) {
      expect(rowsOf.filter((r) => r.part_kind === "summary").map((r) => r.part_id)).toEqual([copyId]);
    }
    // The post as it is, under its own request id: ready, not stale.
    const { request_id: sourceRequest, ...sourcePost } = before.post[0];
    const { request_id: copyRequest, ...copyPost } = copy.post[0];
    expect(copyPost).toEqual(sourcePost);
    expect(copyRequest).not.toBe(sourceRequest);
    expect(await m.getCollectionPost(copyId)).toMatchObject({ ok: true, value: { status: "ready", source: { caseIds: [a1, a2, b1, b3, c1], tags } } });
    // One creation event, naming the source; no post request, no job, no export history.
    expect(copy.events).toEqual([
      { type: "collection_created", version: 1, data: { name: "Moda 2026 (copia)", ...tags, caseIds: [a1, a2, b1], duplicatedFrom: id } },
    ]);
    expect(await postJobs(copyId)).toEqual([]);
    const detail = await m.getCollection(copyId);
    expect(detail.ok && detail.value.items.map((i) => i.case.id)).toEqual([a1, a2, b1]);
  });

  it("asks for the copy's own post when the source's isn't ready, and cuts a long name to fit", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const long = "x".repeat(118);
    const made = await created([await caseOf(a.id, "A1")], long);
    // Still generating: the creation's request.
    const m = await collection();
    const copied = await m.duplicateCollection(await actor(), { collectionId: made.collectionId });
    if (!copied.ok) throw new Error(copied.error.code);
    expect(copied.value).toMatchObject({ version: 1, postCopied: false });
    const copy = await snapshot(copied.value.collectionId);
    expect(copy.collection[0]).toMatchObject({ name: `${"x".repeat(112)} (copia)`, version: 1 });
    expect(copy.post[0]).toMatchObject({ status: "generating", doc: null });
    expect(await postJobs(copied.value.collectionId)).toEqual([{ payload: { subject: "collection_post", requestId: copy.post[0].request_id } }]);
    expect(copy.events.map((e) => e.type)).toEqual(["collection_created", "collection_post_requested"]);

    // A failed post is not copied either, nor its edits (seeded straight into the source's tables:
    // the writers take a summary part only with a ready post). Straight at the writer, so no
    // request for the copy's post clears them afterwards.
    const src = made.collectionId;
    await pool.query("update public.collection_post set status = 'failed', error_code = 'LLM_REFUSAL' where collection_id = $1", [src]);
    await pool.query(
      "insert into public.collection_text_edit (collection_id, part_kind, part_id, format, page_key, element_id, text, original_hash, updated_by) values ($1, 'summary', $1, 'carosello_1_1', 'intro', gen_random_uuid(), 'Vecchio', $2, $3)",
      [src, "0".repeat(64), TEST_ACTOR_ID],
    );
    await pool.query("insert into public.collection_hidden_page (collection_id, part_kind, part_id, format, page_key) values ($1, 'summary', $1, 'carosello_1_1', 'intro')", [src]);
    await pool.query("insert into public.collection_page_order (collection_id, part_kind, part_id, format, page_keys) values ($1, 'summary', $1, 'carosello_1_1', $2)", [src, ["closing", "intro"]]);
    const fromFailed = await pool.query("select public.duplicate_collection($1, 'Da fallito', $2) as r", [src, TEST_ACTOR_ID]);
    expect(fromFailed.rows[0].r).toMatchObject({ version: 1, postCopied: false });
    const failedCopy = fromFailed.rows[0].r.id as string;
    expect(await rows("select 1 from public.collection_post where collection_id = $1", failedCopy)).toEqual([]);
    for (const table of ["collection_text_edit", "collection_hidden_page", "collection_page_order"]) {
      expect(await rows(`select 1 from public.${table} where collection_id = $1 and part_kind = 'summary'`, failedCopy), table).toEqual([]);
      expect((await rows(`select 1 from public.${table} where collection_id = $1 and part_kind = 'summary'`, src)).length, table).toBe(1);
    }
  });

  it("writes nothing for a deleted, unknown or malformed source, or a bad name", async () => {
    const a = await createTestClient(pool, TEST_ACTOR_ID);
    const made = await created([await caseOf(a.id, "A1")], "Sparita");
    const m = await collection();
    expect(await m.deleteCollection(await actor(), { collectionId: made.collectionId })).toMatchObject({ ok: true });
    // Copies of a source, by the creation event naming it.
    const copiesOf = async (source: string) =>
      (await pool.query("select count(*)::int as n from public.collection_event where type = 'collection_created' and data ->> 'duplicatedFrom' = $1", [source])).rows[0].n as number;
    expect(await m.duplicateCollection(await actor(), { collectionId: made.collectionId })).toMatchObject({ ok: false, error: { code: "COLLECTION_NOT_FOUND" } });
    expect(await m.duplicateCollection(await actor(), { collectionId: "11111111-1111-4111-8111-111111111111" })).toMatchObject({ ok: false, error: { code: "COLLECTION_NOT_FOUND" } });
    expect(await m.duplicateCollection(await actor(), { collectionId: "nope" })).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
    // Straight at the writer: the source deleted meanwhile, and names the module never sends.
    await expect(pool.query("select public.duplicate_collection($1, 'Sparita (copia)', $2)", [made.collectionId, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "COLLECTION_NOT_FOUND" });
    const live = await created([await caseOf(a.id, "A2")], "Viva");
    for (const name of [" Spazi ", "", "y".repeat(121)]) {
      await expect(pool.query("select public.duplicate_collection($1, $2, $3)", [live.collectionId, name, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    }
    expect(await copiesOf(made.collectionId)).toBe(0);
    expect(await copiesOf(live.collectionId)).toBe(0);
  });

  it("is executable by the service role only", async () => {
    const grants = await pool.query(
      "select has_function_privilege('authenticated', 'public.duplicate_collection(uuid, text, uuid)', 'execute') as auth, has_function_privilege('anon', 'public.duplicate_collection(uuid, text, uuid)', 'execute') as anon, has_function_privilege('service_role', 'public.duplicate_collection(uuid, text, uuid)', 'execute') as service",
    );
    expect(grants.rows[0]).toEqual({ auth: false, anon: false, service: true });
  });
});
