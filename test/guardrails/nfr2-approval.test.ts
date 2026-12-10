import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// NFR2 as built for the demo (the per-block check was removed, SCP 2026-10-28): a person
// approves one case or intro at a time, through one caller each, after the overflow and
// missing-material checks and before any write; nothing leaves Approvato except through its
// own use cases. Story 4.8 (AR5, C39): a case becomes `approved` only through a person's call to
// `case-study.approve`, with an overflow-free result for every format and no missing
// material. This scans src/ for any other way in: no bulk or automatic approve in the
// module's API, no `transition(…, "approve")` (the generic transition would skip the
// checks), and `approve` called only by the configurator's server action, which takes
// the actor from the session.

const root = fileURLToPath(new URL("../..", import.meta.url));

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && ext.test(e.name))
    .map((e) => relative(root, join(e.parentPath, e.name)).split(sep).join("/"));
}

const read = (rel: string) => readFileSync(join(root, rel), "utf8");
const sources = () => files("src", /\.(ts|tsx)$/).filter((rel) => !/\.test\.tsx?$/.test(rel));

/** The only caller of `caseStudy.approve`: a server action that resolves the actor from the session. */
const APPROVE_CALLER = "src/app/(wizard)/case-studies/[caseId]/configurator/actions.ts";
/** Story 4.11a: the only caller of `caseStudy.approveIntro`, the client-mode configurator's action. */
const APPROVE_INTRO_CALLER = "src/app/(wizard)/clients/[clientId]/configurator/actions.ts";

