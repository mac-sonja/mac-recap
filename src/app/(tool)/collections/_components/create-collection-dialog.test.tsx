// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/app/_lib/action-result";
import { fill, it as dict } from "@/shared/i18n/it";
import type { CreateCandidate, CreateSource } from "./create-steps";

const push = vi.fn();
const createCollection = vi.fn<(input: unknown) => Promise<ActionResult<{ collectionId: string; version: number; caseIds: string[] }>>>();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/app/(tool)/collections/actions", () => ({ createCollection: (input: unknown) => createCollection(input) }));

const { CreateCollectionDialog } = await import("./create-collection-dialog");
const { casesOfClients, casesOfIds, stepGroups } = await import("./create-steps");
const { ITEMS_MAX } = await import("./collection-fields");

const candidate = (id: string, clientId: string, clientName: string, over: Partial<CreateCandidate> = {}): CreateCandidate => ({
  id,
  name: `Caso ${id}`,
  code: `${clientId.toUpperCase()}-2026-${id}`,
  clientId,
  clientName,
  clientCode: clientId.toUpperCase(),
  businessLines: ["branding"],
  industry: "moda",
  approvedAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-01T10:00:00Z",
  ...over,
});

// Client "Zeta" (z) has two Branding cases, "Alfa" (a) one; "Beta" (b) is Video in Food (no match).
const Z1 = candidate("z1", "z", "Zeta", { approvedAt: "2026-10-01T10:00:00Z" });
const A1 = candidate("a1", "a", "Alfa");
const Z2 = candidate("z2", "z", "Zeta", { approvedAt: "2026-11-15T10:00:00Z" });
const B1 = candidate("b1", "b", "Beta", { businessLines: ["video"], industry: "food" });
const ALL = [Z1, A1, Z2, B1];

const OPTIONS = {
  businessLines: ["branding", "video"] as const,
  sectors: [
    { key: "moda", label: "Moda" },
    { key: "food", label: "Food" },
    { key: "nautica", label: "Nautica" },
  ],
};
const copy = dict.collections.create;
const form = dict.collections.form;

function open(source: CreateSource) {
  render(<CreateCollectionDialog open onClose={vi.fn()} source={source} options={OPTIONS} />);
  return screen.getByRole("dialog");
}

async function fillStepOne(dialog: HTMLElement, tags: { line: string; sector: string } = { line: "Branding", sector: "Moda" }) {
  const user = userEvent.setup();
  await user.type(within(dialog).getByLabelText(form.name), "Pitch moda");
  await user.click(within(dialog).getByRole("button", { name: tags.line }));
  await user.click(within(dialog).getByRole("button", { name: tags.sector }));
  await user.click(within(dialog).getByRole("button", { name: copy.next }));
  return user;
}

/** Step 2's groups, as client name → case ids. */
const shownGroups = (dialog: HTMLElement) =>
  [...dialog.querySelectorAll("[data-create-group]")].map((group) => [
    group.querySelector("h3")?.textContent,
    [...group.querySelectorAll("[data-create-case]")].map((box) => box.getAttribute("data-create-case")),
  ]);

beforeEach(() => {
  push.mockReset();
  createCollection.mockReset();
  createCollection.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 1, caseIds: [] } });
});
afterEach(cleanup);

