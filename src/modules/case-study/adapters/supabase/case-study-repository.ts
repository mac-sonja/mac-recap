import type { CaseStudyRepository } from "@/modules/case-study/ports/case-study-repository";
import { caseEventSchema, TRANSITION, type CaseEvent } from "@/modules/case-study/domain/case-event";
import { caseStudySchema, type CaseStudy } from "@/modules/case-study/domain/case-study";
import { READY_DRAFTS_GENERATE_LOOKBACK_MS, READY_DRAFTS_LIMIT, selectReadyDrafts } from "@/modules/case-study/domain/ready-draft";
import type { Json, Tables } from "@/shared/db.types";
import { log } from "@/shared/log";
import { err, type Result } from "@/shared/result";
import { createSupabaseAdminClient } from "./admin";
import { refusalOf, type Refusals } from "./refusal";

type CaseEventRow = Tables<"case_event">;

/** A `case_study` row with its client embedded, as every read selects it. */
export type CaseStudyRow = Omit<Tables<"case_study">, "client_id"> & {
  client: Pick<Tables<"client">, "id" | "name" | "code"> | null;
};

// Reads embed the client; the case's own `client_id` is `client.id`.
const CASE_STUDY_COLUMNS =
  "id, code, number, name, year, locale, business_lines, status, project_order_ref, head_revision_id, approved_revision_id, head_version, created_by, created_at, updated_at, deleted_at, client(id, name, code)";
const CASE_EVENT_COLUMNS = "id, case_id, revision_id, actor_id, type, at, data";

/** Case ids per `case_event` lookup when listing: keeps each `.in()` filter (a URL query) short. */
export const EVENT_ID_CHUNK = 100;

/** Postgres foreign_key_violation, and the constraint naming an unknown case. */
const FOREIGN_KEY_VIOLATION = "23503";
const CASE_FK = "case_event_case_id_fkey";
/** The constraint naming an unknown revision (Story 3.3). */
const REVISION_FK = "case_event_revision_id_fkey";

/** `transition_case_study` raises these as P0001; nothing is written then. */
const TRANSITION_REFUSALS: Refusals = {
  NOT_FOUND: { code: "NOT_FOUND", message: "No case study with this id." },
  STALE_STATUS: { code: "STALE_STATUS", message: "The case study status changed since it was read." },
  INVALID_TRANSITION: { code: "INVALID_TRANSITION", message: "This status change is not allowed." },
};
/** `create_case_study` raises these (AD-21); nothing is written then. */
const CREATE_REFUSALS: Refusals = {
  CLIENT_NOT_FOUND: { code: "CLIENT_NOT_FOUND", message: "No client with this id." },
};
/** `update_case_study_details` raises these (Story 2.17); nothing is written then. */
const UPDATE_DETAILS_REFUSALS: Refusals = {
  NOT_FOUND: { code: "NOT_FOUND", message: "No case study with this id." },
  STALE_STATUS: { code: "STALE_STATUS", message: "The case study is no longer a draft." },
  INVALID_INPUT: { code: "INVALID_INPUT", message: "businessLines: Required." },
  CLIENT_NOT_FOUND: { code: "CLIENT_NOT_FOUND", message: "No client with this id." },
};
/** `update_case_fields` raises these (Story 4.3d); nothing is written then. */
const UPDATE_FIELDS_REFUSALS: Refusals = {
  NOT_FOUND: { code: "NOT_FOUND", message: "No case study with this id." },
  STALE_STATUS: { code: "STALE_STATUS", message: "The case study is no longer Da approvare." },
  INVALID_INPUT: { code: "INVALID_INPUT", message: "businessLines: Required." },
};
/** `rename_case_study` raises these (owner 2026-12-04); nothing is written then. */
const RENAME_REFUSALS: Refusals = {
  NOT_FOUND: { code: "NOT_FOUND", message: "No case study with this id." },
  STALE_STATUS: { code: "STALE_STATUS", message: "The case study is no longer Da approvare or Approvato." },
  INVALID_INPUT: { code: "INVALID_INPUT", message: "name: Must be 1–120 characters." },
};
/** `delete_case_study` raises these (Stories 4.1, 5.2); nothing is written then. */
const DELETE_REFUSALS: Refusals = {
  NOT_FOUND: { code: "NOT_FOUND", message: "No case study with this id." },
  CASE_NOT_DELETABLE: { code: "CASE_NOT_DELETABLE", message: "The case study is no longer in the status being deleted." },
};
/** `duplicate_case_study` raises these (Duplica, owner 2026-11-30); nothing is written then. */
const DUPLICATE_REFUSALS: Refusals = {
  NOT_FOUND: { code: "NOT_FOUND", message: "No case study with this id." },
  CASE_NOT_DUPLICABLE: { code: "CASE_NOT_DUPLICABLE", message: "Only an approved, in-review or draft case study can be duplicated." },
  CLIENT_NOT_FOUND: { code: "CLIENT_NOT_FOUND", message: "No client with this id." },
  ASSET_NOT_FOUND: { code: "ASSET_NOT_FOUND", message: "A file of the case study changed meanwhile." },
};
/** Postgres check_violation, and the constraint naming a business line outside the list. */
const CHECK_VIOLATION = "23514";
const BUSINESS_LINE_CHECK = "case_study_business_lines_check";

