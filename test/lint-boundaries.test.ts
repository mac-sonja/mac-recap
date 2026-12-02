import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: root });
});

/** Lints in-memory code as if it lived at `filePath`; returns the rule ids reported. */
async function ruleIds(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => m.ruleId ?? `fatal: ${m.message}`);
}

describe("module boundaries (I/O matrix)", () => {
  it("app importing module internals fails", async () => {
    expect(await ruleIds("src/app/x.ts", `import "@/modules/material/domain/files";\n`)).toContain(
      "no-restricted-imports",
    );
  });

  it("app reaching module internals by relative path fails", async () => {
    expect(await ruleIds("src/app/x.ts", `import "../modules/material/domain/files";\n`)).toContain(
      "no-restricted-imports",
    );
  });

  it("worker importing module internals fails", async () => {
    expect(await ruleIds("src/worker/x.ts", `import "@/modules/jobs/application/claim";\n`)).toContain(
      "no-restricted-imports",
    );
  });

  describe("worker-only module entries (Story 3.2)", () => {
    it("the worker importing a module's worker entry passes", async () => {
      expect(await ruleIds("src/worker/run.ts", `import "@/modules/material/worker";\n`)).toEqual([]);
      expect(await ruleIds("src/worker/run.ts", `export const m = import("@/modules/material/worker");\n`)).toEqual([]);
    });

    it("the worker importing other internals next to the worker entry still fails", async () => {
      expect(await ruleIds("src/worker/run.ts", `import "@/modules/material/workers";\n`)).toContain("no-restricted-imports");
      expect(await ruleIds("src/worker/run.ts", `import "@/modules/material/worker/x";\n`)).toContain("no-restricted-imports");
      expect(await ruleIds("src/worker/run.ts", `import "@/modules/material/adapters/sharp/image-processor";\n`)).toContain(
        "no-restricted-imports",
      );
    });

    it.each(["src/app/x.ts", "src/app/c.tsx", "src/proxy.ts", "src/lib/x.ts"])("%s importing a module's worker entry fails", async (file) => {
      expect(await ruleIds(file, `import "@/modules/material/worker";\n`)).toContain("no-restricted-imports");
    });

    // AD-10 amended (2026-12-02): AI writing runs inline on Vercel through one web entry.
    it("src/server/ai-jobs.ts may import the generation worker entry, statically or dynamically", async () => {
      expect(await ruleIds("src/server/ai-jobs.ts", `import "@/modules/generation/worker";\n`)).toEqual([]);
      expect(await ruleIds("src/server/ai-jobs.ts", `export const m = import("@/modules/generation/worker");\n`)).toEqual([]);
    });

    it.each([
      ["src/server/ai-jobs.ts", "@/modules/material/worker"],
      ["src/server/ai-jobs.ts", "@/modules/rendering/worker"],
      ["src/server/ai-jobs.ts", "@/modules/generation/adapters/anthropic/narrative-generator"],
      ["src/server/ai-jobs.ts", "@anthropic-ai/sdk"],
      ["src/server/other.ts", "@/modules/generation/worker"],
      ["src/app/x.ts", "@/modules/generation/worker"],
    ])("%s importing %s fails", async (file, path) => {
      expect(await ruleIds(file, `import "${path}";\n`)).toContain("no-restricted-imports");
    });

    it.each([
      ["src/modules/material/index.ts", "@/modules/material/worker"],
      ["src/modules/material/index.ts", "./worker"],
      ["src/modules/material/application/a.ts", "@/modules/material/worker"],
      ["src/modules/material/adapters/supabase/a.ts", "@/modules/material/worker"],
      ["src/modules/generation/application/a.ts", "@/modules/material/worker"],
    ])("%s importing %s fails", async (file, spec) => {
      expect(await ruleIds(file, `import "${spec}";\n`)).toContain("no-restricted-imports");
    });

    it("the Anthropic SDK passes only in the generation module's anthropic adapter (Story 3.6)", async () => {
      const code = `import Anthropic from "@anthropic-ai/sdk";\nexport { Anthropic };\n`;
      expect(await ruleIds("src/modules/generation/adapters/anthropic/a.ts", code)).toEqual([]);
      for (const file of ["src/modules/generation/adapters/documents/a.ts", "src/modules/material/adapters/supabase/a.ts", "src/modules/generation/application/a.ts", "src/modules/generation/worker.ts", "src/worker/a.ts", "src/app/a.ts"]) {
        expect(await ruleIds(file, code), file).toContain("no-restricted-imports");
      }
    });

    it("sharp inside a module's adapters passes; in its worker entry it fails", async () => {
      expect(await ruleIds("src/modules/material/adapters/sharp/a.ts", `import sharp from "sharp";\nexport { sharp };\n`)).toEqual([]);
      expect(await ruleIds("src/modules/material/worker.ts", `import "sharp";\n`)).toContain("no-restricted-imports");
    });
  });

  describe("server-only module entries (Story 5.3)", () => {
    it("a server action importing a module's server entry passes", async () => {
      expect(await ruleIds("src/app/(tool)/case-studies/export-actions.ts", `import "@/modules/rendering/server";\n`)).toEqual([]);
      expect(await ruleIds("src/app/x/actions.ts", `import "@/modules/rendering/server";\n`)).toEqual([]);
    });

    it.each(["src/app/x/c.tsx", "src/app/x/helper.ts", "src/worker/x.ts", "src/modules/sharing/index.ts"])(
      "%s importing a module's server entry fails",
      async (file) => {
        expect(await ruleIds(file, `import "@/modules/rendering/server";\n`)).toContain("no-restricted-imports");
      },
    );

    it("a server action still can't reach other internals", async () => {
      expect(await ruleIds("src/app/x/actions.ts", `import "@/modules/rendering/servers";\n`)).toContain("no-restricted-imports");
      expect(await ruleIds("src/app/x/actions.ts", `import "@/modules/rendering/application/request-export";\n`)).toContain(
        "no-restricted-imports",
      );
      expect(await ruleIds("src/app/x/actions.ts", `import "@/modules/rendering/worker";\n`)).toContain("no-restricted-imports");
    });
  });

  it("a module importing another module's internals fails", async () => {
    expect(
      await ruleIds(
        "src/modules/generation/application/a.ts",
        `import "@/modules/material/application/resolve-refs";\n`,
      ),
    ).toContain("no-restricted-imports");
  });

  it("a module importing another module's internals by relative path fails", async () => {
    expect(
      await ruleIds("src/modules/generation/application/a.ts", `import "../../material/application/x";\n`),
    ).toContain("no-restricted-imports");
  });

  it("a module importing its own internals through the alias passes", async () => {
    expect(
      await ruleIds("src/modules/material/application/a.ts", `import "@/modules/material/domain/files";\n`),
    ).toEqual([]);
  });

  it("a module importing another module's index passes", async () => {
    expect(await ruleIds("src/modules/generation/application/a.ts", `import "@/modules/material";\n`)).toEqual([]);
  });

  it.each([
    "@supabase/supabase-js",
    "@supabase/ssr",
    "@aws-sdk/client-s3",
    "@anthropic-ai/sdk",
    "playwright",
    "@playwright/test",
    "sharp",
  ])(
    "vendor SDK %s outside adapters fails",
    async (pkg) => {
      expect(await ruleIds("src/modules/case-study/application/a.ts", `import "${pkg}";\n`)).toContain(
        "no-restricted-imports",
      );
      expect(await ruleIds("src/app/x.ts", `import "${pkg}";\n`)).toContain("no-restricted-imports");
    },
  );

  it("vendor SDK inside adapters passes", async () => {
    expect(
      await ruleIds("src/modules/case-study/adapters/supabase/a.ts", `import "@supabase/supabase-js";\n`),
    ).toEqual([]);
  });

  describe("domain purity", () => {
    it.each([
      ["another module's index", "@/modules/material"],
      ["another module's internals", "@/modules/material/domain/files"],
      ["its own application/", "@/modules/x/application/a"],
      ["a package other than zod", "@supabase/supabase-js"],
      ["a node builtin", "node:fs"],
      ["generated db types", "@/shared/db.types"],
      ["a relative path outside domain/", "../application/a"],
      ["a `./../` path outside domain/", "./../application/a"],
    ])("domain importing %s fails", async (_label, spec) => {
      expect(await ruleIds("src/modules/x/domain/a.ts", `import "${spec}";\n`)).toContain("no-restricted-imports");
    });

    it("a known module's domain importing its own application fails", async () => {
      expect(
        await ruleIds("src/modules/material/domain/a.ts", `import "@/modules/material/application/a";\n`),
      ).toContain("no-restricted-imports");
    });

    it.each([
      ["@/shared/*", "@/shared/result"],
      ["a same-domain file", "./b"],
      ["zod", "zod"],
    ])("domain importing %s passes", async (_label, spec) => {
      expect(await ruleIds("src/modules/x/domain/a.ts", `import "${spec}";\n`)).toEqual([]);
    });

    it("a domain test file importing vitest passes", async () => {
      expect(await ruleIds("src/modules/access/domain/policy.test.ts", `import "vitest";\n`)).toEqual([]);
      expect(await ruleIds("src/modules/x/domain/a.test.ts", `import "vitest";\n`)).toEqual([]);
    });

    it("domain production code importing vitest fails", async () => {
      expect(await ruleIds("src/modules/access/domain/policy.ts", `import "vitest";\n`)).toContain(
        "no-restricted-imports",
      );
    });

    it("a domain test file is still pure apart from vitest", async () => {
      expect(
        await ruleIds("src/modules/access/domain/policy.test.ts", `import "@/modules/access/application/a";\n`),
      ).toContain("no-restricted-imports");
      expect(await ruleIds("src/modules/access/domain/policy.test.ts", `import "node:fs";\n`)).toContain(
        "no-restricted-imports",
      );
    });

    it("a known module's domain importing its own domain through the alias passes", async () => {
      expect(
        await ruleIds("src/modules/material/domain/a.ts", `import "@/modules/material/domain/files";\n`),
      ).toEqual([]);
    });
  });

  it.each([
    ["./../../material/application/x", "src/modules/generation/application/a.ts"],
    ["./../domain/x", "src/modules/material/application/a.ts"],
    ["@/modules/material/domain/../application/x", "src/modules/material/application/a.ts"],
  ])("a `..` segment %s inside src/modules fails", async (spec, file) => {
    expect(await ruleIds(file, `import "${spec}";\n`)).toContain("no-restricted-imports");
  });

  it.each([
    ["src/app/x.ts", "@/shared/../modules/material/domain/x"],
    ["src/app/x.ts", "./../modules/material/domain/x"],
    ["src/worker/x.ts", "@/shared/../app/page"],
    ["src/shared/x.ts", "@/shared/../app/page"],
  ])("alias or relative traversal from %s to %s fails", async (file, spec) => {
    expect(await ruleIds(file, `import "${spec}";\n`)).toContain("no-restricted-imports");
  });

  describe("adapters", () => {
    it("a known module's adapter importing another module's internals fails", async () => {
      expect(
        await ruleIds("src/modules/material/adapters/s3/a.ts", `import "@/modules/case-study/domain/x";\n`),
      ).toContain("no-restricted-imports");
    });

    it("a known module's adapter importing its own internals passes", async () => {
      expect(
        await ruleIds("src/modules/material/adapters/s3/a.ts", `import "@/modules/material/domain/files";\n`),
      ).toEqual([]);
    });
  });

  describe("shared", () => {
    it.each(["@/modules/material", "@/app/page", "@/worker", "../app/page", "../modules/material"])(
      "shared importing %s fails",
      async (spec) => {
        expect(await ruleIds("src/shared/x.ts", `import "${spec}";\n`)).toContain("no-restricted-imports");
      },
    );

    it("shared importing a ./ sibling passes", async () => {
      expect(await ruleIds("src/shared/x.ts", `import "./result";\n`)).toEqual([]);
    });
  });

  it("any other file under src/ gets the outside-module rules", async () => {
    expect(await ruleIds("src/lib/x.ts", `import "@supabase/ssr";\n`)).toContain("no-restricted-imports");
    expect(await ruleIds("src/lib/x.ts", `import "@/modules/material/domain/x";\n`)).toContain(
      "no-restricted-imports",
    );
  });

  describe("dynamic import() and require()", () => {
    it.each([
      ["src/app/x.ts", `export const m = import("@/modules/material/domain/x");`],
      ["src/app/x.ts", `export const m = import("@supabase/ssr");`],
      ["src/app/x.ts", `export const m = require("@supabase/ssr");`],
      ["src/app/x.ts", `export const m = require("@/modules/material/domain/x");`],
      ["src/modules/case-study/application/a.ts", `export const m = import("@aws-sdk/client-s3");`],
      ["src/modules/x/domain/a.ts", `export const m = import("node:fs");`],
      ["src/lib/x.ts", `export const m = import("@supabase/ssr");`],
    ])("%s: %s fails", async (file, code) => {
      expect(await ruleIds(file, `${code}\n`)).toContain("no-restricted-syntax");
    });

    it("a dynamic import of a module index passes", async () => {
      expect(await ruleIds("src/app/x.ts", `export const m = import("@/modules/material");\n`)).toEqual([]);
    });
  });

  it("any file under src/modules/integration fails", async () => {
    expect(await ruleIds("src/modules/integration/index.ts", `export {};\n`)).toContain("no-restricted-syntax");
  });

  it("importing the integration module or an MCP client fails", async () => {
    expect(await ruleIds("src/app/x.ts", `import "@/modules/integration";\n`)).toContain("no-restricted-imports");
    expect(
      await ruleIds("src/modules/access/adapters/a.ts", `import "@modelcontextprotocol/sdk/client/index.js";\n`),
    ).toContain("no-restricted-imports");
  });

  it("app importing a module's index passes", async () => {
    expect(await ruleIds("src/app/x.ts", `import "@/modules/material";\n`)).toEqual([]);
  });

  it.each([
    "export const a = process.env.FOO;",
    'export const a = process["env"].FOO;',
    "const { env } = process; export const a = env.FOO;",
    "export const a = globalThis.process.env.FOO;",
    'export const a = globalThis.process["env"].FOO;',
    "const { env } = globalThis.process; export const a = env.FOO;",
  ])("reading process.env outside src/shared/env.ts fails: %s", async (code) => {
    expect(await ruleIds("src/app/x.ts", `${code}\n`)).toContain("no-restricted-syntax");
    expect(await ruleIds("src/lib/x.ts", `${code}\n`)).toContain("no-restricted-syntax");
  });

  it("reading process.env in src/shared/env.ts passes", async () => {
    expect(await ruleIds("src/shared/env.ts", `export const a = process.env.FOO;\n`)).toEqual([]);
  });
});

