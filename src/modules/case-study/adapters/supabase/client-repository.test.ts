import { describe, expect, it, vi } from "vitest";
import { createSupabaseClientRepository, logoFitOf } from "./client-repository";

const client = (over: Record<string, unknown> = {}) => ({
  id: "cccccccc-0000-4000-8000-000000000001",
  name: "Lumen Srl",
  code: "LUM",
  ...over,
});
const LOGO_ID = "eeeeeeee-0000-4000-8000-000000000001";
/** The `client` row with its info columns, as `findById` / the RPCs read it. */
const infoRow = (over: Record<string, unknown> = {}) => ({ ...client(), industry: "lusso", description: "Brand.", logo_id: LOGO_ID, ...over });
/** The domain client for `infoRow()`. */
const detail = (over: Record<string, unknown> = {}) => ({ ...client(), industry: "lusso", description: "Brand.", logoId: LOGO_ID, ...over });
/** A `client_brief` row as read, and the domain brief it maps to. */
const BRIEF_ROW = {
  context: "C",
  solution: "S",
  results: [{ label: "Candidature ricevute", value: "+180%" }],
  testimonial_quote: "Ci hanno capiti.",
  testimonial_author: "Ada Rossi, CEO",
};
const BRIEF = {
  context: "C",
  solution: "S",
  results: [{ label: "Candidature ricevute", value: "+180%" }],
  testimonialQuote: "Ci hanno capiti.",
  testimonialAuthor: "Ada Rossi, CEO",
};
const EMPTY_BRIEF = { context: "", solution: "", results: [], testimonialQuote: "", testimonialAuthor: "" };
const BRIEF_COLUMNS = "context, solution, results, testimonial_quote, testimonial_author";
const INFO = { industry: "lusso", description: "Brand." };

/**
 * Stub of `from().select().is?().eq?().order?().maybeSingle?()` and `rpc()`: every step
 * returns the builder, which awaits (and `maybeSingle` resolves) to `response`;
 * `rpc` resolves to `rpcResponse`.
 */
function stubClient(
  response: { data: unknown; error: unknown },
  rpcResponse: { data: unknown; error: unknown } = { data: null, error: null },
) {
  const builder: Record<string, unknown> = {};
  const select = vi.fn(() => builder);
  const order = vi.fn(() => builder);
  const is = vi.fn(() => builder);
  const eq = vi.fn(() => builder);
  const maybeSingle = vi.fn(async () => response);
  const single = vi.fn(async () => response);
  const insert = vi.fn(() => builder);
  Object.assign(builder, { select, order, is, eq, maybeSingle, single, insert, then: (resolve: (r: typeof response) => unknown) => resolve(response) });
  const from = vi.fn(() => builder);
  const rpc = vi.fn(async () => rpcResponse);
  const factory = (() => ({ from, rpc })) as unknown as Parameters<typeof createSupabaseClientRepository>[0];
  return { factory, from, select, order, is, eq, rpc, insert };
}

const ACTOR_ID = "00000000-0000-4000-8000-000000000002";
const dbRow = (over: Record<string, unknown> = {}) => ({
  ...infoRow(),
  name_key: "lumen srl",
  created_by: ACTOR_ID,
  created_at: "2026-10-15T10:00:00+00:00",
  updated_at: "2026-10-15T10:00:00+00:00",
  ...over,
});

/** Silences the JSON logger for one test and hands back its calls. */
async function quietly<T>(run: () => Promise<T>): Promise<{ result: T; lines: string[] }> {
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    const result = await run();
    return { result, lines: write.mock.calls.map((c) => String(c[0])) };
  } finally {
    write.mockRestore();
  }
}

