import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor, Role } from "@/modules/access";
import { it as dict } from "@/shared/i18n/it";
import { err, ok, type Result } from "@/shared/result";

const getActor = vi.fn<() => Promise<Result<Actor>>>();

const list = vi.fn();
const listClients = vi.fn();

vi.mock("next/server", () => ({ connection: vi.fn(async () => undefined) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/modules/case-study", () => ({ list: () => list(), listClients: () => listClients() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/case-studies",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
}));
vi.mock("@/modules/access", async () => {
  const actual = await vi.importActual<typeof import("@/modules/access")>("@/modules/access");
  return { ...actual, getActor: () => getActor() };
});

const { default: ToolLayout } = await import("./layout");
const { default: Root } = await import("@/app/page");
const { default: CaseStudiesPage } = await import("./case-studies/page");

const NO_ACTOR = "Non riusciamo a riconoscere il tuo profilo.";

const actor = (role: Role): Actor => ({
  id: "00000000-0000-4000-8000-000000000002",
  email: "dev@example.it",
  displayName: "Dev",
  role,
});

const renderLayout = async () => renderToStaticMarkup(await ToolLayout({ children: <p>content</p> }));

beforeEach(() => {
  getActor.mockReset();
  list.mockReset().mockResolvedValue(ok([{ status: "in_review" }, { status: "in_review" }, { status: "draft" }]));
  listClients.mockReset().mockResolvedValue(ok([{}, {}, {}]));
});

describe("ToolLayout", () => {
  it("shows the nav items and the role label for owner/designer", async () => {
    getActor.mockResolvedValue(ok(actor("owner_designer")));
    const html = await renderLayout();
    expect(html).toContain("<nav");
    expect(html).toContain("Nuova case history");
    expect(html).toContain('href="/home"');
    expect(html).toContain('href="/case-studies"');
    expect(html).toContain('href="/clients"');
    expect(html).not.toContain('href="/organization"');
    expect(html).toContain("Owner");
    expect(html).toContain("content");
  });

  it("shows account/sales/social (Editor) Dashboard, Raccolte, Case history and Clienti in that order, no Galleria or Nuova case (owner 2026-12-14)", async () => {
    getActor.mockResolvedValue(ok(actor("account_sales_social")));
    const html = await renderLayout();
    expect(html).not.toContain("Nuova case");
    expect(html).not.toContain('href="/library"');
    const order = ['href="/home"', 'href="/collections"', 'href="/case-studies"', 'href="/clients"'].map((href) => html.indexOf(href));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("Editor");
  });

  it("shows the admin every owner page plus Organizzazione, and Galleria to nobody", async () => {
    getActor.mockResolvedValue(ok(actor("admin")));
    const admin = await renderLayout();
    expect(admin).toContain("Nuova case history");
    expect(admin).toContain('href="/case-studies"');
    expect(admin).toContain('href="/clients"');
    expect(admin).toContain('href="/organization"');
    expect(admin).toContain("Amministratore");
    expect(admin).not.toContain('href="/library"');
    getActor.mockResolvedValue(ok(actor("account_sales_social")));
    const account = await renderLayout();
    expect(account).not.toContain('href="/library"');
    expect(account).not.toContain('href="/organization"');
    // Story 5.10a: Raccolte for every role, admin included.
    expect(admin).toContain('href="/collections"');
    expect(account).toContain('href="/collections"');
  });

  it("shows the cases to review after Case and no count after Clienti (owner, 2026-10-28)", async () => {
    getActor.mockResolvedValue(ok(actor("owner_designer")));
    const html = await renderLayout();
    expect(html).toContain("2 da approvare");
    expect(html).not.toMatch(/>3<\/span>/);
    expect(html.match(/<a [^>]*href="\/clients"[^>]*>.*?<\/a>/)?.[0]).not.toMatch(/tabular-nums/);
    expect(listClients).not.toHaveBeenCalled();
  });

  it("keeps the shell when the counts can't be read", async () => {
    getActor.mockResolvedValue(ok(actor("owner_designer")));
    list.mockResolvedValue(err({ code: "CASE_STUDY_READ_FAILED", message: "m" }));
    const html = await renderLayout();
    expect(html).toContain("<nav");
    expect(html).not.toContain("da approvare");
  });

  it("mounts the draft-ready toast for the roles that may generate, and no other (Story 3.8)", async () => {
    // Its live region is always there; the toast stack (`draftReady.region`) only while toasts show.
    for (const role of ["owner_designer", "admin"] as const) {
      getActor.mockResolvedValue(ok(actor(role)));
      const html = await renderLayout();
      expect(html).toContain("data-draft-ready-live");
      expect(html).not.toContain(`aria-label="${dict.draftReady.region}"`);
    }
    getActor.mockResolvedValue(ok(actor("account_sales_social")));
    expect(await renderLayout()).not.toContain("data-draft-ready-live");
  });

  it("redirects to sign-in on UNAUTHENTICATED", async () => {
    getActor.mockResolvedValue(err({ code: "UNAUTHENTICATED", message: "m" }));
    await expect(renderLayout()).rejects.toThrow("REDIRECT /sign-in");
  });

  it("renders only the no-actor message when the profile can't be read", async () => {
    getActor.mockResolvedValue(err({ code: "PROFILE_LOOKUP_FAILED", message: "m" }));
    const html = await renderLayout();
    expect(html).toContain(NO_ACTOR);
    expect(html).not.toContain("<nav");
    expect(html).not.toContain("content");
  });
});

describe("Root page", () => {
  it("redirects owner/designer to the Home", async () => {
    getActor.mockResolvedValue(ok(actor("owner_designer")));
    await expect(Root()).rejects.toThrow("REDIRECT /home");
  });

  it("redirects to sign-in on UNAUTHENTICATED", async () => {
    getActor.mockResolvedValue(err({ code: "UNAUTHENTICATED", message: "m" }));
    await expect(Root()).rejects.toThrow("REDIRECT /sign-in");
  });
});

describe("CaseStudiesPage", () => {
  it("redirects a role that may list no case to its landing", async () => {
    getActor.mockResolvedValue(ok(actor("system")));
    await expect(CaseStudiesPage()).resolves.toBeNull();
  });
});
