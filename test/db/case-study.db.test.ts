// DB-level checks of the `case_study` / `case_event` migration and the real
// case-study adapter against the local Supabase stack. Run with `npm run test:db`.
// Case rows can never be deleted, so tests create their own rows and assert on
// those (or on before/after counts), never on table totals.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEV_ACTOR_ID, SYSTEM_ACTOR_ID } from "@/modules/access/domain/actor";
import { TEST_ACTOR_ID, TEST_ACTOR_NAME } from "../helpers/db-actor";
import { CASE_DELETED, CASE_DETAILS_UPDATED } from "@/modules/case-study/domain/case-event";
import { BUSINESS_LINES, LOCALES, YEAR_MAX, YEAR_MIN } from "@/modules/case-study/domain/case-study";
import { CASE_STATUSES, type CaseStatus } from "@/shared/case-status";
import {
  TEST_DESCRIPTION,
  TEST_INDUSTRY,
  addTestLogo,
  createTestClient,
  freshPrefix,
  nameWithLetters,
  type TestClient,
} from "../helpers/db-clients";

const REQUIRED = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_DB_URL"] as const;
const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(`Missing ${missing.join(", ")}: run the DB suite with \`npm run test:db\` (start the stack with \`npm run db:start\`).`);
}
const env = Object.fromEntries(REQUIRED.map((name) => [name, process.env[name] as string])) as Record<
  (typeof REQUIRED)[number],
  string
>;

const UNKNOWN_ID = "11111111-1111-4111-8111-111111111111";

let pool: pg.Pool;
/** The client every case in this file belongs to, unless a test makes its own. */
let acme: TestClient;

beforeAll(async () => {
  pool = new pg.Pool({ connectionString: env.SUPABASE_DB_URL, max: 2 });
  // Undo a role change left behind by an interrupted "Forbidden" run.
  await pool.query("update public.profile set role = 'owner_designer' where id = $1", [TEST_ACTOR_ID]);
  acme = await createTestClient(pool, TEST_ACTOR_ID);
});

afterAll(async () => {
  await pool.end();
});

/** Runs `sql` (as `role` when given) inside a transaction that is always rolled back. */
async function inRolledBackTx(sql: string, params: unknown[] = [], role?: string) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    if (role) await client.query(`set local role ${role}`);
    return await client.query(sql, params);
  } finally {
    try {
      await client.query("rollback");
    } catch {
      // Keep the original error; the client is still released below.
    }
    client.release();
  }
}

async function counts() {
  const { rows } = await pool.query<{
    cases: number;
    events: number;
    clients: number;
    logos: number;
    briefs: number;
    assets: number;
    counters: number;
    numbers: number;
  }>(
    `select (select count(*)::int from public.case_study) as cases,
            (select count(*)::int from public.case_event) as events,
            (select count(*)::int from public.client) as clients,
            (select count(*)::int from public.client_logo) as logos,
            (select count(*)::int from public.client_brief) as briefs,
            (select count(*)::int from public.client_asset) as assets,
            (select count(*)::int from public.case_number_counter) as counters,
            (select coalesce(sum(last_number), 0)::int from public.case_number_counter) as numbers`,
  );
  return rows[0];
}

/** A dedicated connection (outside the pool) for the concurrency tests. */
async function connection() {
  const client = new pg.Client({ connectionString: env.SUPABASE_DB_URL });
  await client.connect();
  return client;
}

/** Polls until backend `pid` waits on a lock (pg_stat_activity), so the overlap is real; fails after `timeoutMs`. */
async function waitUntilBlocked(pid: number, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { rows } = await pool.query<{ wait_event_type: string | null }>(
      "select wait_event_type from pg_catalog.pg_stat_activity where pid = $1",
      [pid],
    );
    if (rows[0]?.wait_event_type === "Lock") return;
    if (Date.now() > deadline) throw new Error(`backend ${pid} never waited on a lock`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const backendPid = async (client: pg.Client) =>
  (await client.query<{ pid: number }>("select pg_catalog.pg_backend_pid() as pid")).rows[0].pid;

// Imported lazily so getEnv() (cached on first use) sees the exported env.
const loadCaseStudy = () => import("@/modules/case-study");
const loadAccess = () => import("@/modules/access");
const loadActions = () => import("@/app/(tool)/case-studies/actions");
const loadClientActions = () => import("@/app/(tool)/clients/actions");
/** A service-role client, to inspect the storage bucket. */
const createSupabaseAdmin = () =>
  createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

async function signedInActor() {
  const { getActor } = await loadAccess();
  const actor = await getActor();
  if (!actor.ok) throw new Error(`signed-in test actor did not resolve: ${actor.error.code}`);
  return actor.value;
}

async function createCase(input: Record<string, unknown> = {}) {
  const { create } = await loadCaseStudy();
  const result = await create(await signedInActor(), { name: "Rebrand", clientId: acme.id, year: 2026, businessLines: ["branding"], ...input });
  if (!result.ok) throw new Error(`setup create failed: ${result.error.code}`);
  return result.value;
}

describe("create", () => {
  it("writes a draft case (locale it, created_by the actor) and exactly one case_created event", async () => {
    const actor = await signedInActor();
    const { create } = await loadCaseStudy();
    const result = await create(actor, { name: "  Rebrand ", clientId: acme.id, year: 2026, businessLines: ["social_media"] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const created = result.value;
    expect(created.code).toMatch(new RegExp(`^${acme.code}-2026-\\d{2,}$`));
    expect(created.code).toBe(`${acme.code}-2026-${String(created.number).padStart(2, "0")}`);
    expect(created).toMatchObject({
      name: "Rebrand",
      client: acme,
      year: 2026,
      locale: "it",
      businessLines: ["social_media"],
      status: "draft",
      projectOrderRef: null,
      headRevisionId: null,
      approvedRevisionId: null,
      headVersion: 0,
      createdBy: actor.id,
      deletedAt: null,
    });
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);

    const { rows: caseRows } = await pool.query("select status, locale, business_lines, created_by from public.case_study where id = $1", [
      created.id,
    ]);
    expect(caseRows).toEqual([{ status: "draft", locale: "it", business_lines: ["social_media"], created_by: actor.id }]);

    const { rows: events } = await pool.query("select type, actor_id, revision_id, data from public.case_event where case_id = $1", [
      created.id,
    ]);
    expect(events).toEqual([
      {
        type: "case_created",
        actor_id: actor.id,
        revision_id: null,
        data: {
          name: "Rebrand",
          client: acme.name,
          clientId: acme.id,
          clientCode: acme.code,
          code: created.code,
          year: 2026,
          locale: "it",
          businessLines: ["social_media"],
        },
      },
    ]);
  });

  it("keeps an explicit en locale", async () => {
    expect((await createCase({ locale: "en" })).locale).toBe("en");
  });

  it("through the server action returns the created case", async () => {
    const { createCaseStudy } = await loadActions();
    const result = await createCaseStudy({ name: "Action case", clientId: acme.id, year: 2025, businessLines: ["video"] });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toMatchObject({ name: "Action case", status: "draft", createdBy: TEST_ACTOR_ID, client: acme });
      expect(result.value.code).toMatch(new RegExp(`^${acme.code}-2025-\\d{2,}$`));
    }
  });

  it("through the server action returns 404 CLIENT_NOT_FOUND for an unknown client; nothing written", async () => {
    const { createCaseStudy } = await loadActions();
    const before = await counts();
    const result = await createCaseStudy({ name: "Action case", clientId: UNKNOWN_ID, year: 2025, businessLines: ["video"] });
    expect(result).toEqual({ ok: false, status: 404, error: { code: "CLIENT_NOT_FOUND", message: expect.any(String) } });
    expect(await counts()).toEqual(before);
  });
});

describe("invalid input writes nothing", () => {
  it.each([
    ["empty name", { name: "" }, ["name"]],
    ["no client picked", { name: "Rebrand", clientId: "" }, ["clientId"]],
    ["a free-text client", { name: "Rebrand", clientId: undefined, client: "Acme" }, ["clientId"]],
    ["both missing", { name: undefined, clientId: undefined }, ["name", "clientId"]],
    ["non-integer year", { year: 2026.5 }, ["year"]],
    ["year below 1900", { year: 1899 }, ["year"]],
    ["year above 2100", { year: 2101 }, ["year"]],
    ["unknown locale", { locale: "de" }, ["locale"]],
    ["an unknown business line", { businessLines: ["moda"] }, ["businessLines"]],
  ])("%s → INVALID_INPUT naming %j", async (_label, over, fields) => {
    const { create } = await loadCaseStudy();
    const before = await counts();
    const result = await create(await signedInActor(), { name: "R", clientId: acme.id, year: 2026, businessLines: ["eventi"], ...over });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("INVALID_INPUT");
      expect((result.error.details as { fields: string[] }).fields).toEqual(fields);
    }
    expect(await counts()).toEqual(before);
  });

  it("creates a case without a business line (the new-case dialog: client only)", async () => {
    const { create } = await loadCaseStudy();
    const result = await create(await signedInActor(), { name: "R", clientId: acme.id, year: 2026 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.businessLines).toEqual([]);
  });

  const INSERT = "insert into public.case_study (name, client_id, number, code, year, locale, created_by)";
  it.each([
    ["blank name", `${INSERT} values (' ', $2, 9999, 'ZZZ-1', 2026, 'it', $1)`],
    ["year out of range", `${INSERT} values ('R', $2, 9999, 'ZZZ-1', 1850, 'it', $1)`],
    ["unknown locale", `${INSERT} values ('R', $2, 9999, 'ZZZ-1', 2026, 'de', $1)`],
    ["number below 1", `${INSERT} values ('R', $2, 0, 'ZZZ-1', 2026, 'it', $1)`],
    ["business line outside the list", `insert into public.case_study (name, client_id, number, code, year, locale, business_lines, created_by) values ('R', $2, 9999, 'ZZZ-1', 2026, 'it', array['moda'], $1)`],
  ])("the table checks reject a %s as a backstop", async (_label, sql) => {
    await expect(inRolledBackTx(sql, [TEST_ACTOR_ID, acme.id])).rejects.toMatchObject({ code: "23514" });
  });
});

describe("forbidden", () => {
  it("returns 403 FORBIDDEN for a role that cannot create cases, and writes nothing", async () => {
    const { createCaseStudy } = await loadActions();
    // getActor() reads through PostgREST on its own connection: change, then always restore.
    await pool.query("update public.profile set role = 'account_sales_social' where id = $1", [TEST_ACTOR_ID]);
    try {
      const before = await counts();
      const result = await createCaseStudy({ name: "Rebrand", clientId: acme.id, year: 2026, businessLines: ["branding"] });
      expect(result).toEqual({ ok: false, status: 403, error: { code: "FORBIDDEN", message: expect.any(String) } });
      expect(await counts()).toEqual(before);
    } finally {
      await pool.query("update public.profile set role = 'owner_designer' where id = $1", [TEST_ACTOR_ID]);
    }
  });
});

describe("clients page (Story 2.13)", () => {

  async function summaryOf(clientId: string) {
    const { listClientSummaries } = await loadCaseStudy();
    const result = await listClientSummaries();
    if (!result.ok) throw new Error(`listClientSummaries failed: ${result.error.code}`);
    return result.value.find((c) => c.id === clientId);
  }

  it("counts only non-deleted cases; a client with only soft-deleted cases counts 0", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const onlyDeleted = await createTestClient(pool, TEST_ACTOR_ID);
    await createCase({ name: "Count live 1", clientId: client.id });
    await createCase({ name: "Count live 2", clientId: client.id });
    const deleted = await createCase({ name: "Count deleted", clientId: client.id });
    const deletedOnly = await createCase({ name: "Count deleted only", clientId: onlyDeleted.id });
    await pool.query("update public.case_study set deleted_at = now() where id = any($1::uuid[])", [[deleted.id, deletedOnly.id]]);

    expect(await summaryOf(client.id)).toEqual({ ...client, caseCount: 2, complete: false, logoUrl: null });
    expect(await summaryOf(onlyDeleted.id)).toEqual({ ...onlyDeleted, caseCount: 0, complete: false, logoUrl: null });
  });

  it("lists one client's non-deleted cases when the scope names it", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const mine = await createCase({ name: "Scoped mine", clientId: client.id });
    const gone = await createCase({ name: "Scoped gone", clientId: client.id });
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [gone.id]);
    await createCase({ name: "Scoped other" });
    const { list } = await loadCaseStudy();
    const result = await list({ clientId: client.id });
    expect(result.ok && result.value.map((c) => c.id)).toEqual([mine.id]);
  });

  it("adds a client through the action, refuses a name-key duplicate, and renames without touching any code", async () => {
    const { createClient, updateClient } = await loadClientActions();
    const name = nameWithLetters(await freshPrefix(pool));
    const added = await createClient({ name: `  ${name} `, industry: "lusso", description: "Brand." });
    if (!added.ok) throw new Error(`createClient failed: ${added.error.code}`);
    expect(added.value).toMatchObject({ name, industry: "lusso", description: "Brand.", logoId: null });
    const created = await createCase({ name: "Rename keeps codes", clientId: added.value.id });
    const logoId = await addTestLogo(pool, added.value.id, TEST_ACTOR_ID);

    const before = await counts();
    const duplicate = await createClient({ name: name.toUpperCase().replace(" ", "  "), industry: "lusso", description: "Brand." });
    expect(duplicate).toEqual({ ok: false, status: 409, error: { code: "CLIENT_NAME_TAKEN", message: expect.any(String) } });
    expect(await counts()).toEqual(before);

    const edit = (over: Record<string, unknown>) =>
      updateClient({ clientId: added.value.id, industry: "lusso", description: "Brand.", logoId, ...over });
    const renamed = await edit({ name: `${name} S.r.l.` });
    expect(renamed).toEqual({
      ok: true,
      value: { id: added.value.id, name: `${name} S.r.l.`, code: added.value.code, industry: "lusso", description: "Brand.", logoId },
    });
    const { get } = await loadCaseStudy();
    const reread = await get(created.id);
    expect(reread.ok && reread.value).toMatchObject({ code: created.code, client: { name: `${name} S.r.l.`, code: added.value.code } });

    // Its own name, and a case/space variant of it, are not "taken": saved as typed, code unchanged.
    for (const own of [`${name} S.r.l.`, `${name.toLowerCase().replace(" ", "  ")} s.r.l.`]) {
      const same = await edit({ name: own });
      expect(same).toMatchObject({ ok: true, value: { id: added.value.id, name: own.replace(/\s+/g, " "), code: added.value.code } });
    }

    const unknown = await updateClient({ clientId: UNKNOWN_ID, name: "Nobody", industry: "lusso", description: "Brand.", logoId });
    expect(unknown).toMatchObject({ ok: false, status: 404, error: { code: "CLIENT_NOT_FOUND" } });
  });

  it("returns 403 FORBIDDEN for a role that cannot manage clients on every client action, and writes nothing", async () => {
    const {
      createClient,
      updateClient,
      addClientSector,
      saveClientBriefField,
      requestClientLogoUpload,
      confirmClientLogoUpload,
      requestClientMaterialUpload,
      confirmClientMaterialUpload,
      listClientMaterial,
      removeClientMaterial,
    } = await loadClientActions();
    // The admin holds every owner permission (AD-11, 2026-10-28), so only
    // account/sales/social is refused here; test/permissions.test.ts covers every role.
    for (const role of ["account_sales_social"]) {
      await pool.query("update public.profile set role = $2 where id = $1", [TEST_ACTOR_ID, role]);
      try {
        const before = await counts();
        const forbidden = { ok: false, status: 403, error: { code: "FORBIDDEN", message: expect.any(String) } };
        expect(await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: "lusso", description: "Brand." })).toEqual(
          forbidden,
        );
        expect(
          await updateClient({ clientId: acme.id, name: "Intruder", industry: "lusso", description: "Brand.", logoId: randomUUID() }),
        ).toEqual(forbidden);
        expect(await addClientSector({ label: "Intrusi" })).toEqual(forbidden);
        expect((await pool.query("select 1 from public.client_sector where label = 'Intrusi'")).rows).toEqual([]);
        expect(await saveClientBriefField({ clientId: acme.id, field: "context", text: "Intruder" })).toEqual(forbidden);
        expect(await requestClientLogoUpload({ clientId: acme.id, contentType: "image/png", sizeBytes: 10 })).toEqual(forbidden);
        expect(await confirmClientLogoUpload({ clientId: acme.id, logoId: randomUUID(), contentType: "image/png" })).toEqual(forbidden);
        expect(await requestClientMaterialUpload({ clientId: acme.id, contentType: "image/jpeg", sizeBytes: 10 })).toEqual(forbidden);
        expect(await confirmClientMaterialUpload({ clientId: acme.id, assetId: randomUUID(), contentType: "image/jpeg", fileName: "a.jpg" })).toEqual(
          forbidden,
        );
        expect(await listClientMaterial({ clientId: acme.id })).toEqual(forbidden);
        expect(await removeClientMaterial({ clientId: acme.id, assetId: randomUUID() })).toEqual(forbidden);
        expect(await counts()).toEqual(before);
        const { rows } = await pool.query("select name, industry, description, logo_id from public.client where id = $1", [acme.id]);
        expect(rows[0]).toMatchObject({ name: acme.name });
      } finally {
        await pool.query("update public.profile set role = 'owner_designer' where id = $1", [TEST_ACTOR_ID]);
      }
    }
  });
});

describe("get", () => {
  it("returns an existing case", async () => {
    const created = await createCase();
    const { get } = await loadCaseStudy();
    expect(await get(created.id)).toEqual({ ok: true, value: created });
  });

  it("returns NOT_FOUND for an unknown id", async () => {
    const { get } = await loadCaseStudy();
    const result = await get(UNKNOWN_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_FOUND");
  });

  it("returns NOT_FOUND for a soft-deleted case", async () => {
    const created = await createCase();
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [created.id]);
    const { get } = await loadCaseStudy();
    const result = await get(created.id);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_FOUND");
  });
});

/**
 * Moves an in_review case to approved for a test's setup. The module's `transition`
 * refuses `approve` (Story 4.8: only `approve`, which checks the pages, approves), so
 * setup goes through the repository's adapter, as the database still allows it.
 */
async function approveForSetup(caseId: string) {
  const { createSupabaseCaseStudyRepository } = await import("@/modules/case-study/adapters/supabase/case-study-repository");
  const moved = await createSupabaseCaseStudyRepository().transition({ caseId, event: "approve", from: "in_review", to: "approved", actorId: TEST_ACTOR_ID });
  if (!moved.ok) throw new Error(`setup approve failed: ${moved.error.code}`);
}

describe("list", () => {
  /** A committed case walked to `approved` through the real transition use case. */
  async function approvedCase(input: Record<string, unknown> = {}) {
    const { transition } = await loadCaseStudy();
    const actor = await signedInActor();
    const created = await createCase(input);
    for (const event of ["generate", "generation_succeeded"]) {
      const moved = await transition(created.id, event, actor);
      if (!moved.ok) throw new Error(`setup transition ${event} failed: ${moved.error.code}`);
    }
    await approveForSetup(created.id);
    return created.id;
  }

  async function softDelete(id: string) {
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [id]);
  }

  async function listed(scope: { status?: CaseStatus }) {
    const { list } = await loadCaseStudy();
    const result = await list(scope);
    if (!result.ok) throw new Error(`list failed: ${result.error.code}`);
    return result.value;
  }

  const isNewestFirst = (cases: { updatedAt: string }[]) =>
    cases.every((c, i) => i === 0 || Date.parse(cases[i - 1].updatedAt) >= Date.parse(c.updatedAt));

  it("lists every non-deleted case, newest updated first, never a soft-deleted one", async () => {
    const draft = (await createCase({ name: "List draft" })).id;
    const approved = await approvedCase({ name: "List approved" });
    const deleted = (await createCase({ name: "List deleted" })).id;
    await softDelete(deleted);

    const cases = await listed({});
    const ids = cases.map((c) => c.id);
    expect(ids).toContain(draft);
    expect(ids).toContain(approved);
    expect(ids).not.toContain(deleted);
    expect(cases.every((c) => c.deletedAt === null)).toBe(true);
    expect(isNewestFirst(cases)).toBe(true);
  });

  it("the approved-only scope returns approved, non-deleted cases only", async () => {
    const draft = (await createCase({ name: "Scope draft" })).id;
    const approved = await approvedCase({ name: "Scope approved" });
    const deletedApproved = await approvedCase({ name: "Scope deleted approved" });
    await softDelete(deletedApproved);

    const cases = await listed({ status: "approved" });
    const ids = cases.map((c) => c.id);
    expect(ids).toContain(approved);
    expect(ids).not.toContain(draft);
    expect(ids).not.toContain(deletedApproved);
    expect(cases.every((c) => c.status === "approved" && c.deletedAt === null)).toBe(true);
    expect(isNewestFirst(cases)).toBe(true);

    const { rows } = await pool.query<{ n: number }>(
      "select count(*)::int as n from public.case_study where status = 'approved' and deleted_at is null",
    );
    expect(cases).toHaveLength(rows[0].n);
  });

  it("gives a Da approvare case the time of its generation_succeeded event; null for other statuses", async () => {
    const { transition } = await loadCaseStudy();
    const actor = await signedInActor();
    const waiting = await createCase({ name: "List waiting" });
    for (const event of ["generate", "generation_succeeded"]) {
      const moved = await transition(waiting.id, event, actor);
      if (!moved.ok) throw new Error(`setup transition ${event} failed: ${moved.error.code}`);
    }
    const draft = (await createCase({ name: "List not waiting" })).id;
    const approved = await approvedCase({ name: "List approved, was waiting" });

    const { rows } = await pool.query<{ at: Date }>(
      "select at from public.case_event where case_id = $1 and type = 'transition' and data->>'event' = 'generation_succeeded'",
      [waiting.id],
    );
    const byId = new Map((await listed({})).map((c) => [c.id, c.inReviewSince]));
    expect(rows).toHaveLength(1);
    expect(Date.parse(byId.get(waiting.id) ?? "")).toBe(rows[0].at.getTime());
    expect(byId.get(draft)).toBeNull();
    expect(byId.get(approved)).toBeNull();
  });

  it("gives an Approvato case the time of its approve event (Story 5.1); null for Bozza and Da approvare", async () => {
    const { transition } = await loadCaseStudy();
    const actor = await signedInActor();
    const approved = await approvedCase({ name: "List approved at" });
    const waiting = await createCase({ name: "List waiting, not approved" });
    for (const event of ["generate", "generation_succeeded"]) {
      const moved = await transition(waiting.id, event, actor);
      if (!moved.ok) throw new Error(`setup transition ${event} failed: ${moved.error.code}`);
    }
    const draft = (await createCase({ name: "List draft, not approved" })).id;

    const { rows } = await pool.query<{ at: Date }>(
      "select at from public.case_event where case_id = $1 and type = 'transition' and data->>'event' = 'approve'",
      [approved],
    );
    const byId = new Map((await listed({})).map((c) => [c.id, c.approvedAt]));
    expect(rows).toHaveLength(1);
    expect(Date.parse(byId.get(approved) ?? "")).toBe(rows[0].at.getTime());
    expect(byId.get(waiting.id)).toBeNull();
    expect(byId.get(draft)).toBeNull();
    const approvedOnly = new Map((await listed({ status: "approved" })).map((c) => [c.id, c.approvedAt]));
    expect(approvedOnly.get(approved)).toBe(byId.get(approved));
  });

  it("rejects a malformed scope without querying", async () => {
    const { list } = await loadCaseStudy();
    const result = await list({ status: "archived" } as unknown as { status?: CaseStatus });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_INPUT");
  });
});

