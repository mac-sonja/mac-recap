import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { it as dict } from "@/shared/i18n/it";
import { err, ok } from "@/shared/result";

const mocks = vi.hoisted(() => ({ requireSurface: vi.fn(), listCollections: vi.fn(), listClientSectors: vi.fn(), list: vi.fn(), listClientIndustries: vi.fn() }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/_lib/surface", () => ({ requireSurface: mocks.requireSurface }));
vi.mock("./actions", () => ({ renameCollection: vi.fn(), deleteCollection: vi.fn(), createCollection: vi.fn() }));
vi.mock("@/modules/collection", () => ({ listCollections: mocks.listCollections }));
vi.mock("@/modules/case-study", async () => {
  const actual = await vi.importActual<typeof import("@/modules/case-study")>("@/modules/case-study");
  return { BUSINESS_LINES: actual.BUSINESS_LINES, listClientSectors: mocks.listClientSectors, list: mocks.list, listClientIndustries: mocks.listClientIndustries };
});

const { default: CollectionsPage } = await import("./page");

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.requireSurface.mockResolvedValue({ actor: { id: "u", email: "e", displayName: "G", role: "admin" }, landing: "/home" });
  mocks.listClientSectors.mockResolvedValue(ok([{ key: "moda", label: "Moda" }]));
  mocks.list.mockResolvedValue(ok([]));
  mocks.listClientIndustries.mockResolvedValue(ok({}));
});

const render = async () => renderToStaticMarkup(await CollectionsPage());

describe("CollectionsPage (Story 5.10a)", () => {
  it("lists the collections for every role, admin included, with their tags in display order", async () => {
    mocks.listCollections.mockResolvedValue(
      ok([
        {
          id: "c1",
          name: "Pitch moda",
          version: 2,
          tags: { businessLines: ["video", "branding"], industries: ["moda"] },
          caseCount: 3,
          createdBy: { id: "u", name: "Giulia" },
          approvedAt: "2026-11-10T10:00:00Z",
          createdAt: "2026-11-10T10:00:00Z",
          updatedAt: "2026-11-10T10:00:00Z",
        },
      ]),
    );
    const html = await render();
    expect(mocks.requireSurface).toHaveBeenCalledWith("manage collections");
    expect(html).toMatch(/<h1[^>]*>Raccolte<\/h1>/);
    expect(html).toContain('href="/collections/c1"');
    expect(html.indexOf(">Branding<")).toBeLessThan(html.indexOf(">Video &amp; Motion<"));
    expect(html).toContain("3 case");
    expect(html).toContain("Giulia");
    expect(html).toContain(`>${dict.collections.add}</button>`);
  });

  it("offers Crea raccolta on the toolbar and, with none, on the empty card instead of a link to the Galleria", async () => {
    mocks.listCollections.mockResolvedValue(ok([]));
    const html = await render();
    expect(html).not.toContain('href="/library"');
    expect(html).not.toContain("<table");
    expect(html).toContain(`>${dict.collections.emptyAction}</button>`);
  });

  it("reads every approved case for the dialog, and still lists without them", async () => {
    mocks.listCollections.mockResolvedValue(ok([]));
    mocks.list.mockResolvedValue(err({ code: "CASE_LOOKUP_FAILED", message: "m" }));
    await render();
    expect(mocks.list).toHaveBeenCalledWith({ status: "approved" });
    expect(mocks.listClientIndustries).toHaveBeenCalled();
  });

  it("throws into the error boundary when the list fails", async () => {
    mocks.listCollections.mockResolvedValue(err({ code: "COLLECTION_LOOKUP_FAILED", message: "m" }));
    await expect(CollectionsPage()).rejects.toThrow("COLLECTION_LOOKUP_FAILED");
  });
});
