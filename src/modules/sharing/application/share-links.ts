import type { Actor } from "@/modules/access";
import type { ShareLinkRepository } from "@/modules/sharing/ports/share-link-repository";
import {
  LINK_CREATED,
  LINK_TURNED_OFF,
  collectionShareLinkInputSchema,
  shareLinkInputSchema,
  shareTokenSchema,
  type OpenedShareLink,
  type ShareLink,
  type CollectionShareLinkInput,
  type ShareLinkInput,
  type ShareLinkKind,
} from "@/modules/sharing/domain/share-link";
import { log } from "@/shared/log";
import { err, ok, type Result } from "@/shared/result";

export interface ShareLinkDeps {
  links: ShareLinkRepository;
  newToken: () => string;
  /** The case's log (case-study module): a failed write is logged, never fails the link. */
  recordEvent: (actor: Actor, input: { caseId: string; type: string; data: Record<string, string> }) => Promise<Result<unknown>>;
  now: () => Date;
}

function parse(input: unknown): Result<ShareLinkInput> {
  const parsed = shareLinkInputSchema.safeParse(input);
  if (parsed.success)
    return ok({
      caseId: parsed.data.caseId.toLowerCase(),
      format: parsed.data.format,
    });
  const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "input")))];
  return err({
    code: "INVALID_INPUT",
    message: "Invalid share link input.",
    details: { fields },
  });
}

function parseCollection(input: unknown): Result<CollectionShareLinkInput> {
  const parsed = collectionShareLinkInputSchema.safeParse(input);
  if (parsed.success) return ok({ collectionId: parsed.data.collectionId.toLowerCase(), format: parsed.data.format });
  const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "input")))];
  return err({ code: "INVALID_INPUT", message: "Invalid share link input.", details: { fields } });
}

async function record(deps: ShareLinkDeps, actor: Actor, caseId: string, type: string, format: string) {
  const recorded = await deps.recordEvent(actor, {
    caseId,
    type,
    data: { format },
  });
  if (!recorded.ok)
    log.error(`share link ${type} event failed: ${recorded.error.code}`, {
      caseId,
    });
}

export function makeShareLinkUseCases(deps: ShareLinkDeps) {
  return {
    /**
     * **Copia link** (Story 5.5): the case's live link to the format, or a new one (with a
     * `link_created` case event). Authorize `create link` on an approved case first. Errors:
     * `INVALID_INPUT`, `NOT_FOUND`, `NOT_APPROVED` (the database checks the case is approved,
     * not deleted, and has an approved revision), `SHARE_LINK_FAILED`.
     */
    async getOrCreate(actor: Actor, input: unknown): Promise<Result<ShareLink>> {
      const parsed = parse(input);
      if (!parsed.ok) return parsed;
      const { caseId, format } = parsed.value;
      const link = await deps.links.getOrCreate(caseId, format, deps.newToken(), actor.id);
      if (!link.ok) return link;
      if (link.value.created) await record(deps, actor, caseId, LINK_CREATED, format);
      return ok({ token: link.value.token, createdAt: link.value.createdAt });
    },

    /** The case's live link to the format, or null. Authorize `create link` first. */
    async findLive(input: unknown): Promise<Result<ShareLink | null>> {
      const parsed = parse(input);
      if (!parsed.ok) return parsed;
      return deps.links.findLive(parsed.value.caseId, parsed.value.format);
    },

    /**
     * **Disattiva** (Story 5.7): turns off the live link (a `link_turned_off` case event); with
     * none live, nothing happens. Authorize `turn off link` first.
     */
    async turnOff(actor: Actor, input: unknown): Promise<Result<void>> {
      const parsed = parse(input);
      if (!parsed.ok) return parsed;
      const { caseId, format } = parsed.value;
      const turned = await deps.links.turnOff(caseId, format, actor.id);
      if (!turned.ok) return turned;
      if (turned.value) await record(deps, actor, caseId, LINK_TURNED_OFF, format);
      return ok(undefined);
    },

    /**
     * A raccolta's **Copia link** (owner 2026-12-16): its live link to the format, or a new one.
     * Authorize `create link` and check the actor may see the collection first. Errors:
     * `INVALID_INPUT`, `NOT_FOUND`, `NOT_APPROVED` (a draft: the database checks), `SHARE_LINK_FAILED`.
     */
    async getOrCreateForCollection(actor: Actor, input: unknown): Promise<Result<ShareLink>> {
      const parsed = parseCollection(input);
      if (!parsed.ok) return parsed;
      const link = await deps.links.getOrCreateForCollection(parsed.value.collectionId, parsed.value.format, deps.newToken(), actor.id);
      return link.ok ? ok({ token: link.value.token, createdAt: link.value.createdAt }) : link;
    },

    /** A raccolta's live link to the format, or null. */
    async findLiveForCollection(input: unknown): Promise<Result<ShareLink | null>> {
      const parsed = parseCollection(input);
      if (!parsed.ok) return parsed;
      return deps.links.findLiveForCollection(parsed.value.collectionId, parsed.value.format);
    },

    /** A raccolta's **Disattiva**: turns off its live link; with none live, nothing happens. */
    async turnOffForCollection(actor: Actor, input: unknown): Promise<Result<void>> {
      const parsed = parseCollection(input);
      if (!parsed.ok) return parsed;
      const turned = await deps.links.turnOffForCollection(parsed.value.collectionId, parsed.value.format, actor.id);
      return turned.ok ? ok(undefined) : turned;
    },

    /**
     * What `/s/{token}` shows (Story 5.6): the case and format of a live, unexpired link, or null
     * (unknown, malformed, turned off, expired). No actor: anyone with the link may open it. The
     * caller still checks the case (or collection) is approved and not deleted.
     */
    async open(token: unknown): Promise<Result<OpenedShareLink | null>> {
      const parsed = shareTokenSchema.safeParse(token);
      if (!parsed.success) return ok(null);
      return deps.links.open(parsed.data, deps.now());
    },

    /**
     * Whether a token was made for a case or a raccolta, even once turned off or expired (owner
     * 2026-12-16: the "no longer available" page names which), or null. No actor, as `open`.
     */
    async kindOf(token: unknown): Promise<Result<ShareLinkKind | null>> {
      const parsed = shareTokenSchema.safeParse(token);
      if (!parsed.success) return ok(null);
      return deps.links.kindOf(parsed.data);
    },
  };
}
