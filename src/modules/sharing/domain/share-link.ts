import { z } from "zod";

/**
 * The formats a link can show (owner 2026-12-15: presentations only, for now). The
 * `share_link.format` check lists the same values.
 */
export const SHARE_FORMATS = ["presentazione_16_9"] as const;
export type ShareFormat = (typeof SHARE_FORMATS)[number];

export const isShareFormat = (value: unknown): value is ShareFormat => (SHARE_FORMATS as readonly unknown[]).includes(value);

/** A link's token: base64url, no padding, 22–64 characters (≥ 128 bits). The table checks the same. */
export const shareTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22,64}$/);

/** What **Copia link** and **Disattiva** name: one case and one format. */
export const shareLinkInputSchema = z.object({
  caseId: z.uuid(),
  format: z.enum(SHARE_FORMATS),
});
export type ShareLinkInput = z.infer<typeof shareLinkInputSchema>;

/** What a raccolta's **Copia link** and **Disattiva** name (owner 2026-12-16): one collection and one format. */
export const collectionShareLinkInputSchema = z.object({
  collectionId: z.uuid(),
  format: z.enum(SHARE_FORMATS),
});
export type CollectionShareLinkInput = z.infer<typeof collectionShareLinkInputSchema>;

/** A case's live link to one format. */
export interface ShareLink {
  token: string;
  createdAt: string;
}

/** What a token opens, when the link is live: one format of one case, or of one collection (owner 2026-12-16). */
export type OpenedShareLink = { kind: "case"; caseId: string; format: ShareFormat } | { kind: "collection"; collectionId: string; format: ShareFormat };

/** What a link was made for, live or not: what its "no longer available" page names. */
export type ShareLinkKind = OpenedShareLink["kind"];

/** Link events in the case's log (`case_event.type`). `data` is `{ format }`. */
export const LINK_CREATED = "link_created";
export const LINK_TURNED_OFF = "link_turned_off";