/** Whether `error` is the business line check refusing the value (any other check is a write failure). */
const isBusinessLineCheck = (error: { code: string; message: string; details?: string | null }) =>
  error.code === CHECK_VIOLATION && `${error.message} ${error.details ?? ""}`.includes(BUSINESS_LINE_CHECK);

/** Maps a `case_study` row to the domain shape, rejecting values outside the domain. */
export function toCaseStudy(row: CaseStudyRow): Result<CaseStudy> {
  const parsed = caseStudySchema.safeParse({
    id: row.id,
    code: row.code,
    number: row.number,
    name: row.name,
    client: row.client,
    year: row.year,
    locale: row.locale,
    businessLines: row.business_lines,
    status: row.status,
    projectOrderRef: row.project_order_ref,
    headRevisionId: row.head_revision_id,
    approvedRevisionId: row.approved_revision_id,
    headVersion: row.head_version,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  });
  if (!parsed.success) {
    return err({ code: "CASE_STUDY_INVALID", message: "A case_study row failed validation.", details: { id: row.id } });
  }
  return { ok: true, value: parsed.data };
}

/** Maps a `case_event` row to the domain shape. */
export function toCaseEvent(row: CaseEventRow): Result<CaseEvent> {
  const parsed = caseEventSchema.safeParse({
    id: row.id,
    caseId: row.case_id,
    revisionId: row.revision_id,
    actorId: row.actor_id,
    type: row.type,
    at: row.at,
    data: row.data,
  });
  if (!parsed.success) {
    return err({ code: "CASE_EVENT_INVALID", message: "A case_event row failed validation.", details: { id: row.id } });
  }
  return { ok: true, value: parsed.data };
}

/** `data.event` of a `transition` case event, or `""` when it has none. */
function transitionEventOf(data: Json): string {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return "";
  const event = data.event;
  return typeof event === "string" ? event : "";
}

/** The business line check refused the value: the domain schema should have caught it first. */
function businessLineRefused(): Result<never> {
  return err({ code: "INVALID_INPUT", message: "businessLines: Invalid option.", details: { fields: ["businessLines"] } });
}