describe("Crea raccolta, two steps (owner 2026-12-01)", () => {
  it("from tags: lists the matching cases, clients A→Z, each client's newest first, all ticked; Crea saves them in that order and opens the collection", async () => {
    const dialog = open({ kind: "tags", cases: ALL });
    expect(within(dialog).getByText(copy.descriptionTags)).toBeTruthy();
    const user = await fillStepOne(dialog);
    expect(shownGroups(dialog)).toEqual([
      ["Alfa", ["a1"]],
      ["Zeta", ["z2", "z1"]],
    ]);
    expect(within(dialog).getAllByRole("checkbox").every((box) => (box as HTMLInputElement).checked)).toBe(true);
    expect(within(dialog).getByText(fill(copy.count, { n: 3 }))).toBeTruthy();
    expect(within(dialog).getByText(Z2.code)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: copy.save }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/collections/c1/configurator"));
    expect(createCollection).toHaveBeenCalledWith({ name: "Pitch moda", businessLines: ["branding"], industries: ["moda"], caseIds: ["a1", "z2", "z1"] });
  });

  it("matches a case by its client's industry too", () => {
    expect(stepGroups({ kind: "tags", cases: ALL }, { businessLines: [], industries: ["food"] }).map((g) => g.clientId)).toEqual(["b"]);
  });

  it("saves without an unticked case, and disables Crea at none ticked", async () => {
    const dialog = open({ kind: "tags", cases: ALL });
    const user = await fillStepOne(dialog);
    await user.click(within(dialog).getByRole("checkbox", { name: fill(copy.pick, { name: Z1.name }) }));
    expect(within(dialog).getByText(fill(copy.count, { n: 2 }))).toBeTruthy();
    await user.click(within(dialog).getByRole("checkbox", { name: fill(copy.pick, { name: A1.name }) }));
    await user.click(within(dialog).getByRole("checkbox", { name: fill(copy.pick, { name: Z2.name }) }));
    const save = within(dialog).getByRole("button", { name: copy.save });
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await user.click(save);
    expect(createCollection).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("checkbox", { name: fill(copy.pick, { name: Z2.name }) }));
    await user.click(save);
    await waitFor(() => expect(createCollection).toHaveBeenCalledWith(expect.objectContaining({ caseIds: ["z2"] })));
  });

  it("Indietro goes back to step 1 with everything kept", async () => {
    const dialog = open({ kind: "tags", cases: ALL });
    const user = await fillStepOne(dialog);
    await user.click(within(dialog).getByRole("button", { name: copy.back }));
    expect((within(dialog).getByLabelText(form.name) as HTMLInputElement).value).toBe("Pitch moda");
    expect(within(dialog).getByRole("button", { name: "Branding" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(dialog).getByRole("button", { name: "Moda" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("says when no approved case has the tags, with Indietro and no Crea", async () => {
    const dialog = open({ kind: "tags", cases: [B1] });
    const user = await fillStepOne(dialog, { line: "Branding", sector: "Nautica" });
    expect(within(dialog).getByRole("status").textContent).toBe(copy.noMatch);
    expect(within(dialog).queryByRole("button", { name: copy.save })).toBeNull();
    // Avanti is gone: the message takes focus.
    expect(document.activeElement).toBe(within(dialog).getByRole("status"));
    await user.click(within(dialog).getByRole("button", { name: copy.back }));
    expect(within(dialog).getByLabelText(form.name)).toBeTruthy();
  });

  it("refuses Avanti while a field is wrong, and sends nothing", async () => {
    const user = userEvent.setup();
    const dialog = open({ kind: "tags", cases: ALL });
    await user.click(within(dialog).getByRole("button", { name: copy.next }));
    expect(within(dialog).getByText(form.errors.name)).toBeTruthy();
    expect(within(dialog).getByText(form.errors.businessLines)).toBeTruthy();
    // Settori are optional (owner 2026-12-16): no error for them.
    expect(within(dialog).queryByText(form.errors.industries)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: copy.save })).toBeNull();
  });

  it("from the Galleria: keeps the picked order, each client's cases where its first one was", async () => {
    const A2 = candidate("a2", "a", "Alfa");
    const Bx = candidate("bx", "b", "Beta");
    const dialog = open({ kind: "picked", cases: casesOfIds(["a1", "bx", "a2", "gone"], [A1, Bx, A2]) });
    expect(within(dialog).getByText(fill(copy.description, { n: 3 }))).toBeTruthy();
    const user = await fillStepOne(dialog);
    expect(shownGroups(dialog)).toEqual([
      ["Alfa", ["a1", "a2"]],
      ["Beta", ["bx"]],
    ]);
    await user.click(within(dialog).getByRole("button", { name: copy.save }));
    await waitFor(() => expect(createCollection).toHaveBeenCalledWith(expect.objectContaining({ caseIds: ["a1", "a2", "bx"] })));
  });

  it("from Clienti: every approved case of the ticked clients; none says so", async () => {
    expect(casesOfClients(["z", "b"], ALL).map((c) => c.id)).toEqual(["z2", "z1", "b1"]);
    const dialog = open({ kind: "picked", cases: [] });
    await fillStepOne(dialog);
    expect(within(dialog).getByRole("status").textContent).toBe(copy.noCases);
  });

  it("takes a refused field back to step 1, and says when there are too many cases", async () => {
    const dialog = open({ kind: "tags", cases: ALL });
    const user = await fillStepOne(dialog);
    createCollection.mockResolvedValueOnce({ ok: false, status: 400, error: { code: "INVALID_INPUT", message: "m", fields: ["name"] } });
    await user.click(within(dialog).getByRole("button", { name: copy.save }));
    await waitFor(() => expect(within(dialog).getByText(form.errors.name)).toBeTruthy());
    expect(within(dialog).getByLabelText(form.name)).toBeTruthy();
    cleanup();
    createCollection.mockClear();
    const many = Array.from({ length: ITEMS_MAX + 1 }, (_, i) => candidate(`m${i}`, "a", "Alfa"));
    const big = open({ kind: "picked", cases: many });
    const user2 = await fillStepOne(big);
    expect(within(big).getByRole("alert").textContent).toBe(fill(dict.library.select.tooMany, { max: ITEMS_MAX }));
    await user2.click(within(big).getByRole("button", { name: copy.save }));
    expect(createCollection).not.toHaveBeenCalled();
  });
});
