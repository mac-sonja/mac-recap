// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GENERATING_REFRESH_MS } from "@/shared/case-status";
import { fill, it as dict } from "@/shared/i18n/it";
import type { CaseStudyRow } from "./filter-sort";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
const duplicate = vi.fn();
vi.mock("@/app/(tool)/case-studies/actions", () => ({ deleteCaseStudy: vi.fn(), duplicateCaseStudy: (input: unknown) => duplicate(input), moveCaseToDraft: vi.fn() }));
const requestCaseExport = vi.fn();
vi.mock("@/app/(tool)/case-studies/export-actions", () => ({
  prepareCaseExport: (input: unknown) => requestCaseExport(input),
}));
vi.mock("@/app/_lib/browser-export/browser-download", () => ({ startBrowserFile: () => "browser-1", pollBrowserFile: () => ({ kind: "pending" }) }));

vi.mock("@/app/(tool)/collections/actions", () => ({ createCollection: vi.fn() }));

const { CaseStudiesTable, SEARCH_DEBOUNCE_MS } = await import("./case-studies-table");

const DRAFT_ID = "bbbbbbbb-0000-4000-8000-000000000002";
const DRAFT_CODE = "ACM-2026-01";

const rows: CaseStudyRow[] = [
  {
    id: "aaaaaaaa-0000-4000-8000-000000000001",
    code: "CIT-2024-10",
    name: "Zeta",
    clientName: "Città di Roma",
    clientCode: "CIT",
    year: 2024,
    status: "approved",
    businessLines: ["video"],
    updatedAt: "2026-10-02T10:00:00+00:00",
    updatedLabel: "2 ott, 12:00",
  },
  {
    id: DRAFT_ID,
    code: DRAFT_CODE,
    name: "Alfa",
    clientName: "Acme",
    clientCode: "ACM",
    year: 2026,
    status: "draft",
    businessLines: ["social_media"],
    updatedAt: "2026-10-12T10:00:00+00:00",
    updatedLabel: "12 ott, 12:00",
  },
  {
    id: "cccccccc-0000-4000-8000-000000000003",
    code: "CIT-2024-9",
    name: "Émile",
    clientName: "Beta Lumen",
    clientCode: "BET",
    year: 2025,
    status: "in_review",
    businessLines: [],
    updatedAt: "2026-10-05T10:00:00+00:00",
    updatedLabel: "5 ott, 12:00",
  },
];

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  duplicate.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const names = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((tr) => tr.querySelectorAll("td")[1]?.textContent);

const header = (label: string) => screen.getByRole("columnheader", { name: label });
const search = () => screen.getByRole("searchbox", { name: dict.caseStudies.search.label });
const COLUMNS = dict.caseStudies.table.columns;
const SEGMENTS = dict.caseStudies.filter;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A status filter segment by its label; its accessible name also carries the count ("Tutte 3"). */
const segment = (label: string) => screen.getByRole("radio", { name: new RegExp(`^${escape(label)} \\d+$`) });

/** Sets the search text under fake timers; the debounce has not elapsed yet. */
function setSearch(text: string) {
  vi.useFakeTimers();
  fireEvent.change(search(), { target: { value: text } });
}