describe("listReadyDrafts (Story 3.8)", () => {
  /** Moves a case through the adapter, as `actorId` (the worker writes the outcome as the system actor). */
  async function move(caseId: string, event: "generate" | "generation_succeeded" | "generation_failed", actorId: string) {
    const { createSupabaseCaseStudyRepository } = await import("@/modules/case-study/adapters/supabase/case-study-repository");
    const edges = {
      generate: { from: "draft", to: "generating" },
      generation_succeeded: { from: "generating", to: "in_review" },
      generation_failed: { from: "generating", to: "draft" },
    } as const;
    const moved = await createSupabaseCaseStudyRepository().transition({ caseId, event, ...edges[event], actorId });
    if (!moved.ok) throw new Error(`setup transition ${event} failed: ${moved.error.code}`);
  }

  /** The database's clock, as a page session's start. */
  async function dbNow() {
    const { rows } = await pool.query<{ now: Date }>("select clock_timestamp() as now");
    return rows[0].now.toISOString();
  }

  async function readyFor(since: string) {
    const { listReadyDrafts } = await loadCaseStudy();
    const result = await listReadyDrafts(await signedInActor(), { since });
    if (!result.ok) throw new Error(`listReadyDrafts failed: ${result.error.code}`);
    return result.value;
  }

  it("returns my case that reached Da approvare after the session began, with its name and the time", async () => {
    const actor = await signedInActor();
    const since = await dbNow();
    const created = await createCase({ name: "Ready mine" });
    await move(created.id, "generate", actor.id);
    await move(created.id, "generation_succeeded", SYSTEM_ACTOR_ID);
    const { rows } = await pool.query<{ at: Date }>(
      "select at from public.case_event where case_id = $1 and type = 'transition' and data->>'event' = 'generation_succeeded'",
      [created.id],
    );
    const ready = (await readyFor(since)).filter((d) => d.id === created.id);
    expect(ready).toHaveLength(1);
    expect(ready[0].name).toBe("Ready mine");
    expect(Date.parse(ready[0].readyAt)).toBe(rows[0].at.getTime());
  });

  it("leaves out someone else's generation, a failed one, one ready before the session and a deleted case", async () => {
    const actor = await signedInActor();
    const before = await createCase({ name: "Ready before" });
    await move(before.id, "generate", actor.id);
    await move(before.id, "generation_succeeded", SYSTEM_ACTOR_ID);
    const since = await dbNow();

    const theirs = await createCase({ name: "Ready theirs" });
    await move(theirs.id, "generate", DEV_ACTOR_ID);
    await move(theirs.id, "generation_succeeded", SYSTEM_ACTOR_ID);
    const failed = await createCase({ name: "Ready failed" });
    await move(failed.id, "generate", actor.id);
    await move(failed.id, "generation_failed", SYSTEM_ACTOR_ID);
    const deleted = await createCase({ name: "Ready deleted" });
    await move(deleted.id, "generate", actor.id);
    await move(deleted.id, "generation_succeeded", SYSTEM_ACTOR_ID);
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [deleted.id]);
    const mine = await createCase({ name: "Ready control" });
    await move(mine.id, "generate", actor.id);
    await move(mine.id, "generation_succeeded", SYSTEM_ACTOR_ID);

    const ids = (await readyFor(since)).map((d) => d.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(before.id);
    expect(ids).not.toContain(theirs.id);
    expect(ids).not.toContain(failed.id);
    expect(ids).not.toContain(deleted.id);
  });

  it("goes by the latest generate: my retry after someone else's failed run is mine", async () => {
    const actor = await signedInActor();
    const since = await dbNow();
    const retried = await createCase({ name: "Ready retried" });
    await move(retried.id, "generate", DEV_ACTOR_ID);
    await move(retried.id, "generation_failed", SYSTEM_ACTOR_ID);
    await move(retried.id, "generate", actor.id);
    await move(retried.id, "generation_succeeded", SYSTEM_ACTOR_ID);
    expect((await readyFor(since)).map((d) => d.id)).toContain(retried.id);
  });

  it("rejects a malformed since without querying", async () => {
    const { listReadyDrafts } = await loadCaseStudy();
    const result = await listReadyDrafts(await signedInActor(), { since: "ieri" });
    expect(result).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });
  });
});

