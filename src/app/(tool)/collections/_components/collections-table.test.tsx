// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/app/_lib/action-result";
import { fill, it as dict } from "@/shared/i18n/it";
import type { CollectionRow } from "./collections-table";

const refresh = vi.fn();
const push = vi.fn();
const renameCollection = vi.fn<(input: unknown) => Promise<ActionResult<{ collectionId: string; version: number; name: string }>>>();
const deleteCollection = vi.fn<(input: unknown) => Promise<ActionResult<void>>>();
const duplicateCollection = vi.fn<(input: unknown) => Promise<ActionResult<{ collectionId: string; version: number; postCopied: boolean }>>>();

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
vi.mock("../actions", () => ({
  renameCollection: (input: unknown) => renameCollection(input),
  deleteCollection: (input: unknown) => deleteCollection(input),
  duplicateCollection: (input: unknown) => duplicateCollection(input),
  createCollection: vi.fn(),
}));

const { CollectionsTable, matchesCollectionSearch, visibleCollections, DEFAULT_COLLECTION_SORT } = await import("./collections-table");
const { SEARCH_DEBOUNCE_MS } = await import("@/app/(tool)/case-studies/_components/case-studies-table");

const row = (id: string, name: string, businessLines: CollectionRow["businessLines"], industries: string[]): CollectionRow => ({
  id,
  name,
  version: 3,
  businessLines,
  industries,
  caseCount: 4,
  createdBy: "Giulia",
  updatedAt: "2026-11-10T10:00:00Z",
  updatedLabel: "10 nov, 11:00",
});
const ROWS = [row("c1", "Pitch moda", ["branding"], ["moda"]), row("c2", "Pitch food", ["video"], ["food"])];
const SECTORS = [
  { key: "moda", label: "Moda" },
  { key: "food", label: "Food" },
];
const copy = dict.collections;
const OPTIONS = { businessLines: ["branding", "video"] as const, sectors: SECTORS };
const table = (rows: readonly CollectionRow[] = ROWS) => <CollectionsTable rows={rows} options={OPTIONS} candidates={[]} />;

beforeEach(() => {
  refresh.mockReset();
  push.mockReset();
  renameCollection.mockReset();
  deleteCollection.mockReset();
  duplicateCollection.mockReset();
});
afterEach(cleanup);

/** Opens a row's "⋯" menu (owner 2026-12-14, as on Case history) and picks one of its items. */
async function pick(user: ReturnType<typeof userEvent.setup>, name: string, item: string) {
  await user.click(screen.getByRole("button", { name: fill(dict.rowMenu.label, { name }) }));
  await user.click(within(screen.getByRole("menu", { name: fill(dict.rowMenu.label, { name }) })).getByRole("menuitem", { name: item }));
}

const names = () => [...document.querySelectorAll("[data-collection-id]")].map((el) => el.getAttribute("data-collection-id"));

