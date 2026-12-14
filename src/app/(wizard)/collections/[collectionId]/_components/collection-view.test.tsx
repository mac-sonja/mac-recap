// @vitest-environment happy-dom
// Story 5.10a: one collection in the configurator's file view, arranged from Pagine. Story 5.11a:
// its own text edits and hidden pages. Every change waits for Salva (owner 2026-12-01).
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildCollectionPostDocument, type DocumentElement, type Page } from "@/modules/generation";
import {
  BRAND_INTRO,
  BRAND_INTRO_KEY,
  BRAND_OUTRO,
  BRAND_PART_ID,
  BRAND_PART_KEY,
  BRAND_TITLE_ELEMENT_ID,
  CASE_TEMPLATE,
  CLIENT_TEMPLATE,
  FORMAT_IDS,
  starterPages,
  TEMPLATE_TEXT_KEYS,
  type BoundValues,
  type FormatId,
} from "@/modules/rendering";
import { GENERATING_REFRESH_MS } from "@/shared/case-status";
import { fill, it as dict } from "@/shared/i18n/it";
import { collectionSegments, NO_EDITS, NO_POST, POST_GENERATING_LIMIT_MS, type CollectionGroup, type PartPages, type ViewEdits, type ViewPost } from "./collection-file";
import type { CollectionActions } from "./collection-view";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const { refresh, push } = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));

const { requestCollectionExport, getCollectionExportStatus } = vi.hoisted(() => ({ requestCollectionExport: vi.fn(), getCollectionExportStatus: vi.fn() }));
vi.mock("@/app/(wizard)/collections/[collectionId]/actions", () => ({ prepareCollectionExport: requestCollectionExport, getCollectionExportStatus }));
vi.mock("@/app/_lib/browser-export/browser-download", () => ({ startBrowserFile: () => "browser-1", pollBrowserFile: () => ({ kind: "pending" }) }));

const { CollectionView } = await import("./collection-view");

const VALUES: BoundValues = {
  client: { name: "Lumen Srl", sector: "Moda", description: "Lampade.", logoUrl: null, results: [], testimonial: null },
  case: { name: "", title: "", year: 2026, services: [], results: [], testimonial: null },
};
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const formats = (template: string, kind: "case_history" | "client_intro", tag: string) =>
  Object.fromEntries(
    FORMAT_IDS.map((id) => [
      id,
      starterPages(template, kind, id, {
        newId,
        texts: Object.fromEntries([...TEMPLATE_TEXT_KEYS, "introHead", "outroHead"].map((k) => [k, `${tag} ${k}`])),
        images: [],
        // The client's closing page needs a result row.
        resultRows: 1,
        hasTestimonial: false,
      }),
    ]),
  ) as Record<FormatId, Page[]>;
const casePart = (tag: string): PartPages => ({ template: CASE_TEMPLATE, formats: formats(CASE_TEMPLATE, "case_history", tag), values: VALUES });
const introPart = (): PartPages => ({ template: CLIENT_TEMPLATE, formats: formats(CLIENT_TEMPLATE, "client_intro", "intro"), values: VALUES });

const GROUPS: CollectionGroup[] = [
  {
    clientId: "client-a",
    clientName: "Alfa",
    intro: introPart(),
    cases: [
      { caseId: "a1", name: "Caso A1", code: "ALF-2026-01", part: casePart("A1") },
      { caseId: "a2", name: "Caso A2", code: "ALF-2026-02", part: casePart("A2") },
    ],
  },
  { clientId: "client-b", clientName: "Beta", intro: null, cases: [{ caseId: "b1", name: "Caso B1", code: "BET-2026-01", part: null }] },
];

const write = (caseIds: string[], version = 8) => ({ ok: true as const, value: { collectionId: "c1", version, caseIds } });
const actions = {
  moveGroup: vi.fn<CollectionActions["moveGroup"]>(),
  moveItem: vi.fn<CollectionActions["moveItem"]>(),
  addItems: vi.fn<CollectionActions["addItems"]>(),
  removeItems: vi.fn<CollectionActions["removeItems"]>(),
  retag: vi.fn<CollectionActions["retag"]>(),
  setText: vi.fn<CollectionActions["setText"]>(),
  restoreText: vi.fn<CollectionActions["restoreText"]>(),
  setPageHidden: vi.fn<CollectionActions["setPageHidden"]>(),
  setPageOrder: vi.fn<CollectionActions["setPageOrder"]>(),
  requestPost: vi.fn<CollectionActions["requestPost"]>(),
  approve: vi.fn<CollectionActions["approve"]>(),
};

function view(groups: CollectionGroup[] = GROUPS, version = 7, exportCounts = { available: 2, unavailable: 1 }, edits: ViewEdits = NO_EDITS, post: ViewPost = NO_POST) {
  return (
    <CollectionView
      key={version}
      id="c1"
      name="Pitch moda"
      version={version}
      tags={{ businessLines: ["branding"], industries: ["moda"] }}
      groups={groups}
      edits={edits}
      assets={{}}
      candidates={[
        { id: "x1", name: "Caso X1", code: "XX-2026-01", clientName: "Xeno", clientCode: "XEN", businessLines: ["video"], industry: "food" },
        { id: "b2", name: "Caso B2", code: "BET-2026-02", clientName: "Beta", clientCode: "BET", businessLines: ["branding"], industry: "food" },
      ]}
      tagOptions={{ businessLines: ["branding", "video"], sectors: [{ key: "moda", label: "Moda" }, { key: "food", label: "Food" }] }}
      actions={actions}
      exportCounts={exportCounts}
      post={post}
      approved={false}
      autosaveDelay={AUTOSAVE}
    />
  );
}
const renderView = (groups: CollectionGroup[] = GROUPS) => render(view(groups));
const groupOrder = () => [...pagine().querySelectorAll("[data-group]")].map((el) => el.getAttribute("data-group"));

const pagine = () => screen.getByRole("complementary", { name: dict.collection.pages.label });
const copy = dict.collection;
/** The autosave's delay here: long, so it runs only when a test moves the clock with `pressSave`. */
const AUTOSAVE = 60_000;
/** The top bar's save state: `saved`, `pending` (a change waits) or `saving`. */
const saveState = () => document.querySelector("[data-save-state]")!.getAttribute("data-save-state");
/** Lets the autosave run (owner 2026-12-14: no Salva any more) and its writes finish. */
// Callers still pass their user, from when this pressed Salva; it is not needed any more.
const pressSave = async (...args: [ReturnType<typeof userEvent.setup>?]) => {
  void args;
  await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE));
  await act(async () => {});
};
const calls = () => Object.values(actions).reduce((n, action) => n + action.mock.calls.length, 0);