describe("listActivity (the Dashboard's Attività)", () => {
  it("reads the newest events first with the actor's name and the case, only the kinds it shows, and honours the scope", async () => {
    const created = await createCase({ name: "Activity case" });
    const actor = await signedInActor();
    const { recordEvent, listActivity } = await loadCaseStudy();
    await recordEvent(actor, { caseId: created.id, type: "asset_uploaded", data: { assetId: "a1" } });
    await recordEvent(actor, { caseId: created.id, type: "asset_favourited", data: { assetId: "a1" } });
    await recordEvent(actor, { caseId: created.id, type: "transition", data: { event: "submit" } });
    const result = await listActivity({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const mine = result.value.filter((e) => e.case.id === created.id);
    expect(mine.map((e) => e.type)).toEqual(["transition", "case_created"]);
    expect(mine[0]).toMatchObject({ actorName: TEST_ACTOR_NAME, case: { name: "Activity case", code: created.code, status: "draft" } });
    // An approved-only scope (account/sales/social) never sees a draft's events.
    const approvedOnly = await listActivity({ status: "approved" });
    expect(approvedOnly.ok && approvedOnly.value.some((e) => e.case.id === created.id)).toBe(false);
  });
});

describe("listCaseActivity (the approved case page's Attività)", () => {
  it("reads only this case's events, newest first, of the kinds Attività shows", async () => {
    const created = await createCase({ name: "One case's activity" });
    const other = await createCase({ name: "Someone else's case" });
    const actor = await signedInActor();
    const { recordEvent, listCaseActivity } = await loadCaseStudy();
    await recordEvent(actor, { caseId: created.id, type: "asset_uploaded", data: { assetId: "a1" } });
    await recordEvent(actor, { caseId: created.id, type: "asset_favourited", data: { assetId: "a1" } });
    await recordEvent(actor, { caseId: created.id, type: "transition", data: { event: "approve" } });
    await recordEvent(actor, { caseId: other.id, type: "asset_uploaded", data: { assetId: "b1" } });
    const result = await listCaseActivity(created.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.every((e) => e.case.id === created.id)).toBe(true);
    expect(result.value.map((e) => e.type)).toEqual(["transition", "case_created"]);
    expect(result.value[0]).toMatchObject({ actorName: TEST_ACTOR_NAME, data: { event: "approve" }, case: { name: "One case's activity" } });
  });

  it("reads nothing for a deleted case", async () => {
    const created = await createCase();
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [created.id]);
    const { listCaseActivity } = await loadCaseStudy();
    expect(await listCaseActivity(created.id)).toEqual({ ok: true, value: [] });
  });

  it("rejects a malformed id without querying", async () => {
    const { listCaseActivity } = await loadCaseStudy();
    const result = await listCaseActivity("not-a-uuid");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_INPUT");
  });
});

describe("recordEvent", () => {
  it("appends one case_event row with the actor, type and data", async () => {
    const created = await createCase();
    const actor = await signedInActor();
    const { recordEvent } = await loadCaseStudy();
    const result = await recordEvent(actor, { caseId: created.id, type: "text_added", data: { textItemId: "t1" } });
    expect(result.ok).toBe(true);
    const { rows } = await pool.query(
      "select type, actor_id, revision_id, data from public.case_event where case_id = $1 order by at, type",
      [created.id],
    );
    expect(rows).toEqual([
      {
        type: "case_created",
        actor_id: actor.id,
        revision_id: null,
        data: expect.objectContaining({ name: "Rebrand", clientId: acme.id, code: created.code }),
      },
      { type: "text_added", actor_id: actor.id, revision_id: null, data: { textItemId: "t1" } },
    ]);
  });

  it("stores a non-null revisionId", async () => {
    const created = await createCase();
    // Story 3.3: case_event.revision_id references revision, so the id must be a real revision.
    const { createWorkingRevision, recordEvent } = await loadCaseStudy();
    const { caseHistoryV2 } = await import("@/modules/generation");
    const { FORMAT_IDS } = await import("@/modules/rendering");
    const revision = await createWorkingRevision(await signedInActor(), { caseId: created.id, doc: caseHistoryV2(FORMAT_IDS), expectedHeadVersion: 0 });
    if (!revision.ok) throw new Error(`setup revision failed: ${revision.error.code}`);
    const revisionId = revision.value.id;
    const result = await recordEvent(await signedInActor(), { caseId: created.id, type: "text_added", revisionId });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.revisionId).toBe(revisionId);
    const { rows } = await pool.query(
      "select revision_id from public.case_event where case_id = $1 and type = 'text_added'",
      [created.id],
    );
    expect(rows).toEqual([{ revision_id: revisionId }]);
  });

  it("returns REVISION_NOT_FOUND for an unknown revisionId and writes nothing", async () => {
    const created = await createCase();
    const { recordEvent } = await loadCaseStudy();
    const before = await counts();
    const result = await recordEvent(await signedInActor(), { caseId: created.id, type: "text_added", revisionId: UNKNOWN_ID });
    expect(result).toMatchObject({ ok: false, error: { code: "REVISION_NOT_FOUND" } });
    expect(await counts()).toEqual(before);
  });

  it("returns NOT_FOUND for an unknown case and writes nothing", async () => {
    const { recordEvent } = await loadCaseStudy();
    const before = await counts();
    const result = await recordEvent(await signedInActor(), { caseId: UNKNOWN_ID, type: "text_added" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_FOUND");
    expect(await counts()).toEqual(before);
  });
});

describe("direct writes are rejected", () => {
  let caseId: string;

  beforeAll(async () => {
    caseId = (await createCase()).id;
  });

  it("changing case_study.id", async () => {
    await expect(
      inRolledBackTx("update public.case_study set id = gen_random_uuid() where id = $1", [caseId]),
    ).rejects.toThrow(/immutable/);
  });

  it("deleting a case_study row", async () => {
    await expect(inRolledBackTx("delete from public.case_study where id = $1", [caseId])).rejects.toThrow(
      /never deleted/,
    );
  });

  it("truncating case_study", async () => {
    await expect(inRolledBackTx("truncate public.case_study cascade")).rejects.toThrow(/never deleted/);
  });

  it("updating a case_event row", async () => {
    await expect(
      inRolledBackTx("update public.case_event set type = 'tampered' where case_id = $1", [caseId]),
    ).rejects.toThrow(/append-only/);
  });

  it("deleting a case_event row", async () => {
    await expect(inRolledBackTx("delete from public.case_event where case_id = $1", [caseId])).rejects.toThrow(
      /append-only/,
    );
  });

  it("truncating case_event", async () => {
    await expect(inRolledBackTx("truncate public.case_event")).rejects.toThrow(/append-only/);
  });

  it("still allows a soft delete and bumps updated_at", async () => {
    const { rows } = await inRolledBackTx(
      "update public.case_study set deleted_at = now() where id = $1 returning updated_at > created_at as touched",
      [caseId],
    );
    expect(rows).toEqual([{ touched: true }]);
  });
});

describe("schema guards", () => {
  it.each(["case_study", "case_event", "client", "client_brief", "case_number_counter"])("enables RLS with no policies on %s", async (table) => {
    const { rows } = await pool.query<{ rls: boolean; policies: number }>(
      `select c.relrowsecurity as rls,
              (select count(*)::int from pg_catalog.pg_policy p where p.polrelid = c.oid) as policies
       from pg_catalog.pg_class c where c.oid = $1::regclass`,
      [`public.${table}`],
    );
    expect(rows).toEqual([{ rls: true, policies: 0 }]);
  });

  const checkDefs = async (column: string) => {
    const { rows } = await pool.query<{ def: string }>(
      `select pg_catalog.pg_get_constraintdef(oid) as def from pg_catalog.pg_constraint
       where conrelid = 'public.case_study'::regclass and contype = 'c'`,
    );
    return rows.map(({ def }) => def).filter((def) => new RegExp(`\\b${column}\\b`).test(def));
  };

  it("checks locale against exactly LOCALES", async () => {
    const defs = await checkDefs("locale");
    expect(defs).toHaveLength(1);
    expect([...defs[0].matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...LOCALES]);
  });

  it("checks year between exactly YEAR_MIN and YEAR_MAX", async () => {
    const defs = await checkDefs("year");
    expect(defs).toHaveLength(1);
    expect([...defs[0].matchAll(/\d+/g)].map((m) => Number(m[0]))).toEqual([YEAR_MIN, YEAR_MAX]);
  });

  it("checks status against exactly CASE_STATUSES, defaulting to draft", async () => {
    const { rows } = await pool.query<{ def: string }>(
      `select pg_catalog.pg_get_constraintdef(oid) as def from pg_catalog.pg_constraint
       where conrelid = 'public.case_study'::regclass and contype = 'c'`,
    );
    const statusChecks = rows.map(({ def }) => def).filter((def) => /\bstatus\b/.test(def));
    expect(statusChecks).toHaveLength(1);
    expect([...statusChecks[0].matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...CASE_STATUSES]);
  });
});

describe("business line and details (Story 2.17)", () => {
  const details = (caseId: string, over: Record<string, unknown> = {}) => ({
    caseId,
    name: "Rebrand",
    clientId: acme.id,
    year: 2026,
    locale: "it",
    businessLines: ["branding"],
    ...over,
  });
  /** Moves a case out of draft the only allowed way (`transition_case_study`). */
  async function generate(caseId: string) {
    const { transition } = await loadCaseStudy();
    const moved = await transition(caseId, "generate", await signedInActor());
    if (!moved.ok) throw new Error(`setup transition failed: ${moved.error.code}`);
  }
  const eventsOf = async (caseId: string) =>
    (await pool.query("select type, actor_id, data from public.case_event where case_id = $1 order by at, id", [caseId])).rows;

  it("checks business_lines against exactly BUSINESS_LINES (multi-select, 2026-10-21); the column is never null", async () => {
    const { rows } = await pool.query<{ def: string; validated: boolean; nullable: string }>(
      `select pg_catalog.pg_get_constraintdef(c.oid) as def, c.convalidated as validated,
              (select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'case_study' and column_name = 'business_lines') as nullable
       from pg_catalog.pg_constraint c
       where c.conrelid = 'public.case_study'::regclass and c.conname = 'case_study_business_lines_check'`,
    );
    expect(rows).toHaveLength(1);
    expect([...rows[0].def.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...BUSINESS_LINES]);
    expect(rows[0].validated).toBe(true);
    expect(rows[0].nullable).toBe("NO");
    const { rows: old } = await pool.query(
      "select 1 from information_schema.columns where table_schema = 'public' and table_name = 'case_study' and column_name = 'business_line'",
    );
    expect(old).toEqual([]);
  });

  it("accepts the business line sviluppo (owner, 2026-10-20) and still refuses an unknown one", async () => {
    const insert = (line: string) =>
      inRolledBackTx(
        "insert into public.case_study (name, client_id, number, code, year, locale, business_lines, created_by) values ('R', $2, 9999, 'ZZZ-1', 2026, 'it', $3, $1) returning business_lines",
        [TEST_ACTOR_ID, acme.id, [line]],
      );
    await expect(insert("sviluppo")).resolves.toMatchObject({ rows: [{ business_lines: ["sviluppo"] }] });
    await expect(insert("moda")).rejects.toMatchObject({ code: "23514" });
    const { create } = await loadCaseStudy();
    const created = await create(await signedInActor(), { name: "R", clientId: acme.id, year: 2026, businessLines: ["sviluppo"] });
    expect(created.ok && created.value.businessLines).toEqual(["sviluppo"]);
  });

  it("create_case_study takes a null business line (material first, 2026-10-21) and refuses one outside the list", async () => {
    const { rows } = await pool.query("select (public.create_case_study('R', $1, 2026, 'it', null, $2)).business_lines", [acme.id, TEST_ACTOR_ID]);
    expect(rows).toEqual([{ business_lines: [] }]);
    const before = await counts();
    await expect(
      pool.query("select public.create_case_study('R', $1, 2026, 'it', array['moda'], $2)", [acme.id, TEST_ACTOR_ID]),
    ).rejects.toMatchObject({ code: "23514" });
    expect(await counts()).toEqual(before);
  });

  it("a legacy case without a business line still reads, changes status and soft-deletes", async () => {
    const created = await createCase();
    await pool.query("update public.case_study set business_lines = '{}' where id = $1", [created.id]);
    const { get } = await loadCaseStudy();
    const read = await get(created.id);
    expect(read.ok && read.value.businessLines).toEqual([]);
    await generate(created.id);
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [created.id]);
  });

  it("updateDetails saves name, locale and business line, keeps client, code and number, and logs one event", async () => {
    const created = await createCase();
    await pool.query("update public.case_study set business_lines = '{}' where id = $1", [created.id]);
    const { updateDetails } = await loadCaseStudy();
    const result = await updateDetails(await signedInActor(), details(created.id, { name: " Rebrand 2 ", locale: "en", businessLines: ["social_media"] }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatchObject({
      id: created.id,
      code: created.code,
      number: created.number,
      client: acme,
      name: "Rebrand 2",
      year: 2026,
      locale: "en",
      businessLines: ["social_media"],
      status: "draft",
    });
    const events = await eventsOf(created.id);
    expect(events.at(-1)).toEqual({
      type: CASE_DETAILS_UPDATED,
      actor_id: TEST_ACTOR_ID,
      data: { name: "Rebrand 2", clientId: acme.id, year: 2026, locale: "en", businessLines: ["social_media"] },
    });
  });

  it("an unchanged save writes nothing", async () => {
    const created = await createCase();
    const { updateDetails } = await loadCaseStudy();
    const before = await counts();
    const result = await updateDetails(await signedInActor(), details(created.id));
    expect(result.ok).toBe(true);
    expect(await counts()).toEqual(before);
    expect((await eventsOf(created.id)).map((e) => e.type)).toEqual(["case_created"]);
  });

  it.each([
    ["an unknown case", "NOT_FOUND"],
    ["a soft-deleted case", "NOT_FOUND"],
    ["a case that is no longer a draft", "STALE_STATUS"],
  ])("%s → %s; nothing written", async (label, code) => {
    const created = await createCase();
    const id = label === "an unknown case" ? UNKNOWN_ID : created.id;
    if (label === "a soft-deleted case") await pool.query("update public.case_study set deleted_at = now() where id = $1", [id]);
    if (code === "STALE_STATUS") await generate(id);
    const { updateDetails } = await loadCaseStudy();
    const before = await counts();
    const result = await updateDetails(await signedInActor(), details(id, { name: "Changed" }));
    expect(result.ok ? null : result.error.code).toBe(code);
    expect(await counts()).toEqual(before);
  });

  it.each([
    ["no business line", { businessLines: undefined }],
    ["an unknown business line", { businessLines: ["moda"] }],
  ])("%s → INVALID_INPUT naming businessLine; nothing written", async (_label, over) => {
    const created = await createCase();
    const { updateDetails } = await loadCaseStudy();
    const before = await counts();
    const result = await updateDetails(await signedInActor(), details(created.id, over));
    expect(result.ok ? null : result.error).toMatchObject({ code: "INVALID_INPUT", details: { fields: ["businessLines"] } });
    expect(await counts()).toEqual(before);
  });

  it("update_case_study_details itself refuses a null or unknown business line", async () => {
    const created = await createCase();
    await expect(
      pool.query("select public.update_case_study_details($1, 'R', $3, 2026, 'it', '{}', $2)", [created.id, TEST_ACTOR_ID, acme.id]),
    ).rejects.toMatchObject({ code: "P0001", message: "INVALID_INPUT" });
    await expect(
      pool.query("select public.update_case_study_details($1, 'R', $3, 2026, 'it', array['moda'], $2)", [created.id, TEST_ACTOR_ID, acme.id]),
    ).rejects.toMatchObject({ code: "23514" });
  });

  describe("a year change renumbers the draft (owner, 2026-10-20)", () => {
    const counterOf = async (clientId: string, year: number) =>
      (await pool.query<{ last_number: number }>("select last_number from public.case_number_counter where client_id = $1 and year = $2", [clientId, year]))
        .rows[0]?.last_number ?? null;

    it("takes the next number of the new year, advances its counter, and never reuses the old number", async () => {
      const client = await createTestClient(pool, TEST_ACTOR_ID);
      const earlier = await createCase({ clientId: client.id, year: 2025 });
      await createCase({ clientId: client.id, year: 2026 });
      const moved = await createCase({ clientId: client.id, year: 2026 });
      expect([earlier.code, moved.code]).toEqual([`${client.code}-2025-01`, `${client.code}-2026-02`]);

      const { updateDetails } = await loadCaseStudy();
      const result = await updateDetails(await signedInActor(), details(moved.id, { clientId: client.id, year: 2025 }));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toMatchObject({ id: moved.id, year: 2025, number: 2, code: `${client.code}-2025-02` });
      expect(await counterOf(client.id, 2025)).toBe(2);
      expect(await counterOf(client.id, 2026)).toBe(2);
      expect((await eventsOf(moved.id)).at(-1)).toEqual({
        type: CASE_DETAILS_UPDATED,
        actor_id: TEST_ACTOR_ID,
        data: {
          name: "Rebrand",
          clientId: client.id,
          year: 2025,
          locale: "it",
          businessLines: ["branding"],
          previousYear: 2026,
          previousCode: `${client.code}-2026-02`,
          code: `${client.code}-2025-02`,
        },
      });

      // 2026's 02 is not reused: the next 2026 case is 03.
      expect((await createCase({ clientId: client.id, year: 2026 })).code).toBe(`${client.code}-2026-03`);
      // Moving back takes a new 2026 number too.
      const back = await updateDetails(await signedInActor(), details(moved.id, { clientId: client.id, year: 2026 }));
      expect(back.ok && back.value.code).toBe(`${client.code}-2026-04`);
    });

    it("a client change (owner, 2026-10-21) takes the new client's next number and code; the case id stays", async () => {
      const other = await createTestClient(pool, TEST_ACTOR_ID);
      const created = await createCase();
      const { updateDetails } = await loadCaseStudy();
      const result = await updateDetails(await signedInActor(), details(created.id, { clientId: other.id }));
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toMatchObject({ id: created.id, client: { id: other.id }, number: 1, code: `${other.code}-2026-01` });
      expect((await eventsOf(created.id)).at(-1)?.data).toMatchObject({
        clientId: other.id,
        previousClientId: acme.id,
        previousCode: created.code,
        code: `${other.code}-2026-01`,
      });
    });

    it("refuses an unknown client with CLIENT_NOT_FOUND; nothing written", async () => {
      const created = await createCase();
      const { updateDetails } = await loadCaseStudy();
      const before = await counts();
      const result = await updateDetails(await signedInActor(), details(created.id, { clientId: "cccccccc-0000-4000-8000-00000000ffff" }));
      expect(result.ok ? null : result.error.code).toBe("CLIENT_NOT_FOUND");
      expect(await counts()).toEqual(before);
    });

    it("keeps number and code when only other fields change", async () => {
      const created = await createCase();
      const { updateDetails } = await loadCaseStudy();
      const result = await updateDetails(await signedInActor(), details(created.id, { name: "Altro nome", businessLines: ["video"] }));
      expect(result.ok && [result.value.code, result.value.number]).toEqual([created.code, created.number]);
      const data = (await eventsOf(created.id)).at(-1)?.data;
      expect(data).not.toHaveProperty("previousCode");
    });

    it("still refuses a direct change of code or number after the function ran", async () => {
      const created = await createCase();
      const { updateDetails } = await loadCaseStudy();
      await updateDetails(await signedInActor(), details(created.id, { year: 2024 }));
      await expect(inRolledBackTx("update public.case_study set code = 'ZZZ-2024-01' where id = $1", [created.id])).rejects.toMatchObject({
        code: "P0001",
        message: expect.stringMatching(/immutable/),
      });
      // In the same transaction, right after a renumber, a direct change is still refused.
      const db = await pool.connect();
      try {
        await db.query("begin");
        await db.query("select public.update_case_study_details($1, 'R', $3, 2023, 'it', array['branding'], $2)", [created.id, TEST_ACTOR_ID, acme.id]);
        await expect(db.query("update public.case_study set number = number + 1000 where id = $1", [created.id])).rejects.toMatchObject({
          code: "P0001",
          message: expect.stringMatching(/immutable/),
        });
      } finally {
        await db.query("rollback").catch(() => undefined);
        db.release();
      }
    });

    it("refuses a year change on a case that is no longer a draft, writing nothing", async () => {
      const client = await createTestClient(pool, TEST_ACTOR_ID);
      const created = await createCase({ clientId: client.id, year: 2026 });
      await generate(created.id);
      const { updateDetails } = await loadCaseStudy();
      const before = await counts();
      const result = await updateDetails(await signedInActor(), details(created.id, { year: 2025 }));
      expect(result.ok ? null : result.error.code).toBe("STALE_STATUS");
      expect(await counts()).toEqual(before);
      expect(await counterOf(client.id, 2025)).toBeNull();
    });
  });

  it("through the server action: 200 for an owner/designer, 409 STALE_STATUS once out of draft", async () => {
    const created = await createCase();
    const { updateCaseStudyDetails } = await loadActions();
    const saved = await updateCaseStudyDetails(details(created.id, { businessLines: ["eventi"] }));
    expect(saved.ok && saved.value.businessLines).toEqual(["eventi"]);
    await generate(created.id);
    const stale = await updateCaseStudyDetails(details(created.id, { businessLines: ["video"] }));
    expect(stale).toEqual({ ok: false, status: 409, error: { code: "STALE_STATUS", message: expect.any(String) } });
  });
});

describe("update_case_fields: year and services of a Da approvare case (Story 4.3d)", () => {
  /** A committed case walked to `status` through the real transitions (approved through the repository). */
  async function caseIn(status: "draft" | "in_review" | "approved") {
    const { transition } = await loadCaseStudy();
    const actor = await signedInActor();
    const created = await createCase();
    if (status === "draft") return created;
    for (const event of ["generate", "generation_succeeded"]) {
      const moved = await transition(created.id, event, actor);
      if (!moved.ok) throw new Error(`setup transition ${event} failed: ${moved.error.code}`);
    }
    if (status === "approved") await approveForSetup(created.id);
    return created;
  }
  const rowOf = async (caseId: string) =>
    (await pool.query("select code, number, year, business_lines from public.case_study where id = $1", [caseId])).rows[0];
  const detailsEvents = async (caseId: string) =>
    (await pool.query("select actor_id, data from public.case_event where case_id = $1 and type = 'case_details_updated' order by at, id", [caseId])).rows;

  it("saves the year and services, keeps the code and number, and writes one case_details_updated event", async () => {
    const created = await caseIn("in_review");
    const { updateCaseFields } = await loadCaseStudy();
    const actor = await signedInActor();
    const saved = await updateCaseFields(actor, { caseId: created.id, year: 2024, businessLines: ["video", "branding"] });
    expect(saved.ok && [saved.value.year, saved.value.businessLines, saved.value.code]).toEqual([2024, ["branding", "video"], created.code]);
    expect(await rowOf(created.id)).toEqual({ code: created.code, number: created.number, year: 2024, business_lines: ["branding", "video"] });
    expect(await detailsEvents(created.id)).toEqual([{ actor_id: actor.id, data: { year: 2024, businessLines: ["branding", "video"] } }]);
  });

  it("an unchanged save writes nothing", async () => {
    const created = await caseIn("in_review");
    const before = await counts();
    await pool.query("select public.update_case_fields($1, 2026, array['branding'], $2)", [created.id, TEST_ACTOR_ID]);
    expect(await counts()).toEqual(before);
    expect(await detailsEvents(created.id)).toEqual([]);
  });

  it.each(["draft", "approved"] as const)("a %s case → STALE_STATUS; nothing written", async (status) => {
    const created = await caseIn(status);
    const before = await rowOf(created.id);
    await expect(pool.query("select public.update_case_fields($1, 2024, array['video'], $2)", [created.id, TEST_ACTOR_ID])).rejects.toMatchObject({
      code: "P0001",
      message: "STALE_STATUS",
    });
    expect(await rowOf(created.id)).toEqual(before);
    expect(await detailsEvents(created.id)).toEqual([]);
  });

  it("refuses an unknown or deleted case (NOT_FOUND), no business line (INVALID_INPUT) and an unknown one (the check)", async () => {
    const created = await caseIn("in_review");
    await expect(pool.query("select public.update_case_fields($1, 2024, array['video'], $2)", [UNKNOWN_ID, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "NOT_FOUND" });
    await expect(pool.query("select public.update_case_fields($1, 2024, '{}', $2)", [created.id, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(pool.query("select public.update_case_fields($1, 2024, array['moda'], $2)", [created.id, TEST_ACTOR_ID])).rejects.toMatchObject({ code: "23514" });
    expect(await detailsEvents(created.id)).toEqual([]);
  });

  it("through the module: a draft is STALE_STATUS, and the code never changes", async () => {
    const draft = await caseIn("draft");
    const { updateCaseFields } = await loadCaseStudy();
    const stale = await updateCaseFields(await signedInActor(), { caseId: draft.id, year: 2024, businessLines: ["video"] });
    expect(stale.ok ? null : stale.error.code).toBe("STALE_STATUS");
    expect((await rowOf(draft.id)).code).toBe(draft.code);
  });
});

describe("rename_case_study: the name of a Da approvare or Approvato case (owner 2026-12-04)", () => {
  /** A committed case walked to `status` through the real transitions (approved through the repository). */
  async function caseIn(status: "draft" | "generating" | "in_review" | "approved") {
    const { transition } = await loadCaseStudy();
    const actor = await signedInActor();
    const created = await createCase();
    if (status === "draft") return created;
    if (status === "generating") {
      const moved = await transition(created.id, "generate", actor);
      if (!moved.ok) throw new Error(`setup transition generate failed: ${moved.error.code}`);
      return created;
    }
    for (const event of ["generate", "generation_succeeded"]) {
      const moved = await transition(created.id, event, actor);
      if (!moved.ok) throw new Error(`setup transition ${event} failed: ${moved.error.code}`);
    }
    if (status === "approved") await approveForSetup(created.id);
    return created;
  }
  const rowOf = async (caseId: string) =>
    (
      await pool.query(
        "select name, code, number, status, head_revision_id, approved_revision_id, head_version from public.case_study where id = $1",
        [caseId],
      )
    ).rows[0];
  const renameEvents = async (caseId: string) =>
    (await pool.query("select actor_id, data from public.case_event where case_id = $1 and type = 'case_renamed' order by at, id", [caseId])).rows;

  it.each(["in_review", "approved"] as const)("renames a %s case (trimmed), keeps everything else, and writes one case_renamed event", async (status) => {
    const created = await caseIn(status);
    const before = await rowOf(created.id);
    const { renameCase } = await loadCaseStudy();
    const actor = await signedInActor();
    const saved = await renameCase(actor, { caseId: created.id, name: "  Nuovo nome  " });
    expect(saved.ok && [saved.value.name, saved.value.code, saved.value.status]).toEqual(["Nuovo nome", created.code, status]);
    expect(await rowOf(created.id)).toEqual({ ...before, name: "Nuovo nome" });
    expect(await renameEvents(created.id)).toEqual([{ actor_id: actor.id, data: { name: "Nuovo nome" } }]);
  });

  it("an unchanged name writes nothing", async () => {
    const created = await caseIn("in_review");
    const before = await counts();
    await pool.query("select public.rename_case_study($1, $2, $3)", [created.id, ` ${created.name} `, TEST_ACTOR_ID]);
    expect(await counts()).toEqual(before);
    expect(await renameEvents(created.id)).toEqual([]);
  });

  // Owner 2026-12-10: a draft is renamed too (a Bozza with pages, from the configurator).
  it("a case in elaborazione → STALE_STATUS; nothing written", async () => {
    const created = await caseIn("generating");
    const before = await rowOf(created.id);
    await expect(pool.query("select public.rename_case_study($1, 'Altro', $2)", [created.id, TEST_ACTOR_ID])).rejects.toMatchObject({
      code: "P0001",
      message: "STALE_STATUS",
    });
    expect(await rowOf(created.id)).toEqual(before);
    expect(await renameEvents(created.id)).toEqual([]);
  });

  it("refuses an unknown case (NOT_FOUND) and a blank or too long name (INVALID_INPUT)", async () => {
    const created = await caseIn("in_review");
    await expect(pool.query("select public.rename_case_study($1, 'Altro', $2)", [UNKNOWN_ID, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "NOT_FOUND" });
    await expect(pool.query("select public.rename_case_study($1, '   ', $2)", [created.id, TEST_ACTOR_ID])).rejects.toMatchObject({ message: "INVALID_INPUT" });
    await expect(pool.query("select public.rename_case_study($1, $2, $3)", [created.id, "x".repeat(121), TEST_ACTOR_ID])).rejects.toMatchObject({
      message: "INVALID_INPUT",
    });
    await pool.query("select public.rename_case_study($1, $2, $3)", [created.id, "x".repeat(120), TEST_ACTOR_ID]);
    expect((await rowOf(created.id)).name).toBe("x".repeat(120));
  });

  it("through the module: a blank name is INVALID_INPUT and a case in elaborazione is STALE_STATUS", async () => {
    const generating = await caseIn("generating");
    const { renameCase } = await loadCaseStudy();
    const actor = await signedInActor();
    const blank = await renameCase(actor, { caseId: generating.id, name: "  " });
    expect(blank.ok ? null : blank.error.code).toBe("INVALID_INPUT");
    const stale = await renameCase(actor, { caseId: generating.id, name: "Altro" });
    expect(stale.ok ? null : stale.error.code).toBe("STALE_STATUS");
    expect((await rowOf(generating.id)).name).toBe(generating.name);
  });

  it("a draft is renamed too (owner 2026-12-10)", async () => {
    const draft = await caseIn("draft");
    await pool.query("select public.rename_case_study($1, 'Altro', $2)", [draft.id, TEST_ACTOR_ID]);
    expect((await rowOf(draft.id)).name).toBe("Altro");
  });

  it("through the module: a soft-deleted case is NOT_FOUND; nothing written", async () => {
    const created = await caseIn("in_review");
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [created.id]);
    const { renameCase } = await loadCaseStudy();
    const gone = await renameCase(await signedInActor(), { caseId: created.id, name: "Altro" });
    expect(gone.ok ? null : gone.error.code).toBe("NOT_FOUND");
    expect((await rowOf(created.id)).name).toBe(created.name);
    expect(await renameEvents(created.id)).toEqual([]);
  });
});

describe("RLS lockout", () => {
  const browser = () =>
    createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

  it.each(["case_study", "case_event", "client", "client_logo", "client_brief", "client_asset", "case_number_counter"])("the browser key is refused reading %s", async (table) => {
    const { data, error } = await browser().from(table).select("*");
    expect(data).toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("the browser key is refused calling create_case_study", async () => {
    const { data, error } = await browser().rpc("create_case_study", {
      p_name: "Intruder",
      p_client_id: acme.id,
      p_year: 2026,
      p_locale: "it",
      p_business_lines: ["branding"],
      p_actor_id: TEST_ACTOR_ID,
    });
    expect(data).toBeNull();
    // Permission denied, or PostgREST hiding a function the role may not execute.
    expect(["42501", "PGRST202"]).toContain(error?.code);
  });

  type Table =
    | "case_study"
    | "case_event"
    | "client"
    | "client_sector"
    | "client_logo"
    | "client_brief"
    | "client_asset"
    | "case_number_counter";
  const INSERTS: Record<Table, string> = {
    case_study: `insert into public.case_study (name, client_id, number, code, year, created_by) values ('I', '${UNKNOWN_ID}', 1, 'I', 2026, '${TEST_ACTOR_ID}')`,
    case_event: `insert into public.case_event (case_id, actor_id, type) values ('${UNKNOWN_ID}', '${TEST_ACTOR_ID}', 'x')`,
    client: `insert into public.client (name, name_key, code, created_by) values ('I', 'i', 'III', '${TEST_ACTOR_ID}')`,
    client_sector: "insert into public.client_sector (key, label, label_key, position) values ('i', 'Intruder', 'intruder', 999)",
    client_logo: `insert into public.client_logo (client_id, path, mime_type, size_bytes, created_by) values ('${UNKNOWN_ID}', 'p', 'image/png', 1, '${TEST_ACTOR_ID}')`,
    client_brief: `insert into public.client_brief (client_id, updated_by) values ('${UNKNOWN_ID}', '${TEST_ACTOR_ID}')`,
    client_asset: `insert into public.client_asset (client_id, position, path, file_name, mime_type, size_bytes, created_by) values ('${UNKNOWN_ID}', 1, 'p', 'f', 'application/pdf', 1, '${TEST_ACTOR_ID}')`,
    case_number_counter: `insert into public.case_number_counter (client_id, year, last_number) values ('${UNKNOWN_ID}', 2026, 1)`,
  };
  const UPDATES: Record<Table, string> = {
    case_study: "name = 'x'",
    case_event: "type = 'x'",
    client: "name = 'x'",
    client_sector: "label = 'Intruder'",
    client_logo: "path = 'x'",
    client_brief: "context = 'x'",
    client_asset: "path = 'x'",
    case_number_counter: "last_number = 1",
  };
  const statements = (table: Table) => ({
    select: `select * from public.${table}`,
    insert: INSERTS[table],
    update: `update public.${table} set ${UPDATES[table]}`,
    delete: `delete from public.${table}`,
  });
  const cases = (["anon", "authenticated"] as const).flatMap((role) =>
    (["case_study", "case_event", "client", "client_sector", "client_logo", "client_brief", "client_asset", "case_number_counter"] as const).flatMap((table) =>
      Object.entries(statements(table)).map(([verb, sql]) => [role, verb, table, sql] as const),
    ),
  );

  it.each(cases)("%s gets permission denied on %s %s", async (role, _verb, _table, sql) => {
    await expect(inRolledBackTx(sql, [], role)).rejects.toMatchObject({ code: "42501" });
  });

  const FUNCTIONS = [
    `public.create_case_study('I', '${UNKNOWN_ID}'::uuid, 2026, 'it', array['branding'], '${TEST_ACTOR_ID}')`,
    `public.update_case_study_details('${UNKNOWN_ID}'::uuid, 'I', '${UNKNOWN_ID}'::uuid, 2026, 'it', array['branding'], '${TEST_ACTOR_ID}')`,
    `public.update_case_fields('${UNKNOWN_ID}'::uuid, 2026, array['branding'], '${TEST_ACTOR_ID}')`,
    `public.rename_case_study('${UNKNOWN_ID}'::uuid, 'I', '${TEST_ACTOR_ID}')`,
    `public.create_client('Intruder', null, null, '${TEST_ACTOR_ID}')`,
    `public.update_client('${UNKNOWN_ID}', 'Intruder', null, null, null, '${TEST_ACTOR_ID}')`,
    `public.add_client_sector('Intruder', '${TEST_ACTOR_ID}')`,
    `public.save_client_brief_field('${UNKNOWN_ID}', 'context', 'x', '${TEST_ACTOR_ID}')`,
    `public.save_client_results('${UNKNOWN_ID}', '[]'::jsonb, '${TEST_ACTOR_ID}')`,
    `public.save_client_testimonial('${UNKNOWN_ID}', 'q', 'a', '${TEST_ACTOR_ID}')`,
    "public.client_brief_results_valid('[]'::jsonb)",
    "public.client_info_text(' x ')",
    `public.delete_client_logo('${UNKNOWN_ID}')`,
    `public.insert_client_asset('${UNKNOWN_ID}', '${UNKNOWN_ID}', 'p', 'f', 'application/pdf', 1, null, null, '${TEST_ACTOR_ID}')`,
    `public.delete_client_asset('${UNKNOWN_ID}')`,
    `public.delete_client('${UNKNOWN_ID}', 'x', '${TEST_ACTOR_ID}')`,
    `public.delete_case_study('${UNKNOWN_ID}', '${TEST_ACTOR_ID}', 'draft')`,
    "public.client_code_letters('Intruder')",
    "public.client_name_key('Intruder')",
    "public.case_study_code('III', 2026, 1)",
  ];
  it.each((["anon", "authenticated"] as const).flatMap((role) => FUNCTIONS.map((call) => [role, call] as const)))(
    "%s may not execute %s",
    async (role, call) => {
      await expect(inRolledBackTx(`select ${call}`, [], role)).rejects.toMatchObject({ code: "42501" });
    },
  );

  it("the old create_client, update_client and rename_client signatures are gone (the sector list ones included)", async () => {
    await expect(inRolledBackTx(`select public.create_client('I', '${TEST_ACTOR_ID}'::uuid)`)).rejects.toMatchObject({ code: "42883" });
    await expect(
      inRolledBackTx(`select public.create_client('I', array['lusso']::text[], 'D'::text, '${TEST_ACTOR_ID}'::uuid)`),
    ).rejects.toMatchObject({ code: "42883" });
    await expect(
      inRolledBackTx(
        `select public.update_client('${UNKNOWN_ID}'::uuid, 'I', array['lusso']::text[], 'D'::text, null::uuid, '${TEST_ACTOR_ID}'::uuid)`,
      ),
    ).rejects.toMatchObject({ code: "42883" });
    await expect(
      inRolledBackTx(`select public.rename_client('${UNKNOWN_ID}'::uuid, 'I', '${TEST_ACTOR_ID}'::uuid)`),
    ).rejects.toMatchObject({ code: "42883" });
  });

  it("the old free-text and pre-2.17 create_case_study signatures are gone", async () => {
    await expect(
      inRolledBackTx(`select public.create_case_study('I', 'X'::text, 2026, 'it', '${TEST_ACTOR_ID}'::uuid)`),
    ).rejects.toMatchObject({ code: "42883" });
    await expect(
      inRolledBackTx(`select public.create_case_study('I', '${UNKNOWN_ID}'::uuid, 2026, 'it', '${TEST_ACTOR_ID}'::uuid)`),
    ).rejects.toMatchObject({ code: "42883" });
  });
});

describe("transition", () => {
  /** Events that walk a new draft case to each status through the real use case. */
  const PATH: Record<CaseStatus, string[]> = {
    draft: [],
    generating: ["generate"],
    in_review: ["generate", "generation_succeeded"],
    approved: ["generate", "generation_succeeded", "approve"],
  };

  async function caseIn(status: CaseStatus) {
    const { transition } = await loadCaseStudy();
    const actor = await signedInActor();
    const created = await createCase();
    for (const event of PATH[status]) {
      if (event === "approve") {
        await approveForSetup(created.id);
        continue;
      }
      const moved = await transition(created.id, event, actor);
      if (!moved.ok) throw new Error(`setup transition ${event} failed: ${moved.error.code}`);
    }
    return created.id;
  }

  async function statusOf(id: string) {
    const { rows } = await pool.query<{ status: string }>("select status from public.case_study where id = $1", [id]);
    return rows[0]?.status;
  }

  async function transitionEvents(id: string) {
    const { rows } = await pool.query(
      "select actor_id, revision_id, data from public.case_event where case_id = $1 and type = 'transition' order by at",
      [id],
    );
    return rows;
  }

  async function expectRefused(result: { ok: boolean; error?: { code: string } }, code: string) {
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error?.code).toBe(code);
  }

  it.each([
    ["draft", "generate", "generating"],
    ["generating", "generation_succeeded", "in_review"],
    ["generating", "generation_failed", "draft"],
  ] as const)("%s --%s--> %s writes the status and one transition event with the actor", async (from, event, to) => {
    const id = await caseIn(from);
    const before = await transitionEvents(id);
    const actor = await signedInActor();
    const { transition } = await loadCaseStudy();
    const result = await transition(id, event, actor);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toMatchObject({ id, status: to });
    expect(await statusOf(id)).toBe(to);
    expect(await transitionEvents(id)).toEqual([
      ...before,
      { actor_id: actor.id, revision_id: null, data: { event, from, to } },
    ]);
  });

  it.each([
    // Approval goes through `approve` only, which checks the pages first (Story 4.8).
    ["approve on in_review", "in_review", "approve"],
    ["approve on draft", "draft", "approve"],
    ["generation_succeeded on draft", "draft", "generation_succeeded"],
    ["generate on in_review", "in_review", "generate"],
    ...["generate", "generation_succeeded", "generation_failed", "approve"].map(
      (event) => [`${event} on approved`, "approved", event] as const,
    ),
    ["an unknown event", "draft", "fork"],
  ] as const)("%s → INVALID_TRANSITION; nothing written", async (_label, status, event) => {
    const id = await caseIn(status);
    const { transition } = await loadCaseStudy();
    const before = await counts();
    await expectRefused(await transition(id, event, await signedInActor()), "INVALID_TRANSITION");
    expect(await statusOf(id)).toBe(status);
    expect(await counts()).toEqual(before);
  });

  it("a status that moved since the read → STALE_STATUS; nothing written", async () => {
    const id = await caseIn("generating");
    // The adapter call the use case makes after reading `draft`.
    const { createSupabaseCaseStudyRepository } = await import("@/modules/case-study/adapters/supabase/case-study-repository");
    const before = await counts();
    const result = await createSupabaseCaseStudyRepository().transition({
      caseId: id,
      event: "generate",
      from: "draft",
      to: "generating",
      actorId: TEST_ACTOR_ID,
    });
    await expectRefused(result, "STALE_STATUS");
    expect(await statusOf(id)).toBe("generating");
    expect(await counts()).toEqual(before);
  });

  it.each([
    ["an unknown id", async () => UNKNOWN_ID],
    [
      "a soft-deleted case",
      async () => {
        const id = await caseIn("draft");
        await pool.query("update public.case_study set deleted_at = now() where id = $1", [id]);
        return id;
      },
    ],
  ])("the adapter maps %s to NOT_FOUND; nothing written", async (_label, setup) => {
    const caseId = await setup();
    const { createSupabaseCaseStudyRepository } = await import("@/modules/case-study/adapters/supabase/case-study-repository");
    const before = await counts();
    const result = await createSupabaseCaseStudyRepository().transition({
      caseId,
      event: "generate",
      from: "draft",
      to: "generating",
      actorId: TEST_ACTOR_ID,
    });
    await expectRefused(result, "NOT_FOUND");
    expect(await counts()).toEqual(before);
  });

  it.each([
    ["an unknown id", async () => UNKNOWN_ID],
    ["a malformed id", async () => "not-a-uuid"],
    [
      "a soft-deleted case",
      async () => {
        const id = await caseIn("draft");
        await pool.query("update public.case_study set deleted_at = now() where id = $1", [id]);
        return id;
      },
    ],
  ])("%s → NOT_FOUND; nothing written", async (_label, setup) => {
    const id = await setup();
    const { transition } = await loadCaseStudy();
    const before = await counts();
    await expectRefused(await transition(id, "generate", await signedInActor()), "NOT_FOUND");
    expect(await counts()).toEqual(before);
  });

  describe("transition_case_study itself", () => {
    const call = "select public.transition_case_study($1, $2, $3, $4, $5)";

    it("raises STALE_STATUS when status is not p_from, writing nothing", async () => {
      const id = await caseIn("generating");
      const before = await counts();
      await expect(inRolledBackTx(call, [id, "generate", "draft", "generating", TEST_ACTOR_ID])).rejects.toMatchObject({
        code: "P0001",
        message: "STALE_STATUS",
      });
      expect(await counts()).toEqual(before);
    });

    it("raises NOT_FOUND for an unknown or soft-deleted case", async () => {
      await expect(inRolledBackTx(call, [UNKNOWN_ID, "generate", "draft", "generating", TEST_ACTOR_ID])).rejects.toMatchObject({
        code: "P0001",
        message: "NOT_FOUND",
      });
      const id = await caseIn("draft");
      await pool.query("update public.case_study set deleted_at = now() where id = $1", [id]);
      await expect(inRolledBackTx(call, [id, "generate", "draft", "generating", TEST_ACTOR_ID])).rejects.toMatchObject({
        code: "P0001",
        message: "NOT_FOUND",
      });
      expect(await statusOf(id)).toBe("draft");
    });

    it("raises INVALID_TRANSITION when from equals to, so no event without a status change", async () => {
      const id = await caseIn("draft");
      await expect(inRolledBackTx(call, [id, "generate", "draft", "draft", TEST_ACTOR_ID])).rejects.toMatchObject({
        code: "P0001",
        message: "INVALID_TRANSITION",
      });
      expect(await transitionEvents(id)).toEqual([]);
    });

    it("rejects a status outside the check constraint, writing no event", async () => {
      const id = await caseIn("draft");
      await expect(inRolledBackTx(call, [id, "generate", "draft", "archived", TEST_ACTOR_ID])).rejects.toMatchObject({
        code: "23514",
      });
      expect(await transitionEvents(id)).toEqual([]);
    });

    it("does not leave status writes open for the rest of the transaction", async () => {
      const id = await caseIn("draft");
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query(call, [id, "generate", "draft", "generating", TEST_ACTOR_ID]);
        await expect(client.query("update public.case_study set status = 'approved' where id = $1", [id])).rejects.toMatchObject({
          code: "P0001",
          message: expect.stringMatching(/only through transition_case_study/),
        });
      } finally {
        await client.query("rollback").catch(() => undefined);
        client.release();
      }
      expect(await statusOf(id)).toBe("draft");
    });

    it.each(["anon", "authenticated"])("%s may not execute it", async (role) => {
      await expect(
        inRolledBackTx(`select public.transition_case_study('${UNKNOWN_ID}', 'generate', 'draft', 'generating', '${TEST_ACTOR_ID}')`, [], role),
      ).rejects.toMatchObject({ code: "42501" });
    });

    it("the browser key is refused calling it", async () => {
      const browser = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const { data, error } = await browser.rpc("transition_case_study", {
        p_case_id: UNKNOWN_ID,
        p_event: "generate",
        p_from: "draft",
        p_to: "generating",
        p_actor_id: TEST_ACTOR_ID,
      });
      expect(data).toBeNull();
      expect(["42501", "PGRST202"]).toContain(error?.code);
    });
  });

  describe("direct status writes", () => {
    it.each(["generating", "approved", "draft"])("update … set status = %s is rejected and the row is unchanged", async (status) => {
      const id = await caseIn("in_review");
      await expect(
        inRolledBackTx("update public.case_study set status = $2 where id = $1", [id, status]),
      ).rejects.toMatchObject({ code: "P0001", message: expect.stringMatching(/only through transition_case_study/) });
      expect(await statusOf(id)).toBe("in_review");
    });

    it("a soft delete is still allowed", async () => {
      const id = await caseIn("draft");
      const { rows } = await inRolledBackTx(
        "update public.case_study set deleted_at = now() where id = $1 returning status, deleted_at is not null as deleted",
        [id],
      );
      expect(rows).toEqual([{ status: "draft", deleted: true }]);
    });

    it("an updated_at touch (and a same-value status assignment) is still allowed", async () => {
      const id = await caseIn("draft");
      const { rows } = await inRolledBackTx(
        "update public.case_study set updated_at = now(), status = status where id = $1 returning status",
        [id],
      );
      expect(rows).toEqual([{ status: "draft" }]);
    });
  });
});

describe("clients and readable case history codes (AD-21)", () => {
  /** Runs `body` on one connection inside a transaction that is always rolled back. */
  async function rolledBack<T>(body: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query("begin");
      return await body(client);
    } finally {
      await client.query("rollback").catch(() => undefined);
      client.release();
    }
  }

  const createClientSql = "select id, name, code from public.create_client($1, 'lusso', 'Cliente di prova.', $2)";
  const createCaseSql = "select number, code from public.create_case_study('Concurrent', $1, $2, 'it', array['branding'], $3)";

  describe("client codes", () => {
    it("gives LUM, LUMI, LUME, CIT, AAX, MXX in order (rules 1 and 3)", async () => {
      const codes = await rolledBack(async (client) => {
        const out: string[] = [];
        for (const name of ["Lumen Srl", "Lumina S.p.A.", "Lume", "Città di Torino", "A2A", "3M"]) {
          out.push((await client.query<TestClient>(createClientSql, [name, TEST_ACTOR_ID])).rows[0].code);
        }
        return out;
      });
      expect(codes).toEqual(["LUM", "LUMI", "LUME", "CIT", "AAX", "MXX"]);
    });

    it.each([
      ["S.p.A.", "SPA"],
      ["Lumen Srl", "LUMEN"],
      ["Lumina S.p.A.", "LUMINA"],
      ["Città di Torino", "CITTADITORINO"],
      ["A2A", "AAX"],
      ["3M", "MXX"],
      ["Rossi & Figli S.n.c.", "ROSSIFIGLI"],
    ])("client_code_letters(%j) is %s", async (name, letters) => {
      const { rows } = await pool.query<{ letters: string }>("select public.client_code_letters($1) as letters", [name]);
      expect(rows).toEqual([{ letters }]);
    });

    it.each(["lumen  srl", " LÙMEN SRL ", "Lumen\tSrl"])("rejects %j after 'Lumen Srl' with CLIENT_NAME_TAKEN; nothing written", async (dup) => {
      await rolledBack(async (client) => {
        await client.query(createClientSql, ["Lumen Srl", TEST_ACTOR_ID]);
        const before = (await client.query("select count(*)::int as n from public.client")).rows[0].n;
        await client.query("savepoint dup");
        await expect(client.query(createClientSql, [dup, TEST_ACTOR_ID])).rejects.toMatchObject({
          code: "P0001",
          message: "CLIENT_NAME_TAKEN",
        });
        await client.query("rollback to savepoint dup");
        expect((await client.query("select count(*)::int as n from public.client")).rows[0].n).toBe(before);
      });
    });

    it("stores the name with whitespace collapsed and trimmed, on create and on rename", async () => {
      await rolledBack(async (client) => {
        const created = (await client.query<TestClient>(createClientSql, ["\t Lumen \n  Srl  ", TEST_ACTOR_ID])).rows[0];
        expect(created.name).toBe("Lumen Srl");
        const logoId = await addTestLogo(client, created.id, TEST_ACTOR_ID);
        const { rows } = await client.query("select name, name_key from public.update_client($1, $2, $3, $4, $5, $6)", [
          created.id,
          "  Lumen\t\tGroup \n",
          TEST_INDUSTRY,
          TEST_DESCRIPTION,
          logoId,
          TEST_ACTOR_ID,
        ]);
        expect(rows).toEqual([{ name: "Lumen Group", name_key: "lumen group" }]);
      });
    });

    it("fails with CLIENT_CODE_EXHAUSTED once the first 3, first 4 and first 3 + A–Z are taken; nothing written", async () => {
      await rolledBack(async (client) => {
        const prefix = await freshPrefix(client);
        const made = [(await createTestClient(client, TEST_ACTOR_ID, nameWithLetters(prefix))).code];
        for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") {
          made.push((await createTestClient(client, TEST_ACTOR_ID, nameWithLetters(prefix + letter))).code);
        }
        expect(made).toEqual([prefix, ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((l) => prefix + l)]);
        const before = (await client.query("select count(*)::int as n from public.client")).rows[0].n;
        await client.query("savepoint all_taken");
        await expect(client.query(createClientSql, [nameWithLetters(`${prefix}QQ`), TEST_ACTOR_ID])).rejects.toMatchObject({
          code: "P0001",
          message: "CLIENT_CODE_EXHAUSTED",
        });
        await client.query("rollback to savepoint all_taken");
        expect((await client.query("select count(*)::int as n from public.client")).rows[0].n).toBe(before);
      });
    });

    it("gives two clients created at once with the same letters different codes", async () => {
      const prefix = await freshPrefix(pool);
      const [a, b] = [await connection(), await connection()];
      try {
        const bPid = await backendPid(b);
        await a.query("begin");
        await b.query("begin");
        const first = (await a.query<TestClient>(createClientSql, [nameWithLetters(prefix), TEST_ACTOR_ID])).rows[0];
        // Blocks on the advisory lock until `a` commits.
        const second = b.query<TestClient>(createClientSql, [nameWithLetters(prefix), TEST_ACTOR_ID]);
        await waitUntilBlocked(bPid);
        await a.query("commit");
        const secondCode = (await second).rows[0].code;
        await b.query("commit");
        expect(first.code).toBe(prefix);
        expect(secondCode).toBe(`${prefix}A`);
      } finally {
        await a.query("rollback").catch(() => undefined);
        await b.query("rollback").catch(() => undefined);
        await a.end();
        await b.end();
      }
    });
  });

  describe("case codes", () => {
    it("numbers per client and year, restarting each year, padded to 2 digits with no upper limit", async () => {
      const client = await createTestClient(pool, TEST_ACTOR_ID);
      const codes = [];
      for (const year of [2025, 2025, 2026]) codes.push((await createCase({ clientId: client.id, year })).code);
      expect(codes).toEqual([`${client.code}-2025-01`, `${client.code}-2025-02`, `${client.code}-2026-01`]);

      // Skip ahead to the 100th case of 2026.
      await pool.query("update public.case_number_counter set last_number = 99 where client_id = $1 and year = 2026", [client.id]);
      const hundredth = await createCase({ clientId: client.id, year: 2026 });
      expect(hundredth).toMatchObject({ number: 100, code: `${client.code}-2026-100` });
    });

    it("gives two parallel creates for the same client and year consecutive numbers", async () => {
      const client = await createTestClient(pool, TEST_ACTOR_ID);
      const [a, b] = [await connection(), await connection()];
      try {
        const bPid = await backendPid(b);
        await a.query("begin");
        await b.query("begin");
        const first = (await a.query(createCaseSql, [client.id, 2026, TEST_ACTOR_ID])).rows[0];
        // Blocks on the counter row until `a` commits.
        const second = b.query(createCaseSql, [client.id, 2026, TEST_ACTOR_ID]);
        await waitUntilBlocked(bPid);
        await a.query("commit");
        const secondRow = (await second).rows[0];
        await b.query("commit");
        expect([first.number, secondRow.number]).toEqual([1, 2]);
        expect([first.code, secondRow.code]).toEqual([`${client.code}-2026-01`, `${client.code}-2026-02`]);
      } finally {
        await a.query("rollback").catch(() => undefined);
        await b.query("rollback").catch(() => undefined);
        await a.end();
        await b.end();
      }
    });

    it("a rolled-back create leaves no gap", async () => {
      const client = await createTestClient(pool, TEST_ACTOR_ID);
      await rolledBack(async (tx) => {
        expect((await tx.query(createCaseSql, [client.id, 2026, TEST_ACTOR_ID])).rows[0].number).toBe(1);
      });
      expect((await createCase({ clientId: client.id })).code).toBe(`${client.code}-2026-01`);
    });

    it("an unknown client → CLIENT_NOT_FOUND; nothing written", async () => {
      const { create } = await loadCaseStudy();
      const before = await counts();
      const result = await create(await signedInActor(), { name: "R", clientId: UNKNOWN_ID, year: 2026, businessLines: ["branding"] });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("CLIENT_NOT_FOUND");
      expect(await counts()).toEqual(before);
    });

    it("a create that fails after the counter (bad locale) rolls the counter back", async () => {
      const client = await createTestClient(pool, TEST_ACTOR_ID);
      await expect(
        pool.query("select public.create_case_study('R', $1, 2026, 'de', array['branding'], $2)", [client.id, TEST_ACTOR_ID]),
      ).rejects.toMatchObject({ code: "23514" });
      expect((await createCase({ clientId: client.id })).number).toBe(1);
    });

    it("reads show the client's current name after a rename; codes stay", async () => {
      const client = await createTestClient(pool, TEST_ACTOR_ID);
      const created = await createCase({ clientId: client.id });
      const renamed = `${client.name} Group`;
      const logoId = await addTestLogo(pool, client.id, TEST_ACTOR_ID);
      const { rows } = await pool.query("select name, code from public.update_client($1, $2, $3, $4, $5, $6)", [
        client.id,
        renamed,
        TEST_INDUSTRY,
        TEST_DESCRIPTION,
        logoId,
        TEST_ACTOR_ID,
      ]);
      expect(rows).toEqual([{ name: renamed, code: client.code }]);
      const { get } = await loadCaseStudy();
      const read = await get(created.id);
      expect(read.ok && read.value).toMatchObject({ code: created.code, client: { id: client.id, name: renamed, code: client.code } });
    });
  });

  describe("immutability", () => {
    let caseId: string;
    let client: TestClient;

    beforeAll(async () => {
      client = await createTestClient(pool, TEST_ACTOR_ID);
      caseId = (await createCase({ clientId: client.id })).id;
    });

    it.each([
      ["case_study.code", "update public.case_study set code = 'ZZZ-2026-01' where id = $1"],
      ["case_study.number", "update public.case_study set number = number + 1000 where id = $1"],
    ])("rejects a change to %s", async (_label, sql) => {
      await expect(inRolledBackTx(sql, [caseId])).rejects.toMatchObject({ code: "P0001", message: expect.stringMatching(/immutable/) });
    });

    it("keeps code and number when the case's year or client changes", async () => {
      const other = await createTestClient(pool, TEST_ACTOR_ID);
      const { rows } = await inRolledBackTx(
        "update public.case_study set year = 2030, client_id = $2 where id = $1 returning code, number",
        [caseId, other.id],
      );
      expect(rows).toEqual([{ code: `${client.code}-2026-01`, number: 1 }]);
    });

    it("rejects a change to client.code", async () => {
      await expect(inRolledBackTx("update public.client set code = 'ZZZ' where id = $1", [client.id])).rejects.toMatchObject({
        code: "P0001",
        message: expect.stringMatching(/immutable/),
      });
    });

    it("keeps client.code and refreshes name_key when the name changes", async () => {
      const { rows } = await inRolledBackTx("update public.client set name = 'Nuovo Nome' where id = $1 returning code, name_key", [
        client.id,
      ]);
      expect(rows).toEqual([{ code: client.code, name_key: "nuovo nome" }]);
    });

    it.each([
      ["DELETE", "delete from public.client where id = $1"],
      ["TRUNCATE", "truncate public.client cascade"],
    ])("rejects %s on client", async (_label, sql) => {
      await expect(inRolledBackTx(sql, sql.includes("$1") ? [client.id] : [])).rejects.toMatchObject({ code: "P0001" });
    });

    it("update_client refuses an unknown client and a taken name", async () => {
      await expect(
        inRolledBackTx("select public.update_client($1, 'x', null, null, null, $2)", [UNKNOWN_ID, TEST_ACTOR_ID]),
      ).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
      await expect(
        inRolledBackTx("select public.update_client($1, $2, null, null, null, $3)", [client.id, ` ${acme.name.toUpperCase()} `, TEST_ACTOR_ID]),
      ).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NAME_TAKEN" });
    });
  });

  it("listClients returns every client with its code, sorted by name", async () => {
    const { listClients } = await loadCaseStudy();
    const result = await listClients();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toContainEqual(acme);
    const collator = new Intl.Collator("it", { sensitivity: "base", numeric: true });
    const names = result.value.map((c) => c.name);
    expect(names).toEqual([...names].sort(collator.compare));
  });

  it("case_study carries client_id, number and code as NOT NULL; the free-text client column is gone", async () => {
    const { rows } = await pool.query<{ column_name: string; is_nullable: string }>(
      `select column_name, is_nullable from information_schema.columns
       where table_schema = 'public' and table_name = 'case_study' and column_name in ('client', 'client_id', 'number', 'code')
       order by column_name`,
    );
    expect(rows).toEqual([
      { column_name: "client_id", is_nullable: "NO" },
      { column_name: "code", is_nullable: "NO" },
      { column_name: "number", is_nullable: "NO" },
    ]);
  });
});

describe("client info (Story 2.14, AD-22)", () => {
  const png = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();

  /** Inserts one `client_logo` row for `clientId` directly (as the confirm step would). */
  async function insertLogo(clientId: string) {
    const id = randomUUID();
    await pool.query(
      "insert into public.client_logo (id, client_id, path, mime_type, size_bytes, created_by) values ($1, $2, $3, 'image/png', 2048, $4)",
      [id, clientId, `clients/${clientId}/logos/${id}.png`, TEST_ACTOR_ID],
    );
    return id;
  }

  it("keeps description and logo_id nullable (legacy dev clients); a new client starts without a logo", async () => {
    const { rows: columns } = await pool.query<{ column_name: string; is_nullable: string }>(
      `select column_name, is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'client' and column_name in ('description', 'logo_id')
        order by column_name`,
    );
    expect(columns).toEqual([
      { column_name: "description", is_nullable: "YES" },
      { column_name: "logo_id", is_nullable: "YES" },
    ]);
    const { rows } = await pool.query("select description, logo_id from public.client where id = $1", [acme.id]);
    expect(rows).toEqual([{ description: TEST_DESCRIPTION, logo_id: null }]);
  });

  it("creates client_logo with the AD-22 columns", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'client_logo' order by column_name",
    );
    expect(rows.map((r) => r.column_name)).toEqual([
      "client_id",
      "created_at",
      "created_by",
      // Balanced logos (20261216160000): the measured drawing, all null until measured.
      "fit_crop_h",
      "fit_crop_w",
      "fit_crop_x",
      "fit_crop_y",
      "fit_optical",
      "fit_ratio",
      "fit_version",
      "id",
      "mime_type",
      "path",
      "size_bytes",
    ]);
  });

  it("stores a logo's measured drawing all at once, within range, or none of it (20261216160000, 20261216170000)", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await insertLogo(client.id);
    const set = "update public.client_logo set fit_ratio = $2, fit_optical = $3, fit_crop_x = $4, fit_crop_y = $5, fit_crop_w = $6, fit_crop_h = $7, fit_version = $8 where id = $1";
    const good = [logoId, 2, 0.95, 0.1, 0.3, 0.8, 0.4, 1];
    expect((await inRolledBackTx(set, good)).rowCount).toBe(1);
    for (const bad of [
      [logoId, 2, 0.95, 0.1, 0.3, 0.8, null, 1], // partial
      [logoId, 0, 0.95, 0.1, 0.3, 0.8, 0.4, 1], // ratio not positive
      [logoId, 2, 3, 0.1, 0.3, 0.8, 0.4, 1], // optical out of range
      [logoId, 2, 0.95, 0.1, 0.3, 1.2, 0.4, 1], // crop wider than the image
      [logoId, 2, 0.95, 0.1, 0.3, 0.8, 0.4, 0], // no version
    ]) {
      await expect(inRolledBackTx(set, bad)).rejects.toMatchObject({ code: "23514" });
    }
  });

  it("accepts a description of any length and refuses a blank one (20261210120000)", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const { rows } = await inRolledBackTx("update public.client set description = $2 where id = $1 returning char_length(description) as n", [
      client.id,
      "😀".repeat(5000),
    ]);
    expect(rows).toEqual([{ n: 5000 }]);
    await expect(inRolledBackTx("update public.client set description = '   ' where id = $1", [client.id])).rejects.toMatchObject({
      code: "23514",
    });
  });

  it("create_client and update_client store trimmed info", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await insertLogo(client.id);
    const { rows } = await inRolledBackTx(
      "select industry, description from public.update_client($1, $2, $3, $4, $5, $6)",
      [client.id, client.name, "energia", "\n Brand di moda.  ", logoId, TEST_ACTOR_ID],
    );
    expect(rows).toEqual([{ industry: "energia", description: "Brand di moda." }]);
  });

  it("through the action: saves a description of any length, on create and on update", async () => {
    const { createClient } = await loadClientActions();
    const added = await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: "lusso", description: "😀".repeat(5000) });
    if (!added.ok) throw new Error(`createClient failed: ${added.error.code}`);
    expect(added.value).toMatchObject({ industry: "lusso", description: "😀".repeat(5000), logoId: null });

    const logoId = await insertLogo(added.value.id);
    const { rows } = await pool.query(
      "select description from public.update_client($1, $2, $3, $4, $5, $6)",
      [added.value.id, added.value.name, "lusso", "d".repeat(6000), logoId, TEST_ACTOR_ID],
    );
    expect(rows).toEqual([{ description: "d".repeat(6000) }]);
  });

  it("client_logo accepts image/svg+xml (20261019160000) alongside PNG, JPEG and WebP", async () => {
    for (const mime of ["image/png", "image/jpeg", "image/webp", "image/svg+xml"]) {
      const { rowCount } = await inRolledBackTx(
        "insert into public.client_logo (client_id, path, mime_type, size_bytes, created_by) values ($1, $2, $3, 2048, $4)",
        [acme.id, `clients/${acme.id}/logos/${randomUUID()}.x`, mime, TEST_ACTOR_ID],
      );
      expect(rowCount, mime).toBe(1);
    }
  });

  it("the material bucket allows image/svg+xml for the signed logo PUT", async () => {
    const { rows } = await pool.query<{ types: string[] }>("select allowed_mime_types as types from storage.buckets where id = 'material'");
    expect(rows).toHaveLength(1);
    expect(rows[0].types).toContain("image/svg+xml");
    expect(rows[0].types.filter((t) => t === "image/svg+xml")).toHaveLength(1);
  });

  it.each([
    ["mime_type", "image/gif", 2048],
    ["mime_type", "image/svg", 2048],
    ["size_bytes", "image/png", 0],
    ["size_bytes", "image/png", 5 * 1024 * 1024 + 1],
  ])("client_logo refuses a %s outside the limits (%s, %i B)", async (_label, mime, size) => {
    await expect(
      inRolledBackTx(
        "insert into public.client_logo (client_id, path, mime_type, size_bytes, created_by) values ($1, $2, $3, $4, $5)",
        [acme.id, `clients/${acme.id}/logos/${randomUUID()}.x`, mime, size, TEST_ACTOR_ID],
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("client_logo rows can now be updated and deleted directly (no append-only guard)", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await insertLogo(client.id);
    const { rows } = await inRolledBackTx("update public.client_logo set path = 'x' where id = $1 returning path", [logoId]);
    expect(rows).toEqual([{ path: "x" }]);
    const deleted = await inRolledBackTx("delete from public.client_logo where id = $1", [logoId]);
    expect(deleted.rowCount).toBe(1);
    const { rows: triggers } = await pool.query(
      "select tgname from pg_catalog.pg_trigger where tgrelid = 'public.client_logo'::regclass and not tgisinternal",
    );
    expect(triggers).toEqual([]);
  });

  it("delete_client_logo deletes a logo no client shows, and refuses one in use with CLIENT_LOGO_IN_USE", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const first = await insertLogo(client.id);
    const second = await insertLogo(client.id);
    await pool.query("select public.update_client($1, $2, $3, $4, $5, $6)", [
      client.id,
      client.name,
      TEST_INDUSTRY,
      TEST_DESCRIPTION,
      second,
      TEST_ACTOR_ID,
    ]);

    await expect(pool.query("select public.delete_client_logo($1)", [second])).rejects.toMatchObject({
      code: "P0001",
      message: "CLIENT_LOGO_IN_USE",
    });
    expect((await pool.query("select count(*)::int as n from public.client_logo where id = $1", [second])).rows[0].n).toBe(1);

    expect((await pool.query("select public.delete_client_logo($1) as deleted", [first])).rows).toEqual([{ deleted: true }]);
    expect((await pool.query("select public.delete_client_logo($1) as deleted", [first])).rows).toEqual([{ deleted: false }]);
    expect((await pool.query("select count(*)::int as n from public.client_logo where id = $1", [first])).rows[0].n).toBe(0);
  });

  it("through the action, replacing a logo deletes the old row and object; it can't be cleared", async () => {
    const { createClient, updateClient, requestClientLogoUpload, confirmClientLogoUpload } = await loadClientActions();
    const added = await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: "lusso", description: "Brand." });
    if (!added.ok) throw new Error(`createClient failed: ${added.error.code}`);
    const clientId = added.value.id;
    const upload = async () => {
      const bytes = await png(800, 400);
      const presigned = await requestClientLogoUpload({ clientId, contentType: "image/png", sizeBytes: bytes.byteLength });
      if (!presigned.ok) throw new Error(`presign failed: ${presigned.error.code}`);
      const { logoId, url, method, headers } = presigned.value;
      expect((await fetch(url, { method, headers, body: new Blob([new Uint8Array(bytes)]) })).status).toBe(200);
      expect(await confirmClientLogoUpload({ clientId, logoId, contentType: "image/png" })).toEqual({ ok: true, value: { logoId } });
      return logoId;
    };
    const link = (logoId: string | null) =>
      updateClient({ clientId, name: added.value.name, industry: "lusso", description: "Brand.", logoId });
    const objects = async () => {
      const { data } = await createSupabaseAdmin().storage.from("material").list(`clients/${clientId}/logos`);
      return (data ?? []).map((o) => o.name).sort();
    };
    const rows = async () =>
      (await pool.query("select id from public.client_logo where client_id = $1", [clientId])).rows.map((r) => r.id);

    const first = await upload();
    expect(await link(first)).toMatchObject({ ok: true, value: { logoId: first } });
    const second = await upload();
    expect(await link(second)).toMatchObject({ ok: true, value: { logoId: second } });
    expect(await rows()).toEqual([second]);
    expect(await objects()).toEqual([`${second}.png`]);

    expect(await link(null)).toMatchObject({ ok: false, status: 400, error: { code: "CLIENT_FIELD_INVALID", fields: ["logoId"] } });
    expect(await rows()).toEqual([second]);
    expect(await objects()).toEqual([`${second}.png`]);
  });

  it.each([
    ["another client's logo", true],
    ["an unknown logo", false],
  ])("update_client refuses %s with CLIENT_LOGO_INVALID; nothing written", async (_label, foreign) => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const other = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = foreign ? await insertLogo(other.id) : randomUUID();
    await expect(
      pool.query("select public.update_client($1, 'Renamed too', $2, 'Brand.', $3, $4)", [client.id, "energia", logoId, TEST_ACTOR_ID]),
    ).rejects.toMatchObject({ code: "P0001", message: "CLIENT_LOGO_INVALID" });
    const { rows } = await pool.query("select name, industry, logo_id from public.client where id = $1", [client.id]);
    expect(rows).toEqual([{ name: client.name, industry: TEST_INDUSTRY, logo_id: null }]);
  });

  it("getClientInfoForCase returns the client's current values and brief; a deleted or unknown case is NOT_FOUND", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await insertLogo(client.id);
    const created = await createCase({ clientId: client.id });
    const { getClientInfoForCase } = await loadCaseStudy();
    // No brief row yet: the empty brief.
    expect(await getClientInfoForCase(created.id)).toMatchObject({
      ok: true,
      value: { brief: { context: "", solution: "", results: [], testimonialQuote: "", testimonialAuthor: "" } },
    });
    await pool.query("select public.update_client($1, $2, $3, 'Brand.', $4, $5)", [client.id, client.name, "energia", logoId, TEST_ACTOR_ID]);
    await pool.query("select public.save_client_results($1, $2::jsonb, $3)", [
      client.id,
      JSON.stringify([{ label: "Più clienti", value: "+20%" }]),
      TEST_ACTOR_ID,
    ]);
    // Read live: the edit shows at once.
    expect(await getClientInfoForCase(created.id)).toEqual({
      ok: true,
      value: {
        clientId: client.id,
        name: client.name,
        industry: { key: "energia", label: "Energia" },
        description: "Brand.",
        logoId,
        brief: { context: "", solution: "", results: [{ label: "Più clienti", value: "+20%" }], testimonialQuote: "", testimonialAuthor: "" },
      },
    });
    await pool.query("update public.case_study set deleted_at = now() where id = $1", [created.id]);
    expect(await getClientInfoForCase(created.id)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await getClientInfoForCase(UNKNOWN_ID)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("round trip: presign → PUT under clients/{clientId}/logos/ → confirm → link → signed GET on the client page", async () => {
    const { createClient, updateClient, requestClientLogoUpload, confirmClientLogoUpload } = await loadClientActions();
    const added = await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: "lusso", description: "Brand." });
    if (!added.ok) throw new Error(`createClient failed: ${added.error.code}`);
    const clientId = added.value.id;
    const bytes = await png(800, 400);

    const presigned = await requestClientLogoUpload({ clientId, contentType: "image/png", sizeBytes: bytes.byteLength });
    if (!presigned.ok) throw new Error(`presign failed: ${presigned.error.code}`);
    const { logoId, url, method, headers } = presigned.value;
    expect(new URL(url).pathname).toContain(`/object/upload/sign/material/clients/${clientId}/logos/${logoId}.png`);
    expect((await fetch(url, { method, headers, body: new Blob([new Uint8Array(bytes)]) })).status).toBe(200);

    const confirmed = await confirmClientLogoUpload({ clientId, logoId, contentType: "image/png" });
    expect(confirmed).toEqual({ ok: true, value: { logoId } });
    const { rows } = await pool.query("select client_id, path, mime_type, size_bytes::int as size from public.client_logo where id = $1", [logoId]);
    expect(rows).toEqual([{ client_id: clientId, path: `clients/${clientId}/logos/${logoId}.png`, mime_type: "image/png", size: bytes.byteLength }]);

    const linked = await updateClient({ clientId, name: added.value.name, industry: "lusso", description: "Brand.", logoId });
    expect(linked).toMatchObject({ ok: true, value: { logoId } });
    const { getClient } = await loadCaseStudy();
    const read = await getClient(clientId);
    if (!read.ok || read.value.logoUrl === null) throw new Error("no logo url");
    const fetched = await fetch(read.value.logoUrl);
    expect(fetched.status).toBe(200);
    expect(fetched.headers.get("content-type")).toBe("image/png");
    const jwt = new URL(read.value.logoUrl).searchParams.get("token") as string;
    const claims = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8")) as { iat: number; exp: number };
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(900);
  });

  it("round trip: a clean 10 px SVG is presigned, PUT as .svg, confirmed with no pixel rule and served as image/svg+xml", async () => {
    const { requestClientLogoUpload, confirmClientLogoUpload } = await loadClientActions();
    const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>');
    const presigned = await requestClientLogoUpload({ clientId: acme.id, contentType: "image/svg+xml", sizeBytes: bytes.byteLength });
    if (!presigned.ok) throw new Error(`presign failed: ${presigned.error.code}`);
    const { logoId, url, method, headers } = presigned.value;
    expect(new URL(url).pathname).toContain(`/object/upload/sign/material/clients/${acme.id}/logos/${logoId}.svg`);
    expect((await fetch(url, { method, headers, body: new Blob([new Uint8Array(bytes)]) })).status).toBe(200);
    expect(await confirmClientLogoUpload({ clientId: acme.id, logoId, contentType: "image/svg+xml" })).toEqual({ ok: true, value: { logoId } });
    const { rows } = await pool.query("select mime_type, size_bytes::int as size from public.client_logo where id = $1", [logoId]);
    expect(rows).toEqual([{ mime_type: "image/svg+xml", size: bytes.byteLength }]);
  });

  it.each([
    ["an SVG with a script", async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "image/svg+xml"],
    ["an SVG with an external link", async () => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>'), "image/svg+xml"],
    ["PNG bytes declared as SVG", () => png(800, 400), "image/svg+xml"],
    ["a 300 px PNG", () => png(300, 900), "image/png"],
    ["bytes that are not the declared type", async () => Buffer.from("GIF89a not really"), "image/png"],
  ])("confirm refuses %s with CLIENT_LOGO_INVALID and writes no row", async (_label, make, contentType) => {
    const { requestClientLogoUpload, confirmClientLogoUpload } = await loadClientActions();
    const bytes = await make();
    const presigned = await requestClientLogoUpload({ clientId: acme.id, contentType, sizeBytes: bytes.byteLength });
    if (!presigned.ok) throw new Error(`presign failed: ${presigned.error.code}`);
    const { logoId, url, method, headers } = presigned.value;
    expect((await fetch(url, { method, headers, body: new Blob([new Uint8Array(bytes)]) })).status).toBe(200);
    const before = await counts();
    expect(await confirmClientLogoUpload({ clientId: acme.id, logoId, contentType })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_LOGO_INVALID" },
    });
    expect(await counts()).toEqual(before);
  });

  it("confirming the same logo id twice is CLIENT_LOGO_INVALID; the first row stands", async () => {
    const { requestClientLogoUpload, confirmClientLogoUpload } = await loadClientActions();
    const bytes = await png(800, 400);
    const presigned = await requestClientLogoUpload({ clientId: acme.id, contentType: "image/png", sizeBytes: bytes.byteLength });
    if (!presigned.ok) throw new Error(`presign failed: ${presigned.error.code}`);
    const { logoId, url, method, headers } = presigned.value;
    expect((await fetch(url, { method, headers, body: new Blob([new Uint8Array(bytes)]) })).status).toBe(200);
    expect(await confirmClientLogoUpload({ clientId: acme.id, logoId, contentType: "image/png" })).toEqual({ ok: true, value: { logoId } });
    const before = await counts();
    expect(await confirmClientLogoUpload({ clientId: acme.id, logoId, contentType: "image/png" })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_LOGO_INVALID" },
    });
    expect(await counts()).toEqual(before);
  });

  it("presign refuses GIF, PDF, a file over 5 MB and a 6 MB SVG with CLIENT_LOGO_INVALID", async () => {
    const { requestClientLogoUpload } = await loadClientActions();
    for (const declared of [
      { contentType: "image/svg+xml", sizeBytes: 6 * 1024 * 1024 },
      { contentType: "image/gif", sizeBytes: 10 },
      { contentType: "application/pdf", sizeBytes: 10 },
      { contentType: "image/png", sizeBytes: 5 * 1024 * 1024 + 1 },
    ]) {
      expect(await requestClientLogoUpload({ clientId: acme.id, ...declared })).toMatchObject({
        ok: false,
        status: 400,
        error: { code: "CLIENT_LOGO_INVALID" },
      });
    }
  });
});

