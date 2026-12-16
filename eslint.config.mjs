// Module boundaries (architecture AD-1, AD-16) are enforced here, not by convention.
// Each source file matches exactly one `no-restricted-imports` layer config below;
// later configs override earlier ones for the same rule, which is how a known
// module is allowed to reach its own internals.
import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export const MODULES = [
  "case-study",
  "material",
  "generation",
  "rendering",
  "sharing",
  "access",
  "jobs",
  "collection",
];

const SOURCE = "**/*.{ts,tsx,mts,cts,js,mjs,cjs,jsx}";

const VENDOR_SDK = {
  regex: "^(@supabase/|@aws-sdk/|@anthropic-ai/|@playwright/|playwright(-core)?(/|$)|sharp(/|$))",
  message: "Vendor SDKs are imported only in src/modules/<module>/adapters/ (AD-1).",
};
// Story 3.6 (AR7): the narrative generator is the only LLM caller, so only its adapter imports the Anthropic SDK.
const ANTHROPIC_SDK = {
  regex: "^@anthropic-ai/",
  message: "Only src/modules/generation/adapters/anthropic/ imports the Anthropic SDK (AR7).",
};
const RESERVED_INTEGRATION = {
  regex: "^(@modelcontextprotocol/|@/modules/integration(/|$))",
  message: "MAC Productive / MCP is reached only through src/modules/integration, reserved for Epic 7 (AD-16).",
};
const DB_TYPES = {
  regex: "(^|/)db\\.types(\\.ts)?$",
  message: "Generated database types are imported only in adapters/.",
};
const MODULE_INTERNALS = {
  regex: "^@/modules/[^/]+/.+",
  message: "Import a module only through its public index: `@/modules/<module>` (AD-1).",
};
// Server code in src/app may also import a module's server-only entry, `@/modules/<module>/server`
// (Story 5.3: rendering's export use cases), when its index must stay safe for client components.
const MODULE_INTERNALS_BUT_SERVER = {
  regex: "^@/modules/[^/]+/(?!server$).+",
  message: "Import a module only through its public index `@/modules/<module>`, or its server entry `@/modules/<module>/server` (AD-1).",
};
// The worker entry may also import a module's worker-only entry, `@/modules/<module>/worker`
// (sharp, ffmpeg; Story 3.2). Nothing else may: web code must never reach it (AD-10).
const MODULE_INTERNALS_BUT_WORKER = {
  regex: "^@/modules/[^/]+/(?!worker$).+",
  message: "Import a module only through its public index `@/modules/<module>`, or its worker entry `@/modules/<module>/worker` (AD-1).",
};
// AD-10 amended (2026-12-02): src/server/ai-jobs.ts, the web app's one entry for running AI
// writing inline on Vercel, may also import the generation worker entry. Nothing else in web code.
const MODULE_INTERNALS_BUT_GENERATION_WORKER = {
  regex: "^@/modules/(?!generation/worker$)[^/]+/.+",
  message: "Import a module only through its public index `@/modules/<module>`; only the generation worker entry `@/modules/generation/worker` is allowed here (AD-10).",
};
// Photo previews on Vercel (2026-12-02): src/server/photo-jobs.ts may also import the material
// module's photo entry (sharp only, no ffmpeg). Nothing else in web code.
const MODULE_INTERNALS_BUT_PHOTO_WORKER = {
  regex: "^@/modules/(?!material/photo-worker$)[^/]+/.+",
  message: "Import a module only through its public index `@/modules/<module>`; only the photo entry `@/modules/material/photo-worker` is allowed here (AD-10).",
};
// Balanced client logos (owner 2026-12-16): src/server/logo-measure.ts may also import the
// case-study logo measuring entry (sharp only). Nothing else in web code.
const MODULE_INTERNALS_BUT_LOGO_MEASURE = {
  regex: "^@/modules/(?!case-study/logo-measure$)[^/]+/.+",
  message: "Import a module only through its public index `@/modules/<module>`; only the logo entry `@/modules/case-study/logo-measure` is allowed here (AD-10).",
};
const WORKER_ENTRY = {
  regex: "^(@/modules/[^/]+/|\\./)worker$",
  message: "A module's worker entry (`worker.ts`) is imported only by src/worker (AD-10).",
};
const RELATIVE_INTO_MODULES = {
  regex: "^(\\.\\.?/)+(.*/)?modules(/|$)",
  message: "Import modules through the `@/modules/<module>` alias, never by relative path (AD-1).",
};
const ALIAS_DOTDOT = {
  regex: "^@/(.*/)?\\.\\.(/|$)",
  message: "`..` segments are not allowed in `@/` alias imports.",
};
const SHARED_TO_APP = {
  regex: "^(@/|(\\.\\.?/)+(.*/)?)(app|worker)(/|$)",
  message: "src/shared must not depend on src/app or src/worker.",
};
const ANY_MODULE = {
  regex: "^@/modules(/|$)",
  message: "src/shared must not depend on modules.",
};
const DOTDOT_SEGMENT = {
  regex: "(^|/)\\.\\.(/|$)",
  message: "Inside src/modules, import across folders with the `@/modules/<module>/...` alias so boundaries can be checked; `..` path segments are not allowed.",
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const otherModuleInternals = (m) => ({
  regex: `^@/modules/(?!${escape(m)}/)[^/]+/.+`,
  message: "Import another module only through its public index: `@/modules/<module>` (AD-1).",
});

// Test files in domain/ may also import vitest; production domain code may not.
const domainImports = (m, { test = false } = {}) => ({
  regex: `^(?!zod(/|$)|${test ? "vitest(/|$)|" : ""}\\./|@/shared/${m ? `|@/modules/${escape(m)}/domain/` : ""}).+`,
  message: "domain/ is pure: it imports only @/shared/*, files of its own domain/ and zod (AD-1).",
});

const PROCESS_ENV = [
  "MemberExpression[object.name='process'][property.name='env']",
  "MemberExpression[object.name='process'][property.value='env']",
  "MemberExpression[object.property.name='process'][property.name='env']",
  "MemberExpression[object.property.name='process'][property.value='env']",
  "VariableDeclarator[init.name='process'] > ObjectPattern > Property[key.name='env']",
  "VariableDeclarator[init.name='process'] > ObjectPattern > Property[key.value='env']",
  "VariableDeclarator[init.property.name='process'] > ObjectPattern > Property[key.name='env']",
].map((selector) => ({
  selector,
  message: "process.env is read only in src/shared/env.ts; use getEnv().",
}));

// no-restricted-imports ignores `import()` and `require()`; mirror the same
// patterns for string-literal sources through no-restricted-syntax.
const asSelectorRegex = (regex) => `/${regex.replace(/\//g, "\\/")}/`;
const dynamicImports = (patterns) =>
  patterns.flatMap(({ regex, message }) => [
    { selector: `ImportExpression[source.value=${asSelectorRegex(regex)}]`, message },
    {
      selector: `CallExpression[callee.name='require'][arguments.0.value=${asSelectorRegex(regex)}]`,
      message,
    },
  ]);

// Every UI string comes from the Italian dictionary (Story 2.4). In src/app
// components: no JSX text with a letter, no string or plain template literal as
// a JSX child, no literal aria-label/title/placeholder/alt. Text without letters
// (punctuation, numbers, whitespace) is allowed.
// Latin letters incl. accented ones; the × (U+00D7) and ÷ (U+00F7) signs are not letters.
const LETTER = "/[A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F]/";
const UI_STRING_MESSAGE = "UI text comes from the Italian dictionary: use `it` / `t()` from src/shared/i18n/it.ts.";
const UI_ATTRIBUTE = "JSXAttribute[name.name=/^(aria-label|title|placeholder|alt)$/]";
const JSX_PARENT = ":matches(JSXElement, JSXFragment)";
// A value in braces: the literal itself, or a branch of `cond ? a : b` / `a && b` / `a ?? b`.
const IN_BRACES = [
  "JSXExpressionContainer >",
  "JSXExpressionContainer > ConditionalExpression >",
  "JSXExpressionContainer > LogicalExpression >",
];
const literals = (prefix) =>
  IN_BRACES.flatMap((path) => [
    `${prefix} > ${path} Literal[value=${LETTER}]`,
    `${prefix} > ${path} TemplateLiteral[expressions.length=0] > TemplateElement[value.raw=${LETTER}]`,
  ]);
const UI_STRINGS = [
  `JSXText[value=${LETTER}]`,
  `${UI_ATTRIBUTE} > Literal[value=${LETTER}]`,
  ...literals(JSX_PARENT),
  ...literals(UI_ATTRIBUTE),
].map((selector) => ({ selector, message: UI_STRING_MESSAGE }));

/** One boundary layer: static, dynamic and require imports plus the process.env ban. */
const layer = (files, patterns, { ignores, extraSyntax = [] } = {}) => ({
  files,
  ...(ignores ? { ignores } : {}),
  rules: {
    "no-restricted-imports": ["error", { patterns }],
    "no-restricted-syntax": ["error", ...extraSyntax, ...PROCESS_ENV, ...dynamicImports(patterns)],
  },
});

const OUTSIDE_MODULES = [
  VENDOR_SDK,
  RESERVED_INTEGRATION,
  DB_TYPES,
  MODULE_INTERNALS,
  RELATIVE_INTO_MODULES,
  ALIAS_DOTDOT,
];
const APP = [
  VENDOR_SDK,
  RESERVED_INTEGRATION,
  DB_TYPES,
  MODULE_INTERNALS_BUT_SERVER,
  RELATIVE_INTO_MODULES,
  ALIAS_DOTDOT,
];
const AI_JOBS = [
  VENDOR_SDK,
  RESERVED_INTEGRATION,
  DB_TYPES,
  MODULE_INTERNALS_BUT_GENERATION_WORKER,
  RELATIVE_INTO_MODULES,
  ALIAS_DOTDOT,
];
const PHOTO_JOBS = [
  VENDOR_SDK,
  RESERVED_INTEGRATION,
  DB_TYPES,
  MODULE_INTERNALS_BUT_PHOTO_WORKER,
  RELATIVE_INTO_MODULES,
  ALIAS_DOTDOT,
];
const LOGO_MEASURE = [
  VENDOR_SDK,
  RESERVED_INTEGRATION,
  DB_TYPES,
  MODULE_INTERNALS_BUT_LOGO_MEASURE,
  RELATIVE_INTO_MODULES,
  ALIAS_DOTDOT,
];
const WORKER = [
  VENDOR_SDK,
  RESERVED_INTEGRATION,
  DB_TYPES,
  MODULE_INTERNALS_BUT_WORKER,
  RELATIVE_INTO_MODULES,
  ALIAS_DOTDOT,
];
const SHARED = [
  VENDOR_SDK,
  RESERVED_INTEGRATION,
  DB_TYPES,
  ANY_MODULE,
  RELATIVE_INTO_MODULES,
  SHARED_TO_APP,
  ALIAS_DOTDOT,
];
const application = (internals) => [VENDOR_SDK, RESERVED_INTEGRATION, DB_TYPES, internals, WORKER_ENTRY, DOTDOT_SEGMENT];
const adapters = (internals) => [RESERVED_INTEGRATION, internals, WORKER_ENTRY, DOTDOT_SEGMENT, ANTHROPIC_SDK];
const anthropicAdapter = (internals) => [RESERVED_INTEGRATION, internals, WORKER_ENTRY, DOTDOT_SEGMENT];
const domain = (m, opts) => [domainImports(m, opts), DB_TYPES, DOTDOT_SEGMENT];
const DOMAIN_TEST = "*.test.{ts,tsx,mts,cts}";

export default defineConfig(
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "dist/**",
      "coverage/**",
      "next-env.d.ts",
      "supabase/**",
      "_bmad/**",
      "_bmad-output/**",
      "docs/**",
      ".claude/**",
      // Deliberately non-compliant inputs for test/authorize-guard.test.ts.
      "test/fixtures/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  nextPlugin.configs["core-web-vitals"],
  reactHooks.configs.flat["recommended-latest"],

  // Catch-all for any other file under src/ (e.g. src/lib): treated like the UI layer.
  layer([`src/${SOURCE}`], OUTSIDE_MODULES),

  // UI: modules only through index.ts, no vendor SDKs.
  layer([`src/app/${SOURCE}`, `src/*.{ts,tsx}`], OUTSIDE_MODULES),
  // Server actions may also use a module's server entry (`@/modules/<module>/server`).
  layer([`src/app/**/actions.ts`, `src/app/**/*-actions.ts`], APP),

  // The web app's AI jobs entry (AD-10 amended): the same, plus the generation worker entry only.
  layer(["src/server/ai-jobs.ts"], AI_JOBS),

  // The web app's photo jobs entry (AD-10 amended): the same, plus the material photo entry only.
  layer(["src/server/photo-jobs.ts"], PHOTO_JOBS),

  // The web app's logo measuring entry (AD-10 amended): the same, plus the case-study logo entry only.
  layer(["src/server/logo-measure.ts"], LOGO_MEASURE),

  // Worker entry: the same, plus each module's worker-only entry (`@/modules/<module>/worker`).
  layer([`src/worker/${SOURCE}`], WORKER),

  // UI components (not their tests): same boundaries, plus no hard-coded UI strings.
  layer([`src/app/**/*.tsx`], OUTSIDE_MODULES, { ignores: [`src/app/**/*.test.tsx`], extraSyntax: UI_STRINGS }),

  // Shared primitives depend on nothing app-specific.
  layer([`src/shared/${SOURCE}`], SHARED),

  // Any module: application layer (everything except domain/ and adapters/), adapters/, domain/.
  layer([`src/modules/*/${SOURCE}`, `src/modules/*/**/${SOURCE}`], application(MODULE_INTERNALS), {
    ignores: ["src/modules/*/domain/**", "src/modules/*/adapters/**"],
  }),
  layer([`src/modules/*/adapters/**/${SOURCE}`], adapters(MODULE_INTERNALS)),
  layer([`src/modules/*/domain/**/${SOURCE}`], domain(null)),
  layer([`src/modules/*/domain/**/${DOMAIN_TEST}`], domain(null, { test: true })),

  // Known modules may reach their own internals through the alias.
  ...MODULES.flatMap((m) => [
    layer(
      [`src/modules/${m}/${SOURCE}`, `src/modules/${m}/**/${SOURCE}`],
      application(otherModuleInternals(m)),
      { ignores: [`src/modules/${m}/domain/**`, `src/modules/${m}/adapters/**`] },
    ),
    layer([`src/modules/${m}/adapters/**/${SOURCE}`], adapters(otherModuleInternals(m))),
    ...(m === "generation" ? [layer([`src/modules/${m}/adapters/anthropic/**/${SOURCE}`], anthropicAdapter(otherModuleInternals(m)))] : []),
    layer([`src/modules/${m}/domain/**/${SOURCE}`], domain(m)),
    layer([`src/modules/${m}/domain/**/${DOMAIN_TEST}`], domain(m, { test: true })),
  ]),

  // src/modules/integration is reserved for Epic 7 (AD-16): no file may exist there.
  layer([`src/modules/integration/**/${SOURCE}`], application(MODULE_INTERNALS), {
    extraSyntax: [
      {
        selector: "Program",
        message: "src/modules/integration is reserved for Epic 7 (AD-16); MVP code must not live here.",
      },
    ],
  }),

  // The one file allowed to read process.env.
  {
    files: ["src/shared/env.ts"],
    rules: { "no-restricted-syntax": ["error", ...dynamicImports(SHARED)] },
  },
);