export function createSupabaseCaseStudyRepository(
  client: () => ReturnType<typeof createSupabaseAdminClient> = createSupabaseAdminClient,
): CaseStudyRepository {
  /**
   * Re-reads a case just written by a Postgres function, whose returned row has
   * no client join. Soft-deleted rows included: the write already succeeded.
   */
  async function reread(id: string, context: { actorId: string; what: string }): Promise<Result<CaseStudy>> {
    const { data, error } = await client().from("case_study").select(CASE_STUDY_COLUMNS).eq("id", id).maybeSingle();
    if (error || data === null) {
      log.error(`case_study ${context.what} re-read failed: ${error?.code ?? "no row"}`, { caseId: id, actorId: context.actorId });
      return err({ code: "CASE_STUDY_LOOKUP_FAILED", message: "Could not read the case study.", details: { id } });
    }
    return toCaseStudy(data);
  }

  /**
   * When each of `caseIds` last took the transition `event`: the newest such transition
   * event per case. Reads the ids in chunks of `EVENT_ID_CHUNK`, merged into one map;
   * no query when there are none.
   */
  async function enteredAt(caseIds: string[], event: "generation_succeeded" | "approve"): Promise<Result<Map<string, string>>> {
    const since = new Map<string, string>();
    for (let start = 0; start < caseIds.length; start += EVENT_ID_CHUNK) {
      const { data, error } = await client()
        .from("case_event")
        .select("case_id, at")
        .eq("type", TRANSITION)
        .eq("data->>event", event)
        .in("case_id", caseIds.slice(start, start + EVENT_ID_CHUNK))
        .order("at", { ascending: false });
      if (error) {
        log.error(`case_event ${event} time lookup failed: ${error.code}`);
        return err({ code: "CASE_STUDY_LOOKUP_FAILED", message: "Could not list the case studies." });
      }
      // Newest first, so the first event seen per case is its latest (a case is in one chunk only).
      for (const row of data) if (!since.has(row.case_id)) since.set(row.case_id, row.at);
    }
    return { ok: true, value: since };
  }

  return {
    async create(input, actorId) {
      // One Postgres function assigns the number and code and writes the case and
      // its `case_created` event atomically (AD-21).
      const { data, error } = await client().rpc("create_case_study", {
        p_name: input.name,
        p_client_id: input.clientId,
        p_year: input.year,
        p_locale: input.locale,
        p_business_lines: input.businessLines,
        p_actor_id: actorId,
      });
      if (error) {
        const refused = refusalOf(error, CREATE_REFUSALS);
        if (refused) return err({ ...refused, details: { clientId: input.clientId } });
        if (isBusinessLineCheck(error)) return businessLineRefused();
        log.error(`case_study create failed: ${error.code}`, { actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not create the case study." });
      }
      if (data === null) {
        log.error("case_study create failed: no row returned", { actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not create the case study." });
      }
      return reread(data.id, { actorId, what: "create" });
    },

    async updateDetails(input, actorId) {
      // One Postgres function saves the fields and appends `case_details_updated` atomically (Story 2.17).
      const { data, error } = await client().rpc("update_case_study_details", {
        p_case_id: input.caseId,
        p_name: input.name,
        p_client_id: input.clientId,
        p_year: input.year,
        p_locale: input.locale,
        p_business_lines: input.businessLines,
        p_actor_id: actorId,
      });
      if (error) {
        const refused = refusalOf(error, UPDATE_DETAILS_REFUSALS);
        if (refused?.code === "INVALID_INPUT") return err({ ...refused, details: { fields: ["businessLines"] } });
        if (refused?.code === "CLIENT_NOT_FOUND") return err({ ...refused, details: { clientId: input.clientId } });
        if (refused) return err({ ...refused, details: { id: input.caseId } });
        if (isBusinessLineCheck(error)) return businessLineRefused();
        log.error(`case_study details update failed: ${error.code}`, { caseId: input.caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not save the case study details.", details: { caseId: input.caseId } });
      }
      if (data === null) {
        log.error("case_study details update failed: no row returned", { caseId: input.caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not save the case study details." });
      }
      return reread(data.id, { actorId, what: "details update" });
    },

    async updateFields(input, actorId) {
      // One Postgres function saves the year and business lines and appends `case_details_updated` atomically (Story 4.3d).
      const { data, error } = await client().rpc("update_case_fields", {
        p_case_id: input.caseId,
        p_year: input.year,
        p_business_lines: input.businessLines,
        p_actor_id: actorId,
      });
      if (error) {
        const refused = refusalOf(error, UPDATE_FIELDS_REFUSALS);
        if (refused?.code === "INVALID_INPUT") return err({ ...refused, details: { fields: ["businessLines"] } });
        if (refused) return err({ ...refused, details: { id: input.caseId } });
        if (isBusinessLineCheck(error)) return businessLineRefused();
        log.error(`case_study fields update failed: ${error.code}`, { caseId: input.caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not save the case study fields.", details: { caseId: input.caseId } });
      }
      if (data === null) {
        log.error("case_study fields update failed: no row returned", { caseId: input.caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not save the case study fields." });
      }
      return reread(data.id, { actorId, what: "fields update" });
    },

    async rename(input, actorId) {
      // One Postgres function saves the name and appends `case_renamed` atomically (owner 2026-12-04).
      const { data, error } = await client().rpc("rename_case_study", {
        p_case_id: input.caseId,
        p_name: input.name,
        p_actor_id: actorId,
      });
      if (error) {
        const refused = refusalOf(error, RENAME_REFUSALS);
        if (refused?.code === "INVALID_INPUT") return err({ ...refused, details: { fields: ["name"] } });
        if (refused) return err({ ...refused, details: { id: input.caseId } });
        log.error(`case_study rename failed: ${error.code}`, { caseId: input.caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not rename the case study.", details: { caseId: input.caseId } });
      }
      if (data === null) {
        log.error("case_study rename failed: no row returned", { caseId: input.caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not rename the case study." });
      }
      return reread(data.id, { actorId, what: "rename" });
    },

    async findById(id) {
      const { data, error } = await client()
        .from("case_study")
        .select(CASE_STUDY_COLUMNS)
        .eq("id", id)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) {
        log.error(`case_study lookup failed: ${error.code}`, { caseId: id });
        return err({ code: "CASE_STUDY_LOOKUP_FAILED", message: "Could not read the case study.", details: { id } });
      }
      return data === null ? { ok: true, value: null } : toCaseStudy(data);
    },

    async list(scope) {
      let query = client().from("case_study").select(CASE_STUDY_COLUMNS).is("deleted_at", null);
      if (scope.status !== undefined) query = query.eq("status", scope.status);
      if (scope.clientId !== undefined) query = query.eq("client_id", scope.clientId);
      // `id` breaks ties so equal timestamps keep a stable order between loads.
      const { data, error } = await query.order("updated_at", { ascending: false }).order("id", { ascending: true });
      if (error) {
        log.error(`case_study list failed: ${error.code}`);
        return err({ code: "CASE_STUDY_LOOKUP_FAILED", message: "Could not list the case studies." });
      }
      const cases: CaseStudy[] = [];
      for (const row of data) {
        const mapped = toCaseStudy(row);
        if (!mapped.ok) return mapped;
        cases.push(mapped.value);
      }
      const idsIn = (status: CaseStudy["status"]) => cases.filter((c) => c.status === status).map((c) => c.id);
      // When each Da approvare case entered it (Story 4.1), and each Approvato case (Story 5.1).
      const since = await enteredAt(idsIn("in_review"), "generation_succeeded");
      if (!since.ok) return since;
      // Only a scope that can hold approved cases reads approve events.
      const approvedScope = scope.status === undefined || scope.status === "approved";
      const approved = await enteredAt(approvedScope ? idsIn("approved") : [], "approve");
      if (!approved.ok) return approved;
      return {
        ok: true,
        value: cases.map((c) => ({
          ...c,
          inReviewSince: c.status === "in_review" ? (since.value.get(c.id) ?? null) : null,
          approvedAt: c.status === "approved" ? (approved.value.get(c.id) ?? null) : null,
        })),
      };
    },

    async appendEvent(event) {
      const { data, error } = await client()
        .from("case_event")
        .insert({
          case_id: event.caseId,
          actor_id: event.actorId,
          type: event.type,
          revision_id: event.revisionId,
          data: event.data as NonNullable<Json>,
        })
        .select(CASE_EVENT_COLUMNS)
        .single();
      if (error) {
        if (error.code === FOREIGN_KEY_VIOLATION && `${error.message} ${error.details}`.includes(CASE_FK)) {
          return { ok: true, value: null };
        }
        if (error.code === FOREIGN_KEY_VIOLATION && `${error.message} ${error.details}`.includes(REVISION_FK)) {
          return err({ code: "REVISION_NOT_FOUND", message: "No revision with this id.", details: { revisionId: event.revisionId } });
        }
        log.error(`case_event insert failed: ${error.code}`, { caseId: event.caseId, actorId: event.actorId });
        return err({
          code: "CASE_EVENT_WRITE_FAILED",
          message: "Could not record the case event.",
          details: { caseId: event.caseId },
        });
      }
      return toCaseEvent(data);
    },

    async transition(change) {
      // One Postgres function compare-and-sets status and appends the `transition` event atomically.
      const { data, error } = await client().rpc("transition_case_study", {
        p_case_id: change.caseId,
        p_event: change.event,
        p_from: change.from,
        p_to: change.to,
        p_actor_id: change.actorId,
      });
      if (error) {
        const refused = refusalOf(error, TRANSITION_REFUSALS);
        if (refused) return err({ ...refused, details: { id: change.caseId, from: change.from, to: change.to } });
        log.error(`case_study transition failed: ${error.code}`, { caseId: change.caseId, actorId: change.actorId });
        return err({
          code: "CASE_STUDY_WRITE_FAILED",
          message: "Could not change the case study status.",
          details: { caseId: change.caseId },
        });
      }
      if (data === null) {
        log.error("case_study transition failed: no row returned", { caseId: change.caseId, actorId: change.actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not change the case study status." });
      }
      return reread(data.id, { actorId: change.actorId, what: "transition" });
    },

    async listReadyDrafts(actorId, since) {
      const lookupFailed = (what: string, code: string): Result<never> => {
        log.error(`ready drafts ${what} failed: ${code}`, { actorId });
        return err({ code: "CASE_STUDY_LOOKUP_FAILED", message: "Could not list the ready drafts." });
      };
      // 1. The cases this actor pressed Generate on lately: the only ones that can be theirs.
      // Bounded by time and count, and per actor, so other people's work never crowds them out.
      const pressedAfter = new Date(Date.parse(since) - READY_DRAFTS_GENERATE_LOOKBACK_MS).toISOString();
      const pressed = await client()
        .from("case_event")
        .select("case_id")
        .eq("type", TRANSITION)
        .eq("data->>event", "generate")
        .eq("actor_id", actorId)
        .gt("at", pressedAfter)
        .order("at", { ascending: false })
        .limit(READY_DRAFTS_LIMIT);
      if (pressed.error) return lookupFailed("case_event generate lookup", pressed.error.code);
      const caseIds = [...new Set(pressed.data.map((e) => e.case_id))];
      if (caseIds.length === 0) return { ok: true, value: [] };

      // 2. Their successes after `since`, 3. every press on them (someone may have pressed
      // after this actor) and 4. their names, statuses and whether they are deleted.
      const [succeeded, generated, named] = await Promise.all([
        client()
          .from("case_event")
          .select("case_id, actor_id, at, data")
          .eq("type", TRANSITION)
          .eq("data->>event", "generation_succeeded")
          .in("case_id", caseIds)
          .gt("at", since)
          .order("at", { ascending: false })
          .limit(READY_DRAFTS_LIMIT),
        client()
          .from("case_event")
          .select("case_id, actor_id, at, data")
          .eq("type", TRANSITION)
          .eq("data->>event", "generate")
          .in("case_id", caseIds),
        client().from("case_study").select("id, name, status, deleted_at").in("id", caseIds),
      ]);
      if (succeeded.error) return lookupFailed("case_event lookup", succeeded.error.code);
      if (generated.error) return lookupFailed("case_event generate lookup", generated.error.code);
      if (named.error) return lookupFailed("case_study lookup", named.error.code);

      const transitions = [...succeeded.data, ...generated.data].map((e) => ({
        caseId: e.case_id,
        actorId: e.actor_id,
        event: transitionEventOf(e.data),
        at: e.at,
      }));
      const cases = named.data.map((row) => ({ id: row.id, name: row.name, status: row.status, deletedAt: row.deleted_at }));
      return { ok: true, value: selectReadyDrafts(transitions, cases, actorId) };
    },

    async softDelete(caseId, status, actorId) {
      // One Postgres function checks the status, sets `deleted_at` and appends `case_deleted` atomically.
      const { error } = await client().rpc("delete_case_study", { p_case_id: caseId, p_actor_id: actorId, p_status: status });
      if (error) {
        const refused = refusalOf(error, DELETE_REFUSALS);
        if (refused) return err({ ...refused, details: { id: caseId, status } });
        log.error(`case_study delete failed: ${error.code}`, { caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not delete the case study.", details: { caseId } });
      }
      return { ok: true, value: undefined };
    },

    async duplicate(caseId, newCaseId, files, actorId) {
      // One Postgres function writes the copy, its material rows, its revision and its event atomically.
      const { error } = await client().rpc("duplicate_case_study", {
        p_case_id: caseId,
        p_new_case_id: newCaseId,
        p_assets: files.map((f) => ({ from: f.from, to: f.to, s3Key: f.s3Key, renditions: f.renditions })),
        p_actor_id: actorId,
      });
      if (error) {
        const refused = refusalOf(error, DUPLICATE_REFUSALS);
        if (refused) return err({ ...refused, details: { id: caseId } });
        log.error(`case_study duplicate failed: ${error.code}`, { caseId, actorId });
        return err({ code: "CASE_STUDY_WRITE_FAILED", message: "Could not duplicate the case study.", details: { caseId } });
      }
      return reread(newCaseId, { actorId, what: "duplicate" });
    },
  };
}