describe("CaseStudiesTable", () => {
  it("shows every column and the rows newest Updated first", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    const table = screen.getByRole("table", { name: dict.caseStudies.table.caption });
    expect(within(table).getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
      COLUMNS.id,
      COLUMNS.name,
      COLUMNS.client,
      COLUMNS.year,
      COLUMNS.status,
      COLUMNS.actions, // screen readers only: the Duplica, Scarica and Modifica column shows no header (no Link column, owner 2026-11-30)
      COLUMNS.updated,
    ]);
    expect(names()).toEqual(["Alfa", "Émile", "Zeta"]);
    expect(header(COLUMNS.updated).getAttribute("aria-sort")).toBe("descending");

    const first = within(table).getAllByRole("row")[1];
    const cells = first.querySelectorAll("td");
    // The ID column shows the code, never the uuid (which stays in keys and hrefs).
    expect(cells[0].textContent).toBe(DRAFT_CODE);
    expect(cells[0].className).toContain("font-mono");
    expect(table.textContent).not.toContain(DRAFT_ID);
    expect(first.getAttribute("data-case-id")).toBe(DRAFT_ID);
    expect(cells[2].textContent).toBe("Acme");
    expect(cells[3].textContent).toBe("2026");
    expect(cells[4].textContent).toBe(dict.status.draft);
    // Owner 2026-12-10: a draft has Duplica (an icon, no text) and no Scarica.
    expect(cells[5].querySelector('[aria-label^="Scarica"]')).toBeNull();
    expect(cells[5].querySelector(`[aria-label="${fill(dict.caseStudies.duplicate.button, { name: "Alfa" })}"]`)).not.toBeNull();
    expect(cells[6].querySelector("time")?.getAttribute("dateTime")).toBe("2026-10-12T10:00:00+00:00");
    expect(cells[6].textContent).toBe("12 ott, 12:00");
    // Servizi is hidden (owner, 2026-11-10): no cell shows the business line.
    expect(table.textContent).not.toContain(dict.businessLines.social_media);
  });

  it("puts the status filter and the search in one toolbar, Tutte selected, each segment with its count", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    expect(search().getAttribute("placeholder")).toBe(dict.caseStudies.search.placeholder);
    const group = screen.getByRole("radiogroup", { name: SEGMENTS.label });
    expect(within(group).getAllByRole("radio").map((r) => [r.textContent, r.getAttribute("aria-checked")])).toEqual([
      [`${SEGMENTS.all} 3`, "true"],
      [`${SEGMENTS.statuses.draft} 1`, "false"],
      [`${SEGMENTS.statuses.generating} 0`, "false"],
      [`${SEGMENTS.statuses.in_review} 1`, "false"],
      [`${SEGMENTS.statuses.approved} 1`, "false"],
    ]);
    expect(group.className).toContain("rounded-full");
    // Same toolbar row: the search sits in its own wrapper next to the segments.
    expect(group.parentElement).toBe(search().parentElement?.parentElement);
  });

  it("counts the segments under the current search", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    setSearch("zeta");
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(segment(SEGMENTS.all).textContent).toBe(`${SEGMENTS.all} 1`);
    expect(segment(SEGMENTS.statuses.approved).textContent).toBe(`${SEGMENTS.statuses.approved} 1`);
    expect(segment(SEGMENTS.statuses.draft).textContent).toBe(`${SEGMENTS.statuses.draft} 0`);
  });

  it("filters by one status at a time; Tutte shows every row again", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    await user.click(segment(SEGMENTS.statuses.in_review));
    expect(names()).toEqual(["Émile"]);
    expect(segment(SEGMENTS.statuses.in_review).getAttribute("aria-checked")).toBe("true");
    expect(segment(SEGMENTS.all).getAttribute("aria-checked")).toBe("false");
    await user.click(segment(SEGMENTS.statuses.approved));
    expect(names()).toEqual(["Zeta"]);
    await user.click(segment(SEGMENTS.all));
    expect(names()).toEqual(["Alfa", "Émile", "Zeta"]);
  });

  it("moves and selects with the arrow keys, wrapping; only the selected segment is tabbable", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    const radios = () => screen.getAllByRole("radio");
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    radios()[0].focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(radios()[1]);
    expect(names()).toEqual(["Alfa"]);
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(document.activeElement).toBe(radios()[4]);
    expect(radios()[4].getAttribute("aria-checked")).toBe("true");
    expect(radios().map((r) => r.tabIndex)).toEqual([-1, -1, -1, -1, 0]);
    await user.keyboard("{Home}");
    expect(radios()[0].getAttribute("aria-checked")).toBe("true");
  });

  it("combines the status filter with the search (both must match)", async () => {
    const extra: CaseStudyRow = { ...rows[2], id: "dddddddd-0000-4000-8000-000000000004", name: "Lumière", clientName: "Lumen", status: "draft" };
    render(<CaseStudiesTable rows={[...rows, extra]} canCreate />);
    fireEvent.click(segment(SEGMENTS.statuses.in_review));
    setSearch("lum");
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(names()).toEqual(["Émile"]);
  });

  it("searches the business line label", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    setSearch("social");
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(names()).toEqual(["Alfa"]);
  });

  it("hides the Servizi column (owner, 2026-11-10)", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    const table = screen.getByRole("table", { name: dict.caseStudies.table.caption });
    expect(within(table).queryByRole("columnheader", { name: new RegExp(COLUMNS.businessLine) })).toBeNull();
  });

  it("names both the search and the status when together they leave no rows", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    fireEvent.click(segment(SEGMENTS.statuses.in_review));
    setSearch("zeta");
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      fill(dict.caseStudies.noResultsQueryStatus, { query: "zeta", status: dict.status.in_review }),
    );
  });

  it("names the status when a filter alone leaves no rows; clearing resets search and filter", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    fireEvent.click(segment(SEGMENTS.statuses.generating));
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(fill(dict.caseStudies.noResultsStatus, { status: dict.status.generating }));
    fireEvent.click(screen.getByRole("button", { name: dict.caseStudies.clearSearch }));
    expect(names()).toEqual(["Alfa", "Émile", "Zeta"]);
    expect(segment(SEGMENTS.all).getAttribute("aria-checked")).toBe("true");
  });

  it("sorts by Name A→Z, then Z→A, with aria-sort following", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    await user.click(within(header(COLUMNS.name)).getByRole("button"));
    expect(names()).toEqual(["Alfa", "Émile", "Zeta"]);
    expect(header(COLUMNS.name).getAttribute("aria-sort")).toBe("ascending");
    expect(header(COLUMNS.updated).hasAttribute("aria-sort")).toBe(false);

    await user.click(within(header(COLUMNS.name)).getByRole("button"));
    expect(names()).toEqual(["Zeta", "Émile", "Alfa"]);
    expect(header(COLUMNS.name).getAttribute("aria-sort")).toBe("descending");
  });

  it("filters only after the debounce, case- and accent-insensitively", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    setSearch("citta");
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS - 1));
    expect(names()).toHaveLength(3);
    act(() => vi.advanceTimersByTime(1));
    expect(names()).toEqual(["Zeta"]);
  });

  it.each([
    ["a case code fragment", "2026-01", ["Alfa"]],
    ["a client code", "bet", ["Émile"]],
    ["a client name", "lumen", ["Émile"]],
    ["a uuid fragment (not searchable)", "cccccccc-0000", []],
  ])("matches %s", (_label, query, expected) => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    setSearch(query);
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    if (expected.length === 0) expect(screen.queryByRole("table")).toBeNull();
    else expect(names()).toEqual(expected);
  });

  it("sorts ID by code naturally: CIT-2024-9 before CIT-2024-10", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    await user.click(within(header(COLUMNS.id)).getByRole("button"));
    expect(names()).toEqual(["Alfa", "Émile", "Zeta"]);
    await user.click(within(header(COLUMNS.id)).getByRole("button"));
    expect(names()).toEqual(["Zeta", "Émile", "Alfa"]);
  });

  it("shows the no-results message with the query; clearing restores every row", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    setSearch("nessuno");
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(fill(dict.caseStudies.noResults, { query: "nessuno" }));

    fireEvent.click(screen.getByRole("button", { name: dict.caseStudies.clearSearch }));
    expect(names()).toEqual(["Alfa", "Émile", "Zeta"]);
    expect((search() as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(search());
  });

  it.each([
    [true, 1],
    [false, 0],
  ])("with no cases shows the empty message (create action: %s)", (canCreate, links) => {
    render(<CaseStudiesTable rows={[]} canCreate={canCreate} />);
    expect(screen.getByText(dict.caseStudies.empty)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    const create = screen.queryAllByRole("link", { name: dict.caseStudies.emptyAction });
    expect(create).toHaveLength(links);
    if (links) {
      expect(create[0].getAttribute("href")).toBe("/case-studies/new");
      // Just the label: no plus icon.
      expect(create[0].querySelector("svg")).toBeNull();
    }
  });

  it("takes the empty message, the action label and the new-case link from its props", () => {
    const href = "/case-studies/new?clientId=cccccccc-0000-4000-8000-000000000001";
    render(
      <CaseStudiesTable
        rows={[]}
        canCreate
        emptyMessage={dict.clients.detail.noCases}
        emptyAction={dict.clients.detail.newCase}
        newHref={href}
      />,
    );
    expect(screen.getByText(dict.clients.detail.noCases)).toBeTruthy();
    expect(screen.queryByText(dict.caseStudies.empty)).toBeNull();
    expect(screen.queryByRole("link", { name: dict.caseStudies.emptyAction })).toBeNull();
    expect(screen.getByRole("link", { name: dict.clients.detail.newCase }).getAttribute("href")).toBe(href);
  });

  it("focuses search on / outside a text field", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    within(header(COLUMNS.name)).getByRole("button").focus();
    await user.keyboard("/");
    expect(document.activeElement).toBe(search());
    expect((search() as HTMLInputElement).value).toBe("");
  });

  it("types / normally while in a text field", async () => {
    const user = userEvent.setup();
    render(
      <>
        <input aria-label="altro" type="text" />
        <CaseStudiesTable rows={rows} canCreate />
      </>,
    );
    const other = screen.getByRole("textbox", { name: "altro" }) as HTMLInputElement;
    await user.click(other);
    await user.keyboard("a/b");
    expect(other.value).toBe("a/b");
    expect(document.activeElement).toBe(other);

    await user.click(search());
    await user.keyboard("x/y");
    expect((search() as HTMLInputElement).value).toBe("x/y");
  });

  it("keeps focus on a focused select when / is pressed", async () => {
    const user = userEvent.setup();
    render(
      <>
        <select aria-label="scelta">
          <option>uno</option>
        </select>
        <CaseStudiesTable rows={rows} canCreate />
      </>,
    );
    const select = screen.getByRole("combobox", { name: "scelta" });
    select.focus();
    await user.keyboard("/");
    expect(document.activeElement).toBe(select);
  });

  it("does not open a Bozza row on a modifier click or after selecting text", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    const table = screen.getByRole("table");
    const cell = within(table).getByText("Acme");

    fireEvent.click(cell, { ctrlKey: true });
    fireEvent.click(cell, { metaKey: true });
    fireEvent.click(cell, { shiftKey: true });
    expect(push).not.toHaveBeenCalled();

    // Drag-selecting the code to copy it ends in a click on the row.
    const idCell = within(table).getByText(DRAFT_CODE);
    const range = document.createRange();
    range.selectNodeContents(idCell);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    expect(window.getSelection()?.toString()).toBe(DRAFT_CODE);
    fireEvent.click(idCell);
    expect(push).not.toHaveBeenCalled();

    window.getSelection()?.removeAllRanges();
    fireEvent.click(cell);
    expect(push).toHaveBeenCalledExactlyOnceWith(`/case-studies/new?caseId=${DRAFT_ID}`);
  });

  it("does not also push when the Bozza name link itself is clicked", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    const link = within(screen.getByRole("table")).getByRole("link", { name: "Alfa" });
    // Keep happy-dom from following the link; the row handler still sees the click.
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    expect(push).not.toHaveBeenCalled();
  });

  it("offers Duplica left of Scarica on approved rows, with create case only; it confirms in a popup, then reloads and says so (owner 2026-11-30)", async () => {
    duplicate.mockResolvedValue({ ok: true, value: { code: "ZET-2026-02", name: "Copia di Zeta" } });
    const user = userEvent.setup();
    const { unmount } = render(<CaseStudiesTable rows={rows} canCreate={false} />);
    expect(screen.queryByRole("button", { name: /^Duplica / })).toBeNull();
    unmount();
    render(<CaseStudiesTable rows={rows} canCreate />);
    // Owner 2026-12-10: draft rows have Duplica too (Alfa, newest first); Zeta is the approved one.
    const buttons = screen.getAllByRole("button", { name: /^Duplica / }).filter((b) => b.getAttribute("aria-label") === fill(dict.caseStudies.duplicate.button, { name: "Zeta" }));
    expect(screen.getAllByRole("button", { name: /^Duplica / }).map((b) => b.getAttribute("aria-label"))).toEqual([
      fill(dict.caseStudies.duplicate.button, { name: "Alfa" }),
      fill(dict.caseStudies.duplicate.button, { name: "Zeta" }),
    ]);
    const cell = buttons[0]!.parentElement!;
    expect(cell.firstElementChild).toBe(buttons[0]);
    await user.click(buttons[0]!);
    expect(push).not.toHaveBeenCalled();
    expect(duplicate).not.toHaveBeenCalled();
    // Only the open dialog's confirm is visible; the draft row's closed dialog has its own.
    await user.click(screen.getByRole("button", { name: dict.caseStudies.duplicate.confirm }));
    expect(duplicate).toHaveBeenCalledExactlyOnceWith({ caseId: "aaaaaaaa-0000-4000-8000-000000000001" });
    expect(refresh).toHaveBeenCalled();
    expect(await screen.findByText(fill(dict.caseStudies.duplicate.done, { name: "Copia di Zeta", code: "ZET-2026-02" }))).toBeTruthy();
  });

  it("has no Link column any more", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    expect(screen.queryByRole("link", { name: /in un’altra scheda/ })).toBeNull();
  });

  it("offers Scarica on approved rows only; the picker lists Presentazione (ticked), then Carosello 1080×1080, with Video under In arrivo", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    const buttons = screen.getAllByRole("button", { name: /^Scarica / });
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([fill(dict.download.caseLabel, { name: "Zeta" })]);
    await user.click(buttons[0]!);
    const dialog = screen.getByRole("dialog", { hidden: true, name: fill(dict.download.caseTitle, { name: "Zeta" }) });
    const boxes = within(dialog).getAllByRole("checkbox", { hidden: true }) as HTMLInputElement[];
    const enabled = boxes.filter((r) => !r.disabled);
    expect(enabled.map((r) => r.closest("label")?.querySelector("span > span")?.textContent)).toEqual([
      dict.download.format.presentazione_16_9.name,
      dict.download.format.carosello_1_1.name,
    ]);
    expect(dict.download.format.carosello_1_1.name).toBe("Carosello 1080×1080");
    expect(enabled.map((r) => r.checked)).toEqual([true, false]);
    const upcoming = boxes.filter((r) => r.disabled).map((r) => r.parentElement?.textContent ?? "");
    expect(upcoming.some((text) => text.includes(dict.download.upcoming.video) && text.includes(dict.download.soon))).toBe(true);
    expect(dialog.textContent).not.toContain("Post 1080×1080");
  });

  it("exports the row's case from its Scarica (Story 5.3)", async () => {
    requestCaseExport.mockResolvedValue({ ok: false, status: 400, error: { code: "FORMAT_NOT_IN_REVISION", message: "x" } });
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    await user.click(screen.getByRole("button", { name: fill(dict.download.caseLabel, { name: "Zeta" }) }));
    const dialog = screen.getByRole("dialog", { hidden: true, name: fill(dict.download.caseTitle, { name: "Zeta" }) });
    await user.click(within(dialog).getByRole("checkbox", { name: new RegExp(dict.download.format.presentazione_16_9.name), hidden: true }));
    await user.click(within(dialog).getByRole("checkbox", { name: new RegExp(dict.download.format.carosello_1_1.name), hidden: true }));
    await user.click(within(dialog).getByRole("button", { name: dict.download.action, hidden: true }));
    expect(requestCaseExport).toHaveBeenCalledExactlyOnceWith({ caseId: "aaaaaaaa-0000-4000-8000-000000000001", formats: ["carosello_1_1"] });
    expect(within(dialog).getByRole("alert", { hidden: true }).textContent).toBe(dict.download.formatMissing);
  });

  it("asks for both formats as one ZIP when both are ticked; with none ticked Scarica is inactive (Story 5.4)", async () => {
    requestCaseExport.mockResolvedValue({ ok: false, status: 409, error: { code: "NOT_APPROVED", message: "x" } });
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    await user.click(screen.getByRole("button", { name: fill(dict.download.caseLabel, { name: "Zeta" }) }));
    const dialog = screen.getByRole("dialog", { hidden: true, name: fill(dict.download.caseTitle, { name: "Zeta" }) });
    const presentazione = within(dialog).getByRole("checkbox", { name: new RegExp(dict.download.format.presentazione_16_9.name), hidden: true });
    const scarica = within(dialog).getByRole("button", { name: dict.download.action, hidden: true });
    await user.click(presentazione);
    expect(scarica.getAttribute("aria-disabled")).toBe("true");
    await user.click(scarica);
    expect(requestCaseExport).not.toHaveBeenCalled();
    await user.click(presentazione);
    await user.click(within(dialog).getByRole("checkbox", { name: new RegExp(dict.download.format.carosello_1_1.name), hidden: true }));
    await user.click(scarica);
    expect(requestCaseExport).toHaveBeenCalledExactlyOnceWith({ caseId: "aaaaaaaa-0000-4000-8000-000000000001", formats: ["presentazione_16_9", "carosello_1_1"] });
  });

  it("offers no Elimina in the list: a draft is deleted from inside it (owner, 2026-10-22)", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    const deleteName = new RegExp(`^${escape(fill(dict.caseStudies.delete.button, { name: "" }))}`);
    expect(screen.queryAllByRole("button", { name: deleteName })).toEqual([]);
  });

  it("keeps the status region mounted and empty while there are results", () => {
    render(<CaseStudiesTable rows={rows} canCreate />);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("opens a Bozza row at /case-studies/new?caseId={id}, Da approvare in the configurator and Approvato on its detail page", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate canEdit />);
    const table = screen.getByRole("table");
    const links = within(table)
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href")?.startsWith("/case-studies") && !a.getAttribute("aria-label"));
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Alfa", `/case-studies/new?caseId=${DRAFT_ID}`],
      ["Émile", "/case-studies/cccccccc-0000-4000-8000-000000000003/configurator"],
      ["Zeta", "/case-studies/aaaaaaaa-0000-4000-8000-000000000001"],
    ]);

    await user.click(within(table).getByText("Acme"));
    expect(push).toHaveBeenCalledWith(`/case-studies/new?caseId=${DRAFT_ID}`);

    push.mockReset();
    await user.click(within(table).getByText("Beta Lumen"));
    expect(push).toHaveBeenCalledWith("/case-studies/cccccccc-0000-4000-8000-000000000003/configurator");

    push.mockReset();
    await user.click(within(table).getByText("Città di Roma"));
    expect(push).toHaveBeenCalledWith("/case-studies/aaaaaaaa-0000-4000-8000-000000000001");
  });

  it("shows Modifica next to Scarica on Approvato rows and on Bozza rows (owner 2026-12-10), with `edit`; it opens the configurator, not the row", () => {
    render(<CaseStudiesTable rows={rows} canCreate canEdit />);
    const edits = screen.getAllByRole("link", { name: /^Modifica / }).filter((a) => a.getAttribute("aria-label")?.endsWith("Zeta"));
    expect(screen.getAllByRole("link", { name: /^Modifica / }).map((a) => a.getAttribute("aria-label"))).toEqual([
      fill(dict.caseStudies.table.editLabel, { name: "Alfa" }),
      fill(dict.caseStudies.table.editLabel, { name: "Zeta" }),
    ]);
    expect(edits.map((a) => [a.getAttribute("aria-label"), a.textContent, a.getAttribute("href")])).toEqual([
      [fill(dict.caseStudies.table.editLabel, { name: "Zeta" }), dict.caseStudies.table.edit, "/case-studies/aaaaaaaa-0000-4000-8000-000000000001/configurator"],
    ]);
    expect([...edits[0]!.closest("td")!.querySelectorAll("button[aria-label]")].map((b) => b.getAttribute("aria-label")).slice(0, 2)).toEqual([
      fill(dict.caseStudies.duplicate.button, { name: "Zeta" }),
      fill(dict.download.caseLabel, { name: "Zeta" }),
    ]);
    fireEvent.click(edits[0]!);
    expect(push).not.toHaveBeenCalled();
  });

  it("opens Bozza and Approvato rows for a role that may not edit: no configurator links, no Modifica", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate={false} canEdit={false} />);
    const table = screen.getByRole("table");
    const links = within(table).getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/case-studies"));
    expect(links.map((a) => a.getAttribute("href"))).toEqual([`/case-studies/new?caseId=${DRAFT_ID}`, "/case-studies/aaaaaaaa-0000-4000-8000-000000000001"]);
    expect(screen.queryAllByRole("link", { name: /^Modifica / })).toEqual([]);
    await user.click(within(table).getByText("Beta Lumen"));
    expect(push).not.toHaveBeenCalled();
    await user.click(within(table).getByText("Città di Roma"));
    expect(push).toHaveBeenCalledWith("/case-studies/aaaaaaaa-0000-4000-8000-000000000001");
  });

  it("starts on ?stato=in_review as the To review queue: Da approvare only, longest waiting first", async () => {
    const user = userEvent.setup();
    // Prima was updated later but has waited longer: the time it entered Da approvare wins.
    const waiting: CaseStudyRow[] = [
      { ...rows[2], inReviewSince: "2026-10-04T10:00:00+00:00" },
      { ...rows[2], id: "eeeeeeee-0000-4000-8000-000000000006", name: "Prima", updatedAt: "2026-10-09T10:00:00+00:00", inReviewSince: "2026-10-02T10:00:00+00:00" },
    ];
    render(<CaseStudiesTable rows={[...rows.slice(0, 2), ...waiting]} canCreate initialStatus="in_review" />);
    expect(segment(SEGMENTS.statuses.in_review).getAttribute("aria-checked")).toBe("true");
    expect(names()).toEqual(["Prima", "Émile"]);
    // No column owns the queue's order; a header click switches to that column's sort.
    expect(screen.getAllByRole("columnheader").some((th) => th.hasAttribute("aria-sort"))).toBe(false);
    await user.click(within(header(COLUMNS.updated)).getByRole("button"));
    expect(names()).toEqual(["Émile", "Prima"]);
  });

  it("keeps ?stato= in step with the filter when asked, leaving ?q= alone", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/case-studies?q=lumen");
    render(<CaseStudiesTable rows={rows} canCreate statusInUrl />);
    await user.click(segment(SEGMENTS.statuses.approved));
    expect(window.location.search).toBe("?q=lumen&stato=approved");
    await user.click(segment(SEGMENTS.all));
    expect(window.location.search).toBe("?q=lumen");
    expect(push).not.toHaveBeenCalled();
  });

  it("leaves the address alone by default (a client's page)", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/clients/x");
    render(<CaseStudiesTable rows={rows} canCreate />);
    await user.click(segment(SEGMENTS.statuses.approved));
    expect(window.location.search).toBe("");
  });

  it("opens nothing for a case In elaborazione", async () => {
    const user = userEvent.setup();
    const generating: CaseStudyRow = { ...rows[2], id: "dddddddd-0000-4000-8000-000000000005", name: "Gamma", clientName: "Gamma Srl", status: "generating" };
    render(<CaseStudiesTable rows={[generating]} canCreate canEdit />);
    const table = screen.getByRole("table");
    expect(within(table).queryAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/case-studies"))).toEqual([]);
    await user.click(within(table).getByText("Gamma Srl"));
    expect(push).not.toHaveBeenCalled();
  });

  describe("a row In elaborazione (Story 3.7b)", () => {
    const generating: CaseStudyRow = { ...rows[2], id: "dddddddd-0000-4000-8000-000000000005", name: "Gamma", clientName: "Gamma Srl", status: "generating" };

    it("says it is still generating, politely, when the row is clicked", async () => {
      const user = userEvent.setup();
      render(<CaseStudiesTable rows={[generating]} canCreate canEdit />);
      expect(screen.getByRole("status").textContent).toBe("");
      await user.click(within(screen.getByRole("table")).getByText("Gamma Srl"));
      expect(screen.getByRole("status").textContent).toBe(dict.caseStudies.table.stillGenerating);
      expect(push).not.toHaveBeenCalled();
    });

    it("does not bring the note back for a row that starts generating later", async () => {
      const user = userEvent.setup();
      const { rerender } = render(<CaseStudiesTable rows={[generating]} canCreate canEdit />);
      await user.click(within(screen.getByRole("table")).getByText("Gamma Srl"));
      expect(screen.getByRole("status").textContent).toBe(dict.caseStudies.table.stillGenerating);
      rerender(<CaseStudiesTable rows={[{ ...generating, status: "in_review" }]} canCreate canEdit />);
      expect(screen.getByRole("status").textContent).toBe("");
      rerender(<CaseStudiesTable rows={[generating]} canCreate canEdit />);
      expect(screen.getByRole("status").textContent).toBe("");
    });

    it("says nothing when a row with a link is clicked", async () => {
      const user = userEvent.setup();
      render(<CaseStudiesTable rows={[rows[1]]} canCreate canEdit />);
      await user.click(within(screen.getByRole("table")).getByText("Acme"));
      expect(screen.getByRole("status").textContent).toBe("");
    });

    it("refreshes about every 5 seconds while a row is generating", () => {
      vi.useFakeTimers();
      render(<CaseStudiesTable rows={[generating, ...rows]} canCreate />);
      expect(refresh).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS));
      expect(refresh).toHaveBeenCalledTimes(1);
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS * 2));
      expect(refresh).toHaveBeenCalledTimes(3);
    });

    it("never refreshes when no row is generating", () => {
      vi.useFakeTimers();
      render(<CaseStudiesTable rows={rows} canCreate />);
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS * 3));
      expect(refresh).not.toHaveBeenCalled();
    });

    it("stops refreshing once none is generating", () => {
      vi.useFakeTimers();
      const { rerender } = render(<CaseStudiesTable rows={[generating]} canCreate />);
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS));
      expect(refresh).toHaveBeenCalledTimes(1);
      rerender(<CaseStudiesTable rows={[{ ...generating, status: "in_review" }]} canCreate />);
      act(() => void vi.advanceTimersByTime(GENERATING_REFRESH_MS * 3));
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });
});