beforeEach(() => {
  refresh.mockReset();
  push.mockReset();
  window.sessionStorage.clear();
  for (const action of Object.values(actions)) action.mockReset();
});
// The clock runs on its own (user events need it) but the autosave waits for `pressSave`.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("a collection's page (Story 5.10a)", () => {
  it("shows its name, the client's intro and closing around 2 cases, and a case with no approved revision", () => {
    renderView();
    expect(screen.getByRole("heading", { name: "Pitch moda" })).toBeTruthy();
    // RECAP-97: the tags stay behind Modifica tag; no chips in the header, however many there are.
    expect(screen.queryByRole("list", { name: copy.tags.label })).toBeNull();
    expect(screen.getByRole("button", { name: copy.tags.edit })).toBeTruthy();
    const canvas = screen.getByRole("region", { name: dict.configurator.canvas.label });
    const headings = [...canvas.querySelectorAll("[data-canvas-group]")].map((el) => el.getAttribute("data-canvas-group"));
    // MAC's intro opens the file and its outro closes it, once.
    expect(headings).toEqual(["brand_intro", "client_intro:client-a", "case:a1", "case:a2", "client_closing:client-a", "case:b1", "brand_outro"]);
    expect(within(canvas).getByText(copy.canvas.brandIntro)).toBeTruthy();
    expect(within(canvas).getByText(fill(copy.canvas.intro, { client: "Alfa" }))).toBeTruthy();
    // Read-only: no bin, no Aggiungi pagina, nothing typed in.
    expect(canvas.querySelector("[data-delete-page]")).toBeNull();
    expect(canvas.querySelector("[data-add-page]")).toBeNull();
    expect(canvas.querySelector("[contenteditable]")).toBeNull();
    // Pagine: locked intro and closing rows, and the unavailable case greyed.
    const panel = pagine();
    const locked = [...panel.querySelectorAll("[data-locked]")];
    expect(locked.map((el) => el.getAttribute("data-locked"))).toEqual(["brand_intro", "client_intro:client-a", "client_closing:client-a", "brand_outro"]);
    expect(locked.map((el) => el.querySelector(".lucide-lock")?.parentElement?.textContent)).toEqual([
      copy.pages.brandIntro,
      copy.pages.intro,
      copy.pages.closing,
      copy.pages.brandOutro,
    ]);
    const unavailable = panel.querySelector('[data-row="case:b1"]')!;
    expect(unavailable.hasAttribute("data-unavailable")).toBe(true);
    expect(within(unavailable as HTMLElement).getByText(copy.pages.unavailable)).toBeTruthy();
  });

  it("moves a group with its menu and saves it with the version", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"]));
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
    // Shown at once, written only on Salva.
    expect(groupOrder()).toEqual(["client-b", "client-a"]);
    expect(actions.moveGroup).not.toHaveBeenCalled();
    expect(screen.getByText(copy.save.unsaved)).toBeTruthy();
    await pressSave(user);
    expect(actions.moveGroup).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, clientId: "client-b", to: 0 });
    expect(groupOrder()).toEqual(["client-b", "client-a"]);
        expect(saveState()).toBe("saved");
    expect(saveState()).toBe("saved");
  });

  it("shows Salvato while nothing is unsaved, and writes nothing then", async () => {
    const user = userEvent.setup();
    renderView();
    expect(saveState()).toBe("saved");
    expect(saveState()).toBe("saved");
    await pressSave(user);
    expect(calls()).toBe(0);
  });

  it("moves a case within its group, each save naming the version the last one returned", async () => {
    const user = userEvent.setup();
    actions.moveItem.mockResolvedValueOnce(write(["a2", "a1", "b1"], 8)).mockResolvedValueOnce(write(["a1", "a2", "b1"], 9));
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A1" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveDown }));
    // Sposta su is offered on the first row only as inactive.
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A2" }) }));
    expect(screen.getByRole("menuitem", { name: copy.pages.moveUp }).getAttribute("aria-disabled")).toBe("true");
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveDown }));
    expect(actions.moveItem).not.toHaveBeenCalled();
    await pressSave(user);
    expect(actions.moveItem.mock.calls).toEqual([
      [{ collectionId: "c1", expectedVersion: 7, caseId: "a1", to: 1 }],
      [{ collectionId: "c1", expectedVersion: 8, caseId: "a2", to: 1 }],
    ]);
  });

  it("puts the order back on a failed save and says so", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
    await pressSave(user);
    await waitFor(() => expect(screen.getByRole("status", { hidden: false }).textContent).toBe(copy.orderFailed));
    expect(refresh).toHaveBeenCalled();
    expect(saveState()).toBe("saved");
    const order = [...pagine().querySelectorAll("[data-group]")].map((el) => el.getAttribute("data-group"));
    expect(order).toEqual(["client-a", "client-b"]);
  });

  it("reads the page again on a stale move, and the retry names the version read", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValueOnce({ ok: false, status: 409, error: { code: "STALE_COLLECTION", message: "m" } }).mockResolvedValueOnce(write(["b1", "a1", "a2"], 10));
    const { rerender } = renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
    await pressSave(user);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.getByRole("status").textContent).toBe(dict.collections.stale);
    expect(groupOrder()).toEqual(["client-a", "client-b"]);
    // The refresh hands the page the version the server holds now.
    rerender(view(GROUPS, 9));
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
    await pressSave(user);
    await waitFor(() => expect(actions.moveGroup).toHaveBeenLastCalledWith({ collectionId: "c1", expectedVersion: 9, clientId: "client-b", to: 0 }));
  });

  it("stops Salva at a refused write: what got written stays, the rest is dropped, the page is read again", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.moveItem.mockResolvedValue({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A1" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveDown }));
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveDown }));
    await pressSave(user);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.orderFailed));
    expect(actions.moveGroup).toHaveBeenCalledTimes(1);
    expect(actions.moveItem).toHaveBeenCalledExactlyOnceWith({ collectionId: "c1", expectedVersion: 8, caseId: "a1", to: 1 });
    expect(refresh).toHaveBeenCalled();
    // The first move was written: it stays; the refused one is undone, the third never written.
    expect(groupOrder()).toEqual(["client-b", "client-a"]);
    const cases = [...pagine().querySelectorAll('[data-group="client-a"] [data-row^="case:"]')].map((el) => el.getAttribute("data-row"));
    expect(cases).toEqual(["case:a1", "case:a2"]);
    expect(saveState()).toBe("saved");
  });

  it("refuses a case dropped on another client's group, and says why", async () => {
    renderView();
    const source = pagine().querySelector<HTMLElement>('[data-row="case:a1"]')!;
    const target = pagine().querySelector<HTMLElement>('[data-row="case:b1"]')!.closest("li")!;
    const data = new DataTransfer();
    await act(async () => {
      source.dispatchEvent(Object.assign(new Event("dragstart", { bubbles: true }), { dataTransfer: data }));
    });
    const over = Object.assign(new Event("dragover", { bubbles: true, cancelable: true }), { dataTransfer: data });
    await act(async () => {
      target.dispatchEvent(over);
    });
    // Taken, so the drop fires and can say why it's refused.
    expect(over.defaultPrevented).toBe(true);
    await act(async () => {
      target.dispatchEvent(Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { dataTransfer: data }));
    });
    expect(screen.getByRole("status").textContent).toBe(copy.pages.otherGroup);
    expect(actions.moveItem).not.toHaveBeenCalled();
  });

  it("moves with Alt+↓ from the keyboard", async () => {
    actions.moveItem.mockResolvedValue(write(["a2", "a1", "b1"]));
    renderView();
    const row = pagine().querySelector<HTMLElement>('[data-row="case:a1"]')!;
    row.focus();
    await act(async () => {
      row.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
    });
    expect(actions.moveItem).not.toHaveBeenCalled();
    await pressSave(userEvent.setup());
    expect(actions.moveItem).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, caseId: "a1", to: 1 });
  });

  it("removes a case after confirming, then reads the page again", async () => {
    const user = userEvent.setup();
    actions.removeItems.mockResolvedValue(write(["a1", "b1"]));
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A2" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.remove }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain(fill(copy.remove.title, { name: "Caso A2" }));
    await user.click(within(dialog).getByRole("button", { name: copy.remove.confirm }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(actions.removeItems).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, caseIds: ["a2"] });
  });

  it("keeps the remove dialog open on Annulla while the removal runs", async () => {
    const user = userEvent.setup();
    let done: (value: Awaited<ReturnType<CollectionActions["removeItems"]>>) => void = () => {};
    actions.removeItems.mockImplementation(() => new Promise((resolve) => (done = resolve)));
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A2" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.remove }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: copy.remove.confirm }));
    await waitFor(() => expect(actions.removeItems).toHaveBeenCalled());
    await user.click(within(dialog).getByRole("button", { name: copy.remove.cancel }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    await act(async () => done(write(["a1", "b1"])));
  });

  it("refuses removing the last case", async () => {
    const user = userEvent.setup();
    renderView([{ clientId: "client-a", clientName: "Alfa", intro: null, cases: [{ caseId: "a1", name: "Caso A1", code: "ALF-2026-01", part: casePart("A1") }] }]);
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A1" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.remove }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(copy.remove.last);
    expect(actions.removeItems).not.toHaveBeenCalled();
  });

  it("adds cases, those matching the tags listed first", async () => {
    const user = userEvent.setup();
    actions.addItems.mockResolvedValue(write(["a1", "a2", "b1", "b2"]));
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: copy.add.button }));
    const dialog = await screen.findByRole("dialog");
    const names = [...dialog.querySelectorAll("[data-candidate]")].map((el) => el.getAttribute("data-candidate"));
    expect(names).toEqual(["b2", "x1"]);
    await user.type(within(dialog).getByRole("searchbox"), "xeno");
    expect([...dialog.querySelectorAll("[data-candidate]")].map((el) => el.getAttribute("data-candidate"))).toEqual(["x1"]);
    await user.clear(within(dialog).getByRole("searchbox"));
    await user.click(within(dialog).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }));
    await user.click(within(dialog).getByRole("button", { name: copy.add.confirm }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(actions.addItems).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, caseIds: ["b2"] });
  });

  it("says when a collection is full", async () => {
    const user = userEvent.setup();
    actions.addItems.mockResolvedValue({ ok: false, status: 409, error: { code: "COLLECTION_FULL", message: "m" } });
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: copy.add.button }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }));
    expect(within(dialog).getByText(copy.add.pickedOne)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: copy.add.confirm }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toBe(copy.add.full));
  });

  it("says the tags weren't saved when a refusal names no field, and reads the page again when stale", async () => {
    const user = userEvent.setup();
    actions.retag.mockResolvedValueOnce({ ok: false, status: 400, error: { code: "INVALID_INPUT", message: "m", fields: ["collectionId"] } });
    renderView();
    await user.click(screen.getByRole("button", { name: copy.tags.edit }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: copy.tags.save }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toBe(copy.tags.failed));
    actions.retag.mockResolvedValueOnce({ ok: false, status: 409, error: { code: "STALE_COLLECTION", message: "m" } });
    await user.click(within(dialog).getByRole("button", { name: copy.tags.save }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toBe(dict.collections.stale));
    expect(refresh).toHaveBeenCalled();
  });

  it("edits the tags with the version", async () => {
    const user = userEvent.setup();
    actions.retag.mockResolvedValue({ ok: true, value: { version: 8, tags: { businessLines: ["branding", "video"], industries: ["moda"] } } });
    renderView();
    await user.click(screen.getByRole("button", { name: copy.tags.edit }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Video & Motion" }));
    await user.click(within(dialog).getByRole("button", { name: copy.tags.save }));
    await waitFor(() => expect(actions.retag).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, businessLines: ["branding", "video"], industries: ["moda"] }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Reopened, the dialog shows the saved tags.
    await user.click(screen.getByRole("button", { name: copy.tags.edit }));
    const reopened = await screen.findByRole("dialog");
    expect(within(reopened).getByRole("button", { name: "Video & Motion" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("a collection's own edits (Story 5.11a)", () => {
  const F = "presentazione_16_9";
  const edited = (version = 8) => ({ ok: true as const, value: { collectionId: "c1", version } });
  /** Case A1's first page shown (its own intro pages are left out: client A wraps it). */
  const a1Page = () => collectionSegments(GROUPS, F).find((s) => s.key === "case:a1")!.entries[0]!;
  const texts = (page: Page) => {
    const out: DocumentElement[] = [];
    const walk = (els: readonly DocumentElement[]) => {
      for (const el of els) {
        out.push(el);
        if (el.type === "text_group" || el.type === "row") walk(el.items);
      }
    };
    for (const b of page.blocks) walk(b.elements);
    return out;
  };
  const freeText = (page: Page) => texts(page).find((el) => el.type === "text" && el.text !== undefined && el.text !== "")! as Extract<DocumentElement, { type: "text" }>;
  const node = (shownKey: string, elementId: string) => document.querySelector<HTMLElement>(`[data-canvas-page="${shownKey}"] [data-element-id="${elementId}"]`)!;
  const canvas = () => screen.getByRole("region", { name: dict.configurator.canvas.label });
  const edits = dict.collection.edits;
  const openRun = async (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(within(pagine()).getByRole("button", { name: fill(edits.pagesOf, { name }) }));
  const hideButton = (name: string) => within(pagine()).getByRole("button", { name: fill(edits.hidePage, { name }) });
  const showButton = (name: string) => within(pagine()).getByRole("button", { name: fill(edits.restorePage, { name }) });

  it("double-click a free text, type, leave it: shown and marked at once, written on Salva, the case's pages untouched", async () => {
    const user = userEvent.setup();
    actions.setText.mockResolvedValue(edited());
    renderView();
    const { page, pageKey } = a1Page();
    const el = freeText(page);
    const original = el.text;
    fireEvent.doubleClick(node(page.pageKey, el.elementId));
    const typing = node(page.pageKey, el.elementId);
    expect(typing.getAttribute("contenteditable")).toBe("plaintext-only");
    typing.textContent = "Parole della raccolta";
    fireEvent.input(typing);
    fireEvent.focusOut(typing);
    expect(node(page.pageKey, el.elementId).textContent).toContain("Parole della raccolta");
    expect(screen.getByText(copy.save.unsaved)).toBeTruthy();
    await act(async () => {});
    expect(actions.setText).not.toHaveBeenCalled();
    await pressSave(user);
    await waitFor(() =>
      expect(actions.setText).toHaveBeenCalledWith({
        collectionId: "c1",
        expectedVersion: 7,
        part: { kind: "case", id: "a1" },
        formatId: F,
        pageKey,
        elementId: el.elementId,
        text: "Parole della raccolta",
      }),
    );
    expect(node(page.pageKey, el.elementId).textContent).toContain("Parole della raccolta");
    expect(canvas().querySelector(`[data-text-mark="${el.elementId}"]`)?.textContent).toContain(edits.edited);
    // The revision's own page is never changed.
    expect(GROUPS[0]!.cases[0]!.part!.formats[F].find((p) => p.pageKey === pageKey)!.blocks).toEqual(page.blocks.map((b) => b));
    expect(freeText(GROUPS[0]!.cases[0]!.part!.formats[F].find((p) => p.pageKey === pageKey)!).text).toBe(original);
  });

  it("Enter on a one-line text ends it", async () => {
    actions.setText.mockResolvedValue(edited());
    renderView();
    const { page } = a1Page();
    const el = freeText(page);
    fireEvent.doubleClick(node(page.pageKey, el.elementId));
    const typing = node(page.pageKey, el.elementId);
    typing.textContent = "Una riga";
    fireEvent.input(typing);
    fireEvent.keyDown(typing, { key: "Enter" });
    await pressSave(userEvent.setup());
    await waitFor(() => expect(actions.setText).toHaveBeenCalledWith(expect.objectContaining({ text: "Una riga" })));
  });

  it("opens nothing on a client or case field", async () => {
    renderView();
    const segments = collectionSegments(GROUPS, F);
    const bound = segments
      .flatMap((s) => s.pages.map((page) => ({ page, el: texts(page).find((x) => x.type === "text" && (x.binding !== undefined || x.bindings !== undefined)) })))
      .find((x) => x.el !== undefined)!;
    fireEvent.doubleClick(node(bound.page.pageKey, bound.el!.elementId));
    expect(canvas().querySelector("[contenteditable]")).toBeNull();
  });

  it("refuses a text over the document's limit, saving nothing", async () => {
    renderView();
    const { page } = a1Page();
    const el = freeText(page);
    fireEvent.doubleClick(node(page.pageKey, el.elementId));
    const typing = node(page.pageKey, el.elementId);
    typing.textContent = "x".repeat(5001);
    fireEvent.input(typing);
    fireEvent.focusOut(typing);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(fill(edits.textTooLong, { max: 5000 })));
    expect(saveState()).toBe("saved");
    expect(actions.setText).not.toHaveBeenCalled();
  });

  it("puts the text back when Salva fails, and reads the page again", async () => {
    actions.setText.mockResolvedValue({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    renderView();
    const { page } = a1Page();
    const el = freeText(page);
    fireEvent.doubleClick(node(page.pageKey, el.elementId));
    const typing = node(page.pageKey, el.elementId);
    typing.textContent = "Persa";
    fireEvent.input(typing);
    fireEvent.focusOut(typing);
    await pressSave(userEvent.setup());
    expect(refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(edits.textFailed));
    expect(node(page.pageKey, el.elementId).textContent).not.toContain("Persa");
    expect(canvas().querySelector("[data-text-mark]")).toBeNull();
  });

  it("Ripristina testo originale removes the edit", async () => {
    const user = userEvent.setup();
    actions.restoreText.mockResolvedValue(edited());
    const { page, pageKey } = a1Page();
    const el = freeText(page);
    const saved: ViewEdits = { ...NO_EDITS, texts: [{ partKey: "case:a1", formatId: F, pageKey, elementId: el.elementId, text: "Mia", originalChanged: false }] };
    render(view(GROUPS, 7, undefined, saved));
    expect(node(page.pageKey, el.elementId).textContent).toContain("Mia");
    await user.click(within(canvas()).getByRole("button", { name: edits.restoreText }));
    expect(canvas().querySelector("[data-text-mark]")).toBeNull();
    expect(actions.restoreText).not.toHaveBeenCalled();
    await pressSave(user);
    expect(actions.restoreText).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, part: { kind: "case", id: "a1" }, formatId: F, pageKey, elementId: el.elementId });
    await waitFor(() => expect(canvas().querySelector("[data-text-mark]")).toBeNull());
    expect(node(page.pageKey, el.elementId).textContent).toContain(el.text!.slice(0, 5));
  });

  it("keeps its words when the original changed, shows the original and can use it", async () => {
    const user = userEvent.setup();
    actions.restoreText.mockResolvedValue(edited());
    const { page, pageKey } = a1Page();
    const el = freeText(page);
    const saved: ViewEdits = { ...NO_EDITS, texts: [{ partKey: "case:a1", formatId: F, pageKey, elementId: el.elementId, text: "Mia", originalChanged: true }] };
    render(view(GROUPS, 7, undefined, saved));
    expect(node(page.pageKey, el.elementId).textContent).toContain("Mia");
    const mark = canvas().querySelector<HTMLElement>(`[data-text-mark="${el.elementId}"]`)!;
    expect(mark.textContent).toContain(edits.originalChanged);
    await user.click(within(mark).getByRole("button", { name: edits.showOriginal }));
    expect(within(mark).getByRole("note").textContent).toContain(el.text!);
    await user.click(within(mark).getByRole("button", { name: edits.useOriginal }));
    await pressSave(user);
    expect(actions.restoreText).toHaveBeenCalledWith(expect.objectContaining({ part: { kind: "case", id: "a1" }, pageKey, elementId: el.elementId }));
  });

  it("hides a page from Pagine with its eye: gone from the canvas (no strip), faded in Pagine with Mostra, written on Salva", async () => {
    const user = userEvent.setup();
    actions.setPageHidden.mockResolvedValueOnce(edited(8)).mockResolvedValueOnce(edited(9));
    renderView();
    const { page, pageKey } = a1Page();
    await openRun(user, "Caso A1");
    const eye = hideButton(page.name);
    expect(eye.getAttribute("aria-pressed")).toBe("false");
    expect(eye.querySelector(".lucide-eye")).toBeTruthy();
    await user.click(eye);
    expect(canvas().querySelector(`[data-canvas-page="${page.pageKey}"]`)).toBeNull();
    // Nothing in its place on the canvas.
    expect(canvas().querySelector("[data-hidden-page]")).toBeNull();
    expect(within(canvas()).queryByRole("button", { name: fill(edits.restorePage, { name: page.name }) })).toBeNull();
    // Still in Pagine, faded, with Mostra.
    const row = pagine().querySelector<HTMLElement>(`[data-page-row="${pageKey}"]`)!;
    expect(row.hasAttribute("data-hidden")).toBe(true);
    expect(row.className).toContain("opacity-50");
    expect(row.textContent).toContain(edits.hiddenRow);
    const shown = showButton(page.name);
    expect(shown.getAttribute("aria-pressed")).toBe("true");
    expect(shown.querySelector(".lucide-eye-off")).toBeTruthy();
    expect(actions.setPageHidden).not.toHaveBeenCalled();
    await pressSave(user);
    expect(actions.setPageHidden).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, part: { kind: "case", id: "a1" }, formatId: F, pageKey, hidden: true });
    await user.click(showButton(page.name));
    expect(canvas().querySelector(`[data-canvas-page="${page.pageKey}"]`)).toBeTruthy();
    expect(pagine().querySelector(`[data-page-row="${pageKey}"]`)!.hasAttribute("data-hidden")).toBe(false);
    await pressSave(user);
    expect(actions.setPageHidden).toHaveBeenLastCalledWith({ collectionId: "c1", expectedVersion: 8, part: { kind: "case", id: "a1" }, formatId: F, pageKey, hidden: false });
  });

  it("has no page moves: no menu, no drag, Alt+↓ does nothing", async () => {
    const user = userEvent.setup();
    renderView();
    const run = collectionSegments(GROUPS, F).find((s) => s.key === "case:a1")!;
    await openRun(user, "Caso A1");
    const row = pagine().querySelector<HTMLElement>(`[data-page-row="${run.entries[0]!.pageKey}"]`)!;
    const item = row.closest("li")!;
    expect(item.querySelector('[aria-haspopup="menu"]')).toBeNull();
    expect(item.querySelectorAll("button")).toHaveLength(2);
    expect(row.getAttribute("draggable")).toBeNull();
    expect(row.hasAttribute("aria-keyshortcuts")).toBe(false);
    row.focus();
    await act(async () => {
      row.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
    });
    const keys = [...pagine().querySelectorAll("[data-page-row]")].map((el) => el.getAttribute("data-page-row"));
    expect(keys).toEqual(run.entries.map((e) => e.pageKey));
    expect(saveState()).toBe("saved");
    expect(calls()).toBe(0);
  });

  it("keeps a run whose pages are all hidden in Pagine, so Mostra can bring them back", async () => {
    const user = userEvent.setup();
    const intro = collectionSegments(GROUPS, F).find((s) => s.key === "client_intro:client-a")!;
    const saved: ViewEdits = { ...NO_EDITS, hidden: intro.entries.map((e) => ({ partKey: "client_intro:client-a", formatId: F, pageKey: e.pageKey })) };
    render(view(GROUPS, 7, undefined, saved));
    expect(canvas().querySelector('[data-canvas-group="client_intro:client-a"]')).toBeNull();
    expect(pagine().querySelector('[data-locked="client_intro:client-a"]')).toBeTruthy();
    await openRun(user, copy.pages.intro);
    expect(pagine().querySelector(`[data-page-row="${intro.entries[0]!.pageKey}"]`)!.hasAttribute("data-hidden")).toBe(true);
  });

  it("hides a client intro page like any other", async () => {
    const user = userEvent.setup();
    actions.setPageHidden.mockResolvedValue(edited());
    renderView();
    const intro = collectionSegments(GROUPS, F).find((s) => s.key === "client_intro:client-a")!.entries[0]!;
    await openRun(user, copy.pages.intro);
    await user.click(hideButton(intro.page.name));
    await pressSave(user);
    expect(actions.setPageHidden).toHaveBeenCalledWith(expect.objectContaining({ part: { kind: "client_intro", id: "client-a" }, pageKey: intro.pageKey, hidden: true }));
  });

  it("refuses to hide a part's last page", async () => {
    const user = userEvent.setup();
    const run = collectionSegments(GROUPS, F).find((s) => s.key === "case:a1")!;
    const [last, ...others] = run.entries;
    // A1's own intro pages aren't shown here: hide every other page of the part too.
    const allKeys = GROUPS[0]!.cases[0]!.part!.formats[F].map((p) => p.pageKey).filter((k) => k !== last!.pageKey);
    const saved: ViewEdits = { ...NO_EDITS, hidden: allKeys.map((pageKey) => ({ partKey: "case:a1", formatId: F, pageKey })) };
    expect(others.length).toBeGreaterThan(0);
    render(view(GROUPS, 7, undefined, saved));
    await openRun(user, "Caso A1");
    await user.click(hideButton(last!.page.name));
    expect(screen.getByRole("status").textContent).toBe(edits.lastPage);
    expect(saveState()).toBe("saved");
    expect(actions.setPageHidden).not.toHaveBeenCalled();
  });

  /** Opens A1's first free text, types `words`, and returns it (still open). */
  const typeIn = (words: string) => {
    const { page } = a1Page();
    const el = freeText(page);
    fireEvent.doubleClick(node(page.pageKey, el.elementId));
    const typing = node(page.pageKey, el.elementId);
    typing.textContent = words;
    fireEvent.input(typing);
    return { typing, el, page };
  };

  it("reads the pages again when an edit is refused on out-of-date pages", async () => {
    actions.setText.mockResolvedValue({ ok: false, status: 409, error: { code: "TEXT_NOT_EDITABLE", message: "m" } });
    renderView();
    const { typing } = typeIn("Altro");
    fireEvent.focusOut(typing);
    await pressSave(userEvent.setup());
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(edits.notEditable));
    expect(refresh).toHaveBeenCalled();
    expect(canvas().querySelector("[data-text-mark]")).toBeNull();
  });

  it("saves the open text before switching format or Anteprima, in the format it was typed in", async () => {
    const user = userEvent.setup();
    actions.setText.mockResolvedValue(edited());
    renderView();
    typeIn("Prima del cambio");
    await user.click(screen.getByRole("button", { name: /Carosello/ }));
    await pressSave(user);
    await waitFor(() => expect(actions.setText).toHaveBeenCalledTimes(1));
    expect(actions.setText).toHaveBeenCalledWith(expect.objectContaining({ formatId: F, text: "Prima del cambio" }));
    actions.setText.mockClear();
    await user.click(screen.getByRole("button", { name: /Presentazione/ }));
    typeIn("Prima di Anteprima");
    await user.click(screen.getByRole("button", { name: dict.configurator.preview.enter }));
    await pressSave(user);
    await waitFor(() => expect(actions.setText).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ formatId: F, text: "Prima di Anteprima" })));
  });

  it("normalises the typed words and never saves blank ones", async () => {
    actions.setText.mockResolvedValue(edited());
    renderView();
    const blank = typeIn(" \u00a0\n ");
    fireEvent.focusOut(blank.typing);
    await act(async () => {});
    expect(saveState()).toBe("saved");
    expect(actions.setText).not.toHaveBeenCalled();
    expect(node(blank.page.pageKey, blank.el.elementId).textContent).toContain(blank.el.text!.slice(0, 5));
    const words = typeIn("Due\u00a0parole \n");
    fireEvent.focusOut(words.typing);
    await pressSave(userEvent.setup());
    await waitFor(() => expect(actions.setText).toHaveBeenCalledWith(expect.objectContaining({ text: "Due parole" })));
  });

  it("saves an edit whose original changed again with the same words, clearing the mark", async () => {
    actions.setText.mockResolvedValue(edited());
    const { page, pageKey } = a1Page();
    const el = freeText(page);
    const saved: ViewEdits = { ...NO_EDITS, texts: [{ partKey: "case:a1", formatId: F, pageKey, elementId: el.elementId, text: "Mia", originalChanged: true }] };
    render(view(GROUPS, 7, undefined, saved));
    fireEvent.doubleClick(node(page.pageKey, el.elementId));
    fireEvent.focusOut(node(page.pageKey, el.elementId));
    await pressSave(userEvent.setup());
    await waitFor(() => expect(actions.setText).toHaveBeenCalledWith(expect.objectContaining({ elementId: el.elementId, text: "Mia" })));
    expect(canvas().querySelector(`[data-text-mark="${el.elementId}"]`)?.textContent).toContain(edits.edited);
  });

  it("opens MAC's \"Our projects\" title for typing and saves it in the collection as MAC's part; MAC's other texts open nothing", async () => {
    actions.setText.mockResolvedValue(edited());
    renderView();
    const intro = `brand_intro|${BRAND_INTRO_KEY}`;
    const title = node(intro, BRAND_TITLE_ELEMENT_ID);
    expect(title.textContent).toBe("Our projects");
    // A fixed MAC text (the company's name) is not an element: nothing opens.
    fireEvent.doubleClick(canvas().querySelector<HTMLElement>(`[data-canvas-page="${intro}"] .mr-brand-name`)!);
    expect(canvas().querySelector("[contenteditable]")).toBeNull();
    fireEvent.doubleClick(title);
    const typing = node(intro, BRAND_TITLE_ELEMENT_ID);
    expect(typing.getAttribute("contenteditable")).toBe("plaintext-only");
    typing.textContent = "I nostri progetti";
    fireEvent.input(typing);
    fireEvent.focusOut(typing);
    await pressSave(userEvent.setup());
    await waitFor(() =>
      expect(actions.setText).toHaveBeenCalledWith({
        collectionId: "c1",
        expectedVersion: 7,
        part: { kind: "brand", id: BRAND_PART_ID },
        formatId: F,
        pageKey: BRAND_INTRO_KEY,
        elementId: BRAND_TITLE_ELEMENT_ID,
        text: "I nostri progetti",
      }),
    );
    expect(node(intro, BRAND_TITLE_ELEMENT_ID).textContent).toBe("I nostri progetti");
    expect(canvas().querySelector(`[data-text-mark="${BRAND_TITLE_ELEMENT_ID}"]`)?.textContent).toContain(edits.edited);
  });

  it("hides MAC's intro like any page, and refuses to hide MAC's last page shown", async () => {
    const user = userEvent.setup();
    actions.setPageHidden.mockResolvedValue(edited());
    renderView();
    await openRun(user, copy.pages.brandIntro);
    await user.click(hideButton(BRAND_INTRO.name));
    await pressSave(user);
    expect(actions.setPageHidden).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, part: { kind: "brand", id: BRAND_PART_ID }, formatId: F, pageKey: BRAND_INTRO_KEY, hidden: true });
    expect(canvas().querySelector('[data-canvas-group="brand_intro"]')).toBeNull();
    expect(canvas().querySelector('[data-canvas-group="brand_outro"]')).toBeTruthy();
    await openRun(user, copy.pages.brandOutro);
    await user.click(hideButton(BRAND_OUTRO.name));
    expect(screen.getByRole("status").textContent).toBe(edits.lastPage);
    expect(actions.setPageHidden).toHaveBeenCalledTimes(1);
  });

  it("Anteprima shows no marks and no hidden page, and a double-click opens nothing", async () => {
    const user = userEvent.setup();
    const { page, pageKey } = a1Page();
    const el = freeText(page);
    const saved: ViewEdits = {
      ...NO_EDITS,
      texts: [{ partKey: "case:a1", formatId: F, pageKey, elementId: el.elementId, text: "Mia", originalChanged: false }],
      hidden: [{ partKey: "case:a1", formatId: F, pageKey: collectionSegments(GROUPS, F).find((s) => s.key === "case:a1")!.entries[1]!.pageKey }],
    };
    render(view(GROUPS, 7, undefined, saved));
    const hiddenKey = collectionSegments(GROUPS, F, saved).find((s) => s.key === "case:a1")!.entries.find((e) => e.hidden)!.page.pageKey;
    expect(canvas().querySelector("[data-text-mark]")).toBeTruthy();
    expect(canvas().querySelector(`[data-canvas-page="${hiddenKey}"]`)).toBeNull();
    await user.click(screen.getByRole("button", { name: dict.configurator.preview.enter }));
    expect(canvas().querySelector("[data-text-mark]")).toBeNull();
    expect(canvas().querySelector(`[data-canvas-page="${hiddenKey}"]`)).toBeNull();
    fireEvent.doubleClick(node(page.pageKey, el.elementId));
    expect(node(page.pageKey, el.elementId).getAttribute("contenteditable")).not.toBe("plaintext-only");
    // Its words still show the collection's.
    expect(node(page.pageKey, el.elementId).textContent).toContain("Mia");
  });

  it("applies saved page orders and hidden pages when it opens", () => {
    const run = collectionSegments(GROUPS, F).find((s) => s.key === "case:a1")!;
    const all = GROUPS[0]!.cases[0]!.part!.formats[F].map((p) => p.pageKey);
    const saved: ViewEdits = {
      ...NO_EDITS,
      orders: [{ partKey: "case:a1", formatId: F, pageKeys: [...all].reverse() }],
      hidden: [{ partKey: "case:a1", formatId: F, pageKey: run.entries[0]!.pageKey }],
    };
    render(view(GROUPS, 7, undefined, saved));
    const shown = [...canvas().querySelectorAll('[data-canvas-page^="case:a1|"]')].map((el) => el.getAttribute("data-canvas-page")!.split("|")[1]);
    const expected = [...all].reverse().filter((k) => run.entries.some((e) => e.pageKey === k) && k !== run.entries[0]!.pageKey);
    expect(shown).toEqual(expected);
  });
});