describe("createSupabaseClientRepository().list", () => {
  it("reads id, name and code of every non-deleted client, by name with an id tie-break", async () => {
    const { factory, from, select, is, order } = stubClient({ data: [client()], error: null });
    expect(await createSupabaseClientRepository(factory).list()).toEqual({ ok: true, value: [client()] });
    expect(from).toHaveBeenCalledWith("client");
    expect(select).toHaveBeenCalledWith("id, name, code");
    expect(is).toHaveBeenCalledExactlyOnceWith("deleted_at", null);
    expect(order.mock.calls).toEqual([
      ["name", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });

  it("returns CLIENT_LOOKUP_FAILED and logs the code when the query errors", async () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    try {
      const { factory } = stubClient({ data: null, error: { code: "PGRST000", message: "down" } });
      const result = await createSupabaseClientRepository(factory).list();
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("CLIENT_LOOKUP_FAILED");
      expect(String(write.mock.calls[0][0])).toContain("PGRST000");
    } finally {
      write.mockRestore();
    }
  });

  it("returns CLIENT_INVALID when a row fails validation", async () => {
    const { factory } = stubClient({ data: [client({ id: "not-a-uuid" })], error: null });
    const result = await createSupabaseClientRepository(factory).list();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CLIENT_INVALID");
  });
});

describe("createSupabaseClientRepository().listWithCaseCounts", () => {
  it("lists non-deleted clients, counts only non-deleted cases and says whether every required field is filled, by name with an id tie-break", async () => {
    const rows = [
      { ...infoRow(), client_brief: BRIEF_ROW, case_study: [{ count: 3 }], logo: { id: LOGO_ID, mime_type: "image/svg+xml" } },
      {
        ...infoRow({ id: "cccccccc-0000-4000-8000-000000000002", industry: null, description: null, logo_id: null }),
        client_brief: null,
        case_study: [{ count: 0 }],
        logo: null,
      },
    ];
    const { factory, from, select, is, order } = stubClient({ data: rows, error: null });
    expect(await createSupabaseClientRepository(factory).listWithCaseCounts()).toEqual({
      ok: true,
      value: [
        { ...client(), caseCount: 3, complete: true, logo: { id: LOGO_ID, contentType: "image/svg+xml" } },
        { ...client({ id: "cccccccc-0000-4000-8000-000000000002" }), caseCount: 0, complete: false, logo: null },
      ],
    });
    expect(from).toHaveBeenCalledWith("client");
    expect(select).toHaveBeenCalledWith(
      `id, name, code, industry, description, logo_id, client_brief(${BRIEF_COLUMNS}), case_study(count), logo:client_logo!client_logo_id_fkey(id, mime_type)`,
    );
    expect(is.mock.calls).toEqual([
      ["deleted_at", null],
      ["case_study.deleted_at", null],
    ]);
    expect(order.mock.calls).toEqual([
      ["name", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });

  it("leaves out a logo with an unknown type rather than failing the row", async () => {
    const rows = [{ ...infoRow(), client_brief: BRIEF_ROW, case_study: [{ count: 1 }], logo: { id: LOGO_ID, mime_type: "image/gif" } }];
    const { factory } = stubClient({ data: rows, error: null });
    const result = await createSupabaseClientRepository(factory).listWithCaseCounts();
    expect(result.ok && result.value[0].logo).toBeNull();
  });

  it("counts a client with a blank brief as complete: the brief is optional (owner, 2026-12-09)", async () => {
    const brief = { ...BRIEF_ROW, context: "", solution: "  ", results: [], testimonial_quote: "", testimonial_author: "" };
    const rows = [{ ...infoRow(), client_brief: brief, case_study: [{ count: 1 }] }];
    const { factory } = stubClient({ data: rows, error: null });
    const result = await createSupabaseClientRepository(factory).listWithCaseCounts();
    expect(result.ok && result.value[0].complete).toBe(true);
  });

  it("counts a client without results or testimonial as complete", async () => {
    const brief = { ...BRIEF_ROW, results: [], testimonial_quote: "", testimonial_author: "" };
    const rows = [{ ...infoRow(), client_brief: brief, case_study: [{ count: 1 }] }];
    const { factory } = stubClient({ data: rows, error: null });
    const result = await createSupabaseClientRepository(factory).listWithCaseCounts();
    expect(result.ok && result.value[0].complete).toBe(true);
  });

  it("returns CLIENT_INVALID when the results are not a list of label + value", async () => {
    const rows = [{ ...infoRow(), client_brief: { ...BRIEF_ROW, results: "Più clienti." }, case_study: [{ count: 1 }] }];
    const { factory } = stubClient({ data: rows, error: null });
    const result = await createSupabaseClientRepository(factory).listWithCaseCounts();
    expect(result.ok || result.error.code).toBe("CLIENT_INVALID");
  });

  it("returns CLIENT_INVALID when a count is missing", async () => {
    const { factory } = stubClient({ data: [{ ...infoRow(), client_brief: null, case_study: [] }], error: null });
    const result = await createSupabaseClientRepository(factory).listWithCaseCounts();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CLIENT_INVALID");
  });

  it("returns CLIENT_LOOKUP_FAILED when the query errors", async () => {
    const { factory } = stubClient({ data: null, error: { code: "PGRST000", message: "down" } });
    const { result } = await quietly(() => createSupabaseClientRepository(factory).listWithCaseCounts());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CLIENT_LOOKUP_FAILED");
  });
});

describe("createSupabaseClientRepository().findById", () => {
  it("returns the non-deleted client with its info, or null when unknown or deleted", async () => {
    const found = stubClient({ data: infoRow(), error: null });
    expect(await createSupabaseClientRepository(found.factory).findById(client().id)).toEqual({ ok: true, value: detail() });
    expect(found.select).toHaveBeenCalledWith("id, name, code, industry, description, logo_id");
    expect(found.eq).toHaveBeenCalledWith("id", client().id);
    expect(found.is).toHaveBeenCalledExactlyOnceWith("deleted_at", null);
    const missing = stubClient({ data: null, error: null });
    expect(await createSupabaseClientRepository(missing.factory).findById(client().id)).toEqual({ ok: true, value: null });
  });

  it("returns CLIENT_LOOKUP_FAILED when the query errors", async () => {
    const { factory } = stubClient({ data: null, error: { code: "PGRST000", message: "down" } });
    const { result } = await quietly(() => createSupabaseClientRepository(factory).findById(client().id));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CLIENT_LOOKUP_FAILED");
  });
});

describe("createSupabaseClientRepository().deleteClient", () => {
  it("calls delete_client and returns the number of cases deleted", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: 2, error: null });
    expect(await createSupabaseClientRepository(factory).deleteClient(client().id, "  Lumen   Srl ", ACTOR_ID)).toEqual({ ok: true, value: 2 });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("delete_client", {
      p_client_id: client().id,
      p_confirm_name: "  Lumen   Srl ",
      p_actor_id: ACTOR_ID,
    });
  });

  it.each(["CLIENT_NOT_FOUND", "CLIENT_DELETE_NAME_MISMATCH"])("maps the P0001 %s refusal", async (code) => {
    const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: code } });
    const result = await createSupabaseClientRepository(factory).deleteClient(client().id, "Lumen", ACTOR_ID);
    expect(result).toEqual({ ok: false, error: { code, message: expect.any(String), details: { clientId: client().id } } });
  });

  it("maps any other failure, or no count, to CLIENT_WRITE_FAILED", async () => {
    const down = stubClient({ data: null, error: null }, { data: null, error: { code: "PGRST000", message: "down" } });
    const { result } = await quietly(() => createSupabaseClientRepository(down.factory).deleteClient(client().id, "Lumen Srl", ACTOR_ID));
    expect(result.ok || result.error.code).toBe("CLIENT_WRITE_FAILED");
    const empty = stubClient({ data: null, error: null }, { data: null, error: null });
    const { result: none } = await quietly(() => createSupabaseClientRepository(empty.factory).deleteClient(client().id, "Lumen Srl", ACTOR_ID));
    expect(none.ok || none.error.code).toBe("CLIENT_WRITE_FAILED");
  });
});