describe("client wizard (Story 2.15)", () => {
  const save = (clientId: string, field: string, text: string, db: pg.Pool | pg.PoolClient = pool) =>
    db.query<{ previous: string }>("select public.save_client_brief_field($1, $2, $3, $4) as previous", [clientId, field, text, TEST_ACTOR_ID]);

  it("create_client takes a blank description and stores none: Descrizione is optional (owner, 2026-12-09)", async () => {
    const { rows } = await pool.query<{ description: string | null }>(
      "select (public.create_client($1, $2, '  ', $3)).description",
      [nameWithLetters(await freshPrefix(pool)), "lusso", TEST_ACTOR_ID],
    );
    expect(rows).toEqual([{ description: null }]);
  });

  it("update_client takes a blank description and stores none", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await addTestLogo(pool, client.id, TEST_ACTOR_ID);
    await pool.query("select public.update_client($1, $2, $3, $4, $5, $6)", [client.id, client.name, "lusso", "", logoId, TEST_ACTOR_ID]);
    const { rows } = await pool.query("select description, logo_id from public.client where id = $1", [client.id]);
    expect(rows).toEqual([{ description: null, logo_id: logoId }]);
  });

  it("update_client refuses an unknown sector and a null logo; nothing written", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await addTestLogo(pool, client.id, TEST_ACTOR_ID);
    const sql = "select public.update_client($1, $2, $3, $4, $5, $6)";
    await expect(pool.query(sql, [client.id, client.name, "moda", "Brand.", logoId, TEST_ACTOR_ID])).rejects.toMatchObject({
      code: "P0001",
      message: "CLIENT_FIELD_INVALID",
      detail: "industry",
    });
    await expect(pool.query(sql, [client.id, client.name, "lusso", "Brand.", null, TEST_ACTOR_ID])).rejects.toMatchObject({
      code: "P0001",
      message: "CLIENT_FIELD_INVALID",
      detail: "logoId",
    });
    const { rows } = await pool.query("select industry, description, logo_id from public.client where id = $1", [client.id]);
    expect(rows).toEqual([{ industry: TEST_INDUSTRY, description: TEST_DESCRIPTION, logo_id: null }]);
  });

  it("creates client_brief with one row per client, RLS on and the 5000-character checks", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'client_brief' order by column_name",
    );
    expect(rows.map((r) => r.column_name)).toEqual([
      "client_id",
      "context",
      "results",
      "solution",
      "testimonial_author",
      "testimonial_quote",
      "updated_at",
      "updated_by",
    ]);
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    for (const field of ["context", "solution"]) {
      const at = await inRolledBackTx(
        `insert into public.client_brief (client_id, ${field}, updated_by) values ($1, $2, $3) returning char_length(${field}) as n`,
        [client.id, ` ${"😀".repeat(5000)} `, TEST_ACTOR_ID],
      );
      expect(at.rows).toEqual([{ n: 5002 }]);
      await expect(
        inRolledBackTx(`insert into public.client_brief (client_id, ${field}, updated_by) values ($1, $2, $3)`, [
          client.id,
          "x".repeat(5001),
          TEST_ACTOR_ID,
        ]),
      ).rejects.toMatchObject({ code: "23514", message: expect.stringContaining(`client_brief_${field}_check`) });
    }
  });

  it("save_client_brief_field creates the row on the first change, updates one field, and returns the previous text", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    expect((await save(client.id, "context", "")).rows).toEqual([{ previous: "" }]);
    expect((await pool.query("select count(*)::int as n from public.client_brief where client_id = $1", [client.id])).rows[0].n).toBe(0);
    expect((await save(client.id, "context", "Primo.")).rows).toEqual([{ previous: "" }]);
    expect((await save(client.id, "solution", "Esiti.")).rows).toEqual([{ previous: "" }]);
    const { rows: [first] } = await pool.query("select updated_at from public.client_brief where client_id = $1", [client.id]);
    // Saving the stored text again writes nothing.
    expect((await save(client.id, "context", "Primo.")).rows).toEqual([{ previous: "Primo." }]);
    const { rows } = await pool.query("select context, solution, results, updated_by, updated_at from public.client_brief where client_id = $1", [
      client.id,
    ]);
    expect(rows).toEqual([{ context: "Primo.", solution: "Esiti.", results: [], updated_by: TEST_ACTOR_ID, updated_at: first.updated_at }]);
  });

  it("save_client_brief_field refuses an unknown client, an unknown field and an over-long text; nothing written", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const before = await counts();
    await expect(save(UNKNOWN_ID, "context", "x")).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
    await expect(save(client.id, "sector", "x")).rejects.toMatchObject({ code: "P0001", message: "UNKNOWN_FIELD" });
    // The old free-text results is no brief text any more.
    await expect(save(client.id, "results", "x")).rejects.toMatchObject({ code: "P0001", message: "UNKNOWN_FIELD" });
    await expect(save(client.id, "solution", "x".repeat(5001))).rejects.toMatchObject({ code: "23514" });
    expect(await counts()).toEqual(before);
  });

  it("through the actions: CLIENT_FIELD_INVALID and CLIENT_FIELD_TOO_LONG write nothing; a full client lists as complete", async () => {
    const { createClient, updateClient, saveClientBriefField } = await loadClientActions();
    const { listClientSummaries, getClient } = await loadCaseStudy();
    const before = await counts();
    expect(await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: "moda", description: "Brand." })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_FIELD_INVALID", fields: ["industry"] },
    });
    expect(await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: null, description: "Brand." })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_FIELD_INVALID", fields: ["industry"] },
    });
    expect(await counts()).toEqual(before);

    const added = await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: "energia", description: "Brand." });
    if (!added.ok) throw new Error(`createClient failed: ${added.error.code}`);
    expect(added.value.industry).toBe("energia");
    const clientId = added.value.id;
    const summary = async () => {
      const listed = await listClientSummaries();
      if (!listed.ok) throw new Error("listClientSummaries failed");
      return listed.value.find((c) => c.id === clientId);
    };
    expect(await summary()).toMatchObject({ complete: false });

    expect(await saveClientBriefField({ clientId, field: "context", text: "x".repeat(5001) })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_FIELD_TOO_LONG", fields: ["context"] },
    });
    for (const field of ["context", "solution"]) {
      expect(await saveClientBriefField({ clientId, field, text: `${field}.` })).toEqual({ ok: true, value: { field, text: `${field}.` } });
    }
    expect(await summary()).toMatchObject({ complete: false });
    const logoId = await addTestLogo(pool, clientId, TEST_ACTOR_ID);
    expect(await updateClient({ clientId, name: added.value.name, industry: "energia", description: "Brand.", logoId })).toMatchObject({
      ok: true,
    });
    // Complete with no results and no testimonial: both are optional.
    expect(await summary()).toMatchObject({ complete: true });
    const read = await getClient(clientId);
    expect(read.ok && read.value.brief).toEqual({ context: "context.", solution: "solution.", results: [], testimonialQuote: "", testimonialAuthor: "" });
  });
});

