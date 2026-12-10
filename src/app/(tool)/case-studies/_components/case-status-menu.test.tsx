// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/app/_lib/action-result";
import { it as dict, fill } from "@/shared/i18n/it";

const push = vi.fn();
const refresh = vi.fn();
const moveCaseToDraft = vi.fn<(input: unknown) => Promise<ActionResult<unknown>>>();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("@/app/(tool)/case-studies/actions", () => ({ moveCaseToDraft: (input: unknown) => moveCaseToDraft(input) }));

const { CaseStatusMenu } = await import("./case-status-menu");

const CASE_ID = "bbbbbbbb-0000-4000-8000-000000000002";
const NAME = "Rebrand";
const copy = dict.caseStudies.statusMenu;

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  moveCaseToDraft.mockReset();
  moveCaseToDraft.mockResolvedValue({ ok: true, value: {} });
});
afterEach(cleanup);

async function pickDraft(after?: "refresh" | "list") {
  const user = userEvent.setup();
  render(<CaseStatusMenu caseId={CASE_ID} name={NAME} after={after} />);
  const trigger = screen.getByRole("button", { name: fill(copy.label, { name: NAME }) });
  expect(trigger.textContent).toContain(dict.status.approved);
  await user.click(trigger);
  const items = screen.getAllByRole("menuitem");
  expect(items.map((item) => item.textContent)).toEqual([dict.status.approved, dict.status.draft]);
  expect(items[0].getAttribute("aria-disabled")).toBe("true");
  await user.click(items[1]);
  return user;
}

describe("CaseStatusMenu (owner, 2026-12-10)", () => {
  it("opens Approvato and Bozza; Bozza asks first and nothing moves until confirmed", async () => {
    const user = await pickDraft();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(moveCaseToDraft).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: copy.cancel, hidden: true }));
    expect(moveCaseToDraft).not.toHaveBeenCalled();
  });

  it("in the list: confirming moves the case to Bozza and reloads the list", async () => {
    const user = await pickDraft();
    await user.click(screen.getByRole("button", { name: copy.confirm, hidden: true }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(moveCaseToDraft).toHaveBeenCalledExactlyOnceWith({ caseId: CASE_ID });
    expect(push).not.toHaveBeenCalled();
  });

  it("in the configurator: confirming goes to the case list", async () => {
    const user = await pickDraft("list");
    await user.click(screen.getByRole("button", { name: copy.confirm, hidden: true }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/case-studies"));
  });

  it("says so and reloads when the case is no longer approved", async () => {
    moveCaseToDraft.mockResolvedValue({ ok: false, status: 409, error: { code: "STALE_STATUS", message: "moved" } });
    const user = await pickDraft();
    await user.click(screen.getByRole("button", { name: copy.confirm, hidden: true }));
    await waitFor(() => expect(screen.getByRole("alert", { hidden: true }).textContent).toBe(copy.notApproved));
    expect(refresh).toHaveBeenCalled();
  });

  it("asks to retry on any other failure", async () => {
    moveCaseToDraft.mockRejectedValue(new Error("down"));
    const user = await pickDraft();
    await user.click(screen.getByRole("button", { name: copy.confirm, hidden: true }));
    await waitFor(() => expect(screen.getByRole("alert", { hidden: true }).textContent).toBe(copy.failed));
  });
});
