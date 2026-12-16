import type { ClientRepository } from "@/modules/case-study/ports/client-repository";
import type { LogoStorage } from "@/modules/case-study/ports/logo-storage";
import type { LogoFit } from "@/shared/logo-fit";
import { ok, type Result } from "@/shared/result";
import type { LogoMeasurer } from "./logo-deps";

/** One logo's outcome in a measuring run. */
export interface LogoMeasureResult {
  logoId: string;
  clientId: string;
  clientName: string;
  /** The measured drawing; null when it could not be measured (or read). */
  fit: LogoFit | null;
  /** Why it was not measured or saved, when it wasn't. */
  problem?: "unreadable" | "not_measured" | "write_failed";
}

/**
 * The backfill's use case (balanced logos, 2026-12-16): reads each current logo still to
 * measure, measures it and stores its drawing (not with `dryRun`). One logo's failure never
 * stops the run; each outcome goes to `onResult`. `err` only when the list can't be read.
 */
export function makeMeasureClientLogos(clients: Pick<ClientRepository, "listLogosToMeasure" | "saveLogoFit">, storage: Pick<LogoStorage, "read">) {
  return async function measureClientLogos(options: {
    measure: LogoMeasurer;
    all: boolean;
    dryRun: boolean;
    onResult?: (result: LogoMeasureResult) => void;
  }): Promise<Result<LogoMeasureResult[]>> {
    const listed = await clients.listLogosToMeasure({ all: options.all });
    if (!listed.ok) return listed;
    const results: LogoMeasureResult[] = [];
    for (const logo of listed.value) {
      const base = { logoId: logo.id, clientId: logo.clientId, clientName: logo.clientName };
      let result: LogoMeasureResult;
      const bytes = await storage.read({ clientId: logo.clientId, logoId: logo.id, contentType: logo.contentType });
      if (!bytes.ok || bytes.value === null || bytes.value.byteLength === 0) {
        result = { ...base, fit: null, problem: "unreadable" };
      } else {
        const fit = await options.measure(bytes.value, logo.contentType);
        if (fit === null) result = { ...base, fit, problem: "not_measured" };
        else if (options.dryRun) result = { ...base, fit };
        else {
          const saved = await clients.saveLogoFit(logo.id, fit);
          result = saved.ok && saved.value ? { ...base, fit } : { ...base, fit, problem: "write_failed" };
        }
      }
      results.push(result);
      options.onResult?.(result);
    }
    return ok(results);
  };
}
