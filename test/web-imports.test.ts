import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FORBIDDEN_IN_WEB, forbiddenImports, importersOf, reachedSources, sourceFiles } from "./helpers/web-imports";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixtures = "test/fixtures/web-imports";

/** Web entries: everything under src/app, the proxy and the instrumentation hooks. */
const TOP_LEVEL_ENTRIES = ["src/proxy.ts", "src/instrumentation.ts", "src/instrumentation-node.ts"];

function webEntries(): string[] {
  return [...sourceFiles(`${root}src/app`), ...TOP_LEVEL_ENTRIES.map((f) => `${root}${f}`)];
}

/** AD-10 amended (2026-12-02): the web app's one entry into AI writing, run inline on Vercel. */
const AI_JOBS_ENTRY = "src/server/ai-jobs.ts";
const AI_JOBS_IMPORT = "@/server/ai-jobs";
/** What the AI entry may reach of the worker-only code: the generation worker entry and its AI and document adapters. */
const AI_WRITING = /^src\/modules\/generation\/(worker\.ts$|adapters\/(anthropic|documents)\/)/;
/** Photo previews on Vercel (2026-12-02): the web app's one entry into image renditions, with sharp. */
const PHOTO_JOBS_ENTRY = "src/server/photo-jobs.ts";
const PHOTO_JOBS_IMPORT = "@/server/photo-jobs";
/** What the photo entry may reach of the worker-only code: the material photo entry and its sharp adapter. */
const PHOTOS = /^src\/modules\/material\/(photo-worker\.ts$|adapters\/sharp\/)/;
/** Balanced client logos (2026-12-16): the web app's one entry into logo measuring, with sharp. */
const LOGO_MEASURE_ENTRY = "src/server/logo-measure.ts";
const LOGO_MEASURE_IMPORT = "@/server/logo-measure";
/** What the logo entry may reach of the worker-only code: the case-study logo entry and its sharp adapter. */
const LOGOS = /^src\/modules\/case-study\/(logo-measure\.ts$|adapters\/sharp\/)/;
/** The inline entries, left external to check everything else in web code. */
const INLINE_ENTRIES = [AI_JOBS_IMPORT, PHOTO_JOBS_IMPORT, LOGO_MEASURE_IMPORT];

describe("web code never imports worker-only packages (AD-10)", () => {
  it("holds for src/app, src/proxy.ts and src/instrumentation*.ts, apart from the inline jobs entries", async () => {
    for (const file of TOP_LEVEL_ENTRIES) expect(existsSync(`${root}${file}`), file).toBe(true);
    const entries = webEntries();
    expect(entries.filter((e) => e.includes("/src/app/")).length).toBeGreaterThan(10);
    const found = await forbiddenImports(root, entries, { external: INLINE_ENTRIES });
    expect(found, found.map((f) => `${f.importer} imports ${f.path}`).join("\n")).toEqual([]);
  });

  it("through the inline jobs entries, web code reaches the Anthropic SDK and sharp from their adapters only: no Playwright or processes", async () => {
    const found = await forbiddenImports(root, webEntries());
    expect(found.length).toBeGreaterThan(0);
    const allowed = (f: { path: string; importer: string }) =>
      (/^@anthropic-ai\/sdk(\/|$)/.test(f.path) && f.importer.startsWith("src/modules/generation/adapters/anthropic/")) ||
      (/^sharp(\/|$)/.test(f.path) && f.importer.startsWith("src/modules/material/adapters/sharp/")) ||
      (/^sharp(\/|$)/.test(f.path) && f.importer.startsWith("src/modules/case-study/adapters/sharp/"));
    expect(found.filter((f) => !allowed(f))).toEqual([]);
    expect(found.some((f) => f.path === "sharp")).toBe(true);
  });
});

