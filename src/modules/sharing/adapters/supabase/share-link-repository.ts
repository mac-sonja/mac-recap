import { isShareFormat } from "@/modules/sharing/domain/share-link";
import type { ShareLinkRepository } from "@/modules/sharing/ports/share-link-repository";
import { log } from "@/shared/log";
import { err, ok, type AppError } from "@/shared/result";
import { createSupabaseAdminClient } from "./admin";

/** Postgres raise_exception: the share-link SQL functions raise it with a refusal code as the message. */
const RAISE_EXCEPTION = "P0001";

const REFUSALS: Readonly<Record<string, AppError>> = {
  NOT_FOUND: { code: "NOT_FOUND", message: "No case study with this id." },
  NOT_APPROVED: {
    code: "NOT_APPROVED",
    message: "Only an approved case study can be shared.",
  },
};

const failed = (what: string, details: Record<string, string>): AppError => ({
  code: "SHARE_LINK_FAILED",
  message: `Could not ${what}.`,
  details,
});

export function createSupabaseShareLinkRepository(client: () => ReturnType<typeof createSupabaseAdminClient> = createSupabaseAdminClient): ShareLinkRepository {
  return {
    async getOrCreate(caseId, format, token, actorId) {
      const { data, error } = await client().rpc("get_or_create_share_link", {
        p_case_id: caseId,
        p_format: format,
        p_token: token,
        p_actor_id: actorId,
      });
      if (error) {
        if (error.code === RAISE_EXCEPTION && Object.hasOwn(REFUSALS, error.message)) return err({ ...REFUSALS[error.message]!, details: { caseId } });
        log.error(`share link create failed: ${error.code}`, { caseId });
        return err(failed("create the link", { caseId }));
      }
      const value = data as {
        token?: unknown;
        createdAt?: unknown;
        created?: unknown;
      } | null;
      if (value === null || typeof value.token !== "string" || typeof value.createdAt !== "string" || typeof value.created !== "boolean") {
        log.error("share link create failed: unexpected result", { caseId });
        return err(failed("create the link", { caseId }));
      }
      return ok({
        token: value.token,
        createdAt: value.createdAt,
        created: value.created,
      });
    },

    async turnOff(caseId, format, actorId) {
      const { data, error } = await client().rpc("turn_off_share_link", {
        p_case_id: caseId,
        p_format: format,
        p_actor_id: actorId,
      });
      if (error) {
        log.error(`share link turn off failed: ${error.code}`, { caseId });
        return err(failed("turn off the link", { caseId }));
      }
      return ok(typeof data === "string");
    },

    async findLive(caseId, format) {
      const { data, error } = await client().from("share_link").select("token, created_at").eq("case_id", caseId).eq("format", format).is("revoked_at", null).maybeSingle();
      if (error) {
        log.error(`share link lookup failed: ${error.code}`, { caseId });
        return err(failed("read the link", { caseId }));
      }
      return ok(data === null ? null : { token: data.token, createdAt: data.created_at });
    },

    async open(token, now) {
      const { data, error } = await client().from("share_link").select("case_id, format, revoked_at, expires_at").eq("token", token).maybeSingle();
      if (error) {
        log.error(`share link open failed: ${error.code}`);
        return err(failed("open the link", {}));
      }
      if (data === null || data.revoked_at !== null || !isShareFormat(data.format)) return ok(null);
      if (data.expires_at !== null && new Date(data.expires_at).getTime() <= now.getTime()) return ok(null);
      return ok({ caseId: data.case_id, format: data.format });
    },
  };
}
