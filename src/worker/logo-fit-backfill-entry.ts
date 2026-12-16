import { defaultLogoFitBackfillDeps, runLogoFitBackfill } from "./logo-fit-backfill";

// Dev-only command, bundled to dist/logo-fit-backfill.js by `npm run dev:logo-fit-backfill`.
void defaultLogoFitBackfillDeps()
  .then((deps) => runLogoFitBackfill(deps, process.argv.slice(2)))
  .then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error("logo backfill crashed:", error);
      process.exit(1);
    },
  );
