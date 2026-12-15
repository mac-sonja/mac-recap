// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fill, it as dict } from "@/shared/i18n/it";
import { CaseShareButton } from "./case-share-button";

const getShareLink = vi.fn<(input: unknown) => Promise<{ ok: true; value: null }>>(async () => ({ ok: true, value: null }));
vi.mock("@/app/(tool)/case-studies/share-actions", () => ({ getShareLink: (input: unknown) => getShareLink(input), copyShareLink: vi.fn(), turnOffShareLink: vi.fn() }));
vi.mock("@/app/(tool)/case-studies/export-actions", () => ({ startCaseExport: vi.fn(), pollCaseExport: vi.fn() }));
vi.mock("@/app/_lib/browser-export/browser-download", () => ({ startBrowserFile: vi.fn(), pollBrowserFile: vi.fn() }));

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const NAME = "Rebrand Lumen";

afterEach(() => {
  cleanup();
  getShareLink.mockClear();
});

describe("CaseShareButton (owner 2026-12-15: no menu, one popup with tabs)", () => {
  it("opens the popup at once on Scarica; the Condividi link tab shows the link panel", async () => {
    const user = userEvent.setup();
    render(<CaseShareButton caseId={ID} shareCaseId={ID} name={NAME} currentFormat="presentazione_16_9" />);
    const trigger = screen.getByRole("button", { name: fill(dict.share.label, { name: NAME }) });
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    await user.click(trigger);
    expect(screen.queryByRole("menu")).toBeNull();
    const dialog = screen.getByRole("dialog", { name: fill(dict.share.label, { name: NAME }) });
    expect(within(dialog).getByRole("button", { name: dict.download.action, pressed: true })).toBeTruthy();
    expect(within(dialog).getByRole("checkbox", { name: /Presentazione/ })).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: dict.share.linkTab, pressed: false }));
    expect(within(dialog).getByRole("button", { name: dict.share.copyLink })).toBeTruthy();
    expect(getShareLink).toHaveBeenCalledWith({ caseId: ID, format: "presentazione_16_9" });
  });

  it("shows only the export picker without create link: no tabs", async () => {
    const user = userEvent.setup();
    render(<CaseShareButton caseId={ID} shareCaseId={null} name={NAME} />);
    await user.click(screen.getByRole("button", { name: fill(dict.share.label, { name: NAME }) }));
    const dialog = screen.getByRole("dialog", { name: fill(dict.download.caseExportTitle, { name: NAME }) });
    expect(within(dialog).queryByRole("button", { name: dict.share.linkTab })).toBeNull();
    expect(within(dialog).getByRole("checkbox", { name: /Presentazione/ })).toBeTruthy();
  });
});