describe("picking cases for a collection from the table", () => {
  const APPROVED_ID = rows[0].id;
  const selection = {
    options: { businessLines: [] as const, sectors: [] },
    cases: [
      {
        id: APPROVED_ID,
        name: "Zeta",
        code: "CIT-2024-10",
        clientId: "client-cit",
        clientName: "Città di Roma",
        clientCode: "CIT",
        businessLines: ["video" as const],
        industry: null,
        approvedAt: "2026-10-02T10:00:00+00:00",
        updatedAt: "2026-10-02T10:00:00+00:00",
      },
    ],
  };
  const tick = () => screen.getByRole("checkbox", { name: fill(dict.library.select.card, { name: "Zeta" }) });

  it("has no tick boxes without a selection mode", () => {
    render(<CaseStudiesTable rows={rows} canCreate={false} />);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("gives Approvato rows only a tick box, hidden until the row is hovered", () => {
    render(<CaseStudiesTable rows={rows} canCreate={false} selection={selection} />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(tick().closest("label")?.className).toContain("group-hover:opacity-100");
    expect(tick().closest("tr")?.className).toContain("group");
  });

  it("ticks without opening the row, then offers Crea raccolta and opens the dialog", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate={false} selection={selection} />);
    await user.click(tick());
    expect(push).not.toHaveBeenCalled();
    expect((tick() as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(dict.library.select.countOne)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: dict.library.select.create }));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("clears the selection with Annulla selezione", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate={false} selection={selection} />);
    await user.click(tick());
    await user.click(screen.getByRole("button", { name: dict.library.select.clear }));
    expect((tick() as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByText(dict.library.select.countOne)).toBeNull();
  });
});

describe("the Approvato badge's status menu (owner, 2026-12-10)", () => {
  it("is a menu button on Approvato rows with canChangeStatus, a plain badge otherwise", () => {
    const { unmount } = render(<CaseStudiesTable rows={rows} canCreate={false} canChangeStatus />);
    const label = fill(dict.caseStudies.statusMenu.label, { name: "Zeta" });
    expect(screen.getByRole("button", { name: label }).getAttribute("aria-haspopup")).toBe("menu");
    expect(screen.getAllByRole("button", { name: /^Cambia lo stato di / })).toHaveLength(rows.filter((r) => r.status === "approved").length);
    unmount();
    render(<CaseStudiesTable rows={rows} canCreate={false} />);
    expect(screen.queryByRole("button", { name: label })).toBeNull();
  });
});

describe("a Bozza with pages (owner, 2026-12-10)", () => {
  it("opens the configurator, with edit; a Bozza without pages opens the wizard", () => {
    const withPages = rows.map((r) => (r.status === "draft" ? { ...r, hasPages: true } : r));
    const { unmount } = render(<CaseStudiesTable rows={withPages} canCreate canEdit />);
    fireEvent.click(screen.getByText("Alfa").closest("tr")!.querySelectorAll("td")[2]!);
    expect(push).toHaveBeenCalledWith(`/case-studies/${DRAFT_ID}/configurator`);
    unmount();
    push.mockReset();
    render(<CaseStudiesTable rows={rows} canCreate canEdit />);
    fireEvent.click(screen.getByText("Alfa").closest("tr")!.querySelectorAll("td")[2]!);
    expect(push).toHaveBeenCalledWith(`/case-studies/new?caseId=${DRAFT_ID}`);
  });

  it("duplicates a Bozza with the draft wording", async () => {
    const user = userEvent.setup();
    render(<CaseStudiesTable rows={rows} canCreate />);
    await user.click(screen.getByRole("button", { name: fill(dict.caseStudies.duplicate.button, { name: "Alfa" }) }));
    expect(screen.getByText(fill(dict.caseStudies.duplicate.draftDescription, { name: "Alfa" }))).toBeTruthy();
  });
});

describe("Modifica on a Bozza row (owner, 2026-12-10)", () => {
  it("goes to the configurator when the Bozza has pages, else to the wizard", () => {
    const label = fill(dict.caseStudies.table.editLabel, { name: "Alfa" });
    const { unmount } = render(<CaseStudiesTable rows={rows.map((r) => (r.status === "draft" ? { ...r, hasPages: true } : r))} canCreate canEdit />);
    expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(`/case-studies/${DRAFT_ID}/configurator`);
    unmount();
    render(<CaseStudiesTable rows={rows} canCreate canEdit />);
    expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(`/case-studies/new?caseId=${DRAFT_ID}`);
  });
});