describe("createSupabaseClientRepository().create", () => {
  it("calls create_client with the name, the info and the actor and returns the client", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: dbRow({ logo_id: null }), error: null });
    expect(await createSupabaseClientRepository(factory).create("Lumen Srl", INFO, ACTOR_ID)).toEqual({
      ok: true,
      value: detail({ logoId: null }),
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("create_client", {
      p_name: "Lumen Srl",
      p_industry: "lusso",
      p_description: "Brand.",
      p_actor_id: ACTOR_ID,
    });
  });

  it.each(["CLIENT_NAME_TAKEN", "CLIENT_CODE_EXHAUSTED"])("maps P0001 %s to its code", async (code) => {
    const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: code } });
    const result = await createSupabaseClientRepository(factory).create("Lumen Srl", INFO, ACTOR_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe(code);
  });

  it("maps the client_description_check violation to CLIENT_FIELD_TOO_LONG", async () => {
    const error = { code: "23514", message: 'new row for relation "client" violates check constraint "client_description_check"' };
    const { factory } = stubClient({ data: null, error: null }, { data: null, error });
    const result = await createSupabaseClientRepository(factory).create("Lumen Srl", INFO, ACTOR_ID);
    expect(result.ok || result.error).toMatchObject({ code: "CLIENT_FIELD_TOO_LONG", details: { fields: ["description"] } });
  });

  it("maps P0001 CLIENT_FIELD_INVALID (no or an unknown sector, a blank description) to CLIENT_FIELD_INVALID naming the field", async () => {
    for (const [error, field] of [
      [{ code: "P0001", message: "CLIENT_FIELD_INVALID", details: "industry" }, "industry"],
      [{ code: "P0001", message: "CLIENT_FIELD_INVALID", details: "description" }, "description"],
    ] as const) {
      const { factory } = stubClient({ data: null, error: null }, { data: null, error });
      const result = await createSupabaseClientRepository(factory).create("Lumen Srl", INFO, ACTOR_ID);
      expect(result.ok || result.error).toMatchObject({ code: "CLIENT_FIELD_INVALID", details: { fields: [field] } });
    }
  });

  it("names the field when update_client's length check refuses the write", async () => {
    const error = { code: "23514", message: 'new row for relation "client" violates check constraint "client_description_check"' };
    const { factory } = stubClient({ data: null, error: null }, { data: null, error });
    const result = await createSupabaseClientRepository(factory).update({ id: client().id, name: "Lumen", ...INFO, logoId: LOGO_ID }, ACTOR_ID);
    expect(result.ok || result.error).toMatchObject({ code: "CLIENT_FIELD_TOO_LONG", details: { fields: ["description"] } });
  });

  it("returns CLIENT_WRITE_FAILED for any other error, including an unknown P0001 message", async () => {
    for (const error of [{ code: "P0001", message: "something else" }, { code: "23505", message: "dup" }]) {
      const { factory } = stubClient({ data: null, error: null }, { data: null, error });
      const { result } = await quietly(() => createSupabaseClientRepository(factory).create("Lumen Srl", INFO, ACTOR_ID));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("CLIENT_WRITE_FAILED");
    }
  });
});