describe("unsaved changes and Salva (owner 2026-12-01)", () => {
  const F = "presentazione_16_9";
  const edited = (version: number) => ({ ok: true as const, value: { collectionId: "c1", version } });
  const back = () => screen.getByRole("link", { name: copy.back });
  const dialog = () => screen.getByRole("dialog");
  /** An unsaved move: Beta's group up. */
  const moveBeta = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
  };
  /** Three edited texts in two formats (MAC's title among them). */
  const threeTexts = (): ViewEdits => {
    const a1 = collectionSegments(GROUPS, F).find((s) => s.key === "case:a1")!.entries[0]!;
    const a1Carosello = collectionSegments(GROUPS, "carosello_1_1").find((s) => s.key === "case:a1")!.entries[0]!;
    const all = (els: readonly DocumentElement[]): DocumentElement[] => els.flatMap((el) => [el, ...(el.type === "text_group" || el.type === "row" ? all(el.items) : [])]);
    const first = (page: Page) =>
      all(page.blocks.flatMap((b) => b.elements)).find((el) => el.type === "text" && el.text !== undefined && el.text !== "" && el.binding === undefined && el.bindings === undefined)!.elementId;
    return {
      ...NO_EDITS,
      texts: [
        { partKey: "case:a1", formatId: F, pageKey: a1.pageKey, elementId: first(a1.page), text: "Uno", originalChanged: false },
        { partKey: "case:a1", formatId: "carosello_1_1", pageKey: a1Carosello.pageKey, elementId: first(a1Carosello.page), text: "Due", originalChanged: false },
        { partKey: BRAND_PART_KEY, formatId: F, pageKey: BRAND_INTRO_KEY, elementId: BRAND_TITLE_ELEMENT_ID, text: "Tre", originalChanged: true },
      ],
    };
  };

  it("Ripristina tutti i testi asks, then shows every original as an unsaved change; Salva writes each restore", async () => {
    const user = userEvent.setup();
    actions.restoreText.mockResolvedValueOnce(edited(8)).mockResolvedValueOnce(edited(9)).mockResolvedValueOnce(edited(10));
    const saved = threeTexts();
    render(view(GROUPS, 7, undefined, saved));
    expect(document.querySelectorAll("[data-text-mark]").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: copy.resetTexts.button }));
    expect(dialog().textContent).toContain(copy.resetTexts.title);
    expect(dialog().textContent).toContain(copy.resetTexts.description);
    // Annulla: nothing changes.
    await user.click(within(dialog()).getByRole("button", { name: copy.resetTexts.cancel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(saveState()).toBe("saved");
    await user.click(screen.getByRole("button", { name: copy.resetTexts.button }));
    await user.click(within(dialog()).getByRole("button", { name: copy.resetTexts.confirm }));
    expect(document.querySelector("[data-text-mark]")).toBeNull();
    expect(document.querySelector(`[data-canvas-page="brand_intro|${BRAND_INTRO_KEY}"] [data-element-id="${BRAND_TITLE_ELEMENT_ID}"]`)?.textContent).toBe("Our projects");
    // Nothing differs from its original any more: the button goes.
    expect(screen.queryByRole("button", { name: copy.resetTexts.button })).toBeNull();
    expect(actions.restoreText).not.toHaveBeenCalled();
    await pressSave(user);
    expect(actions.restoreText.mock.calls.map(([input]) => [input.formatId, input.pageKey, input.elementId, input.expectedVersion])).toEqual(
      saved.texts.map((t, i) => [t.formatId, t.pageKey, t.elementId, 7 + i]),
    );
    expect(actions.restoreText.mock.calls[2]![0].part).toEqual({ kind: "brand", id: BRAND_PART_ID });
  });

  it("shows no Ripristina tutti i testi while no text is edited", () => {
    renderView();
    expect(screen.queryByRole("button", { name: copy.resetTexts.button })).toBeNull();
  });

  it("asks before leaving by the back arrow: Annulla stays, confirming leaves without writing", async () => {
    const user = userEvent.setup();
    renderView();
    await moveBeta(user);
    await user.click(back());
    expect(dialog().textContent).toContain(copy.save.leaveTitle);
    await user.click(within(dialog()).getByRole("button", { name: copy.save.cancel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(groupOrder()).toEqual(["client-b", "client-a"]);
    await user.click(back());
    await user.click(within(dialog()).getByRole("button", { name: copy.save.leave }));
    expect(push).toHaveBeenCalledExactlyOnceWith(back().getAttribute("href"));
    expect(calls()).toBe(0);
  });

  it("lets the browser ask on a reload only while something is unsaved", async () => {
    const user = userEvent.setup();
    renderView();
    const unload = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(unload()).toBe(false);
    await moveBeta(user);
    expect(unload()).toBe(true);
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"]));
    await pressSave(user);
    expect(unload()).toBe(false);
  });

  it("asks before Aggiungi with unsaved changes: Salva e continua saves, then adds", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.addItems.mockResolvedValue(write(["b1", "b2", "a1", "a2"], 9));
    renderView();
    await moveBeta(user);
    await user.click(within(pagine()).getByRole("button", { name: copy.add.button }));
    await user.click(within(dialog()).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }));
    await user.click(within(dialog()).getByRole("button", { name: copy.add.confirm }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    expect(actions.addItems).not.toHaveBeenCalled();
    await user.click(within(dialog()).getByRole("button", { name: copy.save.saveAndContinue }));
    await waitFor(() => expect(actions.addItems).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 8, caseIds: ["b2"] }));
    expect(actions.moveGroup).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, clientId: "client-b", to: 0 });
    expect(actions.moveGroup.mock.invocationCallOrder[0]).toBeLessThan(actions.addItems.mock.invocationCallOrder[0]!);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("adds nothing when the Salva before Aggiungi fails", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue({ ok: false, status: 409, error: { code: "STALE_COLLECTION", message: "m" } });
    renderView();
    await moveBeta(user);
    await user.click(within(pagine()).getByRole("button", { name: copy.add.button }));
    await user.click(within(dialog()).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }));
    await user.click(within(dialog()).getByRole("button", { name: copy.add.confirm }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.saveAndContinue }));
    // The failed save says so and brings Aggiungi casi back, its cases still picked.
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(dict.collections.stale));
    await waitFor(() => expect(dialog().textContent).toContain(copy.add.title));
    expect(refresh).toHaveBeenCalled();
    expect(actions.addItems).not.toHaveBeenCalled();
  });

  it("asks before removing a case: Annulla removes nothing and keeps the changes", async () => {
    const user = userEvent.setup();
    renderView();
    await moveBeta(user);
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A2" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.remove }));
    await user.click(within(dialog()).getByRole("button", { name: copy.remove.confirm }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls()).toBe(0);
    expect(groupOrder()).toEqual(["client-b", "client-a"]);
    expect(screen.getByText(copy.save.unsaved)).toBeTruthy();
  });

  it("asks before Salva tag, then saves the changes and the tags in order", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.retag.mockResolvedValue({ ok: true, value: { version: 9, tags: { businessLines: ["branding"], industries: ["moda"] } } });
    renderView();
    await moveBeta(user);
    await user.click(screen.getByRole("button", { name: copy.tags.edit }));
    await user.click(within(dialog()).getByRole("button", { name: copy.tags.save }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.saveAndContinue }));
    await waitFor(() => expect(actions.retag).toHaveBeenCalledWith(expect.objectContaining({ expectedVersion: 8 })));
  });

  it("asks before Esporta: Annulla opens no export, Salva e continua saves, then opens it", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    renderView();
    await moveBeta(user);
    const esporta = screen.getByRole("button", { name: fill(dict.download.collectionLabel, { name: "Pitch moda" }) });
    await user.click(esporta);
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(actions.moveGroup).not.toHaveBeenCalled();
    await user.click(esporta);
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.saveAndContinue }));
    await waitFor(() => expect(dialog().textContent).toContain(fill(dict.download.collectionTitle, { name: "Pitch moda" })));
    expect(actions.moveGroup).toHaveBeenCalledTimes(1);
  });

  it("counts a text open for typing as unsaved: Salva active, the note shown, the browser asks on a reload", async () => {
    renderView();
    const a1 = collectionSegments(GROUPS, F).find((s) => s.key === "case:a1")!.entries[0]!.page;
    const all = (els: readonly DocumentElement[]): DocumentElement[] => els.flatMap((el) => [el, ...(el.type === "text_group" || el.type === "row" ? all(el.items) : [])]);
    const el = all(a1.blocks.flatMap((b) => b.elements)).find((x) => x.type === "text" && x.text !== undefined && x.text !== "" && x.binding === undefined && x.bindings === undefined)!;
    const node = () => document.querySelector<HTMLElement>(`[data-canvas-page="${a1.pageKey}"] [data-element-id="${el.elementId}"]`)!;
    fireEvent.doubleClick(node());
    node().textContent = "Parole nuove";
    fireEvent.input(node());
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(saveState()).toBe("pending");
    expect(screen.getByText(copy.save.unsaved)).toBeTruthy();
  });

  it("asks before the browser's Back: Annulla stays (its entry comes back), confirming goes back without writing", async () => {
    const user = userEvent.setup();
    const pushState = vi.spyOn(window.history, "pushState");
    const historyBack = vi.spyOn(window.history, "back").mockImplementation(() => {});
    try {
      renderView();
      expect(pushState).not.toHaveBeenCalled();
      await moveBeta(user);
      expect(pushState).toHaveBeenCalledTimes(1);
      await act(async () => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(dialog().textContent).toContain(copy.save.leaveTitle);
      await user.click(within(dialog()).getByRole("button", { name: copy.save.cancel }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(pushState).toHaveBeenCalledTimes(2);
      expect(groupOrder()).toEqual(["client-b", "client-a"]);
      await act(async () => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await user.click(within(dialog()).getByRole("button", { name: copy.save.leave }));
      expect(historyBack).toHaveBeenCalledTimes(1);
      expect(push).not.toHaveBeenCalled();
      expect(calls()).toBe(0);
    } finally {
      pushState.mockRestore();
      historyBack.mockRestore();
    }
  });

  it("says a failure again once the page, read again with a new version, comes back", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.moveItem.mockResolvedValue({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    const { rerender } = renderView();
    await moveBeta(user);
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A1" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveDown }));
    await pressSave(user);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    // The re-read hands the page version 8: it remounts.
    rerender(view(GROUPS, 8));
    expect(screen.getByRole("status").textContent).toBe(copy.orderFailed);
  });

  it("brings Aggiungi casi back with its cases picked when the question is answered Annulla", async () => {
    const user = userEvent.setup();
    renderView();
    await moveBeta(user);
    await user.click(within(pagine()).getByRole("button", { name: copy.add.button }));
    await user.click(within(dialog()).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }));
    await user.click(within(dialog()).getByRole("button", { name: copy.add.confirm }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.cancel }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.add.title));
    expect((within(dialog()).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }) as HTMLInputElement).checked).toBe(true);
    expect(calls()).toBe(0);
  });

  it("brings Modifica tag back with the tags as edited when the question is answered Annulla", async () => {
    const user = userEvent.setup();
    renderView();
    await moveBeta(user);
    await user.click(screen.getByRole("button", { name: copy.tags.edit }));
    await user.click(within(dialog()).getByRole("button", { name: "Video & Motion" }));
    await user.click(within(dialog()).getByRole("button", { name: copy.tags.save }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.cancel }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.tags.title));
    expect(within(dialog()).getByRole("button", { name: "Video & Motion" }).getAttribute("aria-pressed")).toBe("true");
    expect(calls()).toBe(0);
  });

  it("removes after Salva e continua: the move with version 7, then the removal with 8, then a re-read", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.removeItems.mockResolvedValue(write(["b1", "a1"], 9));
    renderView();
    await moveBeta(user);
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Caso A2" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.remove }));
    await user.click(within(dialog()).getByRole("button", { name: copy.remove.confirm }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.saveAndContinue }));
    await waitFor(() => expect(actions.removeItems).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 8, caseIds: ["a2"] }));
    expect(actions.moveGroup).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, clientId: "client-b", to: 0 });
    expect(actions.moveGroup.mock.invocationCallOrder[0]).toBeLessThan(actions.removeItems.mock.invocationCallOrder[0]!);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("brings Aggiungi casi back with the refusal when the add fails after Salva e continua", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.addItems.mockResolvedValue({ ok: false, status: 409, error: { code: "COLLECTION_FULL", message: "m" } });
    renderView();
    await moveBeta(user);
    await user.click(within(pagine()).getByRole("button", { name: copy.add.button }));
    await user.click(within(dialog()).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }));
    await user.click(within(dialog()).getByRole("button", { name: copy.add.confirm }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.saveAndContinue }));
    await waitFor(() => expect(within(dialog()).getByRole("alert").textContent).toBe(copy.add.full));
    expect(dialog().textContent).toContain(copy.add.title);
  });

  it("says the tags weren't saved when the retag fails after Salva e continua", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.retag.mockResolvedValue({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    renderView();
    await moveBeta(user);
    await user.click(screen.getByRole("button", { name: copy.tags.edit }));
    await user.click(within(dialog()).getByRole("button", { name: copy.tags.save }));
    await waitFor(() => expect(dialog().textContent).toContain(copy.save.askTitle));
    await user.click(within(dialog()).getByRole("button", { name: copy.save.saveAndContinue }));
    await waitFor(() => expect(actions.retag).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.tags.failed));
  });

  it("asks nothing before Aggiungi with nothing unsaved", async () => {
    const user = userEvent.setup();
    actions.addItems.mockResolvedValue(write(["a1", "a2", "b1", "b2"]));
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: copy.add.button }));
    await user.click(within(dialog()).getByRole("checkbox", { name: fill(copy.add.pick, { name: "Caso B2" }) }));
    await user.click(within(dialog()).getByRole("button", { name: copy.add.confirm }));
    await waitFor(() => expect(actions.addItems).toHaveBeenCalled());
    expect([...document.querySelectorAll("dialog[open]")].some((d) => d.textContent?.includes(copy.save.askTitle))).toBe(false);
  });
});

