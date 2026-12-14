import { describe, expect, it } from "vitest";
import { ROLES, type Role } from "./actor";
import { ACTIONS, CASE_STATUSES, can, type Action, type CaseStatus } from "./policy";

// The AD-11 matrix restated independently of policy.ts. Each cell is either
// "all" (every status, and no status), "approved", "deletable" (draft, in_review or approved: also an owner's `view`, 2026-12-14) or absent (denied).
// The admin has every owner cell plus `manage users` (owner, 2026-10-28).
type Cell = "all" | "approved" | "deletable";
const EXPECTED: Record<Action, Partial<Record<Role, Cell>>> = {
  "list cases": { owner_designer: "all", admin: "all", account_sales_social: "approved" },
  "create case": { owner_designer: "all", admin: "all" },
  "list clients": { owner_designer: "all", admin: "all" },
  "manage clients": { owner_designer: "all", admin: "all" },
  upload: { owner_designer: "all", admin: "all" },
  "fill details": { owner_designer: "all", admin: "all" },
  "mark favourites": { owner_designer: "all", admin: "all" },
  generate: { owner_designer: "all", admin: "all" },
  edit: { owner_designer: "all", admin: "all" },
  "delete case": { owner_designer: "deletable", admin: "deletable" },
  approve: { owner_designer: "all", admin: "all" },
  "update approved version": { owner_designer: "all", admin: "all" },
  discard: { owner_designer: "all", admin: "all" },
  view: { owner_designer: "deletable", admin: "deletable", account_sales_social: "approved" },
  export: { owner_designer: "approved", admin: "approved", account_sales_social: "approved" },
  "download client pack": { owner_designer: "approved", admin: "approved", account_sales_social: "approved" },
  "job work": { system: "all" },
  "create link": { owner_designer: "approved", admin: "approved", account_sales_social: "approved" },
  "turn off link": { owner_designer: "all", admin: "all", account_sales_social: "all" },
  "manage collections": { owner_designer: "all", admin: "all", account_sales_social: "all" },
  "manage templates": { owner_designer: "all", admin: "all" },
  "manage users": { admin: "all" },
  "change permissions or guardrails": {},
};

const STATUSES: (CaseStatus | undefined)[] = [undefined, ...CASE_STATUSES];

function expected(cell: Cell | undefined, status: CaseStatus | undefined): boolean {
  if (cell === undefined) return false;
  if (cell === "all") return true;
  if (cell === "deletable") return status === "draft" || status === "in_review" || status === "approved";
  return status === cell;
}

describe("AD-11 permission matrix", () => {
  it("covers every action", () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...ACTIONS].sort());
  });

  const cells = ACTIONS.flatMap((action) =>
    ROLES.flatMap((role) =>
      STATUSES.map((status) => ({ action, role, status, allowed: expected(EXPECTED[action][role], status) })),
    ),
  );

  it.each(cells)("$role · $action · status=$status → $allowed", ({ action, role, status, allowed }) => {
    expect(can(role, action, status === undefined ? {} : { status })).toBe(allowed);
  });

  it.each(ROLES)("denies 'change permissions or guardrails' to %s for every status", (role) => {
    for (const status of STATUSES) {
      expect(can(role, "change permissions or guardrails", { status })).toBe(false);
    }
  });

  it("lets the system actor do only job work", () => {
    const allowed = ACTIONS.filter((a) => STATUSES.some((status) => can("system", a, { status })));
    expect(allowed).toEqual(["job work"]);
  });

  it("does not let account/sales/social act on unapproved cases", () => {
    for (const status of CASE_STATUSES.filter((s) => s !== "approved")) {
      for (const action of ["view", "export", "download client pack", "create link", "list cases"] as const) {
        expect(can("account_sales_social", action, { status })).toBe(false);
      }
    }
  });

  it("lets only owner/designer and admin list and manage clients", () => {
    for (const action of ["list clients", "manage clients"] as const) {
      expect(ROLES.filter((role) => can(role, action))).toEqual(["owner_designer", "admin"]);
    }
  });

  it("lets every person's role download an approved client pack (Story 5.9b)", () => {
    expect(ROLES.filter((role) => can(role, "download client pack", { status: "approved" }))).toEqual([
      "owner_designer",
      "account_sales_social",
      "admin",
    ]);
  });

  it("lets every person's role manage collections, admin included (Story 5.10a)", () => {
    expect(ROLES.filter((role) => can(role, "manage collections"))).toEqual(["owner_designer", "account_sales_social", "admin"]);
  });

  it("denies unknown roles and actions", () => {
    expect(can("guest" as Role, "view", { status: "approved" })).toBe(false);
    expect(can("owner_designer", "toString" as Action)).toBe(false);
    expect(can("owner_designer", "__proto__" as Action)).toBe(false);
    expect(can("hasOwnProperty" as Role, "create case")).toBe(false);
  });
});