describe("createSupabaseClientRepository().update", () => {
  const update = { id: client().id, name: "Lumen S.r.l.", industry: "energia", description: "Brand.", logoId: LOGO_ID };

  it("calls update_client with every field and the actor", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: dbRow({ name: "Lumen S.r.l.", industry: "energia" }), error: null });
    expect(await createSupabaseClientRepository(factory).update(update, ACTOR_ID)).toEqual({
      ok: true,
      value: detail({ name: "Lumen S.r.l.", industry: "energia" }),
    });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("update_client", {
      p_client_id: client().id,
      p_name: "Lumen S.r.l.",
      p_industry: "energia",
      p_description: "Brand.",
      p_logo_id: LOGO_ID,
      p_actor_id: ACTOR_ID,
    });
  });

  it.each(["CLIENT_NOT_FOUND", "CLIENT_NAME_TAKEN", "CLIENT_LOGO_INVALID"])("maps P0001 %s to its code", async (code) => {
    const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: code } });
    const result = await createSupabaseClientRepository(factory).update(update, ACTOR_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatchObject({ code, details: { clientId: client().id } });
  });

  it("maps P0001 CLIENT_FIELD_INVALID for a missing logo to the logoId field", async () => {
    const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: "CLIENT_FIELD_INVALID", details: "logoId" } });
    const result = await createSupabaseClientRepository(factory).update(update, ACTOR_ID);
    expect(result.ok || result.error).toMatchObject({ code: "CLIENT_FIELD_INVALID", details: { fields: ["logoId"] } });
  });

  it("does not map CLIENT_CODE_EXHAUSTED on update (update_client never raises it)", async () => {
    const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: "CLIENT_CODE_EXHAUSTED" } });
    const { result } = await quietly(() => createSupabaseClientRepository(factory).update(update, ACTOR_ID));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CLIENT_WRITE_FAILED");
  });
});