describe("the Raccolte list (Story 5.10a)", () => {
  it("has the same ⋯ menu as a case history row, last in the row: Rinomina, Duplica, Elimina (owner 2026-12-14)", async () => {
    const user = userEvent.setup();
    render(table());
    const first = document.querySelector('[data-collection-id="c1"]') as HTMLElement;
    const more = within(first).getByRole("button", { name: fill(dict.rowMenu.label, { name: "Pitch moda" }) });
    expect(more.closest("td")).toBe(first.querySelector("td:last-child"));
    // No separate icons in the row any more.
    expect(within(first).queryByRole("button", { name: fill(copy.rename.label, { name: "Pitch moda" }) })).toBeNull();
    await user.click(more);
    const menu = screen.getByRole("menu", { name: fill(dict.rowMenu.label, { name: "Pitch moda" }) });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([copy.rename.button, copy.duplicate.button, copy.delete.button]);
    expect(push).not.toHaveBeenCalled();
  });


  it("has Scarica and Modifica before the ⋯ menu (owner 2026-12-14); Modifica opens the editor", () => {
    render(table());
    const first = document.querySelector('[data-collection-id="c1"]') as HTMLElement;
    const download = within(first).getByRole("button", { name: fill(dict.download.collectionDownloadLabel, { name: "Pitch moda" }) });
    const edit = within(first).getByRole("link", { name: fill(copy.editLabel, { name: "Pitch moda" }) });
    const more = within(first).getByRole("button", { name: fill(dict.rowMenu.label, { name: "Pitch moda" }) });
    expect(download.textContent).toContain(dict.download.action);
    expect(edit.getAttribute("href")).toBe("/collections/c1/configurator");
    expect(download.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(edit.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows each collection's name, tags, cases and creator, linked to its detail page; no Aggiornata (owner 2026-12-14)", () => {
    render(table());
    const first = document.querySelector('[data-collection-id="c1"]') as HTMLElement;
    expect(within(first).getByRole("link", { name: fill(copy.openLabel, { name: "Pitch moda" }) }).getAttribute("href")).toBe("/collections/c1");
    expect(within(first).getByText("Branding")).toBeTruthy();
    expect(within(first).getByText("Moda")).toBeTruthy();
    expect(within(first).getByText(fill(copy.caseCount, { n: 4 }))).toBeTruthy();
    expect(within(first).queryByText("10 nov, 11:00")).toBeNull();
    expect(within(first).getByText("Giulia")).toBeTruthy();
  });

  it("has Crea raccolta on the toolbar's right, after the search, even with rows, and opens the two-step dialog", async () => {
    const user = userEvent.setup();
    render(table());
    const create = screen.getByRole("button", { name: copy.add });
    const search = screen.getByRole("searchbox", { name: copy.search.label });
    expect(create.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    await user.click(create);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(copy.create.descriptionTags)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: copy.create.next })).toBeTruthy();
  });

  it("opens the dialog from the empty card, not the Galleria", async () => {
    const user = userEvent.setup();
    render(table([]));
    expect(document.querySelector('a[href="/library"]')).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
    await user.click(screen.getByRole("button", { name: copy.emptyAction }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("searches name, tag labels and creator, accent- and case-insensitively, debounced; offers Azzera ricerca when nothing matches", async () => {
    const user = userEvent.setup();
    render(table());
    await user.type(screen.getByRole("searchbox", { name: copy.search.label }), "MODA");
    await waitFor(() => expect(names()).toEqual(["c1"]), { timeout: SEARCH_DEBOUNCE_MS * 4 });
    await user.clear(screen.getByRole("searchbox", { name: copy.search.label }));
    await user.type(screen.getByRole("searchbox", { name: copy.search.label }), "zzz");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(fill(copy.noResults, { query: "zzz" })), { timeout: SEARCH_DEBOUNCE_MS * 4 });
    await user.click(screen.getByRole("button", { name: copy.clearSearch }));
    expect(names()).toEqual(["c1", "c2"]);
    expect(matchesCollectionSearch(ROWS[1]!, "food", SECTORS)).toBe(true);
    expect(matchesCollectionSearch(ROWS[1]!, "giulia", SECTORS)).toBe(true);
    expect(matchesCollectionSearch({ ...ROWS[1]!, name: "Città" }, "citta", SECTORS)).toBe(true);
    expect(matchesCollectionSearch(ROWS[1]!, "moda", SECTORS)).toBe(false);
  });

  it("focuses the search on /", async () => {
    const user = userEvent.setup();
    render(table());
    await user.keyboard("/");
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: copy.search.label }));
  });

  it("sorts newest update first, then by a header, reversing on a second click", async () => {
    const user = userEvent.setup();
    const older = { ...row("c3", "Arte", ["branding"], ["moda"]), updatedAt: "2026-11-01T10:00:00Z", caseCount: 9 };
    const newer = { ...row("c4", "Zeta", ["video"], ["food"]), updatedAt: "2026-11-20T10:00:00Z", caseCount: 1 };
    render(table([older, newer]));
    expect(names()).toEqual(["c4", "c3"]);
    const headers = [...document.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(headers).toEqual([copy.table.columns.status, copy.table.columns.name, copy.table.columns.tags, copy.table.columns.cases, copy.table.columns.createdBy, copy.table.columns.actions]);
    await user.click(screen.getByRole("button", { name: copy.table.columns.name }));
    expect(names()).toEqual(["c3", "c4"]);
    await user.click(screen.getByRole("button", { name: copy.table.columns.name }));
    expect(names()).toEqual(["c4", "c3"]);
    await user.click(screen.getByRole("button", { name: copy.table.columns.cases }));
    expect(names()).toEqual(["c4", "c3"]);
    expect(visibleCollections([older, newer], "", DEFAULT_COLLECTION_SORT, SECTORS).map((r) => r.id)).toEqual(["c4", "c3"]);
  });

  it("sorts Creata da both ways with an unknown creator always last", async () => {
    const user = userEvent.setup();
    const anna = { ...row("c5", "Uno", ["branding"], ["moda"]), createdBy: "Anna" };
    const zoe = { ...row("c6", "Due", ["branding"], ["moda"]), createdBy: "Zoe" };
    const nobody = { ...row("c7", "Tre", ["branding"], ["moda"]), createdBy: null };
    render(table([zoe, nobody, anna]));
    await user.click(screen.getByRole("button", { name: copy.table.columns.createdBy }));
    expect(names()).toEqual(["c5", "c6", "c7"]);
    await user.click(screen.getByRole("button", { name: copy.table.columns.createdBy }));
    expect(names()).toEqual(["c6", "c5", "c7"]);
  });

  it("opens a collection from anywhere on its row, but not from its buttons", async () => {
    const user = userEvent.setup();
    render(table());
    const first = document.querySelector('[data-collection-id="c1"]') as HTMLElement;
    await user.click(within(first).getByText("Giulia"));
    expect(push).toHaveBeenCalledWith("/collections/c1");
    push.mockReset();
    await user.click(within(first).getByRole("button", { name: fill(dict.rowMenu.label, { name: "Pitch moda" }) }));
    expect(push).not.toHaveBeenCalled();
  });

  it("renames with the version, refusing an empty name", async () => {
    const user = userEvent.setup();
    renameCollection.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 4, name: "Nuovo" } });
    render(table());
    await pick(user, "Pitch moda", copy.rename.button);
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText(copy.form.name);
    await user.clear(field);
    await user.click(within(dialog).getByRole("button", { name: copy.rename.save }));
    expect(within(dialog).getByText(copy.form.errors.name)).toBeTruthy();
    expect(renameCollection).not.toHaveBeenCalled();
    await user.type(field, "Nuovo");
    await user.click(within(dialog).getByRole("button", { name: copy.rename.save }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(renameCollection).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 3, name: "Nuovo" });
  });

  it("on a stale rename says so, reads the list again and retries with the version read", async () => {
    const user = userEvent.setup();
    renameCollection.mockResolvedValueOnce({ ok: false, status: 409, error: { code: "STALE_COLLECTION", message: "m" } });
    const { rerender } = render(table());
    await pick(user, "Pitch moda", copy.rename.button);
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: copy.rename.save }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toBe(copy.stale));
    expect(refresh).toHaveBeenCalled();
    // The refresh brings the row's new version; the open dialog takes it.
    rerender(table([{ ...ROWS[0]!, version: 5 }, ROWS[1]!]));
    renameCollection.mockResolvedValueOnce({ ok: true, value: { collectionId: "c1", version: 6, name: "Pitch moda" } });
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: copy.rename.save }));
    await waitFor(() => expect(renameCollection).toHaveBeenLastCalledWith({ collectionId: "c1", expectedVersion: 5, name: "Pitch moda" }));
  });

  it("deletes after confirming", async () => {
    const user = userEvent.setup();
    deleteCollection.mockResolvedValue({ ok: true, value: undefined });
    render(table());
    await pick(user, "Pitch food", copy.delete.button);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain(fill(copy.delete.title, { name: "Pitch food" }));
    await user.click(within(dialog).getByRole("button", { name: copy.delete.cancel }));
    expect(deleteCollection).not.toHaveBeenCalled();
    await pick(user, "Pitch food", copy.delete.button);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: copy.delete.confirm }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(deleteCollection).toHaveBeenCalledWith({ collectionId: "c2" });
  });

  it("duplicates after confirming, then opens the copy's editor; Annulla copies nothing", async () => {
    const user = userEvent.setup();
    duplicateCollection.mockResolvedValue({ ok: true, value: { collectionId: "c9", version: 1, postCopied: true } });
    render(table());
    await pick(user, "Pitch moda", copy.duplicate.button);
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain(fill(copy.duplicate.title, { name: "Pitch moda" }));
    // The click on the row's button opens no collection.
    expect(push).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: copy.duplicate.cancel }));
    expect(duplicateCollection).not.toHaveBeenCalled();
    await pick(user, "Pitch moda", copy.duplicate.button);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: copy.duplicate.confirm }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/collections/c9/configurator"));
    expect(duplicateCollection).toHaveBeenCalledWith({ collectionId: "c1" });
  });

  it("keeps the dialog open with the error when the copy fails, and says so when the collection is gone", async () => {
    const user = userEvent.setup();
    duplicateCollection.mockResolvedValueOnce({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    duplicateCollection.mockResolvedValueOnce({ ok: false, status: 404, error: { code: "COLLECTION_NOT_FOUND", message: "m" } });
    render(table());
    await pick(user, "Pitch food", copy.duplicate.button);
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: copy.duplicate.confirm }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toBe(copy.duplicate.failed));
    await user.click(within(dialog).getByRole("button", { name: copy.duplicate.confirm }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toBe(copy.duplicate.gone));
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("the Editor's Raccolte (owner 2026-12-14)", () => {
  it("puts the search first, filters by the tags in use, and shows the tags over the cover in the Galleria", async () => {
    const user = userEvent.setup();
    render(<CollectionsTable rows={ROWS} options={OPTIONS} candidates={[]} view="gallery" covers={{}} editorView />);
    const toolbar = screen.getByRole("searchbox").closest("div.flex-wrap")!.parentElement!;
    expect(toolbar.firstElementChild?.contains(screen.getByRole("searchbox"))).toBe(true);
    // One unlabelled row (owner 2026-12-15): the Servizi A–Z, then the Settori A–Z.
    expect(screen.queryByText(dict.tagFilters.businessLines)).toBeNull();
    expect(screen.queryByText(dict.tagFilters.industries)).toBeNull();
    const tags = screen.getByRole("group", { name: dict.tagFilters.all });
    expect(within(tags).getAllByRole("button").map((b) => b.textContent)).toEqual(["Branding", "Video & Motion", "Food", "Moda"]);
    expect(document.querySelectorAll("[data-cover-tags]")).toHaveLength(2);
    // The Editor creates from the sidebar: no Crea raccolta on the toolbar.
    expect(screen.queryByRole("button", { name: copy.add })).toBeNull();
    await user.click(within(tags).getByRole("button", { name: "Video & Motion" }));
    expect([...document.querySelectorAll("li[data-collection-id]")].map((li) => li.getAttribute("data-collection-id"))).toEqual(["c2"]);
    // With Video picked, only the industries that still find a raccolta.
    expect(within(tags).getAllByRole("button").map((b) => b.textContent)).toEqual(["Branding", "Video & Motion", "Food"]);
  });

  it("gives everyone else the tag filters too (owner 2026-12-15), and the tags over every cover", () => {
    render(<CollectionsTable rows={ROWS} options={OPTIONS} candidates={[]} view="gallery" covers={{}} />);
    expect(document.querySelector("[data-tag-facets]")).not.toBeNull();
    expect(document.querySelectorAll("[data-cover-tags]")).toHaveLength(2);
  });
});

describe("opened from the sidebar's + Nuova raccolta (owner 2026-12-14)", () => {
  it("starts with the create dialog open", () => {
    render(<CollectionsTable rows={ROWS} options={OPTIONS} candidates={[]} editorView startCreating />);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("a Galleria card's actions (owner 2026-12-14)", () => {
  it("puts Scarica and Modifica on the left and the ⋯ menu last, pushed right", () => {
    render(<CollectionsTable rows={ROWS} options={OPTIONS} candidates={[]} view="gallery" covers={{}} />);
    const card = document.querySelector('li[data-collection-id="c1"]')!;
    const edit = within(card as HTMLElement).getByRole("link", { name: fill(copy.editLabel, { name: "Pitch moda" }) });
    const bar = edit.parentElement!;
    expect(bar.className).not.toContain("justify-end");
    const last = bar.lastElementChild as HTMLElement;
    expect(last.className).toContain("ml-auto");
    expect(within(last).getByRole("button", { name: fill(dict.rowMenu.label, { name: "Pitch moda" }) })).toBeTruthy();
    expect(bar.firstElementChild!.textContent).toContain(dict.download.action);
  });
});
