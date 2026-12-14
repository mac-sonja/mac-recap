import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShellActor } from "@/app/_lib/surface";
import type { Actor, Role } from "@/modules/access";
import type { CaseActivity, ListedCaseStudy, ListScope } from "@/modules/case-study";
import { it as dict } from "@/shared/i18n/it";
import { err, ok, type Result } from "@/shared/result";

const requireSurface = vi.fn<(action: string) => Promise<ShellActor | null>>();
const list = vi.fn<(scope: ListScope) => Promise<Result<ListedCaseStudy[]>>>();
const listActivity = vi.fn<(scope: ListScope) => Promise<Result<CaseActivity[]>>>();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT ${path}`);
  }),
}));
const themeCookie = { current: undefined as string | undefined };
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (themeCookie.current ? { value: themeCookie.current } : undefined) }),
}));
vi.mock("@/app/_lib/surface", () => ({ requireSurface: (action: string) => requireSurface(action) }));
vi.mock("@/modules/case-study", () => ({
  list: (scope: ListScope) => list(scope),
  listActivity: (scope: ListScope) => listActivity(scope),
  listClients: () => listClients(),
}));
const listClients = vi.fn();
const listCollections = vi.fn();
vi.mock("@/modules/collection", () => ({ listCollections: (viewer: unknown) => listCollections(viewer) }));

const { default: HomePage } = await import("./page");

const shell = (role: Role, displayName = "Sonja Castillo"): ShellActor => ({
  actor: { id: "00000000-0000-4000-8000-000000000002", email: "dev@example.it", displayName, role } satisfies Actor,
  landing: "/home",
});

let n = 0;
const caseStudy = (over: Partial<ListedCaseStudy>): ListedCaseStudy => ({
  id: `aaaaaaaa-0000-4000-8000-00000000000${++n}`,
  code: `LUM-2026-0${n}`,
  number: n,
  name: `Case ${n}`,
  client: { id: "cccccccc-0000-4000-8000-000000000001", name: "Lumen Srl", code: "LUM" },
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
  inReviewSince: null,
  approvedAt: null,
  ...over,
});

const renderPage = async () => renderToStaticMarkup(await HomePage());

beforeEach(() => {
  n = 0;
  requireSurface.mockReset();
  list.mockReset();
  listActivity.mockReset();
  listActivity.mockResolvedValue(ok([]));
  listClients.mockReset();
  listClients.mockResolvedValue(ok([]));
  listCollections.mockReset();
  listCollections.mockResolvedValue(ok([]));
});

describe("HomePage", () => {
  it("has a top bar: a search into Case history and the theme switch from the cookie", async () => {
    themeCookie.current = "dark";
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(ok([]));
    listActivity.mockResolvedValue(ok([]));
    const html = await renderPage();
    themeCookie.current = undefined;
    expect(html).toMatch(/<form[^>]*role="search"[^>]*action="\/case-studies"/);
    expect(html).toContain('name="q"');
    expect(html).toContain('role="combobox"');
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="Scuro"/);
  });

  it("guards on list cases and greets by first name", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(ok([]));
    const html = await renderPage();
    expect(requireSurface).toHaveBeenCalledWith("list cases");
    expect(html).toContain("Ciao, Sonja");
  });

  it("counts cases to approve, being written and open drafts", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(
      ok([
        caseStudy({ status: "in_review" }),
        caseStudy({ status: "in_review" }),
        caseStudy({ status: "draft" }),
        caseStudy({ status: "approved" }),
        caseStudy({ status: "generating" }),
      ]),
    );
    const html = await renderPage();
    const stats = [...html.matchAll(/<li [^>]*>[\s\S]*?<span[^>]*>([^<]+)<\/span><span[^>]*>(\d+)<\/span><\/li>/g)].map((m) => [m[1], m[2]]);
    expect(stats).toEqual([
      ["Da approvare", "2"],
      ["In elaborazione", "1"],
      ["Bozze aperte", "1"],
    ]);
  });

  it("links drafts back to the wizard and cases to approve to their detail page (owner 2026-12-14)", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    const draft = caseStudy({ status: "draft" });
    const waiting = caseStudy({ status: "in_review" });
    list.mockResolvedValue(ok([draft, waiting]));
    const html = await renderPage();
    expect(html).toContain(`href="/case-studies/new?caseId=${draft.id}"`);
    expect(html.match(/href="\/case-studies\/new\?caseId=/g)).toHaveLength(1); // in A metà strada
    expect(html.match(new RegExp(`href="/case-studies/${waiting.id}"`, "g"))).toHaveLength(1); // in Da approvare
  });

  it("lists Da approvare longest waiting first, not by last update", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(
      ok([
        // Newest update first would put Recente on top; it has waited less.
        caseStudy({ status: "in_review", name: "Recente", updatedAt: "2026-10-12T10:00:00+00:00", inReviewSince: "2026-10-09T10:00:00+00:00" }),
        caseStudy({ status: "in_review", name: "In attesa", updatedAt: "2026-10-03T10:00:00+00:00", inReviewSince: "2026-10-02T10:00:00+00:00" }),
      ]),
    );
    const html = await renderPage();
    const review = html.slice(html.indexOf('id="home-review"'), html.indexOf('id="home-drafts"'));
    expect(review.indexOf("In attesa")).toBeLessThan(review.indexOf("Recente"));
  });

  it("opens the To review queue from Da approvare, only when something waits", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(ok([caseStudy({ status: "in_review" })]));
    const html = await renderPage();
    expect(html).toMatch(/href="\/case-studies\?stato=in_review"[^>]*>Tutte da approvare/);

    list.mockResolvedValue(ok([caseStudy({ status: "draft" })]));
    expect(await renderPage()).not.toContain("stato=in_review");
  });


  const event = (over: Partial<CaseActivity>): CaseActivity => ({
    id: `eeeeeeee-0000-4000-8000-00000000000${++n}`,
    type: "case_created",
    at: "2026-10-13T07:05:00+00:00",
    data: {},
    actorName: "Giulia Riva",
    case: { id: "aaaaaaaa-0000-4000-8000-000000000001", name: "Showroom in tasca", code: "LUM-2026-01", status: "draft" },
    ...over,
  });

  it("reads the event log in the list scope and shows who did what, with an icon and the time", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(ok([caseStudy({})]));
    listActivity.mockResolvedValue(
      ok([
        event({ type: "transition", data: { event: "approve" }, actorName: "Paolo Greco", case: { id: "aaaaaaaa-0000-4000-8000-000000000009", name: "Mattoni", code: "LUM-2026-09", status: "approved" } }),
        event({ type: "transition", data: { event: "generate" } }),
        event({ type: "case_created" }),
      ]),
    );
    const html = await renderPage();
    expect(listActivity).toHaveBeenCalledWith({});
    const activity = html.match(/<ul tabindex="0" aria-labelledby="home-activity" class="([^"]*)">(.*?)<\/ul>/);
    expect(activity?.[1]).toContain("overflow-y-auto");
    const text = [...(activity?.[2] ?? "").matchAll(/<li [^>]*>(.*?)<\/li>/g)].map((m) => m[1].replace(/<time[^>]*>.*?<\/time>/, "").replace(/<[^>]+>/g, ""));
    expect(text).toEqual([
      "Paolo Greco ha approvato Mattoni.",
      "Giulia Riva ha avviato la bozza di Showroom in tasca.",
      "Giulia Riva ha creato Showroom in tasca.",
    ]);
    expect(html).toContain('<strong class="font-semibold text-foreground-strong">Mattoni</strong>');
    // A draft's line opens its wizard; an approved case's opens its detail page.
    expect(activity?.[2].match(/href="\/case-studies\/new\?caseId=aaaaaaaa-0000-4000-8000-000000000001"/g)).toHaveLength(2);
    expect(activity?.[2].match(/href="\/case-studies\/aaaaaaaa-0000-4000-8000-000000000009"/g)).toHaveLength(1);
    expect(activity?.[2].match(/<svg/g)).toHaveLength(3);
  });

  it("keeps the Dashboard when the log can't be read: Attività says so", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(ok([caseStudy({})]));
    listActivity.mockResolvedValue(err({ code: "CASE_ACTIVITY_LOOKUP_FAILED", message: "down" }));
    const html = await renderPage();
    expect(html).toContain("Non siamo riusciti a caricare le attività. Ricarica la pagina per riprovare.");
    expect(html).toContain("A metà strada");
  });

  it("shows friendly empty lines with no cases", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(ok([]));
    const html = await renderPage();
    expect(html).toContain("Niente da approvare. Goditi il momento.");
    expect(html).toContain("Nessuna bozza in sospeso.");
    expect(html).toContain(dict.home.activity.empty);
    expect(html).not.toContain("Vedi tutte");
  });

  it("offers the start card only to who can create a case", async () => {
    list.mockResolvedValue(ok([]));
    requireSurface.mockResolvedValue(shell("owner_designer"));
    expect(await renderPage()).toContain("Inizia ora");
    requireSurface.mockResolvedValue(shell("system"));
    await expect(renderPage()).rejects.toThrow("REDIRECT /home");
  });

  it("throws into the error boundary when the list fails", async () => {
    requireSurface.mockResolvedValue(shell("owner_designer"));
    list.mockResolvedValue(err({ code: "CASE_STUDY_READ_FAILED", message: "m" }));
    await expect(renderPage()).rejects.toThrow(/could not be listed/);
  });

  it("renders nothing without an actor", async () => {
    requireSurface.mockResolvedValue(null);
    expect(await HomePage()).toBeNull();
  });
});

describe("HomePage for the editor (owner 2026-12-14)", () => {
  const ME = "00000000-0000-4000-8000-000000000002";
  const raccolta = (over: Record<string, unknown>) => ({
    id: "c0c0c0c0-0000-4000-8000-000000000001",
    name: "Pitch lusso",
    version: 1,
    tags: { businessLines: ["branding"], industries: ["moda"] },
    caseCount: 3,
    createdBy: { id: ME, name: "Sonja Castillo" },
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-02T10:00:00Z",
    approvedAt: null,
    ...over,
  });

  it("totals the approved case histories, every client and the raccolte it sees", async () => {
    listClients.mockResolvedValue(ok([1, 2, 3, 4].map((i) => ({ id: `c${i}`, name: `C${i}`, code: `C${i}` }))));
    requireSurface.mockResolvedValue(shell("account_sales_social"));
    list.mockResolvedValue(
      ok([
        caseStudy({ status: "approved" }),
        caseStudy({ status: "approved" }),
        caseStudy({ status: "approved", client: { id: "cccccccc-0000-4000-8000-000000000002", name: "Beta", code: "BET" } }),
      ]),
    );
    listCollections.mockResolvedValue(ok([raccolta({}), raccolta({ id: "c0c0c0c0-0000-4000-8000-000000000002", approvedAt: "2026-12-03T10:00:00Z" })]));
    const html = await renderPage();
    expect(list).toHaveBeenCalledWith({ status: "approved" });
    const stats = html.slice(html.indexOf(`aria-label="${dict.home.stats.label}"`));
    const values = [...stats.matchAll(/tabular-nums">(\d+)</g)].slice(0, 3).map((m) => m[1]);
    // Clienti counts every client (owner 2026-12-14), not only those with an approved case.
    expect(values).toEqual(["3", "4", "2"]);
    expect(html).toContain(dict.home.editor.stats.cases);
    expect(html).not.toContain(dict.home.stats.generating);
    expect(html).not.toContain("home-drafts");
  });

  it("lists only its own raccolte still to approve, each opening its configurator", async () => {
    requireSurface.mockResolvedValue(shell("account_sales_social"));
    list.mockResolvedValue(ok([]));
    listCollections.mockResolvedValue(
      ok([
        raccolta({}),
        raccolta({ id: "c0c0c0c0-0000-4000-8000-000000000002", name: "Già approvata", approvedAt: "2026-12-03T10:00:00Z" }),
      ]),
    );
    const html = await renderPage();
    expect(html).toContain(dict.home.editor.review.heading);
    expect(html).toContain("Pitch lusso");
    expect(html).toContain('href="/collections/c0c0c0c0-0000-4000-8000-000000000001/configurator"');
    expect(html).not.toContain("Già approvata");
  });

  it("hides A metà strada with nothing to approve, and offers a presentation that opens Raccolte", async () => {
    requireSurface.mockResolvedValue(shell("account_sales_social"));
    list.mockResolvedValue(ok([]));
    const html = await renderPage();
    expect(html).not.toContain(dict.home.editor.review.heading);
    expect(html).toContain(dict.home.editor.start.action);
    expect(html).not.toContain(dict.home.start.heading);
    expect(html).toMatch(/<a [^>]*href="\/collections"[^>]*>[^<]*Crea presentazione/);
  });
});