describe("createSupabaseClientRepository() brief", () => {
  it("reads the brief, or the empty one when the client has no row", async () => {
    const found = stubClient({ data: BRIEF_ROW, error: null });
    expect(await createSupabaseClientRepository(found.factory).findBrief(client().id)).toEqual({ ok: true, value: BRIEF });
    expect(found.from).toHaveBeenCalledWith("client_brief");
    expect(found.select).toHaveBeenCalledWith(BRIEF_COLUMNS);
    expect(found.eq).toHaveBeenCalledWith("client_id", client().id);
    const missing = stubClient({ data: null, error: null });
    expect(await createSupabaseClientRepository(missing.factory).findBrief(client().id)).toEqual({ ok: true, value: EMPTY_BRIEF });
  });

  it("saves one field through save_client_brief_field and returns the previous text", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: "prima", error: null });
    expect(await createSupabaseClientRepository(factory).saveBriefField(client().id, "context", "dopo", ACTOR_ID)).toEqual({ ok: true, value: "prima" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("save_client_brief_field", {
      p_client_id: client().id,
      p_field: "context",
      p_text: "dopo",
      p_actor_id: ACTOR_ID,
    });
  });

  it("maps P0001 CLIENT_NOT_FOUND and UNKNOWN_FIELD, and a length check to CLIENT_FIELD_TOO_LONG naming the field", async () => {
    for (const code of ["CLIENT_NOT_FOUND", "UNKNOWN_FIELD"]) {
      const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: code } });
      const result = await createSupabaseClientRepository(factory).saveBriefField(client().id, "context", "x", ACTOR_ID);
      expect(result.ok || result.error.code).toBe(code);
    }
    const error = { code: "23514", message: 'new row for relation "client_brief" violates check constraint "client_brief_solution_check"' };
    const { factory } = stubClient({ data: null, error: null }, { data: null, error });
    const result = await createSupabaseClientRepository(factory).saveBriefField(client().id, "solution", "x", ACTOR_ID);
    expect(result.ok || result.error).toMatchObject({ code: "CLIENT_FIELD_TOO_LONG", details: { fields: ["solution"] } });
  });

  it("saves the results through save_client_results, only label and value, and returns whether they changed", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: true, error: null });
    const results = [{ label: "Visite", value: "2,4M" }];
    expect(await createSupabaseClientRepository(factory).saveResults(client().id, results, ACTOR_ID)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("save_client_results", { p_client_id: client().id, p_results: results, p_actor_id: ACTOR_ID });
  });

  it("saves the testimonial through save_client_testimonial", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: false, error: null });
    expect(await createSupabaseClientRepository(factory).saveTestimonial(client().id, "Frase.", "Ada", ACTOR_ID)).toEqual({ ok: true, value: false });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("save_client_testimonial", {
      p_client_id: client().id,
      p_quote: "Frase.",
      p_author: "Ada",
      p_actor_id: ACTOR_ID,
    });
  });

  it("maps the results and testimonial refusals and checks to field errors", async () => {
    const save = async (error: unknown, which: "results" | "testimonial") => {
      const { factory } = stubClient({ data: null, error: null }, { data: null, error });
      const repo = createSupabaseClientRepository(factory);
      return which === "results" ? repo.saveResults(client().id, [], ACTOR_ID) : repo.saveTestimonial(client().id, "", "", ACTOR_ID);
    };
    const check = (name: string) => ({ code: "23514", message: `new row for relation "client_brief" violates check constraint "${name}"` });
    expect(await save({ code: "P0001", message: "CLIENT_NOT_FOUND" }, "results")).toMatchObject({ ok: false, error: { code: "CLIENT_NOT_FOUND" } });
    expect(await save(check("client_brief_results_check"), "results")).toMatchObject({
      ok: false,
      error: { code: "CLIENT_FIELD_INVALID", details: { fields: ["results"] } },
    });
    expect(await save(check("client_brief_testimonial_check"), "testimonial")).toMatchObject({
      ok: false,
      error: { code: "CLIENT_FIELD_INVALID", details: { fields: ["quote"] } },
    });
    expect(await save(check("client_brief_testimonial_quote_check"), "testimonial")).toMatchObject({
      ok: false,
      error: { code: "CLIENT_FIELD_TOO_LONG", details: { fields: ["quote"] } },
    });
    expect(await save(check("client_brief_testimonial_author_check"), "testimonial")).toMatchObject({
      ok: false,
      error: { code: "CLIENT_FIELD_TOO_LONG", details: { fields: ["author"] } },
    });
    const failed = await quietly(() => save({ code: "08006", message: "down" }, "testimonial"));
    expect(failed.result).toMatchObject({ ok: false, error: { code: "CLIENT_WRITE_FAILED" } });
    const odd = await quietly(async () => {
      const { factory } = stubClient({ data: null, error: null }, { data: "yes", error: null });
      return createSupabaseClientRepository(factory).saveResults(client().id, [], ACTOR_ID);
    });
    expect(odd.result).toMatchObject({ ok: false, error: { code: "CLIENT_WRITE_FAILED" } });
  });
});