describe("client results and testimonial (2026-10-22)", () => {
  const saveResults = (clientId: string, results: unknown, db: pg.Pool | pg.PoolClient = pool) =>
    db.query<{ changed: boolean }>("select public.save_client_results($1, $2::jsonb, $3) as changed", [clientId, JSON.stringify(results), TEST_ACTOR_ID]);
  const saveTestimonial = (clientId: string, quote: string, author: string) =>
    pool.query<{ changed: boolean }>("select public.save_client_testimonial($1, $2, $3, $4) as changed", [clientId, quote, author, TEST_ACTOR_ID]);
  const brief = async (clientId: string) =>
    (
      await pool.query("select results, testimonial_quote, testimonial_author, updated_by from public.client_brief where client_id = $1", [clientId])
    ).rows;

  it("adds results as jsonb (default []) and the testimonial texts (default ''); the old results text is gone", async () => {
    const { rows } = await pool.query<{ column_name: string; data_type: string; is_nullable: string; column_default: string | null }>(
      `select column_name, data_type, is_nullable, column_default from information_schema.columns
        where table_schema = 'public' and table_name = 'client_brief' and column_name in ('results', 'testimonial_quote', 'testimonial_author')
        order by column_name`,
    );
    expect(rows).toEqual([
      { column_name: "results", data_type: "jsonb", is_nullable: "NO", column_default: "'[]'::jsonb" },
      { column_name: "testimonial_author", data_type: "text", is_nullable: "NO", column_default: "''::text" },
      { column_name: "testimonial_quote", data_type: "text", is_nullable: "NO", column_default: "''::text" },
    ]);
  });

  it("client_brief_results_check accepts at most 3 trimmed label + value pairs within 80 and 20 characters", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const insert = (results: unknown) =>
      inRolledBackTx("insert into public.client_brief (client_id, results, updated_by) values ($1, $2::jsonb, $3)", [
        client.id,
        JSON.stringify(results),
        TEST_ACTOR_ID,
      ]);
    const row = { label: "Visite", value: "2,4M" };
    for (const good of [[], [row], [row, row, row], [{ label: "😀".repeat(80), value: "😀".repeat(20) }]]) {
      await expect(insert(good)).resolves.toBeTruthy();
    }
    for (const bad of [
      [row, row, row, row],
      { label: "Visite", value: "1" },
      "Più clienti.",
      [{ label: "Visite" }],
      [{ label: "Visite", value: "1", extra: "x" }],
      [{ label: "Visite", value: 1 }],
      [{ label: "", value: "1" }],
      [{ label: "Visite", value: " 1" }],
      [{ label: "x".repeat(81), value: "1" }],
      [{ label: "Visite", value: "x".repeat(21) }],
      ["Visite"],
    ]) {
      await expect(insert(bad)).rejects.toMatchObject({ code: "23514", message: expect.stringContaining("client_brief_results_check") });
    }
  });

  it("the testimonial checks: quote ≤ 600, author ≤ 120 (trimmed), and no author without a quote", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const insert = (quote: string, author: string) =>
      inRolledBackTx("insert into public.client_brief (client_id, testimonial_quote, testimonial_author, updated_by) values ($1, $2, $3, $4)", [
        client.id,
        quote,
        author,
        TEST_ACTOR_ID,
      ]);
    await expect(insert(` ${"😀".repeat(600)} `, ` ${"😀".repeat(120)} `)).resolves.toBeTruthy();
    await expect(insert("Frase.", "")).resolves.toBeTruthy();
    await expect(insert("x".repeat(601), "")).rejects.toMatchObject({ code: "23514", message: expect.stringContaining("client_brief_testimonial_quote_check") });
    await expect(insert("x", "x".repeat(121))).rejects.toMatchObject({ code: "23514", message: expect.stringContaining("client_brief_testimonial_author_check") });
    await expect(insert(" ", "Ada Rossi")).rejects.toMatchObject({ code: "23514", message: expect.stringContaining("client_brief_testimonial_check") });
  });

  it("save_client_results creates the row on the first change, replaces the list, and says whether it changed", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    expect((await saveResults(client.id, [])).rows).toEqual([{ changed: false }]);
    expect(await brief(client.id)).toEqual([]);
    const two = [
      { label: "Visite", value: "2,4M" },
      { label: "Follower", value: "+35%" },
    ];
    expect((await saveResults(client.id, two)).rows).toEqual([{ changed: true }]);
    expect((await saveResults(client.id, two)).rows).toEqual([{ changed: false }]);
    expect(await brief(client.id)).toEqual([{ results: two, testimonial_quote: "", testimonial_author: "", updated_by: TEST_ACTOR_ID }]);
    expect((await saveResults(client.id, [])).rows).toEqual([{ changed: true }]);
    expect(await brief(client.id)).toMatchObject([{ results: [] }]);
  });

  it("save_client_testimonial creates the row on the first change, keeps the other fields, and says whether it changed", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    expect((await saveTestimonial(client.id, "", "")).rows).toEqual([{ changed: false }]);
    expect(await brief(client.id)).toEqual([]);
    await pool.query("select public.save_client_brief_field($1, 'context', 'Contesto.', $2)", [client.id, TEST_ACTOR_ID]);
    expect((await saveTestimonial(client.id, "Ci hanno capiti.", "")).rows).toEqual([{ changed: true }]);
    expect((await saveTestimonial(client.id, "Ci hanno capiti.", "Ada Rossi, CEO")).rows).toEqual([{ changed: true }]);
    expect((await saveTestimonial(client.id, "Ci hanno capiti.", "Ada Rossi, CEO")).rows).toEqual([{ changed: false }]);
    const { rows } = await pool.query("select context, testimonial_quote, testimonial_author from public.client_brief where client_id = $1", [client.id]);
    expect(rows).toEqual([{ context: "Contesto.", testimonial_quote: "Ci hanno capiti.", testimonial_author: "Ada Rossi, CEO" }]);
  });

  it("refuses an unknown or deleted client, a malformed list and a lone author; nothing written", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const before = await counts();
    await expect(saveResults(UNKNOWN_ID, [])).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
    await expect(saveTestimonial(UNKNOWN_ID, "Frase.", "")).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
    await expect(saveResults(client.id, [{ label: "Visite", value: "" }])).rejects.toMatchObject({ code: "23514" });
    await expect(saveTestimonial(client.id, "", "Ada Rossi")).rejects.toMatchObject({ code: "23514" });
    expect(await counts()).toEqual(before);
    await pool.query("select public.delete_client($1, $2, $3)", [client.id, client.name, TEST_ACTOR_ID]);
    await expect(saveResults(client.id, [{ label: "Visite", value: "1" }])).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
    await expect(saveTestimonial(client.id, "Frase.", "")).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
  });

  it("through the actions: saves, reads back, and refuses a half row, a long value and a lone author as field errors", async () => {
    const { createClient, saveClientResults, saveClientTestimonial } = await loadClientActions();
    const { getClient } = await loadCaseStudy();
    const added = await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: "lusso", description: "Brand." });
    if (!added.ok) throw new Error(`createClient failed: ${added.error.code}`);
    const clientId = added.value.id;
    const results = [
      { label: " Candidature ricevute ", value: "+180%" },
      { label: "Follower su LinkedIn", value: "+35%" },
    ];
    const trimmed = [
      { label: "Candidature ricevute", value: "+180%" },
      { label: "Follower su LinkedIn", value: "+35%" },
    ];
    expect(await saveClientResults({ clientId, results })).toEqual({ ok: true, value: { results: trimmed } });
    expect(await saveClientTestimonial({ clientId, quote: "Ci hanno capiti.", author: "" })).toEqual({
      ok: true,
      value: { quote: "Ci hanno capiti.", author: "" },
    });
    expect(await saveClientResults({ clientId, results: [{ label: "Visite", value: "" }] })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_FIELD_INVALID", fields: ["results"] },
    });
    expect(await saveClientResults({ clientId, results: [{ label: "Visite", value: "x".repeat(21) }] })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_FIELD_TOO_LONG", fields: ["results"] },
    });
    expect(await saveClientTestimonial({ clientId, quote: "", author: "Ada Rossi" })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_FIELD_INVALID", fields: ["quote"] },
    });
    const read = await getClient(clientId);
    expect(read.ok && read.value.brief).toEqual({
      context: "",
      solution: "",
      results: trimmed,
      testimonialQuote: "Ci hanno capiti.",
      testimonialAuthor: "",
    });
  });
});