describe("Esporta (Story 5.10b)", () => {
  const label = fill(dict.download.collectionLabel, { name: "Pitch moda" });
  const dialog = () => document.querySelector("dialog")!;

  it("opens the export dialog for the collection, saying how many unavailable cases are left out", async () => {
    requestCollectionExport.mockResolvedValue({ ok: true, value: { status: "pending", jobId: "job-1" } });
    render(view());
    const button = screen.getByRole("button", { name: label, hidden: true });
    expect(button.textContent).toContain(dict.download.collectionAction);
    await userEvent.click(button);
    expect(dialog().textContent).toContain(fill(dict.download.collectionTitle, { name: "Pitch moda" }));
    expect(dialog().textContent).toContain(fill(dict.download.collectionDescription, { n: 2 }));
    expect(dialog().textContent).toContain(fill(dict.download.collectionUnavailable, { n: 1 }));
    const confirm = within(dialog()).getByRole("button", { name: dict.download.collectionAction, hidden: true });
    await userEvent.click(confirm);
    await waitFor(() => expect(requestCollectionExport).toHaveBeenCalledExactlyOnceWith({ collectionId: "c1", formats: ["presentazione_16_9"] }));
  });

  it("has no note when every case is available, and no Esporta when none is", () => {
    const { unmount } = render(view(GROUPS, 7, { available: 3, unavailable: 0 }));
    expect(screen.getByRole("button", { name: label, hidden: true })).toBeTruthy();
    expect(document.body.textContent).not.toContain(fill(dict.download.collectionUnavailable, { n: 0 }));
    unmount();
    render(view(GROUPS, 7, { available: 0, unavailable: 3 }));
    expect(screen.queryByRole("button", { name: label, hidden: true })).toBeNull();
  });

  it("shows a refusal in the dialog", async () => {
    requestCollectionExport.mockResolvedValue({ ok: false, status: 409, error: { code: "NOT_APPROVED", message: "x" } });
    render(view());
    await userEvent.click(screen.getByRole("button", { name: label, hidden: true }));
    await userEvent.click(within(dialog()).getByRole("button", { name: dict.download.collectionAction, hidden: true }));
    await screen.findByText(dict.download.collectionNotApproved);
  });
});