describe("createSupabaseClientRepository() logos", () => {
  const logoRow = { id: LOGO_ID, client_id: client().id, mime_type: "image/png", size_bytes: 2048 };
  const logo = { id: LOGO_ID, clientId: client().id, contentType: "image/png", sizeBytes: 2048 };

  it("inserts a client_logo row with the path built by the adapter", async () => {
    const { factory, from, insert } = stubClient({ data: logoRow, error: null });
    const result = await createSupabaseClientRepository(factory).insertLogo({
      id: LOGO_ID,
      clientId: client().id,
      contentType: "image/png",
      sizeBytes: 2048,
      createdBy: ACTOR_ID,
    });
    expect(result).toEqual({ ok: true, value: logo });
    expect(from).toHaveBeenCalledWith("client_logo");
    expect(insert).toHaveBeenCalledExactlyOnceWith({
      id: LOGO_ID,
      client_id: client().id,
      path: `clients/${client().id}/logos/${LOGO_ID}.png`,
      mime_type: "image/png",
      size_bytes: 2048,
      created_by: ACTOR_ID,
    });
  });

  it("refuses a logo id confirmed twice as CLIENT_LOGO_INVALID", async () => {
    const { factory } = stubClient({ data: null, error: { code: "23505", message: "dup" } });
    const result = await createSupabaseClientRepository(factory).insertLogo({
      id: LOGO_ID,
      clientId: client().id,
      contentType: "image/png",
      sizeBytes: 2048,
      createdBy: ACTOR_ID,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("CLIENT_LOGO_INVALID");
  });

  it("deletes a logo row through delete_client_logo", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: true, error: null });
    expect(await createSupabaseClientRepository(factory).deleteLogo(LOGO_ID)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("delete_client_logo", { p_logo_id: LOGO_ID });
  });

  it("maps P0001 CLIENT_LOGO_IN_USE, and any other error to CLIENT_WRITE_FAILED", async () => {
    const inUse = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: "CLIENT_LOGO_IN_USE" } });
    const refused = await createSupabaseClientRepository(inUse.factory).deleteLogo(LOGO_ID);
    expect(refused.ok || refused.error.code).toBe("CLIENT_LOGO_IN_USE");
    const down = stubClient({ data: null, error: null }, { data: null, error: { code: "PGRST000", message: "down" } });
    const { result } = await quietly(() => createSupabaseClientRepository(down.factory).deleteLogo(LOGO_ID));
    expect(result.ok || result.error.code).toBe("CLIENT_WRITE_FAILED");
  });

  it("balanced logos: inserts and reads a measured drawing; an unmeasured or unusable one is left out", async () => {
    const fit = { ratio: 2, optical: 0.9, crop: { x: 0.1, y: 0.2, w: 0.8, h: 0.5 } };
    const columns = { fit_ratio: 2, fit_optical: 0.9, fit_crop_x: 0.1, fit_crop_y: 0.2, fit_crop_w: 0.8, fit_crop_h: 0.5 };
    const { factory, insert } = stubClient({ data: { ...logoRow, ...columns }, error: null });
    const result = await createSupabaseClientRepository(factory).insertLogo({ id: LOGO_ID, clientId: client().id, contentType: "image/png", sizeBytes: 2048, createdBy: ACTOR_ID, fit });
    expect(result).toEqual({ ok: true, value: { ...logo, fit } });
    expect(insert).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ ...columns, fit_version: 1 }));
    expect(logoFitOf({ ...columns, fit_crop_w: null })).toBeNull();
    expect(logoFitOf({ ...columns, fit_ratio: 0 })).toBeNull();
    expect(logoFitOf({ ...columns, fit_crop_x: 0.5 })).toBeNull(); // 0.5 + 0.8 runs off the image
  });

  it("finds a logo row, or null", async () => {
    const found = stubClient({ data: logoRow, error: null });
    expect(await createSupabaseClientRepository(found.factory).findLogo(LOGO_ID)).toEqual({ ok: true, value: logo });
    const missing = stubClient({ data: null, error: null });
    expect(await createSupabaseClientRepository(missing.factory).findLogo(LOGO_ID)).toEqual({ ok: true, value: null });
  });
});

describe("createSupabaseClientRepository().findClientInfoByCaseId", () => {
  const CASE_ID = "aaaaaaaa-0000-4000-8000-000000000001";

  it("reads the non-deleted case's client info", async () => {
    const row = {
      id: CASE_ID,
      client: {
        id: client().id,
        name: "Lumen Srl",
        description: "Brand.",
        logo_id: LOGO_ID,
        sector: { key: "lusso", label: "Lusso" },
        client_brief: BRIEF_ROW,
      },
    };
    const { factory, from, select, eq, is } = stubClient({ data: row, error: null });
    expect(await createSupabaseClientRepository(factory).findClientInfoByCaseId(CASE_ID)).toEqual({
      ok: true,
      value: {
        clientId: client().id,
        name: "Lumen Srl",
        industry: { key: "lusso", label: "Lusso" },
        description: "Brand.",
        logoId: LOGO_ID,
        brief: BRIEF,
      },
    });
    expect(from).toHaveBeenCalledWith("case_study");
    expect(select).toHaveBeenCalledWith(`id, client(id, name, description, logo_id, sector:client_sector(key, label), client_brief(${BRIEF_COLUMNS}))`);
    expect(eq).toHaveBeenCalledWith("id", CASE_ID);
    expect(is).toHaveBeenCalledWith("deleted_at", null);
  });

  it("gives a legacy client with no brief row the empty brief, and no sector", async () => {
    const row = { id: CASE_ID, client: { id: client().id, name: "Lumen Srl", description: null, logo_id: null, sector: null, client_brief: null } };
    const { factory } = stubClient({ data: row, error: null });
    expect(await createSupabaseClientRepository(factory).findClientInfoByCaseId(CASE_ID)).toEqual({
      ok: true,
      value: { clientId: client().id, name: "Lumen Srl", industry: null, description: null, logoId: null, brief: EMPTY_BRIEF },
    });
  });

  it("returns CLIENT_INVALID for a malformed client row", async () => {
    const row = { id: CASE_ID, client: { id: "not-a-uuid", name: "Lumen Srl", description: null, logo_id: "x", sector: { key: "Moda!", label: "Moda" }, client_brief: null } };
    const { factory } = stubClient({ data: row, error: null });
    const { result } = await quietly(() => createSupabaseClientRepository(factory).findClientInfoByCaseId(CASE_ID));
    expect(result.ok || result.error.code).toBe("CLIENT_INVALID");
  });

  it("returns null for an unknown or deleted case", async () => {
    const { factory } = stubClient({ data: null, error: null });
    expect(await createSupabaseClientRepository(factory).findClientInfoByCaseId(CASE_ID)).toEqual({ ok: true, value: null });
  });
});

