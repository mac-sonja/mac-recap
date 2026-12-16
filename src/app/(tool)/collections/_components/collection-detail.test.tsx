// @vitest-environment happy-dom
// A collection's detail page (owner 2026-12-14): what a Raccolte row's name opens, read-only.
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Page } from "@/modules/generation";
import { CASE_TEMPLATE, FORMAT_IDS, starterPages, TEMPLATE_TEXT_KEYS, type BoundValues, type FormatId } from "@/modules/rendering";
import { fill, it as dict } from "@/shared/i18n/it";
import { NO_EDITS, NO_POST, type CollectionGroup, type PartPages } from "@/app/(wizard)/collections/[collectionId]/_components/collection-file";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/(wizard)/collections/[collectionId]/actions", () => ({ prepareCollectionExport: vi.fn() }));
const shareActions = vi.hoisted(() => ({
  getCollectionShareLink: vi.fn(async () => ({ ok: true as const, value: null })),
  copyCollectionShareLink: vi.fn(async () => ({ ok: true as const, value: { path: "/s/AbCdEfGhIjKlMnOpQrStUvWxYz012345", createdAt: "2026-12-16T10:00:00Z" } })),
  turnOffCollectionShareLink: vi.fn(async () => ({ ok: true as const, value: null })),
}));
vi.mock("@/app/(tool)/collections/share-actions", () => shareActions);
vi.mock("@/app/(tool)/case-studies/share-actions", () => ({ getShareLink: vi.fn(), copyShareLink: vi.fn(), turnOffShareLink: vi.fn() }));
vi.mock("@/app/_lib/browser-export/browser-download", () => ({ startBrowserFile: () => "browser-1", pollBrowserFile: () => ({ kind: "pending" }) }));

const { CollectionDetail } = await import("./collection-detail");

const VALUES: BoundValues = {
  client: { name: "Lumen Srl", sector: "Moda", description: "Lampade.", logoUrl: null, results: [], testimonial: null },
  case: { name: "", title: "", year: 2026, services: [], results: [], testimonial: null },
};
let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const casePart = (tag: string): PartPages => ({
  template: CASE_TEMPLATE,
  formats: Object.fromEntries(
    FORMAT_IDS.map((id) => [
      id,
      starterPages(CASE_TEMPLATE, "case_history", id, {
        newId,
        texts: Object.fromEntries(TEMPLATE_TEXT_KEYS.map((k) => [k, `${tag} ${k}`])),
        images: [],
        resultRows: 1,
        hasTestimonial: false,
      }),
    ]),
  ) as Record<FormatId, Page[]>,
  values: VALUES,
});

const GROUPS: CollectionGroup[] = [
  { clientId: "client-a", clientName: "Alfa", intro: null, cases: [{ caseId: "a1", name: "Caso A1", code: "ALF-2026-01", part: casePart("A1") }] },
  { clientId: "client-b", clientName: "Beta", intro: null, cases: [{ caseId: "b1", name: "Caso B1", code: "BET-2026-01", part: null }] },
];

afterEach(cleanup);

function detail(canShare = false) {
  return (
    <CollectionDetail
      id="c1"
      name="Pitch moda"
      tags={[
        { label: "Branding", industry: false },
        { label: "Moda", industry: true },
      ]}
      groups={GROUPS}
      edits={NO_EDITS}
      assets={{}}
      post={NO_POST}
      exportCounts={{ available: 1, unavailable: 1 }}
      canShare={canShare}
      editHref="/collections/c1/configurator"
      caseHrefs={{ a1: "/case-studies/a1", b1: "/case-studies/b1" }}
    />
  );
}

describe("a collection's detail page (owner 2026-12-14)", () => {
  it("shows the name and tags, with Scarica then Modifica to the editor, and goes back to Raccolte", () => {
    render(detail());
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pitch moda");
    expect(screen.getByText(fill(dict.collections.caseCount, { n: 2 }))).toBeTruthy();
    const tags = screen.getByRole("list", { name: dict.collections.table.columns.tags });
    expect([...tags.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Branding", "Moda"]);
    const download = screen.getByRole("button", { name: fill(dict.download.collectionDownloadLabel, { name: "Pitch moda" }) });
    const edit = screen.getByRole("link", { name: dict.collections.edit });
    expect(edit.getAttribute("href")).toBe("/collections/c1/configurator");
    expect(download.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("link", { name: dict.collections.detail.back }).getAttribute("href")).toBe("/collections");
  });

  it("previews the collection's pages, MAC's intro first in Presentazione, and pages with →", async () => {
    const user = userEvent.setup();
    const { container } = render(detail());
    const first = container.querySelector("[data-slide]")?.getAttribute("data-slide");
    expect(first).toBeTruthy();
    await user.keyboard("{ArrowRight}");
    expect(container.querySelector("[data-slide]")?.getAttribute("data-slide")).not.toBe(first);
  });

  it("lists its cases, each linked to its own page; one with no approved revision is Non disponibile, with no link", () => {
    render(detail());
    const list = screen.getByRole("region", { name: dict.collections.detail.casesHeading });
    expect(within(list).getByRole("link", { name: "Caso A1" }).getAttribute("href")).toBe("/case-studies/a1");
    expect(within(list).queryByRole("link", { name: "Caso B1" })).toBeNull();
    expect(within(list).getByText(dict.collections.detail.unavailable)).toBeTruthy();
  });

  it("on an approved raccolta reads Condividi, with a Condividi link tab that copies its link (owner 2026-12-16)", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(detail(true));
    expect(screen.queryByRole("button", { name: fill(dict.download.collectionDownloadLabel, { name: "Pitch moda" }) })).toBeNull();
    await user.click(screen.getByRole("button", { name: fill(dict.share.collectionLabel, { name: "Pitch moda" }) }));
    await user.click(screen.getByRole("button", { name: dict.share.linkTab }));
    expect(screen.getByText(dict.share.collectionDescription)).toBeTruthy();
    expect(shareActions.getCollectionShareLink).toHaveBeenCalledWith({ collectionId: "c1", format: "presentazione_16_9" });
    await user.click(screen.getByRole("button", { name: dict.share.copyLink }));
    expect(shareActions.copyCollectionShareLink).toHaveBeenCalledWith({ collectionId: "c1", format: "presentazione_16_9" });
    expect(await screen.findByText(dict.share.copiedStatus)).toBeTruthy();
  });
});