describe("client sector, one from a shared list (2026-10-22)", () => {
  const SECTOR_MIGRATION = join(
    fileURLToPath(new URL("../..", import.meta.url)),
    "supabase",
    "migrations",
    "20261022140000_case_study_client_sector.sql",
  );
  const add = (label: string, db: pg.Pool | pg.PoolClient = pool) =>
    db.query<{ key: string; label: string; label_key: string; position: number; created_by: string | null }>(
      "select key, label, label_key, position, created_by from public.add_client_sector($1, $2)",
      [label, TEST_ACTOR_ID],
    );
  const tag = () => String(randomUUID().replace(/\D/g, "")).slice(0, 8);

  it("seeds the four sectors first, with today's keys and labels, RLS on", async () => {
    const { rows } = await pool.query("select key, label, position, created_by from public.client_sector where position <= 4 order by position");
    expect(rows).toEqual([
      { key: "interior_design", label: "Interior design", position: 1, created_by: null },
      { key: "energia", label: "Energia", position: 2, created_by: null },
      { key: "risorse_umane", label: "Risorse umane", position: 3, created_by: null },
      { key: "lusso", label: "Lusso", position: 4, created_by: null },
    ]);
    const rls = await pool.query("select relrowsecurity from pg_catalog.pg_class where oid = 'public.client_sector'::regclass");
    expect(rls.rows).toEqual([{ relrowsecurity: true }]);
  });

  it("client.industry is one nullable key referencing client_sector; the industries list and its check are gone", async () => {
    const columns = await pool.query(
      `select column_name, data_type, is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'client' and column_name in ('industry', 'industries', 'sector')`,
    );
    expect(columns.rows).toEqual([{ column_name: "industry", data_type: "text", is_nullable: "YES" }]);
    const constraints = await pool.query(
      `select conname, pg_catalog.pg_get_constraintdef(oid) as def from pg_catalog.pg_constraint
        where conrelid = 'public.client'::regclass and conname in ('client_industry_fkey', 'client_industries_check')`,
    );
    expect(constraints.rows).toEqual([{ conname: "client_industry_fkey", def: expect.stringMatching(/^FOREIGN KEY \(industry\) REFERENCES (public\.)?client_sector\(key\)$/) }]);
  });

  it("add_client_sector adds a sector last, collapsed and trimmed, with a key from its name and who added it", async () => {
    const n = tag();
    const { rows: [max] } = await pool.query<{ max: number }>("select max(position)::int as max from public.client_sector");
    const { rows } = await add(`  Nautica \t da   diporto ${n} `);
    expect(rows).toEqual([
      {
        key: `nautica_da_diporto_${n}`,
        label: `Nautica da diporto ${n}`,
        label_key: `nautica da diporto ${n}`,
        position: max.max + 1,
        created_by: TEST_ACTOR_ID,
      },
    ]);
  });

  it("returns the existing sector for the same name (case, accents, extra spaces aside) and writes nothing", async () => {
    const { rows: [{ count: before }] } = await pool.query<{ count: number }>("select count(*)::int as count from public.client_sector");
    expect((await add(" energia ")).rows).toMatchObject([{ key: "energia", label: "Energia" }]);
    expect((await add("lussò")).rows).toMatchObject([{ key: "lusso", label: "Lusso" }]);
    expect((await add("Risorse   UMANE")).rows).toMatchObject([{ key: "risorse_umane", label: "Risorse umane" }]);
    const { rows: [{ count: after }] } = await pool.query<{ count: number }>("select count(*)::int as count from public.client_sector");
    expect(after).toBe(before);
  });

  it("gives a second key when two names make the same one, and 'settore' when the name has no a–z or 0–9", async () => {
    const n = tag();
    const first = (await add(`Moda & ${n}`)).rows[0];
    const second = (await add(`Moda ${n}`)).rows[0];
    expect([first.key, second.key]).toEqual([`moda_${n}`, `moda_${n}_2`]);
    const symbols = (await add(`日本 ${n}`)).rows[0];
    expect(symbols.key).toBe(n);
    const db = await pool.connect();
    try {
      await db.query("begin");
      const only = (await add("日本語", db)).rows[0];
      expect(only.key).toMatch(/^settore(_\d+)?$/);
    } finally {
      await db.query("rollback").catch(() => undefined);
      db.release();
    }
  });

  it("never makes a key ending in _ when the 40-character cut lands on a separator", async () => {
    // unaccent turns ß into ss, so 19 ß + "s x" makes a 42-character key cut at its "_".
    const db = await pool.connect();
    try {
      await db.query("begin");
      const { key } = (await add(`${"ß".repeat(19)}s x`, db)).rows[0];
      expect(key).toBe("s".repeat(39));
    } finally {
      await db.query("rollback").catch(() => undefined);
      db.release();
    }
  });

  it("add_client_sector refuses a null actor with P0001 SECTOR_ACTOR_REQUIRED; nothing written", async () => {
    const { rows: [{ count: before }] } = await pool.query<{ count: number }>("select count(*)::int as count from public.client_sector");
    await expect(pool.query("select public.add_client_sector($1, null)", [`Senza autore ${tag()}`])).rejects.toMatchObject({
      code: "P0001",
      message: "SECTOR_ACTOR_REQUIRED",
    });
    const { rows: [{ count: after }] } = await pool.query<{ count: number }>("select count(*)::int as count from public.client_sector");
    expect(after).toBe(before);
  });

  it.each([
    ["one character", "N"],
    ["only spaces", "   "],
    ["41 characters", "x".repeat(41)],
    ["null", null],
  ])("add_client_sector refuses %s with P0001 SECTOR_LABEL_INVALID; nothing written", async (_label, label) => {
    const { rows: [{ count: before }] } = await pool.query<{ count: number }>("select count(*)::int as count from public.client_sector");
    await expect(pool.query("select public.add_client_sector($1, $2)", [label, TEST_ACTOR_ID])).rejects.toMatchObject({
      code: "P0001",
      message: "SECTOR_LABEL_INVALID",
    });
    const { rows: [{ count: after }] } = await pool.query<{ count: number }>("select count(*)::int as count from public.client_sector");
    expect(after).toBe(before);
  });

  it("create_client refuses no sector or an unknown one with P0001 CLIENT_FIELD_INVALID naming industry; nothing written", async () => {
    const before = await counts();
    for (const industry of [null, "moda_inesistente"]) {
      await expect(
        pool.query("select public.create_client($1, $2, 'Brand.', $3)", [nameWithLetters(await freshPrefix(pool)), industry, TEST_ACTOR_ID]),
      ).rejects.toMatchObject({ code: "P0001", message: "CLIENT_FIELD_INVALID", detail: "industry" });
    }
    expect(await counts()).toEqual(before);
  });

  it("through the actions: a sector added in one panel is listed for the next, selected on a new client and labelled on its page", async () => {
    const { addClientSector, createClient } = await loadClientActions();
    const { listClientSectors, getClientInfoForCase } = await loadCaseStudy();
    const label = `Nautica ${tag()}`;
    const added = await addClientSector({ label: `  ${label} ` });
    if (!added.ok) throw new Error(`addClientSector failed: ${added.error.code}`);
    expect(added.value).toEqual({ key: label.toLowerCase().replace(" ", "_"), label });
    expect(await addClientSector({ label: label.toUpperCase() })).toEqual({ ok: true, value: added.value });
    expect(await addClientSector({ label: "N" })).toMatchObject({ ok: false, status: 400, error: { code: "SECTOR_LABEL_INVALID" } });

    const listed = await listClientSectors();
    if (!listed.ok) throw new Error("listClientSectors failed");
    expect(listed.value.slice(0, 4).map((sector) => sector.key)).toEqual(["interior_design", "energia", "risorse_umane", "lusso"]);
    expect(listed.value.filter((sector) => sector.key === added.value.key)).toEqual([added.value]);

    const client = await createClient({ name: nameWithLetters(await freshPrefix(pool)), industry: added.value.key, description: "Brand." });
    if (!client.ok) throw new Error(`createClient failed: ${client.error.code}`);
    expect(client.value.industry).toBe(added.value.key);
    const created = await createCase({ clientId: client.value.id });
    expect(await getClientInfoForCase(created.id)).toMatchObject({ ok: true, value: { industry: added.value } });
  });

  it("the migration's backfill keeps the first sector in today's list order, leaves an empty list without one and keeps updated_at", async () => {
    const backfill = readFileSync(SECTOR_MIGRATION, "utf8").match(
      /alter table public\.client disable trigger client_touch_updated_at;[\s\S]*?alter table public\.client enable trigger client_touch_updated_at;/,
    )?.[0];
    expect(backfill).toBeDefined();
    const multi = await createTestClient(pool, TEST_ACTOR_ID);
    const single = await createTestClient(pool, TEST_ACTOR_ID);
    const empty = await createTestClient(pool, TEST_ACTOR_ID);
    const db = await pool.connect();
    try {
      await db.query("begin");
      const ids = [multi.id, single.id, empty.id];
      // The old column as the migration found it, on rows last edited long ago.
      await db.query("alter table public.client add column industries text[] not null default '{}'");
      await db.query("alter table public.client disable trigger client_touch_updated_at");
      await db.query("update public.client set industry = null, updated_at = '2026-01-02T03:04:05Z' where id = any($1)", [ids]);
      await db.query("update public.client set industries = '{lusso,energia,interior_design}' where id = $1", [multi.id]);
      await db.query("update public.client set industries = '{risorse_umane}' where id = $1", [single.id]);
      await db.query("alter table public.client enable trigger client_touch_updated_at");
      await db.query(backfill as string);
      const after = await db.query<{ id: string; industry: string | null; updated_at: Date }>(
        "select id, industry, updated_at from public.client where id = any($1)",
        [ids],
      );
      const byId = new Map(after.rows.map((row) => [row.id, row]));
      expect(ids.map((id) => byId.get(id)?.industry)).toEqual(["interior_design", "risorse_umane", null]);
      expect(ids.map((id) => byId.get(id)?.updated_at.toISOString())).toEqual(Array(3).fill("2026-01-02T03:04:05.000Z"));
    } finally {
      await db.query("rollback").catch(() => undefined);
      db.release();
    }
  });

  it("the migration's backfill picks Energia for a client that had Lusso and Energia", async () => {
    const backfill = readFileSync(SECTOR_MIGRATION, "utf8").match(/update public\.client\s+set industry = case[\s\S]*?;/)?.[0];
    expect(backfill).toBeDefined();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("alter table public.client add column industries text[] not null default '{}'");
      await db.query("update public.client set industry = null, industries = '{lusso,energia}' where id = $1", [client.id]);
      await db.query(backfill as string);
      expect((await db.query("select industry from public.client where id = $1", [client.id])).rows).toEqual([{ industry: "energia" }]);
    } finally {
      await db.query("rollback").catch(() => undefined);
      db.release();
    }
  });
});

