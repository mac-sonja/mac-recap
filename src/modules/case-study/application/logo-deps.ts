import type { LogoContentType } from "@/modules/case-study/domain/case-study";
import type { ClientRepository } from "@/modules/case-study/ports/client-repository";
import type { LogoStorage } from "@/modules/case-study/ports/logo-storage";
import type { LogoFit } from "@/shared/logo-fit";
import { err } from "@/shared/result";

/**
 * Measures a logo's drawing (balanced logos, 2026-12-16): sharp, so it is passed in by
 * the web app's logo entry (src/server/logo-measure.ts) or the backfill, never imported
 * here. `null` when it can't be measured; never throws.
 */
export type LogoMeasurer = (bytes: Uint8Array, contentType: LogoContentType) => Promise<LogoFit | null>;

/** What the logo use cases need. */
export interface LogoDeps {
  clients: ClientRepository;
  storage: LogoStorage;
  /** Generates logo ids at presign. */
  newId: () => string;
}

/** What confirming a logo needs: the logo deps, and the measurer when the caller has one. */
export interface ConfirmLogoDeps extends LogoDeps {
  measure?: LogoMeasurer;
}

/** The one refusal for a logo that is not acceptable (type, size, pixels, owner, or a missing object). */
export const logoInvalid = (reason: string, details?: Record<string, unknown>) =>
  err({ code: "CLIENT_LOGO_INVALID", message: `The logo was refused: ${reason}.`, details });
