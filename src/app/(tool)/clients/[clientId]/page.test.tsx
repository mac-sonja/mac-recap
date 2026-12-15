import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { requireSurface as RequireSurface, ShellActor } from "@/app/_lib/surface";
import type { Actor, Role } from "@/modules/access";
import type { CaseStudy, ClientDetail, ClientIntro, ClientSector, ListedClientAsset, ListScope } from "@/modules/case-study";
import { fill, it as dict } from "@/shared/i18n/it";
import { err, ok, type Result } from "@/shared/result";

const requireSurface = vi.fn<typeof RequireSurface>();
const getClient = vi.fn<(id: unknown) => Promise<Result<ClientDetail>>>();
const list = vi.fn<(scope: ListScope) => Promise<Result<CaseStudy[]>>>();
const listClientMaterial = vi.fn<(input: unknown) => Promise<Result<ListedClientAsset[]>>>();
const listClientSectors = vi.fn<() => Promise<Result<ClientSector[]>>>();
const getClientIntro = vi.fn<(clientId: unknown) => Promise<Result<ClientIntro | null>>>();
const startClientIntro = vi.fn<(actor: Actor, input: unknown, enqueue: unknown) => Promise<Result<unknown>>>();
const SECTORS: ClientSector[] = [
  { key: "interior_design", label: "Interior design" },
  { key: "energia", label: "Energia" },
  { key: "risorse_umane", label: "Risorse umane" },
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
const kickAiJobs = vi.hoisted(() => vi.fn());
vi.mock("@/server/ai-jobs", () => ({ kickAiJobs }));
vi.mock("@/modules/case-study", () => ({
  getClient: (id: unknown) => getClient(id),
  list: (scope: ListScope) => list(scope),
  listClientMaterial: (input: unknown) => listClientMaterial(input),
  listClientSectors: () => listClientSectors(),
  getClientIntro: (clientId: unknown) => getClientIntro(clientId),
  startClientIntro: (actor: Actor, input: unknown, enqueue: unknown) => startClientIntro(actor, input, enqueue),
}));
const enqueue = vi.hoisted(() => vi.fn());
vi.mock("@/modules/jobs", () => ({ enqueue }));
// The client intro is set aside (owner, 2026-12-09): most tests here cover it switched on, so it
// still works when it comes back; "the client intro set aside" covers the page as it ships.
const features = vi.hoisted(() => ({ CLIENT_INTRO_ENABLED: true }));
vi.mock("@/shared/features", () => features);

// The pack's server actions (Story 5.9a) are never called while the page renders.
vi.mock("../export-actions", () => ({ requestClientExport: vi.fn(), getClientExportStatus: vi.fn() }));

vi.mock("../_lib/client-limits", () => ({ clientLimits: () => ({}), clientMaterialLimits: () => ({}) }));
// The panel is a browser component (tested on its own): here only what the page hands it.
vi.mock("../_components/client-panel", () => ({
  ClientPanel: ({
    client,
    caseCount,
    sectors,
  }: {
    client: ClientDetail;
    caseCount: number | null;
    sectors: ClientSector[];
  }) => (
    <div
      data-panel={client.id}
      data-case-count={String(caseCount)}
      data-sectors={sectors.map((sector) => sector.key).join(",")}
    />
  ),
}));

const { default: ClientPage } = await import("./page");
const { CLIENTS_SURFACE } = await import("../_lib/clients-surface");
const { default: Loading } = await import("./loading");

const shell = (role: Role, landing = "/case-studies"): ShellActor => ({
  actor: { id: "00000000-0000-4000-8000-000000000002", email: "dev@example.it", displayName: "Dev", role } satisfies Actor,
  landing,
});

const LUMEN: ClientDetail = {
  id: "cccccccc-0000-4000-8000-000000000001",
  name: "Lumen Srl",
  code: "LUM",
  industry: null,
  description: null,
  logoId: null,
  brief: {
    context: "Contesto segreto",
    solution: "Soluzione segreta",
    results: [{ label: "Risultati segreti", value: "+1%" }],
    testimonialQuote: "Frase segreta",
    testimonialAuthor: "Autore segreto",
  },
  logoUrl: null,
};
const LOGO_URL = "https://project.supabase.co/storage/v1/object/sign/material/clients/x/logos/y.png?token=g";

const caseStudy = (over: Partial<CaseStudy> = {}): CaseStudy => ({
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  code: "LUM-2026-01",
  number: 1,
  name: "Rebrand",
  client: { id: LUMEN.id, name: LUMEN.name, code: LUMEN.code },
  year: 2026,
  locale: "it",
  businessLines: ["branding"],
  status: "draft",
  projectOrderRef: null,
  headRevisionId: null,
  approvedRevisionId: null,
  headVersion: 0,
  createdBy: "00000000-0000-4000-8000-000000000002",
  createdAt: "2026-10-01T10:00:00+00:00",
  updatedAt: "2026-10-13T07:05:00+00:00",
  deletedAt: null,
  ...over,
});

const renderPage = async (clientId: string = LUMEN.id, search: { modifica?: string } = {}) =>
  renderToStaticMarkup(await ClientPage({ params: Promise.resolve({ clientId }), searchParams: Promise.resolve(search) }));

beforeEach(() => {
  requireSurface.mockReset();
  getClient.mockReset();
  list.mockReset();
  listClientMaterial.mockReset();
  features.CLIENT_INTRO_ENABLED = true;
  requireSurface.mockResolvedValue(shell("owner_designer"));
  getClient.mockResolvedValue(ok(LUMEN));
  list.mockResolvedValue(ok([caseStudy()]));
  listClientSectors.mockReset();
  listClientSectors.mockResolvedValue(ok(SECTORS));
  getClientIntro.mockReset();
  getClientIntro.mockResolvedValue(ok(null));
  // Started, but the intro reads back as none: the page shows what it reads.
  startClientIntro.mockReset();
  startClientIntro.mockResolvedValue(ok({ outcome: "started" }));
  kickAiJobs.mockReset();
});

const intro = (status: ClientIntro["status"]): ClientIntro => ({
  id: "dddddddd-0000-4000-8000-000000000001",
  clientId: LUMEN.id,
  status,
  headRevisionId: null,
  approvedRevisionId: null,
  headVersion: 0,
  createdBy: "00000000-0000-4000-8000-000000000002",
  createdAt: "2026-11-06T10:00:00+00:00",
  updatedAt: "2026-11-06T10:00:00+00:00",
});

const NEW_HREF = `/case-studies/new?clientId=${LUMEN.id}`;

describe("ClientPage", () => {
  describe("AI writing inline (AD-10 amended)", () => {
    it("runs pending AI writing on each render while the intro is generating", async () => {
      getClientIntro.mockResolvedValue(ok(intro("generating")));
      await renderPage();
      expect(kickAiJobs).toHaveBeenCalledTimes(1);
    });

    it("runs it while one of the client's cases is generating", async () => {
      list.mockResolvedValue(ok([caseStudy({ status: "generating" })]));
      await renderPage();
      expect(kickAiJobs).toHaveBeenCalledTimes(1);
    });

    it.each(["in_review", "draft"] as const)("runs nothing with the intro %s and no case generating", async (status) => {
      getClientIntro.mockResolvedValue(ok(intro(status)));
      await renderPage();
      expect(kickAiJobs).not.toHaveBeenCalled();
      expect(startClientIntro).not.toHaveBeenCalled();
    });

    it("starts the intro of a client that has none, images or not, then runs the writing (owner, 2026-12-09)", async () => {
      getClientIntro.mockResolvedValueOnce(ok(null)).mockResolvedValueOnce(ok(intro("generating")));
      const html = await renderPage();
      expect(startClientIntro).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ role: "owner_designer" }), { clientId: LUMEN.id }, enqueue);
      expect(kickAiJobs).toHaveBeenCalledTimes(1);
      expect(html).toContain('data-intro-status="generating"');
    });

    it("still renders, with no badge, when the start fails", async () => {
      startClientIntro.mockResolvedValue(err({ code: "JOB_ENQUEUE_FAILED", message: "down" }));
      const html = await renderPage();
      expect(html).not.toContain("data-intro-status");
      expect(kickAiJobs).not.toHaveBeenCalled();
    });
  });

  describe("Scarica, the client's pack (Story 5.9a)", () => {
    const PACK = `aria-label="${fill(dict.download.packLabel, { name: LUMEN.name })}"`;

    it("is offered once the client has an approved case", async () => {
      list.mockResolvedValue(ok([caseStudy({ status: "approved" }), caseStudy({ id: "aaaaaaaa-0000-4000-8000-000000000002", status: "draft" })]));
      const html = await renderPage();
      expect(html).toContain(PACK);
      // Owner 2026-12-15: Crea nuova case history first, then Scarica le case approvate.
      expect(html).toContain(dict.download.packAction);
      expect(html.indexOf(`>${dict.clients.detail.newCase}</a>`)).toBeGreaterThan(-1);
      expect(html.indexOf(`>${dict.clients.detail.newCase}</a>`)).toBeLessThan(html.indexOf(PACK));
    });

    it("with an approved intro: Intro e… and no note", async () => {
      list.mockResolvedValue(ok([caseStudy({ status: "approved" })]));
      getClientIntro.mockResolvedValue(ok({ ...intro("approved"), approvedRevisionId: "eeeeeeee-0000-4000-8000-000000000001" }));
      const html = await renderPage();
      expect(html).toContain(dict.download.packDescriptionOne);
      expect(html).not.toContain(dict.download.packIntroNote);
    });

    it("with an intro that isn't approved: the note", async () => {
      list.mockResolvedValue(ok([caseStudy({ status: "approved" })]));
      getClientIntro.mockResolvedValue(ok(intro("in_review")));
      const html = await renderPage();
      expect(html).toContain(dict.download.packIntroNote);
      expect(html).toContain(dict.download.packDescriptionNoIntroOne);
    });

    it("is not offered while the client has only cases that aren't approved", async () => {
      list.mockResolvedValue(ok([caseStudy({ status: "draft" }), caseStudy({ id: "aaaaaaaa-0000-4000-8000-000000000002", status: "in_review" })]));
      getClientIntro.mockResolvedValue(ok({ ...intro("approved"), approvedRevisionId: "eeeeeeee-0000-4000-8000-000000000001" }));
      expect(await renderPage()).not.toContain(PACK);
    });
  });

  it("shows the name (no code, owner 2026-12-15), Modifica, the new-case call to action and the client's cases only", async () => {
    const html = await renderPage();
    expect(requireSurface).toHaveBeenCalledWith(CLIENTS_SURFACE);
    expect(getClient).toHaveBeenCalledWith(LUMEN.id);
    expect(list).toHaveBeenCalledExactlyOnceWith({ clientId: LUMEN.id });
    expect(html).toMatch(/<h1[^>]*>Lumen Srl<\/h1>/);
    expect(html).not.toContain(">LUM<");
    const edit = html.match(new RegExp(`<a [^>]*>(?:(?!</a>).)*${dict.clients.edit}</a>`))?.[0] ?? "";
    expect(edit).toContain(`href="/clients/${LUMEN.id}?modifica=1"`);
    expect(edit).toContain("hidden");
    expect(edit).toContain("lg:inline-flex");
    const newCase = html.match(new RegExp(`<a [^>]*>${dict.clients.detail.newCase}</a>`))?.[0] ?? "";
    expect(newCase).toContain(`href="${NEW_HREF}"`);
    // Owner 2026-12-15: Modifica on the top right, after the profile and its Scarica / new-case row.
    expect(html.indexOf(edit)).toBeGreaterThan(html.indexOf(newCase));
    expect(html).toMatch(new RegExp(`<div class="shrink-0"><a [^>]*>(?:(?!</a>).)*${dict.clients.edit}</a></div>`));
    // With a case, the header's call to action is back (RECAP-100).
    expect(html.indexOf(`href="${NEW_HREF}"`)).toBeLessThan(html.indexOf("client-cases-heading"));
    // The table shows no case code (owner 2026-12-14).
    expect(html).not.toContain("LUM-2026-01");
    expect(html).toContain("Rebrand");
  });

  it.each([
    ["no intro and no approved case", () => undefined],
    ["an approved case", () => list.mockResolvedValue(ok([caseStudy({ status: "approved" })]))],
    ["an Approvato intro", () => getClientIntro.mockResolvedValue(ok(intro("approved")))],
  ])("shows no Modifica layout (suspended, owner 2026-12-09) with %s; no panel without ?modifica=1", async (_name, arrange) => {
    arrange();
    const html = await renderPage();
    expect(html).not.toContain(dict.clientPanel.layout);
    expect(html).not.toContain(dict.clientPanel.layoutReason);
    expect(html).not.toContain("data-panel");
    expect(listClientMaterial).not.toHaveBeenCalled();
  });

  it("opens the edit panel with ?modifica=1, handing it the case count (the client's files are no longer asked there)", async () => {
    list.mockResolvedValue(ok([caseStudy(), caseStudy({ id: "aaaaaaaa-0000-4000-8000-000000000002" })]));
    const html = await renderPage(LUMEN.id, { modifica: "1" });
    expect(listClientMaterial).not.toHaveBeenCalled();
    expect(list).toHaveBeenLastCalledWith({ clientId: LUMEN.id });
    expect(html).toContain(
      `<div data-panel="${LUMEN.id}" data-case-count="2" data-sectors="interior_design,energia,risorse_umane,lusso,nautica"></div>`,
    );
  });

  describe("the intro's status (Story 3.11)", () => {
    it("shows no badge while the client has no intro", async () => {
      const html = await renderPage();
      expect(getClientIntro).toHaveBeenCalledWith(LUMEN.id);
      expect(html).not.toContain("data-intro-status");
      expect(html).not.toContain(dict.clients.detail.intro);
    });

    it.each([
      ["generating", "In elaborazione"],
      ["in_review", "Da approvare"],
      ["draft", "Bozza"],
    ] as const)("shows Introduzione: and the %s badge", async (status, label) => {
      getClientIntro.mockResolvedValue(ok(intro(status)));
      const html = await renderPage();
      expect(html).toMatch(new RegExp(`<p role="status" aria-live="polite" data-intro-status="${status}"[^>]*><span>${dict.clients.detail.intro}</span><span data-status="${status}"[^>]*>${label}</span></p>`));
    });

    it.each(["in_review", "approved"] as const)("offers Apri to the intro's configurator once it is %s (Story 4.11a)", async (status) => {
      getClientIntro.mockResolvedValue(ok(intro(status)));
      const html = await renderPage();
      const open = html.match(new RegExp(`<a [^>]*>${dict.clients.detail.openIntro}</a>`))?.[0] ?? "";
      expect(open).toContain(`href="/clients/${LUMEN.id}/configurator"`);
    });

    it.each(["generating", "draft"] as const)("offers no Apri while the intro is %s", async (status) => {
      getClientIntro.mockResolvedValue(ok(intro(status)));
      const html = await renderPage();
      // No Apri beside the badge.
      expect(html).not.toContain(dict.clients.detail.openIntro);
      expect(html).not.toMatch(new RegExp(`href="/clients/${LUMEN.id}/configurator"`));
    });

    it("throws into the error boundary when the intro can't be read", async () => {
      getClientIntro.mockResolvedValue(err({ code: "CLIENT_INTRO_LOOKUP_FAILED", message: "down" }));
      await expect(renderPage()).rejects.toThrow(/CLIENT_INTRO_LOOKUP_FAILED/);
    });
  });

  it("throws into the error boundary when the sectors can't be read", async () => {
    listClientSectors.mockResolvedValue(err({ code: "CLIENT_LOOKUP_FAILED", message: "down" }));
    await expect(renderPage()).rejects.toThrow(/CLIENT_LOOKUP_FAILED/);
  });

  describe("the client intro set aside (owner, 2026-12-09)", () => {
    beforeEach(() => {
      features.CLIENT_INTRO_ENABLED = false;
    });

    it("reads and starts no intro, shows no intro status and runs no writing for it", async () => {
      getClientIntro.mockResolvedValue(ok(intro("generating")));
      const html = await renderPage();
      expect(getClientIntro).not.toHaveBeenCalled();
      expect(startClientIntro).not.toHaveBeenCalled();
      expect(kickAiJobs).not.toHaveBeenCalled();
      expect(html).not.toContain("data-intro-status");
      expect(html).not.toContain(dict.clients.detail.intro);
    });

    it("still runs the writing while one of the client's cases is generating", async () => {
      list.mockResolvedValue(ok([caseStudy({ status: "generating" })]));
      await renderPage();
      expect(kickAiJobs).toHaveBeenCalledTimes(1);
    });

    it("offers Scarica with the cases only, and no note about the intro", async () => {
      list.mockResolvedValue(ok([caseStudy({ status: "approved" })]));
      const html = await renderPage();
      expect(html).toContain(dict.download.packDescriptionNoIntroOne);
      expect(html).not.toContain(dict.download.packIntroNote);
    });
  });

  it("shows nothing for an existing client with no info: no logo, no placeholders", async () => {
    const html = await renderPage();
    expect(html).not.toContain("<img");
    expect(html).not.toContain("Settore");
    expect(html).not.toContain("bg-logo-tile");
  });

  it("shows the logo on a white tile, the one sector as a pill and the description above the cases, never the brief", async () => {
    getClient.mockResolvedValue(
      ok({
        ...LUMEN,
        industry: "energia",
        description: "Brand di moda\ndal 1990.",
        logoId: "eeeeeeee-0000-4000-8000-000000000001",
        logoUrl: LOGO_URL,
      }),
    );
    const html = await renderPage();
    expect(html).toMatch(/<div class="[^"]*bg-logo-tile[^"]*"><img src="[^"]+" alt="Logo Lumen Srl"/);
    expect(html).toContain(`src="${LOGO_URL.replace(/&/g, "&amp;")}"`);
    expect(html).toMatch(/<ul aria-label="Settore"[^>]*><li class="[^"]*rounded-full[^"]*">Energia<\/li><\/ul>/);
    expect(html).not.toContain("Interior design");
    expect(html).not.toContain("Lusso");
    expect(html).not.toMatch(/segret[oai]/);
    expect(html).toContain("Brand di moda\ndal 1990.");
    expect(html.indexOf("Brand di moda")).toBeLessThan(html.indexOf("client-cases-heading"));
  });

  it("labels an added sector from the shared list", async () => {
    getClient.mockResolvedValue(ok({ ...LUMEN, industry: "nautica" }));
    expect(await renderPage()).toMatch(/<ul aria-label="Settore"[^>]*><li [^>]*>Nautica<\/li><\/ul>/);
  });

  it("renders without the logo when it could not be signed", async () => {
    getClient.mockResolvedValue(ok({ ...LUMEN, logoId: "eeeeeeee-0000-4000-8000-000000000001", logoUrl: null }));
    const html = await renderPage();
    expect(html).not.toContain("<img");
    expect(html).toMatch(/<h1[^>]*>Lumen Srl<\/h1>/);
  });

  it("shows the no-cases line with the new-case call to action preselecting the client", async () => {
    list.mockResolvedValue(ok([]));
    const html = await renderPage();
    expect(html).toContain(dict.clients.detail.noCases);
    // RECAP-100: only the empty state's call to action, preselecting the client; none in the header.
    expect(html.split(`href="${NEW_HREF}"`)).toHaveLength(2);
    expect(html.indexOf(`href="${NEW_HREF}"`)).toBeGreaterThan(html.indexOf("client-cases-heading"));
  });

  it.each([
    ["unknown", "cccccccc-0000-4000-8000-00000000ffff"],
    ["malformed", "LUM"],
  ])("goes back to /clients for an %s id, listing nothing", async (_label, clientId) => {
    getClient.mockResolvedValue(err({ code: "CLIENT_NOT_FOUND", message: "m" }));
    await expect(renderPage(clientId)).rejects.toThrow("REDIRECT /clients");
    expect(getClient).toHaveBeenCalledWith(clientId);
    expect(list).not.toHaveBeenCalled();
  });

  describe("read-only, for a role that may only download a client's pack (Story 5.9b)", () => {
    const APPROVED_ID = "aaaaaaaa-0000-4000-8000-000000000002";
    const account = () => {
      requireSurface.mockResolvedValue(shell("account_sales_social", "/library"));
      getClient.mockResolvedValue(ok({ ...LUMEN, industry: "energia", description: "Brand di moda." }));
      getClientIntro.mockResolvedValue(ok({ ...intro("approved"), approvedRevisionId: "eeeeeeee-0000-4000-8000-000000000001" }));
      list.mockResolvedValue(ok([caseStudy({ id: APPROVED_ID, code: "LUM-2026-02", name: "Campagna", status: "approved" })]));
    };

    it("shows the profile, the approved cases (each to its case page) and Scarica; no edit, layout, intro or new-case controls", async () => {
      account();
      const html = await renderPage();
      expect(list).toHaveBeenCalledExactlyOnceWith({ status: "approved", clientId: LUMEN.id });
      expect(html).toMatch(/<h1[^>]*>Lumen Srl<\/h1>/);
      expect(html).not.toContain(">LUM<");
      expect(html).toContain("Energia");
      expect(html).toContain("Brand di moda.");
      expect(html).toContain("Campagna");
      expect(html).toContain(`href="/case-studies/${APPROVED_ID}"`);
      expect(html).toContain(`aria-label="${fill(dict.download.packLabel, { name: LUMEN.name })}"`);
      expect(html).toContain(dict.download.packDescriptionOne);
      expect(html).not.toContain("data-intro-status");
      expect(html).not.toContain(dict.clients.detail.intro);
      expect(html).not.toContain("/configurator");
      expect(html).not.toContain(dict.clientPanel.layout);
      expect(html).not.toContain("?modifica=1");
      expect(html).not.toContain(dict.clients.detail.newCase);
      expect(html).not.toContain("/case-studies/new");
    });

    it("leaves out any case that isn't approved, even if one slipped into the list", async () => {
      account();
      list.mockResolvedValue(ok([caseStudy({ id: APPROVED_ID, name: "Campagna", status: "approved" }), caseStudy({ name: "Bozza segreta", status: "draft" })]));
      const html = await renderPage();
      expect(html).toContain("Campagna");
      expect(html).not.toContain("Bozza segreta");
    });

    it("opens no edit panel with ?modifica=1", async () => {
      account();
      const html = await renderPage(LUMEN.id, { modifica: "1" });
      expect(html).not.toContain("data-panel");
      expect(listClientMaterial).not.toHaveBeenCalled();
    });

    it("opens a client with no approved case too, with no Scarica (owner 2026-12-14)", async () => {
      account();
      list.mockResolvedValue(ok([]));
      const html = await renderPage();
      expect(html).toContain(dict.clients.detail.noCases);
      expect(html).not.toContain(dict.download.packAction);
    });
  });

  it("throws into the error boundary when the client lookup fails", async () => {
    getClient.mockResolvedValue(err({ code: "CLIENT_LOOKUP_FAILED", message: "down" }));
    await expect(renderPage()).rejects.toThrow(/CLIENT_LOOKUP_FAILED/);
  });

  it("throws into the error boundary when the cases can't be listed", async () => {
    list.mockResolvedValue(err({ code: "CASE_STUDY_LOOKUP_FAILED", message: "down" }));
    await expect(renderPage()).rejects.toThrow(/CASE_STUDY_LOOKUP_FAILED/);
  });

  it("renders nothing without a usable actor", async () => {
    requireSurface.mockResolvedValue(null);
    expect(await ClientPage({ params: Promise.resolve({ clientId: LUMEN.id }) })).toBeNull();
    expect(getClient).not.toHaveBeenCalled();
  });
});

describe("Loading", () => {
  it("shows skeleton rows hidden from screen readers and announces loading", () => {
    const html = renderToStaticMarkup(<Loading />);
    expect(html.match(/data-skeleton-row/g)).toHaveLength(4);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain(`<p role="status" class="sr-only">${dict.clients.loading}</p>`);
    expect(html).toContain("motion-safe:animate-pulse");
    expect(html).not.toMatch(/(^|[\s"])animate-pulse/);
  });
});