describe("client material (Story 2.16)", () => {
  const jpeg = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } } }).jpeg().toBuffer();
  const insert = (clientId: string, over: { id?: string; mime?: string; width?: number | null; height?: number | null } = {}, db: pg.Pool | pg.PoolClient = pool) => {
    const id = over.id ?? randomUUID();
    const mime = over.mime ?? "image/jpeg";
    const image = mime.startsWith("image/");
    return db.query<{ id: string; position: number }>(
      "select id, position from public.insert_client_asset($1, $2, $3, ' foto.jpg ', $4, 2048, $5, $6, $7)",
      [id, clientId, `clients/${clientId}/material/${id}.x`, mime, over.width === undefined ? (image ? 2400 : null) : over.width, over.height === undefined ? (image ? 1600 : null) : over.height, TEST_ACTOR_ID],
    );
  };
  /** The positions of the client's non-removed files. */
  const positions = async (clientId: string) =>
    (
      await pool.query<{ position: number }>("select position from public.client_asset where client_id = $1 and deleted_at is null order by position", [
        clientId,
      ])
    ).rows.map((r) => r.position);

  it("creates client_asset with the 2.16 columns, RLS on and an index on client_id", async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'client_asset' order by column_name",
    );
    expect(rows.map((r) => r.column_name)).toEqual([
      "client_id",
      "created_at",
      "created_by",
      "deleted_at",
      "file_name",
      "height",
      "id",
      "mime_type",
      "path",
      "position",
      "size_bytes",
      "width",
    ]);
    const rls = await pool.query("select relrowsecurity from pg_class where oid = 'public.client_asset'::regclass");
    expect(rls.rows).toEqual([{ relrowsecurity: true }]);
    const index = await pool.query("select 1 from pg_indexes where schemaname = 'public' and indexname = 'client_asset_client_id_idx'");
    expect(index.rows).toHaveLength(1);
  });

  it.each([
    ["position 0", "position = 0"],
    ["position 4", "position = 4"],
    ["a GIF", "mime_type = 'image/gif'"],
    ["0 bytes", "size_bytes = 0"],
    ["50 MB + 1", "size_bytes = 52428801"],
    ["a blank path", "path = '  '"],
    ["a blank file name", "file_name = ''"],
    ["an untrimmed file name", "file_name = ' a.jpg'"],
    ["a file name over 255 characters", "file_name = repeat('x', 256)"],
    ["a side over 8000 px", "width = 8001"],
    ["an image without pixels", "width = null, height = null"],
    ["one side only", "height = null"],
  ])("checks refuse %s", async (_label, set) => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const { rows } = await insert(client.id);
    await expect(inRolledBackTx(`update public.client_asset set ${set} where id = $1`, [rows[0].id])).rejects.toMatchObject({ code: "23514" });
  });

  it("checks refuse pixels on a non-image and accept every case material type", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    await expect(insert(client.id, { mime: "application/pdf", width: 10, height: 10 })).rejects.toMatchObject({ code: "23514" });
    for (const mime of ["video/mp4", "video/quicktime", "application/pdf", "text/plain", "text/markdown", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]) {
      const other = await createTestClient(pool, TEST_ACTOR_ID);
      expect((await insert(other.id, { mime })).rows[0].position).toBe(1);
    }
  });

  it("insert_client_asset takes the lowest free position and refuses a 4th with CLIENT_MATERIAL_LIMIT; nothing written", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const first = (await insert(client.id)).rows[0];
    expect(first.position).toBe(1);
    // The name is stored trimmed.
    expect((await pool.query("select file_name from public.client_asset where id = $1", [first.id])).rows).toEqual([{ file_name: "foto.jpg" }]);
    expect((await insert(client.id, { mime: "application/pdf" })).rows[0].position).toBe(2);
    expect((await insert(client.id)).rows[0].position).toBe(3);
    const before = await counts();
    await expect(insert(client.id)).rejects.toMatchObject({ code: "P0001", message: "CLIENT_MATERIAL_LIMIT" });
    expect(await counts()).toEqual(before);
    // A freed position is taken again.
    expect((await pool.query("select public.delete_client_asset($1) as deleted", [first.id])).rows).toEqual([{ deleted: true }]);
    expect(await positions(client.id)).toEqual([2, 3]);
    expect((await insert(client.id)).rows[0].position).toBe(1);
  });

  it("delete_client_asset soft-deletes (Story 4.5c-2): the row stays with deleted_at, its slot frees, a 4th upload then succeeds", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const first = (await insert(client.id)).rows[0];
    await insert(client.id);
    await insert(client.id);
    await expect(insert(client.id)).rejects.toMatchObject({ code: "P0001", message: "CLIENT_MATERIAL_LIMIT" });
    expect((await pool.query("select public.delete_client_asset($1) as deleted", [first.id])).rows).toEqual([{ deleted: true }]);
    const row = await pool.query<{ deleted_at: Date | null; position: number }>("select deleted_at, position from public.client_asset where id = $1", [first.id]);
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0].deleted_at).toBeInstanceOf(Date);
    expect(row.rows[0].position).toBe(1);
    // The fourth upload takes the freed position; two rows now hold position 1, one removed.
    const fourth = (await insert(client.id)).rows[0];
    expect(fourth.position).toBe(1);
    expect(await positions(client.id)).toEqual([1, 2, 3]);
    // Removing it again answers false and changes nothing; the same id can never be confirmed again.
    expect((await pool.query("select public.delete_client_asset($1) as deleted", [first.id])).rows).toEqual([{ deleted: false }]);
    await expect(insert(client.id, { id: first.id })).rejects.toMatchObject({ code: "P0001", message: "ASSET_ALREADY_CONFIRMED" });
  });

  it("insert_client_asset refuses an unknown client and an id confirmed twice", async () => {
    await expect(insert(UNKNOWN_ID)).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const id = randomUUID();
    await insert(client.id, { id });
    await expect(insert(client.id, { id })).rejects.toMatchObject({ code: "P0001", message: "ASSET_ALREADY_CONFIRMED" });
    expect(await positions(client.id)).toEqual([1]);
  });

  it("keeps (client_id, position) unique", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    await insert(client.id);
    await expect(
      inRolledBackTx(
        "insert into public.client_asset (client_id, position, path, file_name, mime_type, size_bytes, created_by) values ($1, 1, 'dup', 'f', 'application/pdf', 1, $2)",
        [client.id, TEST_ACTOR_ID],
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("gives four parallel confirms positions 1–3 and refuses exactly one", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const parallel = new pg.Pool({ connectionString: env.SUPABASE_DB_URL, max: 4 });
    try {
      const results = await Promise.allSettled([0, 1, 2, 3].map(() => insert(client.id, {}, parallel)));
      expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
      expect(await positions(client.id)).toEqual([1, 2, 3]);
    } finally {
      await parallel.end();
    }
  });

  it("delete_client_asset answers false for an unknown id", async () => {
    expect((await pool.query("select public.delete_client_asset($1) as deleted", [UNKNOWN_ID])).rows).toEqual([{ deleted: false }]);
  });

  it("grants the functions to service_role only", async () => {
    for (const fn of ["public.insert_client_asset(uuid, uuid, text, text, text, bigint, integer, integer, uuid)", "public.delete_client_asset(uuid)"]) {
      const { rows } = await pool.query(
        `select has_function_privilege('service_role', $1, 'execute') as service,
                has_function_privilege('anon', $1, 'execute') as anon,
                has_function_privilege('authenticated', $1, 'execute') as authenticated`,
        [fn],
      );
      expect(rows).toEqual([{ service: true, anon: false, authenticated: false }]);
    }
  });

  it("round trip through the actions: two images and a PDF, the button rule, a 4th file, removal and the listing", async () => {
    const { requestClientMaterialUpload, confirmClientMaterialUpload, listClientMaterial, removeClientMaterial } = await loadClientActions();
    const { getClient } = await loadCaseStudy();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const clientId = client.id;
    const upload = async (bytes: Buffer, contentType: string, fileName = "foto.jpg") => {
      const presigned = await requestClientMaterialUpload({ clientId, contentType, sizeBytes: bytes.byteLength });
      if (!presigned.ok) throw new Error(`presign failed: ${presigned.error.code}`);
      const { assetId, url, method, headers } = presigned.value;
      expect(new URL(url).pathname).toContain(`/object/upload/sign/material/clients/${clientId}/material/${assetId}.`);
      expect((await fetch(url, { method, headers, body: new Blob([new Uint8Array(bytes)]) })).status).toBe(200);
      return { assetId, confirmed: await confirmClientMaterialUpload({ clientId, assetId, contentType, fileName }) };
    };
    const objects = async () => {
      const { data } = await createSupabaseAdmin().storage.from("material").list(`clients/${clientId}/material`);
      return (data ?? []).map((o) => o.name).sort();
    };

    const a = await upload(await jpeg(2400, 1600), "image/jpeg", " Vetrina.jpg ");
    expect(a.confirmed).toMatchObject({ ok: true, value: { id: a.assetId, position: 1, fileName: "Vetrina.jpg", kind: "image", width: 2400, height: 1600 } });
    const doc = await upload(Buffer.from("%PDF-1.7\n"), "application/pdf", "brief.pdf");
    expect(doc.confirmed).toMatchObject({ ok: true, value: { position: 2, kind: "document", width: null, height: null } });
    const b = await upload(await jpeg(1600, 3000), "image/jpeg");
    expect(b.confirmed).toMatchObject({ ok: true, value: { position: 3 } });

    // The client page's read carries no files; the wizard lists them.
    const read = await getClient(clientId);
    expect(read.ok && "assets" in read.value).toBe(false);
    const files = await listClientMaterial({ clientId });
    if (!files.ok) throw new Error("listClientMaterial failed");
    expect(files.value.map((x) => [x.position, x.kind, x.fileName])).toEqual([
      [1, "image", "Vetrina.jpg"],
      [2, "document", "brief.pdf"],
      [3, "image", "foto.jpg"],
    ]);
    const thumbnail = files.value[0].thumbnailUrl as string;
    expect((await fetch(thumbnail)).status).toBe(200);
    const jwt = new URL(thumbnail).searchParams.get("token") as string;
    const claims = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString("utf8")) as { iat: number; exp: number };
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(900);
    expect(files.value[1].thumbnailUrl).toBeNull();

    const before = await counts();
    expect(await requestClientMaterialUpload({ clientId, contentType: "image/jpeg", sizeBytes: 10 })).toMatchObject({
      ok: false,
      status: 409,
      error: { code: "CLIENT_MATERIAL_LIMIT" },
    });
    expect(await counts()).toEqual(before);

    // Story 4.5c-2: a soft delete; the object stays, the slot frees.
    expect(await removeClientMaterial({ clientId, assetId: b.assetId })).toEqual({ ok: true, value: undefined });
    expect(await positions(clientId)).toEqual([1, 2]);
    expect(await objects()).toEqual([`${a.assetId}.jpg`, `${doc.assetId}.pdf`, `${b.assetId}.jpg`].sort());
    expect(await removeClientMaterial({ clientId, assetId: b.assetId })).toMatchObject({ ok: false, status: 404, error: { code: "NOT_FOUND" } });
    const listed = await listClientMaterial({ clientId });
    expect(listed.ok && listed.value.map((x) => x.id)).toEqual([a.assetId, doc.assetId]);
    // The freed slot takes a new upload.
    const c = await upload(await jpeg(2400, 1600), "image/jpeg", "nuova.jpg");
    expect(c.confirmed).toMatchObject({ ok: true, value: { position: 3 } });
  });

  it.each([
    ["a 600 px short side", () => jpeg(2400, 600), "image/jpeg", "CLIENT_IMAGE_SIZE_INVALID"],
    ["a stored type that is not the declared one", () => jpeg(2400, 1600), "image/png", "UPLOAD_REJECTED"],
  ])("confirm refuses %s with %s and writes no row", async (_label, make, contentType, code) => {
    const { requestClientMaterialUpload, confirmClientMaterialUpload } = await loadClientActions();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const bytes = await make();
    const presigned = await requestClientMaterialUpload({ clientId: client.id, contentType, sizeBytes: bytes.byteLength });
    if (!presigned.ok) throw new Error(`presign failed: ${presigned.error.code}`);
    const { assetId, url, method, headers } = presigned.value;
    expect((await fetch(url, { method, headers, body: new Blob([new Uint8Array(bytes)]) })).status).toBe(200);
    const before = await counts();
    expect(await confirmClientMaterialUpload({ clientId: client.id, assetId, contentType, fileName: "foto.jpg" })).toMatchObject({
      ok: false,
      status: 400,
      error: { code },
    });
    expect(await counts()).toEqual(before);
  });

  it("presign refuses a .zip and a 60 MB file", async () => {
    const { requestClientMaterialUpload } = await loadClientActions();
    expect(await requestClientMaterialUpload({ clientId: acme.id, contentType: "application/zip", sizeBytes: 10 })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "FILE_TYPE_NOT_ALLOWED" },
    });
    expect(await requestClientMaterialUpload({ clientId: acme.id, contentType: "video/mp4", sizeBytes: 60 * 1024 * 1024 })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "FILE_TOO_LARGE" },
    });
  });
});

describe("client delete (owner, 2026-10-19)", () => {
  const remove = (clientId: string, confirmName: string, db: pg.Pool | pg.PoolClient = pool) =>
    db.query<{ deleted: number }>("select public.delete_client($1, $2, $3) as deleted", [clientId, confirmName, TEST_ACTOR_ID]);

  /** Moves a case to `approved` the way only `transition_case_study` may (the status flag). */
  async function approve(caseId: string) {
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select pg_catalog.set_config('mac_recap.status_transition', 'on', true)");
      await db.query("update public.case_study set status = 'approved' where id = $1", [caseId]);
      await db.query("commit");
    } finally {
      db.release();
    }
  }

  const clientRow = async (id: string) =>
    (await pool.query<{ deleted_at: Date | null; deleted_by: string | null }>("select deleted_at, deleted_by from public.client where id = $1", [id]))
      .rows[0];
  const caseRows = async (clientId: string) =>
    (
      await pool.query<{ id: string; deleted_at: Date | null; status: string }>(
        "select id, deleted_at, status from public.case_study where client_id = $1 order by created_at, id",
        [clientId],
      )
    ).rows;
  const deletedEvents = async (caseIds: string[]) =>
    (
      await pool.query<{ case_id: string; type: string; actor_id: string; data: Record<string, unknown> }>(
        "select case_id, type, actor_id, data from public.case_event where type = $2 and case_id = any($1::uuid[]) order by case_id",
        [caseIds, CASE_DELETED],
      )
    ).rows;

  it("writes the case_deleted type (CASE_DELETED) and no other event type per deleted case", async () => {
    expect(CASE_DELETED).toBe("case_deleted");
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const created = await createCase({ name: "Event type", clientId: client.id });
    await remove(client.id, client.name);
    const { rows } = await pool.query<{ type: string }>("select type from public.case_event where case_id = $1 order by at, id", [created.id]);
    expect(rows.map((r) => r.type)).toEqual(["case_created", CASE_DELETED]);
  });

  it("adds client.deleted_at and replaces the name key constraint with a partial unique index; the code key stays", async () => {
    const { rows } = await pool.query(
      "select data_type, is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'client' and column_name = 'deleted_at'",
    );
    expect(rows).toEqual([{ data_type: "timestamp with time zone", is_nullable: "YES" }]);
    const index = await pool.query<{ indexdef: string }>("select indexdef from pg_indexes where schemaname = 'public' and indexname = 'client_name_key_key'");
    expect(index.rows[0].indexdef).toMatch(/UNIQUE INDEX .* \(name_key\) WHERE \(deleted_at IS NULL\)/);
    const constraints = await pool.query<{ conname: string }>(
      "select conname from pg_constraint where conrelid = 'public.client'::regclass and contype = 'u' order by conname",
    );
    expect(constraints.rows.map((r) => r.conname)).toEqual(["client_code_key"]);
  });

  it("deletes a client with 2 cases (1 approved): both cases and the client get deleted_at, with one deleted event each", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const draft = await createCase({ name: "Delete draft", clientId: client.id });
    const approved = await createCase({ name: "Delete approved", clientId: client.id });
    await approve(approved.id);
    // An already soft-deleted case is left as it is, with no new event.
    const earlier = await createCase({ name: "Delete earlier", clientId: client.id });
    await pool.query("update public.case_study set deleted_at = '2026-01-01' where id = $1", [earlier.id]);

    expect((await remove(client.id, client.name)).rows).toEqual([{ deleted: 2 }]);

    expect(await clientRow(client.id)).toEqual({ deleted_at: expect.any(Date), deleted_by: TEST_ACTOR_ID });
    const rows = await caseRows(client.id);
    expect(rows.map((r) => r.deleted_at)).toEqual([expect.any(Date), expect.any(Date), new Date("2026-01-01T00:00:00Z")]);
    expect(rows.find((r) => r.id === approved.id)?.status).toBe("approved");
    const events = await deletedEvents([draft.id, approved.id, earlier.id]);
    expect(events.map((e) => e.case_id).sort()).toEqual([draft.id, approved.id].sort());
    for (const event of events) {
      expect(event).toMatchObject({ type: CASE_DELETED, actor_id: TEST_ACTOR_ID, data: { reason: "client_deleted", clientId: client.id, clientCode: client.code } });
    }
  });

  it("deletes a client with no cases and returns 0", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    expect((await remove(client.id, client.name)).rows).toEqual([{ deleted: 0 }]);
    expect((await clientRow(client.id)).deleted_at).toBeInstanceOf(Date);
  });

  it("refuses a wrong name with CLIENT_DELETE_NAME_MISMATCH; nothing written", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID, `${nameWithLetters(await freshPrefix(pool))} S.r.l.`);
    await createCase({ name: "Mismatch", clientId: client.id });
    const before = await counts();
    await expect(remove(client.id, client.name.split(" ")[0])).rejects.toMatchObject({ code: "P0001", message: "CLIENT_DELETE_NAME_MISMATCH" });
    await expect(remove(client.id, client.name.toLowerCase())).rejects.toMatchObject({ code: "P0001", message: "CLIENT_DELETE_NAME_MISMATCH" });
    expect(await counts()).toEqual(before);
    expect(await clientRow(client.id)).toEqual({ deleted_at: null, deleted_by: null });
    expect((await caseRows(client.id)).every((r) => r.deleted_at === null)).toBe(true);
  });

  it("accepts the name with extra ASCII whitespace, trimmed and collapsed", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const spaced = ` \t${client.name.replace(" ", " \n  ")}\r `;
    expect((await remove(client.id, spaced)).rows).toEqual([{ deleted: 0 }]);
  });

  it("does not count a no-break space as a space (the browser rule, normalizeClientConfirmName)", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    await expect(remove(client.id, client.name.replace(" ", "\u00a0"))).rejects.toMatchObject({
      code: "P0001",
      message: "CLIENT_DELETE_NAME_MISMATCH",
    });
  });

  it("waits for a case being created for the client, then deletes it too", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    await createCase({ name: "Before", clientId: client.id });
    const creator = await connection();
    const deleter = await connection();
    try {
      await creator.query("begin");
      const { rows: [created] } = await creator.query<{ id: string }>(
        "select id from public.create_case_study('During', $1, 2026, 'it', array['branding'], $2)",
        [client.id, TEST_ACTOR_ID],
      );
      const deleterPid = await backendPid(deleter);
      const pending = deleter.query<{ deleted: number }>("select public.delete_client($1, $2, $3) as deleted", [client.id, client.name, TEST_ACTOR_ID]);
      await waitUntilBlocked(deleterPid);
      await creator.query("commit");
      expect((await pending).rows).toEqual([{ deleted: 2 }]);
      const rows = await caseRows(client.id);
      expect(rows.find((r) => r.id === created.id)?.deleted_at).toBeInstanceOf(Date);
      expect((await deletedEvents([created.id])).map((e) => e.type)).toEqual([CASE_DELETED]);
    } finally {
      await creator.query("rollback").catch(() => undefined);
      await creator.end();
      await deleter.end();
    }
  });

  it("refuses an unknown or already deleted client with CLIENT_NOT_FOUND; nothing changes", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    await createCase({ name: "Twice", clientId: client.id });
    await remove(client.id, client.name);
    const deletedAt = (await clientRow(client.id)).deleted_at;
    const before = await counts();
    await expect(remove(client.id, client.name)).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
    await expect(remove(UNKNOWN_ID, "x")).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NOT_FOUND" });
    expect(await counts()).toEqual(before);
    expect((await clientRow(client.id)).deleted_at).toEqual(deletedAt);
  });

  it("lets a new client take a deleted client's name, with a new code; the code is never reused", async () => {
    const prefix = await freshPrefix(pool);
    const name = nameWithLetters(prefix);
    const first = await createTestClient(pool, TEST_ACTOR_ID, name);
    await expect(createTestClient(pool, TEST_ACTOR_ID, name)).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NAME_TAKEN" });
    await remove(first.id, first.name);
    const second = await createTestClient(pool, TEST_ACTOR_ID, name);
    expect(second.id).not.toBe(first.id);
    expect(second.name).toBe(first.name);
    expect(second.code).not.toBe(first.code);
    expect(second.code.startsWith(prefix)).toBe(true);
    // Renaming another client to the name is refused again while `second` holds it.
    const other = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await addTestLogo(pool, other.id, TEST_ACTOR_ID);
    await expect(
      pool.query("select public.update_client($1, $2, $3, $4, $5, $6)", [other.id, name, TEST_INDUSTRY, TEST_DESCRIPTION, logoId, TEST_ACTOR_ID]),
    ).rejects.toMatchObject({ code: "P0001", message: "CLIENT_NAME_TAKEN" });
  });

  it("hides a deleted client from list, listWithCaseCounts, findById (getClient) and the case wizard's picker", async () => {
    const { listClients, listClientSummaries, getClient } = await loadCaseStudy();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    expect((await getClient(client.id)).ok).toBe(true);
    await remove(client.id, client.name);
    const listed = await listClients();
    expect(listed.ok && listed.value.some((c) => c.id === client.id)).toBe(false);
    const summaries = await listClientSummaries();
    expect(summaries.ok && summaries.value.some((c) => c.id === client.id)).toBe(false);
    expect(await getClient(client.id)).toMatchObject({ ok: false, error: { code: "CLIENT_NOT_FOUND" } });
  });

  it("hides a deleted client's cases from the table, get and getClientInfoForCase", async () => {
    const { list, get, getClientInfoForCase } = await loadCaseStudy();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const created = await createCase({ name: "Hidden", clientId: client.id });
    await approve(created.id);
    await remove(client.id, client.name);
    const all = await list({});
    expect(all.ok && all.value.some((c) => c.id === created.id)).toBe(false);
    const own = await list({ clientId: client.id });
    expect(own).toEqual({ ok: true, value: [] });
    expect(await get(created.id)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(await getClientInfoForCase(created.id)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("refuses every client write on a deleted client with CLIENT_NOT_FOUND; nothing written", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await addTestLogo(pool, client.id, TEST_ACTOR_ID);
    const assetId = randomUUID();
    await pool.query("select public.insert_client_asset($1, $2, $3, 'a.pdf', 'application/pdf', 10, null, null, $4)", [
      assetId,
      client.id,
      `clients/${client.id}/material/${assetId}.pdf`,
      TEST_ACTOR_ID,
    ]);
    await remove(client.id, client.name);
    const before = await counts();
    const notFound = { code: "P0001", message: "CLIENT_NOT_FOUND" };
    await expect(
      pool.query("select public.update_client($1, $2, $3, $4, $5, $6)", [client.id, client.name, TEST_INDUSTRY, TEST_DESCRIPTION, logoId, TEST_ACTOR_ID]),
    ).rejects.toMatchObject(notFound);
    await expect(
      pool.query("select public.save_client_brief_field($1, 'context', 'x', $2)", [client.id, TEST_ACTOR_ID]),
    ).rejects.toMatchObject(notFound);
    const newAsset = randomUUID();
    await expect(
      pool.query("select public.insert_client_asset($1, $2, $3, 'b.pdf', 'application/pdf', 10, null, null, $4)", [
        newAsset,
        client.id,
        `clients/${client.id}/material/${newAsset}.pdf`,
        TEST_ACTOR_ID,
      ]),
    ).rejects.toMatchObject(notFound);
    await expect(pool.query("select public.delete_client_asset($1)", [assetId])).rejects.toMatchObject(notFound);
    await expect(pool.query("select public.delete_client_logo($1)", [logoId])).rejects.toMatchObject(notFound);
    await expect(
      pool.query("select public.create_case_study('Late', $1, 2026, 'it', array['branding'], $2)", [client.id, TEST_ACTOR_ID]),
    ).rejects.toMatchObject(notFound);
    expect(await counts()).toEqual(before);
  });

  it("refuses every client action on a deleted client (a stale wizard tab) with CLIENT_NOT_FOUND", async () => {
    const actions = await loadClientActions();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    const logoId = await addTestLogo(pool, client.id, TEST_ACTOR_ID);
    await remove(client.id, client.name);
    const clientId = client.id;
    const results = [
      await actions.updateClient({ clientId, name: client.name, industry: TEST_INDUSTRY, description: TEST_DESCRIPTION, logoId }),
      await actions.saveClientBriefField({ clientId, field: "context", text: "x" }),
      await actions.requestClientLogoUpload({ clientId, contentType: "image/png", sizeBytes: 10 }),
      await actions.confirmClientLogoUpload({ clientId, logoId: randomUUID(), contentType: "image/png" }),
      await actions.requestClientMaterialUpload({ clientId, contentType: "application/pdf", sizeBytes: 10 }),
      await actions.confirmClientMaterialUpload({ clientId, assetId: randomUUID(), contentType: "application/pdf", fileName: "brief.pdf" }),
      await actions.removeClientMaterial({ clientId, assetId: randomUUID() }),
      await actions.listClientMaterial({ clientId }),
      await actions.deleteClient({ clientId, confirmName: client.name }),
    ];
    // One line per action, so a failure names every action that answered differently.
    expect(results.map((result) => (result.ok ? "ok" : `${result.status} ${result.error.code}`))).toEqual(
      results.map(() => "404 CLIENT_NOT_FOUND"),
    );
  });

  it("deletes through the action and reports the count", async () => {
    const { deleteClient } = await loadClientActions();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    await createCase({ name: "Via action", clientId: client.id });
    expect(await deleteClient({ clientId: client.id, confirmName: "nope" })).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "CLIENT_DELETE_NAME_MISMATCH" },
    });
    expect(await deleteClient({ clientId: client.id, confirmName: ` ${client.name} ` })).toEqual({ ok: true, value: { deletedCases: 1 } });
  });

  it("returns 403 FORBIDDEN to account/sales/social and writes nothing", async () => {
    const { deleteClient } = await loadClientActions();
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    // The admin holds every owner permission (AD-11, 2026-10-28), so only
    // account/sales/social is refused here; test/permissions.test.ts covers every role.
    for (const role of ["account_sales_social"]) {
      await pool.query("update public.profile set role = $2 where id = $1", [TEST_ACTOR_ID, role]);
      try {
        const before = await counts();
        expect(await deleteClient({ clientId: client.id, confirmName: client.name })).toMatchObject({
          ok: false,
          status: 403,
          error: { code: "FORBIDDEN" },
        });
        expect(await counts()).toEqual(before);
      } finally {
        await pool.query("update public.profile set role = 'owner_designer' where id = $1", [TEST_ACTOR_ID]);
      }
    }
    expect((await clientRow(client.id)).deleted_at).toBeNull();
  });

  it("grants delete_client to service_role only", async () => {
    const { rows } = await pool.query(
      `select has_function_privilege('service_role', $1, 'execute') as service,
              has_function_privilege('anon', $1, 'execute') as anon,
              has_function_privilege('authenticated', $1, 'execute') as authenticated`,
      ["public.delete_client(uuid, text, uuid)"],
    );
    expect(rows).toEqual([{ service: true, anon: false, authenticated: false }]);
  });

  it("keeps the client delete and truncate triggers: a hard delete is still refused", async () => {
    const client = await createTestClient(pool, TEST_ACTOR_ID);
    await expect(inRolledBackTx("delete from public.client where id = $1", [client.id])).rejects.toThrow(/never deleted/);
  });
});

