import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { requireSurface as RequireSurface, ShellActor } from "@/app/_lib/surface";
import type { Actor, Role } from "@/modules/access";
import type { ClientSector, ClientSummary } from "@/modules/case-study";
import { fill, it as dict } from "@/shared/i18n/it";
import { err, ok, type Result } from "@/shared/result";

const requireSurface = vi.fn<typeof RequireSurface>();
const listClientSummaries = vi.fn<() => Promise<Result<ClientSummary[]>>>();
const list = vi.fn<(scope?: unknown) => Promise<Result<{ status: string; client: { id: string } }[]>>>();
const listClientSectors = vi.fn<() => Promise<Result<ClientSector[]>>>();
const listClientIndustries = vi.fn<() => Promise<Result<Record<string, string | null>>>>();
/** Whether the actor may `manage collections` (every role today; off to check the page without it). */
const collections = { allowed: true };
const getClientIntro = vi.fn<(clientId: string) => Promise<Result<{ approvedRevisionId: string | null } | null>>>();
const SECTORS: ClientSector[] = [
  { key: "lusso", label: "Lusso" },
  { key: "nautica", label: "Nautica" },
];

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
}));
vi.mock("@/app/_lib/surface", () => ({ requireSurface: (...args: Parameters<typeof RequireSurface>) => requireSurface(...args) }));
vi.mock("@/modules/access", async () => {
  const actual = await vi.importActual<typeof import("@/modules/access")>("@/modules/access");
  return { ...actual, can: (...args: Parameters<typeof actual.can>) => (args[1] === "manage collections" ? collections.allowed : actual.can(...args)) };
});
vi.mock("@/modules/case-study", () => ({
  BUSINESS_LINES: ["branding", "video"],
  listClientIndustries: () => listClientIndustries(),
  listClientSummaries: () => listClientSummaries(),
  list: (scope: unknown) => list(scope),
  listClientSectors: () => listClientSectors(),
  getClientIntro: (clientId: string) => getClientIntro(clientId),
}));
// The pack's server actions (Story 5.9a) are never called while the page renders.
// The client intro is set aside (owner, 2026-12-09); the pack dialog's intro tests turn it on.
const features = vi.hoisted(() => ({ CLIENT_INTRO_ENABLED: true }));
vi.mock("@/shared/features", () => features);
vi.mock("./export-actions", () => ({ requestClientExport: vi.fn(), getClientExportStatus: vi.fn() }));

vi.mock("./_lib/client-limits", () => ({ clientLimits: () => ({}), clientMaterialLimits: () => ({}) }));
// The panel is a browser component (tested on its own): here only whether the page renders it.
vi.mock("./_components/client-panel", () => ({
  ClientPanel: ({ client, sectors }: { client: unknown; sectors: ClientSector[] }) => (
    <div data-panel={client === null ? "new" : "edit"} data-sectors={sectors.map((sector) => sector.label).join(",")} />
  ),
}));

const { default: ClientsPage } = await import("./page");
const { CLIENTS_SURFACE } = await import("./_lib/clients-surface");
const { default: Loading } = await import("./loading");

const shell = (role: Role, landing = "/case-studies"): ShellActor => ({
  actor: { id: "00000000-0000-4000-8000-000000000002", email: "dev@example.it", displayName: "Dev", role } satisfies Actor,
  landing,
});

const LUMEN: ClientSummary = { id: "cccccccc-0000-4000-8000-000000000001", name: "Lumen Srl", code: "LUM", caseCount: 2, complete: true, logoUrl: null };
const ACME: ClientSummary = { id: "cccccccc-0000-4000-8000-000000000002", name: "Acme", code: "ACM", caseCount: 0, complete: false, logoUrl: null };

const renderPage = async () => renderToStaticMarkup(await ClientsPage());

beforeEach(() => {
  requireSurface.mockReset();
  listClientSummaries.mockReset();
  list.mockReset();
  list.mockResolvedValue(ok([]));
  listClientSectors.mockReset();
  listClientSectors.mockResolvedValue(ok(SECTORS));
  getClientIntro.mockReset();
  getClientIntro.mockResolvedValue(ok(null));
  features.CLIENT_INTRO_ENABLED = true;
  listClientIndustries.mockReset();
  listClientIndustries.mockResolvedValue(ok({}));
  collections.allowed = true;
});