describe("worker-only module entries (Story 3.2)", () => {
  /** A module's worker entry and the adapters only it uses (sharp, ffmpeg; Story 3.6: Anthropic, document text). */
  const WORKER_ONLY = /^src\/modules\/[^/]+\/(worker\.ts$|adapters\/(sharp|ffmpeg|anthropic|documents|playwright|fonts)\/)/;

  it("no web entry reaches src/modules/*/worker.ts or the sharp/ffmpeg adapters, apart from the inline jobs entries", async () => {
    const reached = await reachedSources(root, webEntries(), { external: INLINE_ENTRIES });
    expect(reached).toContain("src/modules/material/index.ts");
    // Story 3.3: the document schema and the format registry are pure and safe for web code.
    expect(reached).toContain("src/modules/generation/index.ts");
    expect(reached).toContain("src/modules/rendering/index.ts");
    expect(reached.filter((file) => WORKER_ONLY.test(file))).toEqual([]);
    expect(reached).not.toContain("src/modules/material/photo-worker.ts");
    expect(reached).not.toContain("src/modules/case-study/logo-measure.ts");
  });

  it("the logo measuring entry reaches the case-study logo entry and sharp only (AD-10 amended)", async () => {
    const reached = await reachedSources(root, webEntries());
    expect(reached).toContain(LOGO_MEASURE_ENTRY);
    expect(reached).toContain("src/modules/case-study/logo-measure.ts");
    expect(reached).toContain("src/modules/case-study/adapters/sharp/logo-raster.ts");
    expect(await importersOf(root, webEntries(), "src/modules/case-study/logo-measure.ts")).toEqual([LOGO_MEASURE_ENTRY]);
    const source = readFileSync(`${root}${LOGO_MEASURE_ENTRY}`, "utf8");
    expect(source).not.toMatch(/modules\/(material|rendering|generation|case-study)\/worker"/);
  });

  it("the AI jobs entry reaches the generation worker entry and its AI and document adapters only (AD-10 amended)", async () => {
    const reached = await reachedSources(root, webEntries());
    expect(reached).toContain(AI_JOBS_ENTRY);
    expect(reached).toContain("src/modules/generation/worker.ts");
    expect(reached).toContain("src/modules/generation/adapters/anthropic/narrative-generator.ts");
    expect(reached.filter((file) => WORKER_ONLY.test(file) && !AI_WRITING.test(file) && !PHOTOS.test(file) && !LOGOS.test(file))).toEqual([]);
    expect(reached).not.toContain("src/modules/material/worker.ts");
    expect(reached).not.toContain("src/modules/rendering/worker.ts");
    // One web-side entry only: nothing else imports the generation worker entry.
    expect(await importersOf(root, webEntries(), "src/modules/generation/worker.ts")).toEqual([AI_JOBS_ENTRY]);
  });

  it("the photo jobs entry reaches the material photo entry and sharp only: never ffmpeg, the worker entries or Playwright", async () => {
    const reached = await reachedSources(root, webEntries());
    expect(reached).toContain(PHOTO_JOBS_ENTRY);
    expect(reached).toContain("src/modules/material/photo-worker.ts");
    expect(reached).toContain("src/modules/material/adapters/sharp/image-processor.ts");
    expect(reached).not.toContain("src/modules/material/adapters/ffmpeg/video-processor.ts");
    expect(await importersOf(root, webEntries(), "src/modules/material/photo-worker.ts")).toEqual([PHOTO_JOBS_ENTRY]);
    const source = readFileSync(`${root}${PHOTO_JOBS_ENTRY}`, "utf8");
    expect(source).toContain("photoRenditionHandler()");
    expect(source).toContain("runImageRenditionJobsOnce");
    expect(source).not.toMatch(/generateHandler|exportHandler|renditionHandler\(|modules\/(material|rendering|generation)\/worker"/);
  });

  it("the AI jobs entry wires the generate handler only: never rendition or export", () => {
    const source = readFileSync(`${root}${AI_JOBS_ENTRY}`, "utf8");
    expect(source).toContain("generateHandler()");
    expect(source).not.toMatch(/renditionHandler|exportHandler|modules\/(material|rendering)\/worker/);
  });

  it("the worker entry does reach them, with sharp and child_process (positive control)", async () => {
    const entry = [`${root}src/worker/index.ts`];
    const reached = await reachedSources(root, entry);
    expect(reached).toContain("src/modules/material/worker.ts");
    expect(reached).toContain("src/modules/material/adapters/sharp/image-processor.ts");
    expect(reached).toContain("src/modules/material/adapters/ffmpeg/video-processor.ts");
    const paths = (await forbiddenImports(root, entry)).map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(["sharp", "node:child_process", "@anthropic-ai/sdk"]));
    // Story 3.6: the narrative generator and the document reader are reached from the worker only.
    expect(reached).toContain("src/modules/generation/worker.ts");
    expect(reached).toContain("src/modules/generation/adapters/anthropic/narrative-generator.ts");
    // Story 3.9: the client intro writer too.
    expect(reached).toContain("src/modules/generation/adapters/anthropic/client-intro-writer.ts");
    // A collection's summary post writer too (owner, 2026-12-01).
    expect(reached).toContain("src/modules/generation/adapters/anthropic/collection-post-writer.ts");
    expect(reached).toContain("src/modules/generation/adapters/documents/document-reader.ts");
    // Story 5.3: exports render in the worker only, with Playwright.
    expect(reached).toContain("src/modules/rendering/worker.ts");
    expect(reached).toContain("src/modules/rendering/adapters/playwright/export-browser.ts");
    expect(paths).toContain("playwright");
  });

  it("web code reaches the export use cases (rendering's server entry) but never Chromium (Story 5.3)", async () => {
    const reached = await reachedSources(root, webEntries());
    expect(reached).toContain("src/modules/rendering/server.ts");
    expect(reached).not.toContain("src/modules/rendering/application/export-handler.ts");
  });
});

describe("web import check fixtures", () => {
  it("fails a web entry that reaches forbidden packages, statically or dynamically, through other files", async () => {
    const found = await forbiddenImports(root, sourceFiles(`${root}${fixtures}/fail`).filter((f) => f.endsWith("page.tsx")));
    expect(found).toEqual([
      { importer: `${fixtures}/fail/lib/helper.ts`, path: "@anthropic-ai/sdk" },
      { importer: `${fixtures}/fail/lib/helper.ts`, path: "node:child_process" },
      { importer: `${fixtures}/fail/lib/helper.ts`, path: "playwright" },
      { importer: `${fixtures}/fail/lib/helper.ts`, path: "sharp" },
    ]);
  });

  it("passes an entry with only allowed imports", async () => {
    expect(await forbiddenImports(root, sourceFiles(`${root}${fixtures}/pass`))).toEqual([]);
  });

  it.each(["@anthropic-ai/sdk", "playwright", "playwright-core", "playwright/test", "@playwright/test", "sharp", "child_process", "node:child_process", "worker_threads", "node:worker_threads", "execa", "cross-spawn", "puppeteer", "puppeteer-core"])(
    "forbids %s",
    (pkg) => expect(FORBIDDEN_IN_WEB.test(pkg)).toBe(true),
  );

  it.each(["@supabase/supabase-js", "zod", "sharpen", "node:fs", "@anthropic-ai/other", "execa-like"])("allows %s", (pkg) =>
    expect(FORBIDDEN_IN_WEB.test(pkg)).toBe(false),
  );
});