describe("case delete (Stories 4.1, 5.2)", () => {
  const remove = (caseId: string, status = "draft") =>
    pool.query("select id from public.delete_case_study($1, $2, $3)", [caseId, TEST_ACTOR_ID, status]);
  const row = async (id: string) =>
    (await pool.query<{ deleted_at: Date | null; status: string }>("select deleted_at, status from public.case_study where id = $1", [id])).rows[0];
  const events = async (id: string) =>
    (
      await pool.query<{ type: string; actor_id: string; data: Record<string, unknown> }>(
        "select type, actor_id, data from public.case_event where case_id = $1 order by at, id",
        [id],
      )
    ).rows;
  /** Moves a case straight to `status`, as the transition function would. */
  const setStatus = async (id: string, status: string) => {
    const db = await pool.connect();
    try {
      await db.query("begin");
      await db.query("select pg_catalog.set_config('mac_recap.status_transition', 'on', true)");
      await db.query("update public.case_study set status = $2 where id = $1", [id, status]);
      await db.query("commit");
    } finally {
      db.release();
    }
  };

  it("soft-deletes a draft with one case_deleted event; the adapter no longer reads or lists it", async () => {
    const created = await createCase({ name: "To delete" });
    const { deleteCaseStudy, get, list } = await loadCaseStudy();
    expect(await deleteCaseStudy(await signedInActor(), { caseId: created.id, status: "draft" })).toEqual({ ok: true, value: undefined });
    expect((await row(created.id)).deleted_at).not.toBeNull();
    expect(await events(created.id)).toEqual([
      expect.objectContaining({ type: "case_created" }),
      {
        type: CASE_DELETED,
        actor_id: TEST_ACTOR_ID,
        data: { reason: "draft_deleted", clientId: acme.id, code: created.code, status: "draft" },
      },
    ]);
    expect(await get(created.id)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    const listed = await list({});
    expect(listed.ok && listed.value.some((c) => c.id === created.id)).toBe(false);
  });

  it("soft-deletes an approved case with reason approved_deleted; the adapter no longer reads or lists it", async () => {
    const created = await createCase({ name: "Approved to delete" });
    await setStatus(created.id, "approved");
    const { deleteCaseStudy, get, list } = await loadCaseStudy();
    expect(await deleteCaseStudy(await signedInActor(), { caseId: created.id, status: "approved" })).toEqual({ ok: true, value: undefined });
    expect(await row(created.id)).toMatchObject({ status: "approved", deleted_at: expect.any(Date) });
    expect((await events(created.id)).at(-1)).toEqual({
      type: CASE_DELETED,
      actor_id: TEST_ACTOR_ID,
      data: { reason: "approved_deleted", clientId: acme.id, code: created.code, status: "approved" },
    });
    expect(await get(created.id)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    for (const scope of [{}, { status: "approved" as const }]) {
      const listed = await list(scope);
      expect(listed.ok && listed.value.some((c) => c.id === created.id)).toBe(false);
    }
  });

  it("soft-deletes a Da approvare case with reason in_review_deleted (owner 2026-11-30)", async () => {
    const created = await createCase({ name: "In review to delete" });
    await setStatus(created.id, "in_review");
    const { deleteCaseStudy, get } = await loadCaseStudy();
    expect(await deleteCaseStudy(await signedInActor(), { caseId: created.id, status: "in_review" })).toEqual({ ok: true, value: undefined });
    expect(await row(created.id)).toMatchObject({ status: "in_review", deleted_at: expect.any(Date) });
    expect((await events(created.id)).at(-1)).toEqual({
      type: CASE_DELETED,
      actor_id: TEST_ACTOR_ID,
      data: { reason: "in_review_deleted", clientId: acme.id, code: created.code, status: "in_review" },
    });
    expect(await get(created.id)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("answers NOT_FOUND for an unknown or already deleted case and writes nothing", async () => {
    const created = await createCase({ name: "Twice" });
    await remove(created.id);
    await expect(remove(created.id)).rejects.toMatchObject({ code: "P0001", message: "NOT_FOUND" });
    await expect(remove(UNKNOWN_ID)).rejects.toMatchObject({ code: "P0001", message: "NOT_FOUND" });
    expect((await events(created.id)).map((e) => e.type)).toEqual(["case_created", CASE_DELETED]);
  });

  it.each([
    ["generating", "draft"],
    ["in_review", "draft"],
    ["approved", "draft"],
    ["generating", "approved"],
    ["in_review", "approved"],
    ["draft", "approved"],
    ["generating", "in_review"],
    ["draft", "in_review"],
    ["approved", "in_review"],
  ] as const)("refuses a case in %s stated as %s with CASE_NOT_DELETABLE and writes nothing", async (actual, stated) => {
    const created = await createCase({ name: `Mismatch (${actual}, ${stated})` });
    if (actual !== "draft") await setStatus(created.id, actual);
    const before = await events(created.id);
    await expect(remove(created.id, stated)).rejects.toMatchObject({ code: "P0001", message: "CASE_NOT_DELETABLE" });
    const { deleteCaseStudy } = await loadCaseStudy();
    const result = await deleteCaseStudy(await signedInActor(), { caseId: created.id, status: stated });
    expect(result.ok || result.error.code).toBe("CASE_NOT_DELETABLE");
    expect((await row(created.id)).deleted_at).toBeNull();
    expect(await events(created.id)).toEqual(before);
  });

  it.each(["generating", "deleted", ""])("refuses a stated status of %j with CASE_NOT_DELETABLE, even when the case is in it", async (stated) => {
    const created = await createCase({ name: `Undeletable status (${stated})` });
    if (stated === "generating") await setStatus(created.id, stated);
    await expect(remove(created.id, stated)).rejects.toMatchObject({ code: "P0001", message: "CASE_NOT_DELETABLE" });
    expect((await row(created.id)).deleted_at).toBeNull();
  });

  it("refuses a null status with CASE_NOT_DELETABLE", async () => {
    const created = await createCase({ name: "Null status" });
    await expect(
      pool.query("select id from public.delete_case_study($1, $2, null)", [created.id, TEST_ACTOR_ID]),
    ).rejects.toMatchObject({ code: "P0001", message: "CASE_NOT_DELETABLE" });
    expect((await row(created.id)).deleted_at).toBeNull();
  });

  it("keeps the previous image's two-argument call deleting drafts only", async () => {
    const draft = await createCase({ name: "Two-argument draft" });
    const approved = await createCase({ name: "Two-argument approved" });
    await setStatus(approved.id, "approved");
    await expect(pool.query("select id from public.delete_case_study($1, $2)", [approved.id, TEST_ACTOR_ID])).rejects.toMatchObject({
      code: "P0001",
      message: "CASE_NOT_DELETABLE",
    });
    expect((await row(approved.id)).deleted_at).toBeNull();
    await pool.query("select id from public.delete_case_study($1, $2)", [draft.id, TEST_ACTOR_ID]);
    expect((await row(draft.id)).deleted_at).not.toBeNull();
  });

  it("grants delete_case_study to service_role only, with one signature", async () => {
    const { rows } = await pool.query(
      `select has_function_privilege('service_role', $1, 'execute') as service,
              has_function_privilege('anon', $1, 'execute') as anon,
              has_function_privilege('authenticated', $1, 'execute') as authenticated`,
      ["public.delete_case_study(uuid, uuid, text)"],
    );
    expect(rows).toEqual([{ service: true, anon: false, authenticated: false }]);
    const { rows: count } = await pool.query("select count(*)::int as n from pg_proc where proname = 'delete_case_study'");
    expect(count).toEqual([{ n: 1 }]);
  });
});

describe("the 2.12 data migration (scratch database)", () => {
  const MIGRATIONS = join(fileURLToPath(new URL("../..", import.meta.url)), "supabase", "migrations");
  const PRIOR = [
    "20261009120000_access_profile.sql",
    "20261009140000_case_study.sql",
    "20261012120000_case_study_transition.sql",
  ];
  const STORY_2_12 = "20261015120000_case_study_clients_and_codes.sql";
  const read = (file: string) => readFileSync(join(MIGRATIONS, file), "utf8");
  // A pre-2.12 schema holds only the seeded profiles, so the legacy cases are the dev owner/designer's.

  /** The free-text cases a pre-2.12 environment may hold, soft-deleted and name-key duplicates included. */
  const LEGACY_CASES = `
    insert into public.case_study (id, name, client, year, created_by, created_at, updated_at, deleted_at) values
      ('aaaaaaaa-0000-4000-8000-000000000001', 'Test Lumen', 'Lumen Srl', 2026, '${DEV_ACTOR_ID}', '2026-10-10T08:00:00Z', '2026-10-11T09:00:00Z', null),
      ('aaaaaaaa-0000-4000-8000-000000000002', 'Lumen deleted', ' lumen  srl ', 2026, '${DEV_ACTOR_ID}', '2026-10-12T08:00:00Z', '2026-10-13T09:00:00Z', '2026-10-13T09:00:00Z'),
      ('aaaaaaaa-0000-4000-8000-000000000003', 'Lumen 2025', 'LUMEN SRL', 2025, '${DEV_ACTOR_ID}', '2026-10-12T08:00:00Z', '2026-10-12T08:00:00Z', null),
      ('aaaaaaaa-0000-4000-8000-000000000004', 'Lumina', 'Lumina S.p.A.', 2026, '${DEV_ACTOR_ID}', '2026-10-11T08:00:00Z', '2026-10-11T08:00:00Z', null),
      ('aaaaaaaa-0000-4000-8000-000000000005', 'Torino', 'Città di Torino', 2026, '${DEV_ACTOR_ID}', '2026-10-09T08:00:00Z', '2026-10-09T08:00:00Z', null),
      ('aaaaaaaa-0000-4000-8000-000000000006', 'Lumen tie', 'Lumen Srl', 2026, '${DEV_ACTOR_ID}', '2026-10-12T08:00:00Z', '2026-10-12T08:00:00Z', null);
  `;

  /** Creates a scratch database with the pre-2.12 schema plus `setup`, runs `body` against it, then drops it. */
  async function withScratchDb(setup: string, body: (db: pg.Client) => Promise<void>) {
    const name = `scratch_2_12_${randomUUID().replaceAll("-", "")}`;
    await pool.query(`create database ${name}`);
    const url = new URL(env.SUPABASE_DB_URL);
    url.pathname = `/${name}`;
    const db = new pg.Client({ connectionString: url.toString() });
    try {
      await db.connect();
      await db.query("create schema extensions");
      for (const file of PRIOR) await db.query(read(file));
      await db.query(setup);
      await body(db);
    } finally {
      await db.end().catch(() => undefined);
      await pool.query(`drop database if exists ${name} with (force)`);
    }
  }

  it("gives every case (soft-deleted included) a client, number and code, one client per name key, and drops client", async () => {
    await withScratchDb(LEGACY_CASES, async (db) => {
      const before = (await db.query("select id, updated_at from public.case_study order by id")).rows;
      // One simple-protocol query: the whole file runs as one transaction.
      await db.query(read(STORY_2_12));

      const clients = (await db.query("select name, name_key, code, created_by from public.client order by code")).rows;
      expect(clients).toEqual([
        { name: "Città di Torino", name_key: "citta di torino", code: "CIT", created_by: DEV_ACTOR_ID },
        // Named with the earliest case's trimmed spelling; created before Lumina (earlier first case), so it gets LUM.
        { name: "Lumen Srl", name_key: "lumen srl", code: "LUM", created_by: DEV_ACTOR_ID },
        { name: "Lumina S.p.A.", name_key: "lumina s.p.a.", code: "LUMI", created_by: DEV_ACTOR_ID },
      ]);

      const cases = (
        await db.query(
          `select cs.name, c.code as client_code, cs.number, cs.code
             from public.case_study cs join public.client c on c.id = cs.client_id order by cs.code`,
        )
      ).rows;
      expect(cases).toEqual([
        { name: "Torino", client_code: "CIT", number: 1, code: "CIT-2026-01" },
        { name: "Lumen 2025", client_code: "LUM", number: 1, code: "LUM-2025-01" },
        { name: "Test Lumen", client_code: "LUM", number: 1, code: "LUM-2026-01" },
        // Same created_at: the id breaks the tie.
        { name: "Lumen deleted", client_code: "LUM", number: 2, code: "LUM-2026-02" },
        { name: "Lumen tie", client_code: "LUM", number: 3, code: "LUM-2026-03" },
        { name: "Lumina", client_code: "LUMI", number: 1, code: "LUMI-2026-01" },
      ]);

      const counters = (
        await db.query(
          `select c.code, n.year, n.last_number from public.case_number_counter n
             join public.client c on c.id = n.client_id order by c.code, n.year`,
        )
      ).rows;
      expect(counters).toEqual([
        { code: "CIT", year: 2026, last_number: 1 },
        { code: "LUM", year: 2025, last_number: 1 },
        { code: "LUM", year: 2026, last_number: 3 },
        { code: "LUMI", year: 2026, last_number: 1 },
      ]);

      expect((await db.query("select id, updated_at from public.case_study order by id")).rows).toEqual(before);
      expect(
        (await db.query("select 1 from information_schema.columns where table_name = 'case_study' and column_name = 'client'")).rows,
      ).toEqual([]);

      // The next case continues the backfilled numbering.
      const lum = (await db.query("select id from public.client where code = 'LUM'")).rows[0].id;
      const next = await db.query("select code from public.create_case_study('Nuovo', $1, 2026, 'it', $2)", [lum, DEV_ACTOR_ID]);
      expect(next.rows).toEqual([{ code: "LUM-2026-04" }]);
    });
  });

  it("aborts with nothing applied when a case would be left without a client or code", async () => {
    // A stand-in for a backfill bug: a trigger that clears client_id on one case.
    const sabotage = `${LEGACY_CASES}
      create function public.sabotage() returns trigger language plpgsql as $$
      begin new.client_id := null; return new; end $$;
      create trigger sabotage before update on public.case_study
        for each row when (new.name = 'Torino') execute function public.sabotage();`;
    await withScratchDb(sabotage, async (db) => {
      await expect(db.query(read(STORY_2_12))).rejects.toThrow(/backfill incomplete: 1 case/);
      expect((await db.query("select to_regclass('public.client') as t, to_regclass('public.case_number_counter') as c")).rows).toEqual([
        { t: null, c: null },
      ]);
      expect(
        (await db.query("select 1 from information_schema.columns where table_name = 'case_study' and column_name = 'client'")).rows,
      ).toHaveLength(1);
    });
  });
});