describe("ClientsPage", () => {
  it("guards on list clients and shows a card per client with name, code (mono) and the case count; the uuid only in hrefs", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([ACME, LUMEN]));
    const html = await renderPage();
    expect(requireSurface).toHaveBeenCalledWith(CLIENTS_SURFACE);
    expect(html).toMatch(new RegExp(`<h1[^>]*>${dict.clients.heading}</h1>`));
    expect(html).toContain(dict.clients.lead);
    expect(html).toContain(`<ul aria-label="${dict.clients.table.caption}"`);
    expect(html.match(/<li data-client-id=/g)).toHaveLength(2);
    expect(html).toMatch(/<span class="[^"]*font-mono[^"]*"><span class="sr-only">Codice <\/span>LUM<\/span>/);
    expect(html).toContain(`href="/clients/${LUMEN.id}"`);
    expect(html).toMatch(new RegExp(`<span class="[^"]*tabular-nums[^"]*">${fill(dict.clients.caseCount, { n: 2 })}</span>`));
    expect(html).not.toMatch(new RegExp(`>${LUMEN.id}<`));
  });

  it("offers Scarica (the client pack) only on cards with an approved case", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([ACME, LUMEN]));
    list.mockResolvedValue(
      ok([
        { status: "approved", client: { id: LUMEN.id } },
        { status: "draft", client: { id: LUMEN.id } },
        { status: "draft", client: { id: ACME.id } },
      ]),
    );
    const html = await renderPage();
    expect(html.match(/aria-label="Scarica il pack di [^"]+"/g)).toEqual([`aria-label="${fill(dict.download.packLabel, { name: LUMEN.name })}"`]);
    // Story 5.9a: the intro is read only for cards with Scarica (the dialog's note).
    expect(getClientIntro).toHaveBeenCalledExactlyOnceWith(LUMEN.id);
  });

  it("with the client intro set aside: reads no intro, and the pack's dialog has the cases only and no note", async () => {
    features.CLIENT_INTRO_ENABLED = false;
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([LUMEN]));
    list.mockResolvedValue(ok([{ status: "approved", client: { id: LUMEN.id } }]));
    const html = await renderPage();
    expect(getClientIntro).not.toHaveBeenCalled();
    expect(html).toContain(`aria-label="${fill(dict.download.packLabel, { name: LUMEN.name })}"`);
    expect(html).toContain(dict.download.packDescriptionNoIntroOne);
    expect(html).not.toContain(dict.download.packIntroNote);
  });

  describe("the pack's dialog (Story 5.9a)", () => {
    const withPack = () => {
      requireSurface.mockResolvedValue(shell("owner_designer"));
      listClientSummaries.mockResolvedValue(ok([LUMEN]));
      list.mockResolvedValue(ok([{ status: "approved", client: { id: LUMEN.id } }]));
    };

    it("with an approved intro: Intro e… and no note", async () => {
      withPack();
      getClientIntro.mockResolvedValue(ok({ approvedRevisionId: "eeeeeeee-0000-4000-8000-000000000001" }));
      const html = await renderPage();
      expect(html).toContain(dict.download.packDescriptionOne);
      expect(html).not.toContain(dict.download.packIntroNote);
    });

    it("with an intro that isn't approved: the note", async () => {
      withPack();
      getClientIntro.mockResolvedValue(ok({ approvedRevisionId: null }));
      const html = await renderPage();
      expect(html).toContain(dict.download.packIntroNote);
      expect(html).toContain(dict.download.packDescriptionNoIntroOne);
    });

    it("when the intro can't be read: Scarica stays, the dialog claims nothing", async () => {
      withPack();
      getClientIntro.mockResolvedValue(err({ code: "CLIENT_INTRO_LOOKUP_FAILED", message: "down" }));
      const html = await renderPage();
      expect(html).toContain(`aria-label="${fill(dict.download.packLabel, { name: LUMEN.name })}"`);
      expect(html).not.toContain(dict.download.packIntroNote);
      expect(html).not.toContain(dict.download.packDescriptionOne);
    });
  });

  describe("picking clients for a collection (owner 2026-12-01)", () => {
    const approvedFor = (clientId: string) => ({ id: `case-${clientId}`, name: "Caso", code: "X-1", status: "approved", client: { id: clientId, name: "C", code: "C" }, businessLines: [], approvedAt: null, updatedAt: "2026-11-01T10:00:00Z" });

    it("puts a tick box on the cards of clients with an approved case, with manage collections", async () => {
      requireSurface.mockResolvedValue(shell("owner_designer"));
      listClientSummaries.mockResolvedValue(ok([ACME, LUMEN]));
      list.mockResolvedValue(ok([approvedFor(LUMEN.id)]));
      const html = await renderPage();
      // The cards' list is read once and reused for the dialog's cases.
      expect(list).toHaveBeenCalledOnce();
      expect(html.match(/data-select-client="[^"]+"/g)).toEqual([`data-select-client="${LUMEN.id}"`]);
      expect(html).toContain(`aria-label="${fill(dict.clients.select.card, { name: LUMEN.name })}"`);
    });

    it("lists only approved cases as candidates: a client with drafts only gets no tick box", async () => {
      requireSurface.mockResolvedValue(shell("owner_designer"));
      listClientSummaries.mockResolvedValue(ok([ACME, LUMEN]));
      list.mockResolvedValue(
        ok([
          { ...approvedFor(ACME.id), id: "acme-draft", status: "draft" },
          approvedFor(LUMEN.id),
          { ...approvedFor(LUMEN.id), id: "lumen-draft", status: "draft" },
        ]),
      );
      const html = await renderPage();
      expect(list).toHaveBeenCalledExactlyOnceWith({});
      expect(html.match(/data-select-client="[^"]+"/g)).toEqual([`data-select-client="${LUMEN.id}"`]);
      const { approvedCandidates } = await import("../collections/_lib/candidates");
      const listed = (await list.mock.results[0]!.value) as { value: never[] };
      const candidates = await approvedCandidates(listed.value);
      expect(candidates.ok && candidates.value.map((c) => c.id)).toEqual([`case-${LUMEN.id}`]);
    });

    it("keeps the list and its tick boxes when the sectors can't be read", async () => {
      requireSurface.mockResolvedValue(shell("owner_designer"));
      listClientSummaries.mockResolvedValue(ok([LUMEN]));
      list.mockResolvedValue(ok([approvedFor(LUMEN.id)]));
      listClientSectors.mockResolvedValue(err({ code: "CLIENT_LOOKUP_FAILED", message: "down" }));
      const html = await renderPage();
      expect(html).toContain(LUMEN.name);
      expect(html).toContain(`data-select-client="${LUMEN.id}"`);
    });

    it("shows no tick box without manage collections", async () => {
      collections.allowed = false;
      requireSurface.mockResolvedValue(shell("owner_designer"));
      listClientSummaries.mockResolvedValue(ok([ACME, LUMEN]));
      list.mockResolvedValue(ok([approvedFor(LUMEN.id)]));
      const html = await renderPage();
      expect(html).not.toContain("data-select-client");
      expect(listClientIndustries).not.toHaveBeenCalled();
    });
  });

  it("carries each client's signed logo URL to its card; a client without one has no mark", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    const url = "https://storage.example/clients/lumen/logo.svg?token=a&amp=b";
    listClientSummaries.mockResolvedValue(ok([ACME, { ...LUMEN, logoUrl: url }]));
    const html = await renderPage();
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain(`<img src="https://storage.example/clients/lumen/logo.svg?token=a&amp;amp=b" alt=""`);
    expect(html).not.toMatch(/aria-hidden="true"[^>]*>A<\/span>/);
  });

  it("offers Aggiungi cliente as a link to the add panel, hidden below 1024 px", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([LUMEN]));
    const link = (await renderPage()).match(/<a [^>]*>(?:(?!<\/a>).)*Aggiungi cliente<\/a>/)?.[0] ?? "";
    expect(link).toContain('href="/clients?nuovo=1"');
    expect(link).toContain("hidden lg:inline-flex");
  });

  it("opens the add panel over the list with ?nuovo=1, with manage clients", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([LUMEN]));
    expect(await renderPage()).not.toContain("data-panel");
    const html = renderToStaticMarkup(await ClientsPage({ searchParams: Promise.resolve({ nuovo: "1" }) }));
    // The shared sector list, read when the panel opens (an added sector included).
    expect(html).toContain('<div data-panel="new" data-sectors="Lusso,Nautica"></div>');
    expect(html).toContain(LUMEN.name);
  });

  it("throws into the error boundary when the sectors for the add panel can't be read", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([LUMEN]));
    listClientSectors.mockResolvedValue(err({ code: "CLIENT_LOOKUP_FAILED", message: "down" }));
    await expect(ClientsPage({ searchParams: Promise.resolve({ nuovo: "1" }) })).rejects.toThrow(/CLIENT_LOOKUP_FAILED/);
  });

  it("links every client's name to its page, finished or not", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([ACME, LUMEN]));
    const html = await renderPage();
    expect(html).not.toContain("?modifica=1");
    expect(html).toContain(`href="/clients/${ACME.id}"`);
    expect(html).toContain(`href="/clients/${LUMEN.id}"`);
  });

  it("has no delete control on the list page (delete lives in the edit panel)", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([LUMEN]));
    expect(await renderPage()).not.toMatch(/elimina|rimuovi|cancella cliente/i);
  });

  it("shows the empty state with Aggiungi cliente", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(ok([]));
    const html = await renderPage();
    expect(html).toContain(dict.clients.empty);
    expect(html).toContain(`${dict.clients.emptyReadOnly}</span>`);
    expect(html).toContain(dict.clients.add);
    expect(html).not.toContain(`aria-label="${dict.clients.table.caption}"`);
  });

  describe("read-only, for a role that may only download a client's pack (Story 5.9b)", () => {
    const account = () => {
      requireSurface.mockResolvedValue(shell("account_sales_social", "/library"));
      listClientSummaries.mockResolvedValue(ok([ACME, { ...LUMEN, caseCount: 5, complete: false }]));
      // The approved cases only: Lumen has two, Acme none (its drafts are never listed).
      list.mockResolvedValue(
        ok([
          { status: "approved", client: { id: LUMEN.id } },
          { status: "approved", client: { id: LUMEN.id } },
        ]),
      );
    };

    it("lists only the clients with an approved case, counted by approved cases, each with Scarica", async () => {
      account();
      const html = await renderPage();
      // Approved cases only: for the cards, and for picking clients for a collection.
      expect(list.mock.calls.every(([scope]) => JSON.stringify(scope) === JSON.stringify({ status: "approved" }))).toBe(true);
      expect(html.match(/<li data-client-id=/g)).toHaveLength(1);
      expect(html).toContain(`href="/clients/${LUMEN.id}"`);
      expect(html).not.toContain(ACME.id);
      expect(html).toMatch(new RegExp(`<span class="[^"]*tabular-nums[^"]*">${fill(dict.clients.caseCount, { n: 2 })}</span>`));
      expect(html).not.toContain(fill(dict.clients.caseCount, { n: 5 }));
      expect(html).toContain(`aria-label="${fill(dict.download.packLabel, { name: LUMEN.name })}"`);
      expect(html).not.toContain(dict.clients.incomplete);
      expect(html).not.toContain(dict.clients.complete);
      expect(html).not.toContain(dict.clients.add);
    });

    it("opens no add panel with ?nuovo=1", async () => {
      account();
      const html = renderToStaticMarkup(await ClientsPage({ searchParams: Promise.resolve({ nuovo: "1" }) }));
      expect(html).not.toContain("data-panel");
      expect(html).not.toContain(dict.clients.add);
    });

    it("says no client has an approved case when clients exist but none has one", async () => {
      account();
      list.mockResolvedValue(ok([]));
      const html = await renderPage();
      expect(html).toContain(dict.clients.emptyNoApproved);
      expect(html).not.toContain(dict.clients.emptyReadOnly);
      expect(html).not.toContain(dict.clients.add);
      expect(html).not.toContain("<li data-client-id=");
    });
  });

  it("renders nothing and lists nothing without a usable actor", async () => {
    requireSurface.mockResolvedValue(null);
    expect(await ClientsPage()).toBeNull();
    expect(listClientSummaries).not.toHaveBeenCalled();
  });

  it("fails into the error boundary when the list fails", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    listClientSummaries.mockResolvedValue(err({ code: "CLIENT_LOOKUP_FAILED", message: "down" }));
    await expect(ClientsPage()).rejects.toThrow(/CLIENT_LOOKUP_FAILED/);
  });
});

describe("Loading", () => {
  it("shows skeleton cards hidden from screen readers and announces loading", () => {
    const html = renderToStaticMarkup(<Loading />);
    expect(html.match(/data-skeleton-row/g)).toHaveLength(8);
    expect(html).toContain('<div aria-hidden="true" class="flex flex-col gap-5">');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(`<p role="status" class="sr-only">${dict.clients.loading}</p>`);
    expect(html).toContain("motion-safe:animate-pulse");
    expect(html).not.toMatch(/(^|[\s"])animate-pulse/);
  });
});