describe("no hard-coded UI strings in src/app components (Story 2.4)", () => {
  const component = (jsx: string) =>
    `import { it, t } from "@/shared/i18n/it";\nexport { it, t };\nexport const ok: boolean = Date.now() > 0;\nexport function C() {\n  return ${jsx};\n}\n`;

  it.each([
    ["JSX text with letters", "<p>Salva</p>"],
    ["accented JSX text", "<p>Città</p>"],
    ["a string literal child", `<p>{"Salva"}</p>`],
    ["a plain template literal child", "<p>{`Salva`}</p>"],
    ["a fragment child", "<>Salva</>"],
    ["a ternary child", `<p>{ok ? "Sì" : "No"}</p>`],
    ["an && child", `<p>{ok && "Salva"}</p>`],
    ["a ternary template child", "<p>{ok ? `Sì` : null}</p>"],
    ...(["aria-label", "title", "placeholder", "alt"] as const).flatMap((attr) => [
      [`a literal ${attr}`, `<input ${attr}="Testo" />`],
      [`a literal ${attr} in braces`, `<input ${attr}={"Testo"} />`],
      [`a template ${attr}`, `<input ${attr}={\`Testo\`} />`],
      [`a ternary ${attr}`, `<input ${attr}={ok ? "Testo" : undefined} />`],
      [`an ?? ${attr}`, `<input ${attr}={undefined ?? "Testo"} />`],
    ]),
  ])("%s fails", async (_label, jsx) => {
    expect(await ruleIds("src/app/c.tsx", component(jsx))).toContain("no-restricted-syntax");
  });

  it.each([
    ["dictionary text", "<p>{it.app.name}</p>"],
    ["a dictionary aria-label", "<nav aria-label={it.shell.nav.label} />"],
    ["text without letters", "<p>— {1} / 2 · 100%</p>"],
    ["the × and ÷ signs", "<button>× ÷</button>"],
    ["a ternary between dictionary strings", "<p>{ok ? it.status.draft : it.status.approved}</p>"],
    ["a t() call", `<p>{t("shell.nav.caseStudies")}</p>`],
    ["a non-UI attribute literal", `<div className="flex gap-2" data-status="draft" />`],
    ["a template with an expression", "<p>{`${it.app.name}`}</p>"],
  ])("%s passes", async (_label, jsx) => {
    expect(await ruleIds("src/app/c.tsx", component(jsx))).toEqual([]);
  });

  it("test files are exempt", async () => {
    expect(await ruleIds("src/app/c.test.tsx", component("<button>Apri</button>"))).toEqual([]);
  });

  it("the boundary and process.env rules still apply to components", async () => {
    expect(await ruleIds("src/app/c.tsx", `import "@/modules/material/domain/files";\n`)).toContain(
      "no-restricted-imports",
    );
    expect(await ruleIds("src/app/c.tsx", component("<p>{process.env.FOO}</p>"))).toContain("no-restricted-syntax");
  });
});