describe("NFR2 guardrail: approval happens only through a person's call to approve (Story 4.8)", () => {
  it("the case-study module exports one approve per subject (Story 4.11a: the intro's) and no bulk or automatic variant", async () => {
    // Functions only: event-name constants (`APPROVED_VERSION_UPDATED`) approve nothing.
    const api = Object.entries(await import("@/modules/case-study")).filter(([, value]) => typeof value === "function");
    expect(api.map(([name]) => name).filter((name) => /approv/i.test(name))).toEqual(["approve", "approveIntro"]);
  });

  it("only the client-mode configurator's server action calls approveIntro, with the session's actor (Story 4.11a)", () => {
    const callers = sources().filter((rel) => /\bcaseStudy\.approveIntro\s*\(/.test(read(rel)));
    expect(callers).toEqual([APPROVE_INTRO_CALLER]);
    const action = read(APPROVE_INTRO_CALLER);
    expect(action).toMatch(/^"use server";/);
    expect(action).toMatch(/const actor = await getActor\(\);[\s\S]*authorize\(actor\.value, "approve"\)[\s\S]*caseStudy\.approveIntro\(actor\.value, input, material\.liveAssetIds\)/);
  });

  it("the intro approve use case checks every format's overflow and the material before it writes (Story 4.11a)", () => {
    const useCase = read("src/modules/case-study/application/revisions.ts");
    const body = useCase.slice(useCase.indexOf("export function makeApproveIntro"));
    const overflow = body.indexOf("OVERFLOW_NOT_CLEARED");
    const material = body.indexOf("MATERIAL_MISSING");
    const write = body.indexOf("deps.intros.approve(");
    expect(overflow).toBeGreaterThan(0);
    expect(material).toBeGreaterThan(overflow);
    expect(write).toBeGreaterThan(material);
    // Story 4.11b: **Aggiorna la versione approvata** on an intro writes through the same checks.
    expect(body.indexOf("deps.intros.updateApproved(")).toBeGreaterThan(material);
  });

  it("no source moves a case to approved through the generic transition", () => {
    const offenders = sources().filter((rel) => /\btransition\s*\([^)]*["'`]approve["'`]/.test(read(rel)));
    expect(offenders).toEqual([]);
  });

  it("only the configurator's server action calls approve, with the session's actor and the case's live files", () => {
    const callers = sources().filter((rel) => /\bcaseStudy\.approve\s*\(/.test(read(rel)));
    expect(callers).toEqual([APPROVE_CALLER]);
    const action = read(APPROVE_CALLER);
    expect(action).toMatch(/^"use server";/);
    expect(action).toMatch(/const actor = await getActor\(\);[\s\S]*authorize\(actor\.value, "approve"\)[\s\S]*caseStudy\.approve\(actor\.value, input, material\.liveAssetIds\)/);
  });

  it("the approve use case checks every format's overflow and the material before it writes", () => {
    const useCase = read("src/modules/case-study/application/revisions.ts");
    const body = useCase.slice(useCase.indexOf("export function makeApprove"));
    const overflow = body.indexOf("OVERFLOW_NOT_CLEARED");
    const material = body.indexOf("MATERIAL_MISSING");
    const write = body.indexOf("deps.revisions.approve(");
    expect(overflow).toBeGreaterThan(0);
    expect(material).toBeGreaterThan(overflow);
    expect(write).toBeGreaterThan(material);
    // Story 4.9: **Aggiorna la versione approvata** writes through the same checks.
    expect(body.indexOf("deps.revisions.updateApproved(")).toBeGreaterThan(material);
  });
});

// Story 4.9: editing an approved case forks, updates or discards a copy; none of it moves the
// case back to Da approvare or Bozza. Owner 2026-12-10 amends it with one way out: a person's
// **Riporta in bozza** (`back_to_draft`, Approvato → Bozza, status only), from one server action
// that takes the actor from the session and checks `approve`. Never to Da approvare, never for an intro.
describe("NFR2 guardrail: no path from Approvato back to Da approvare, and to Bozza only by a person (Story 4.9, owner 2026-12-10)", () => {
  const migrations = () => files("supabase/migrations", /\.sql$/);

  it("the transition table's only edge out of approved is back_to_draft, to draft", async () => {
    const { TRANSITIONS, TRANSITION_EVENTS, nextStatus } = await import("@/modules/case-study/domain/transition");
    expect(Object.entries(TRANSITIONS).filter(([, edge]) => edge.from === "approved")).toEqual([["back_to_draft", { from: "approved", to: "draft" }]]);
    for (const event of TRANSITION_EVENTS) expect(nextStatus("approved", event).ok).toBe(event === "back_to_draft");
  });

  it("only the case list's server action sends a case back to draft, with the session's actor and approve", () => {
    const callers = sources().filter((rel) => /["'`]back_to_draft["'`]/.test(read(rel)) && !rel.endsWith("domain/transition.ts") && !rel.endsWith("_lib/activity-lines.ts"));
    expect(callers.sort()).toEqual(["src/app/(tool)/case-studies/actions.ts", "src/modules/case-study/application/client-intro.ts"]);
    const action = read("src/app/(tool)/case-studies/actions.ts");
    expect(action).toMatch(/const actor = await getActor\(\);[\s\S]*authorize\(actor\.value, "approve"\)[\s\S]*caseStudy\.transition\(caseId, "back_to_draft", actor\.value\)/);
  });

  it("the edit-approved migration never changes a case's status", () => {
    const sql = read("supabase/migrations/20261105160000_case_study_edit_approved.sql");
    expect(sql).not.toMatch(/status_transition/);
    expect(sql).not.toMatch(/update\s+public\.case_study\s+set[^;]*\bstatus\s*=/i);
  });

  it("only the status-transition functions write case_study.status, and they leave approved only as a soft delete", () => {
    // Every write of `status` on case_study is behind the transition flag (the status guard
    // refuses any other), and the flag is set only by the generic transition and approval
    // (owner 2026-12-10: approval redefined to approve a Bozza with pages too).
    const setters = migrations().filter((rel) => /set_config\('mac_recap\.status_transition', 'on'/.test(read(rel)));
    expect(setters.sort()).toEqual([
      "supabase/migrations/20261012120000_case_study_transition.sql",
      "supabase/migrations/20261103120000_case_study_approve.sql",
      "supabase/migrations/20261210140000_case_study_draft_with_pages.sql",
    ]);
    for (const rel of ["supabase/migrations/20261103120000_case_study_approve.sql", "supabase/migrations/20261210140000_case_study_draft_with_pages.sql"]) {
      const approve = read(rel);
      expect(approve).toMatch(/set status = 'approved'/);
      expect(approve).not.toMatch(/set status = '(?:draft|in_review|generating)'/);
    }
  });

  it("the module's API has no transition, fork, update or discard that goes back", async () => {
    const api = Object.keys(await import("@/modules/case-study"));
    expect(api.filter((name) => /reopen|unapprove|revert|backTo|toDraft|toReview/i.test(name))).toEqual([]);
    expect(api).toEqual(expect.arrayContaining(["forkHead", "discardHead", "approve"]));
  });
});

// Story 4.11b: an approved intro is edited the same way. Its fork, update and discard never
// move it out of Approvato.
describe("NFR2 guardrail: no path from an approved intro back to Da approvare (Story 4.11b)", () => {
  const migrations = () => files("supabase/migrations", /\.sql$/);

  it("the intro edit-approved migration never changes an intro's status", () => {
    const sql = read("supabase/migrations/20261110120000_case_study_intro_edit_approved.sql");
    expect(sql).not.toMatch(/intro_transition/);
    expect(sql).not.toMatch(/update\s+public\.client_intro\s+set[^;]*\bstatus\s*=/i);
    expect(sql).not.toMatch(/case_event/);
  });

  it("only the intro transition and the intro approval write client_intro.status", () => {
    const setters = migrations().filter((rel) => /set_config\('mac_recap\.intro_transition', 'on'/.test(read(rel)));
    expect(setters.sort()).toEqual([
      "supabase/migrations/20261106120000_case_study_client_intro.sql",
      "supabase/migrations/20261107120000_case_study_intro_edit_approve.sql",
    ]);
  });

  it("the module's API forks and discards an intro's copy, with nothing that goes back", async () => {
    const api = Object.keys(await import("@/modules/case-study"));
    expect(api).toEqual(expect.arrayContaining(["forkIntroHead", "discardIntroHead", "approveIntro"]));
  });
});