describe("the collection's summary post in Video and Carosello (owner, 2026-12-01)", () => {
  const post = dict.collection.post;
  const postDoc = buildCollectionPostDocument({
    texts: {
      title: "Moda e marchi",
      subtitle: "Il lavoro di MAC nella moda.",
      themes: [
        { label: "Branding", head: "Marchi", body: "Per Alfa." },
        { label: "Moda", head: "Collezioni", body: "Per Alfa e Beta." },
      ],
    },
    images: [],
    newId,
  });
  const postPart: PartPages = {
    template: postDoc.template,
    formats: Object.fromEntries(FORMAT_IDS.map((id) => [id, postDoc.formats[id]!.pages])) as Record<FormatId, Page[]>,
    values: VALUES,
  };
  const ready = (caseIds = ["a1", "a2", "b1"], tags = { businessLines: ["branding"], industries: ["moda"] }): ViewPost => ({ status: "ready", part: postPart, source: { caseIds, tags } });
  const canvasGroups = () => [...document.querySelectorAll("[data-canvas-group]")].map((el) => el.getAttribute("data-canvas-group"));
  const pick = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const topRegenerate = () => screen.getAllByRole("button", { name: post.regenerate })[0]!;

  it("shows the post instead of the cases' pages, as one part in Pagine; Presentazione keeps the cases", () => {
    render(view(GROUPS, 7, undefined, NO_EDITS, ready()));
    expect(canvasGroups()).toContain("case:a1");
    expect(screen.queryByRole("button", { name: post.regenerate })).toBeNull();
    pick(/Carosello/);
    expect(canvasGroups()).toEqual(["summary"]);
    expect(document.querySelectorAll('[data-canvas-page^="summary|"]').length).toBe(4);
    expect(pagine().querySelector("[data-summary-part]")?.textContent).toContain(post.part);
    expect(pagine().querySelector("[data-group]")).toBeNull();
    expect(within(pagine()).getByRole("button", { name: dict.collection.add.button })).toBeTruthy();
    expect(document.querySelector("[data-post-stale]")).toBeNull();
    pick(/Video/);
    expect(canvasGroups()).toEqual(["summary"]);
    expect(document.querySelectorAll('[data-canvas-page^="summary|"]').length).toBe(1);
  });

  it("while the post is written: says so and reads the page again every few seconds", () => {
    vi.useFakeTimers();
    try {
      render(view(GROUPS, 7, undefined, NO_EDITS, { status: "generating", part: null, source: null }));
      pick(/Carosello/);
      expect(document.querySelector('[data-post-state="generating"]')?.textContent).toBe(post.generating);
      expect(screen.queryByRole("button", { name: post.regenerate })).toBeNull();
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS * 2));
      expect(refresh).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("on failure: the message and Riprova, which asks for a new post with the version and reads the page again", async () => {
    actions.requestPost.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 8 } });
    render(view(GROUPS, 7, undefined, NO_EDITS, { status: "failed", part: null, source: null }));
    pick(/Video/);
    expect(document.querySelector('[data-post-state="failed"]')?.textContent).toContain(post.failed);
    await userEvent.setup().click(screen.getByRole("button", { name: post.retry }));
    await waitFor(() => expect(actions.requestPost).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7 }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("a collection with no post yet offers to write one", async () => {
    actions.requestPost.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 8 } });
    render(view());
    pick(/Carosello/);
    expect(document.querySelector('[data-post-state="missing"]')?.textContent).toContain(post.missing);
    await userEvent.setup().click(screen.getByRole("button", { name: post.write }));
    await waitFor(() => expect(actions.requestPost).toHaveBeenCalledTimes(1));
  });

  it("flags a post written before the cases or tags changed, with Rigenera post", () => {
    render(view(GROUPS, 7, undefined, NO_EDITS, ready(["a1", "a2"])));
    pick(/Carosello/);
    expect(document.querySelector("[data-post-stale]")?.textContent).toContain(post.stale);
    cleanup();
    render(view(GROUPS, 7, undefined, NO_EDITS, ready(["b1", "a2", "a1"], { businessLines: ["branding"], industries: ["food"] })));
    pick(/Carosello/);
    expect(document.querySelector("[data-post-stale]")).not.toBeNull();
    cleanup();
    // The same cases in another order are the same post.
    render(view(GROUPS, 7, undefined, NO_EDITS, ready(["b1", "a2", "a1"])));
    pick(/Carosello/);
    expect(document.querySelector("[data-post-stale]")).toBeNull();
  });

  it("Rigenera post asks to confirm, then asks for a new post", async () => {
    const user = userEvent.setup();
    actions.requestPost.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 8 } });
    render(view(GROUPS, 7, undefined, NO_EDITS, ready()));
    pick(/Carosello/);
    await user.click(topRegenerate());
    const confirm = await screen.findByRole("dialog");
    expect(confirm.textContent).toContain(post.regenerateTitle);
    expect(actions.requestPost).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: post.regenerateConfirm }));
    await waitFor(() => expect(actions.requestPost).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7 }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("Rigenera post with unsaved changes offers to save them first (Salva e continua)", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"], 8));
    actions.requestPost.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 9 } });
    render(view(GROUPS, 7, undefined, NO_EDITS, ready()));
    await user.click(within(pagine()).getByRole("button", { name: fill(dict.collection.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: dict.collection.pages.moveUp }));
    pick(/Carosello/);
    await user.click(topRegenerate());
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: post.regenerateConfirm }));
    await waitFor(() => expect(screen.getByRole("dialog").textContent).toContain(dict.collection.save.askTitle));
    expect(actions.requestPost).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: dict.collection.save.saveAndContinue }));
    await waitFor(() => expect(actions.requestPost).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 8 }));
    expect(actions.moveGroup.mock.invocationCallOrder[0]).toBeLessThan(actions.requestPost.mock.invocationCallOrder[0]!);
  });

  it("a post generating past its limit (job lost) shows as failed: polling stops, Riprova shows", () => {
    vi.useFakeTimers();
    try {
      const requestedAt = new Date(Date.now() - POST_GENERATING_LIMIT_MS + GENERATING_REFRESH_MS / 2).toISOString();
      render(view(GROUPS, 7, undefined, NO_EDITS, { status: "generating", part: null, source: null, requestedAt }));
      pick(/Carosello/);
      expect(document.querySelector('[data-post-state="generating"]')).not.toBeNull();
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS));
      expect(document.querySelector('[data-post-state="failed"]')?.textContent).toContain(post.failed);
      expect(screen.getByRole("button", { name: post.retry })).toBeTruthy();
      const polled = refresh.mock.calls.length;
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS * 3));
      expect(refresh).toHaveBeenCalledTimes(polled);
      cleanup();
      // Long expired already when the page opens.
      render(view(GROUPS, 7, undefined, NO_EDITS, { status: "generating", part: null, source: null, requestedAt: "2020-01-01T00:00:00Z" }));
      pick(/Video/);
      expect(document.querySelector('[data-post-state="failed"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("edits a post text as a `summary` part edit; the original words back are a restore", async () => {
    const coverPage = postDoc.formats.carosello_1_1!.pages[0]!;
    const all = (els: readonly DocumentElement[]): DocumentElement[] => els.flatMap((el) => [el, ...(el.type === "text_group" || el.type === "row" ? all(el.items) : [])]);
    const title = coverPage.blocks.flatMap((b) => all(b.elements)).find((el) => el.type === "text" && el.text === "Moda e marchi")!;
    const shownKey = `summary|${coverPage.pageKey}`;
    const node = () => document.querySelector<HTMLElement>(`[data-canvas-page="${shownKey}"] [data-element-id="${title.elementId}"]`)!;
    const type = (words: string) => {
      fireEvent.doubleClick(node());
      node().textContent = words;
      fireEvent.input(node());
      fireEvent.focusOut(node());
    };
    const part = { kind: "summary", id: "c1" };
    actions.setText.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 8 } });
    render(view(GROUPS, 7, undefined, NO_EDITS, ready()));
    pick(/Carosello/);
    type("Il nostro titolo");
    await pressSave(userEvent.setup());
    await waitFor(() =>
      expect(actions.setText).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, part, formatId: "carosello_1_1", pageKey: coverPage.pageKey, elementId: title.elementId, text: "Il nostro titolo" }),
    );
    cleanup();
    actions.setText.mockClear();
    actions.restoreText.mockResolvedValue({ ok: true, value: { collectionId: "c1", version: 8 } });
    const saved: ViewEdits = { ...NO_EDITS, texts: [{ partKey: "summary:c1", formatId: "carosello_1_1", pageKey: coverPage.pageKey, elementId: title.elementId, text: "Mio", originalChanged: false }] };
    render(view(GROUPS, 7, undefined, saved, ready()));
    pick(/Carosello/);
    type("Moda e marchi");
    await pressSave(userEvent.setup());
    await waitFor(() =>
      expect(actions.restoreText).toHaveBeenCalledWith({ collectionId: "c1", expectedVersion: 7, part, formatId: "carosello_1_1", pageKey: coverPage.pageKey, elementId: title.elementId }),
    );
    expect(actions.setText).not.toHaveBeenCalled();
  });

  it("says when a new post can't be asked for", async () => {
    actions.requestPost.mockResolvedValue({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    render(view(GROUPS, 7, undefined, NO_EDITS, { status: "failed", part: null, source: null }));
    pick(/Carosello/);
    await userEvent.setup().click(screen.getByRole("button", { name: post.retry }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(post.requestFailed));
  });
});

describe("autosave and Approva (owner 2026-12-14)", () => {
  it("saves a change by itself, with no Salva button", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"]));
    renderView();
    expect(screen.queryByRole("button", { name: "Salva" })).toBeNull();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
    expect(saveState()).toBe("pending");
    await pressSave();
    expect(actions.moveGroup).toHaveBeenCalledTimes(1);
    expect(saveState()).toBe("saved");
    expect(screen.getByText(copy.save.savedState)).toBeTruthy();
  });

  it("Approva saves what is pending, then approves: Approvata takes its place", async () => {
    const user = userEvent.setup();
    actions.moveGroup.mockResolvedValue(write(["b1", "a1", "a2"]));
    actions.approve.mockResolvedValue({ ok: true, value: { collectionId: "c1", approvedAt: "2026-12-14T10:00:00Z" } });
    renderView();
    await user.click(within(pagine()).getByRole("button", { name: fill(copy.pages.menu, { name: "Beta" }) }));
    await user.click(screen.getByRole("menuitem", { name: copy.pages.moveUp }));
    await user.click(screen.getByRole("button", { name: copy.approve.button }));
    await waitFor(() => expect(actions.approve).toHaveBeenCalledWith({ collectionId: "c1" }));
    expect(actions.moveGroup.mock.invocationCallOrder[0]).toBeLessThan(actions.approve.mock.invocationCallOrder[0]!);
    expect(screen.queryByRole("button", { name: copy.approve.button })).toBeNull();
    expect(screen.getByText(copy.approve.approved)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe(copy.approve.done);
  });

  it("keeps Approva and says so when the approval fails", async () => {
    const user = userEvent.setup();
    actions.approve.mockResolvedValue({ ok: false, status: 500, error: { code: "COLLECTION_WRITE_FAILED", message: "m" } });
    renderView();
    await user.click(screen.getByRole("button", { name: copy.approve.button }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe(copy.approve.failed));
    expect(screen.getByRole("button", { name: copy.approve.button })).toBeTruthy();
  });
});
