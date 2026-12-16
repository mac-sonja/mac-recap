import type { LogoMeasurer, LogoMeasureResult } from "@/modules/case-study";
import { getEnv } from "@/shared/env";
import { log } from "@/shared/log";
import type { Result } from "@/shared/result";

/** What the logo backfill needs, injected so tests touch no database or sharp. */
export interface LogoFitBackfillDeps {
  loadEnv: () => { SUPABASE_URL: string };
  checkDevProject: (supabaseUrl: string) => Result<"dev" | "local">;
  measureClientLogos: (options: {
    measure: LogoMeasurer;
    all: boolean;
    dryRun: boolean;
    onResult?: (result: LogoMeasureResult) => void;
  }) => Promise<Result<LogoMeasureResult[]>>;
  measure: LogoMeasurer;
  print: (line: string) => void;
}

const PROBLEM: Record<NonNullable<LogoMeasureResult["problem"]>, string> = {
  unreadable: "file non leggibile",
  not_measured: "non misurabile (vuoto o senza contrasto): resta come prima",
  write_failed: "misura non salvata",
};

/** One line per logo, in Italian for whoever runs it. */
export function resultLine(result: LogoMeasureResult): string {
  const who = result.clientName || result.clientId;
  if (result.fit === null || result.problem !== undefined) return `✗ ${who}: ${PROBLEM[result.problem ?? "not_measured"]}`;
  const { ratio, optical, crop } = result.fit;
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  return `✓ ${who}: ratio ${ratio.toFixed(2)} · optical ${optical.toFixed(2)} · disegno ${pct(crop.w)} × ${pct(crop.h)} del file`;
}

/**
 * `npm run dev:logo-fit-backfill [-- --dry-run] [-- --force]` (balanced logos, 2026-12-16):
 * measures every current client logo not measured with the current algorithm (`--force`:
 * all of them) and stores each drawing. Files, clients and logo links are never changed.
 * Refuses anything but mac-recap-dev or a local stack. Resolves to the exit code: 0 done,
 * 1 refused, failed, or a logo could not be saved.
 */
export async function runLogoFitBackfill(deps: LogoFitBackfillDeps, argv: readonly string[]): Promise<number> {
  const dryRun = argv.includes("--dry-run");
  const all = argv.includes("--force");
  let url: string;
  try {
    url = deps.loadEnv().SUPABASE_URL;
  } catch (error) {
    console.error("Invalid environment, refusing to start:", error);
    return 1;
  }
  const project = deps.checkDevProject(url);
  if (!project.ok) {
    log.error(`logo backfill refused: ${project.error.code}`);
    return 1;
  }
  const done = await deps.measureClientLogos({ measure: deps.measure, all, dryRun, onResult: (r) => deps.print(resultLine(r)) });
  if (!done.ok) {
    log.error(`logo backfill failed: ${done.error.code}`);
    return 1;
  }
  const measured = done.value.filter((r) => r.problem === undefined).length;
  const failed = done.value.filter((r) => r.problem === "write_failed" || r.problem === "unreadable").length;
  deps.print(
    `${dryRun ? "Prova (niente salvato)" : "Fatto"} su ${project.value}: ${done.value.length} loghi, ${measured} misurati, ${done.value.length - measured} senza misura.`,
  );
  return failed > 0 ? 1 : 0;
}

/** The real dependencies; sharp is loaded only after the environment check, on the first measure. */
export const defaultLogoFitBackfillDeps = async (): Promise<LogoFitBackfillDeps> => {
  const [material, caseStudy, logos] = await Promise.all([
    import("@/modules/material/worker"),
    import("@/modules/case-study"),
    import("@/server/logo-measure"),
  ]);
  return {
    loadEnv: getEnv,
    checkDevProject: material.checkDevProject,
    measureClientLogos: caseStudy.measureClientLogos,
    measure: logos.measureLogo,
    print: (line) => console.log(line),
  };
};
