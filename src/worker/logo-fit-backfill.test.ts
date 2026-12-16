import { describe, expect, it, vi } from "vitest";
import { err, ok } from "@/shared/result";
import { resultLine, runLogoFitBackfill, type LogoFitBackfillDeps } from "./logo-fit-backfill";

const FIT = { ratio: 2.07, optical: 0.99, crop: { x: 0.1, y: 0.3, w: 0.8, h: 0.4 } };

function deps(over: Partial<LogoFitBackfillDeps> = {}) {
  const lines: string[] = [];
  const all: LogoFitBackfillDeps = {
    loadEnv: () => ({ SUPABASE_URL: "https://dev.supabase.co" }),
    checkDevProject: () => ok("dev"),
    measureClientLogos: vi.fn<LogoFitBackfillDeps["measureClientLogos"]>(async (o) => {
      const result = { logoId: "l1", clientId: "c1", clientName: "Helios", fit: FIT };
      o.onResult?.(result);
      return ok([result]);
    }),
    measure: async () => FIT,
    print: (line) => lines.push(line),
    ...over,
  };
  return { all, lines };
}

describe("runLogoFitBackfill", () => {
  it("measures and prints one line per logo, then a summary; --dry-run and --force reach the use case", async () => {
    const { all, lines } = deps();
    expect(await runLogoFitBackfill(all, ["--dry-run", "--force"])).toBe(0);
    expect(all.measureClientLogos).toHaveBeenCalledWith(expect.objectContaining({ dryRun: true, all: true }));
    expect(lines[0]).toBe("✓ Helios: ratio 2.07 · optical 0.99 · disegno 80% × 40% del file");
    expect(lines[1]).toContain("Prova (niente salvato) su dev: 1 loghi, 1 misurati");
  });

  it("refuses a project that is not mac-recap-dev or local, and fails when the list can't be read", async () => {
    expect(await runLogoFitBackfill(deps({ checkDevProject: () => err({ code: "PRODUCTION_REFUSED", message: "no" }) }).all, [])).toBe(1);
    expect(await runLogoFitBackfill(deps({ measureClientLogos: async () => err({ code: "CLIENT_LOOKUP_FAILED", message: "down" }) }).all, [])).toBe(1);
  });

  it("exits 1 when a logo could not be saved", async () => {
    const failing = deps({ measureClientLogos: async () => ok([{ logoId: "l", clientId: "c", clientName: "X", fit: FIT, problem: "write_failed" as const }]) });
    expect(await runLogoFitBackfill(failing.all, [])).toBe(1);
    expect(resultLine({ logoId: "l", clientId: "c", clientName: "", fit: null, problem: "not_measured" })).toBe("✗ c: non misurabile (vuoto o senza contrasto): resta come prima");
  });
});