describe("createSupabaseClientRepository() client files", () => {
  const ASSET_ID = "ffffffff-0000-4000-8000-000000000001";
  const assetRow = (over: Record<string, unknown> = {}) => ({
    id: ASSET_ID,
    client_id: client().id,
    position: 2,
    file_name: "Foto cliente.jpg",
    mime_type: "image/jpeg",
    size_bytes: 2048,
    width: 2400,
    height: 1600,
    created_at: "2026-10-19T10:00:00+00:00",
    ...over,
  });
  const asset = {
    id: ASSET_ID,
    clientId: client().id,
    position: 2,
    fileName: "Foto cliente.jpg",
    kind: "image",
    contentType: "image/jpeg",
    sizeBytes: 2048,
    width: 2400,
    height: 1600,
    createdAt: "2026-10-19T10:00:00+00:00",
  };
  const newAsset = { id: ASSET_ID, clientId: client().id, fileName: "Foto cliente.jpg", contentType: "image/jpeg" as const, sizeBytes: 2048, width: 2400, height: 1600, createdBy: ACTOR_ID };

  it("lists a client's non-removed files by position", async () => {
    const { factory, from, eq, is, order } = stubClient({ data: [assetRow()], error: null });
    expect(await createSupabaseClientRepository(factory).listAssets(client().id)).toEqual({ ok: true, value: [asset] });
    expect(from).toHaveBeenCalledWith("client_asset");
    expect(eq).toHaveBeenCalledWith("client_id", client().id);
    expect(is).toHaveBeenCalledExactlyOnceWith("deleted_at", null);
    expect(order).toHaveBeenCalledWith("position", { ascending: true });
  });

  it("finds one file by id, removed or not, its client's deletion counting as removal (Story 4.5c-2)", async () => {
    const live = stubClient({ data: { ...assetRow(), deleted_at: null, client: { deleted_at: null } }, error: null });
    expect(await createSupabaseClientRepository(live.factory).findAsset(ASSET_ID)).toEqual({ ok: true, value: { ...asset, deletedAt: null } });
    expect(live.eq).toHaveBeenCalledExactlyOnceWith("id", ASSET_ID);
    expect(live.is).not.toHaveBeenCalled();
    const removed = stubClient({ data: { ...assetRow(), deleted_at: "2026-11-04T10:00:00+00:00", client: { deleted_at: null } }, error: null });
    expect(await createSupabaseClientRepository(removed.factory).findAsset(ASSET_ID)).toMatchObject({ ok: true, value: { deletedAt: "2026-11-04T10:00:00+00:00" } });
    const clientGone = stubClient({ data: { ...assetRow(), deleted_at: null, client: { deleted_at: "2026-11-03T10:00:00+00:00" } }, error: null });
    expect(await createSupabaseClientRepository(clientGone.factory).findAsset(ASSET_ID)).toMatchObject({ ok: true, value: { deletedAt: "2026-11-03T10:00:00+00:00" } });
    const none = stubClient({ data: null, error: null });
    expect(await createSupabaseClientRepository(none.factory).findAsset(ASSET_ID)).toEqual({ ok: true, value: null });
    const down = stubClient({ data: null, error: { code: "PGRST000", message: "down" } });
    const { result } = await quietly(() => createSupabaseClientRepository(down.factory).findAsset(ASSET_ID));
    expect(result.ok || result.error.code).toBe("CLIENT_LOOKUP_FAILED");
  });

  it("pages the live images and videos of live clients by id, for the renditions backfill", async () => {
    const { factory, from, is, order } = stubClient({ data: [{ ...assetRow(), client: { deleted_at: null } }], error: null });
    const builder = from() as unknown as Record<string, unknown>;
    const inFilter = vi.fn(() => builder);
    const gt = vi.fn(() => builder);
    const limit = vi.fn(() => builder);
    Object.assign(builder, { in: inFilter, gt, limit });
    from.mockClear();
    expect(await createSupabaseClientRepository(factory).listLiveMediaPage(ASSET_ID, 50)).toEqual({ ok: true, value: [asset] });
    expect(from).toHaveBeenCalledWith("client_asset");
    expect(inFilter).toHaveBeenCalledWith("mime_type", ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"]);
    expect(is.mock.calls).toEqual([
      ["deleted_at", null],
      ["client.deleted_at", null],
    ]);
    expect(gt).toHaveBeenCalledWith("id", ASSET_ID);
    expect(order).toHaveBeenCalledWith("id", { ascending: true });
    expect(limit).toHaveBeenCalledWith(50);
  });

  it("refuses a row with an unknown type or position as CLIENT_INVALID, and a failed read as CLIENT_LOOKUP_FAILED", async () => {
    for (const bad of [assetRow({ mime_type: "image/gif" }), assetRow({ position: 4 })]) {
      const { factory } = stubClient({ data: [bad], error: null });
      const result = await createSupabaseClientRepository(factory).listAssets(client().id);
      expect(result.ok || result.error.code).toBe("CLIENT_INVALID");
    }
    const down = stubClient({ data: null, error: { code: "PGRST000", message: "down" } });
    const { result } = await quietly(() => createSupabaseClientRepository(down.factory).listAssets(client().id));
    expect(result.ok || result.error.code).toBe("CLIENT_LOOKUP_FAILED");
  });

  it("inserts through insert_client_asset with the path built by the adapter", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: assetRow(), error: null });
    expect(await createSupabaseClientRepository(factory).insertAsset(newAsset)).toEqual({ ok: true, value: asset });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("insert_client_asset", {
      p_id: ASSET_ID,
      p_client_id: client().id,
      p_path: `clients/${client().id}/material/${ASSET_ID}.jpg`,
      p_file_name: "Foto cliente.jpg",
      p_mime_type: "image/jpeg",
      p_size_bytes: 2048,
      p_width: 2400,
      p_height: 1600,
      p_actor_id: ACTOR_ID,
    });
  });

  it("passes null pixels for a non-image", async () => {
    const { factory, rpc } = stubClient(
      { data: null, error: null },
      { data: assetRow({ mime_type: "application/pdf", width: null, height: null }), error: null },
    );
    const result = await createSupabaseClientRepository(factory).insertAsset({ ...newAsset, contentType: "application/pdf", width: null, height: null });
    expect(result).toMatchObject({ ok: true, value: { kind: "document", width: null, height: null } });
    expect(rpc.mock.calls[0]).toMatchObject(["insert_client_asset", { p_width: null, p_height: null, p_path: `clients/${client().id}/material/${ASSET_ID}.pdf` }]);
  });

  it.each(["CLIENT_MATERIAL_LIMIT", "CLIENT_NOT_FOUND", "ASSET_ALREADY_CONFIRMED"])("maps P0001 %s", async (code) => {
    const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: code } });
    const result = await createSupabaseClientRepository(factory).insertAsset(newAsset);
    expect(result.ok || result.error.code).toBe(code);
  });

  it("maps any other insert error to CLIENT_WRITE_FAILED", async () => {
    const { factory } = stubClient({ data: null, error: null }, { data: null, error: { code: "23514", message: "client_asset_dimensions_check" } });
    const { result } = await quietly(() => createSupabaseClientRepository(factory).insertAsset(newAsset));
    expect(result.ok || result.error.code).toBe("CLIENT_WRITE_FAILED");
  });

  it("removes a row (a soft delete) through delete_client_asset", async () => {
    const { factory, rpc } = stubClient({ data: null, error: null }, { data: true, error: null });
    expect(await createSupabaseClientRepository(factory).deleteAsset(ASSET_ID, client().id)).toEqual({ ok: true, value: true });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("delete_client_asset", { p_asset_id: ASSET_ID });
    const none = stubClient({ data: null, error: null }, { data: false, error: null });
    expect(await createSupabaseClientRepository(none.factory).deleteAsset(ASSET_ID, client().id)).toEqual({ ok: true, value: false });
  });

  it("maps CLIENT_NOT_FOUND (a deleted client's file) and keeps the row", async () => {
    const gone = stubClient({ data: null, error: null }, { data: null, error: { code: "P0001", message: "CLIENT_NOT_FOUND" } });
    const result = await createSupabaseClientRepository(gone.factory).deleteAsset(ASSET_ID, client().id);
    expect(result.ok || result.error.code).toBe("CLIENT_NOT_FOUND");
  });

  it("maps a failed delete to CLIENT_WRITE_FAILED and logs the client id", async () => {
    const down = stubClient({ data: null, error: null }, { data: null, error: { code: "PGRST000", message: "down" } });
    const { result, lines } = await quietly(() => createSupabaseClientRepository(down.factory).deleteAsset(ASSET_ID, client().id));
    expect(result.ok || result.error.code).toBe("CLIENT_WRITE_FAILED");
    expect(lines.join("")).toContain(client().id);
  });
});
