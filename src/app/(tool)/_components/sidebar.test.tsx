import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const pathname = vi.hoisted(() => ({ current: "/case-studies" }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => pathname.current, useRouter: () => ({ push }) }));

const { Sidebar } = await import("./sidebar");

const render = (show: {
  showNewCaseStudy: boolean;
  showCaseStudies: boolean;
  showClients?: boolean;
  showLibrary?: boolean;
  showCollections?: boolean;
  collectionsFirst?: boolean;
  showNewCollection?: boolean;
  showOrganization?: boolean;
  toReviewCount?: number;
  theme?: "system" | "light" | "dark";
}) =>
  renderToStaticMarkup(<Sidebar showClients={false} {...show} displayName="Dev Owner" roleLabel="Owner/designer" />);

afterEach(() => {
  pathname.current = "/case-studies";
});

describe("Sidebar", () => {
  it("shows the new-case action, Home, Case, the appearance switch and the profile", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    expect(html).toContain('aria-label="Navigazione principale"');
    expect(html).toContain("Nuova case history");
    expect(html).toContain('href="/home"');
    expect(html.match(/<a [^>]*aria-current="page"[^>]*>/)?.[0]).toContain('href="/case-studies"');
    expect(html).toContain('role="radiogroup" aria-label="Aspetto"');
    expect(html).toContain("Dev Owner");
    expect(html).toContain("Owner/designer");
  });

  it("shows the MAC wordmark in currentColor, named after the app", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    const svg = html.match(/<svg [^>]*>/)?.[0] ?? "";
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="MAC Recap"');
    expect(svg).toContain('fill="currentColor"');
    expect(html).not.toContain(">MAC Recap<");
  });

  it("marks the active entry with surface-selected and readable text", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    const active = html.match(/<a [^>]*aria-current="page"[^>]*>/)?.[0] ?? "";
    expect(active).toContain("bg-surface-selected");
    expect(active).toContain("text-foreground");
  });

  it("has no search bar (search lives on each page)", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    expect(html).not.toContain('role="search"');
    expect(html).not.toContain('type="search"');
  });

  it("has no Templates or Organizzazione entries, and offers Esci (Story 6.1)", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    expect(html).not.toMatch(/Template|Organizzazione|\/organization|\/templates|\/review/i);
    expect(html).toContain('aria-label="Esci"');
  });

  it("shows Organizzazione only when asked (admin), right under Clienti", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true, showOrganization: true });
    expect(html).toContain("Organizzazione");
    expect(html.indexOf('href="/organization"')).toBeGreaterThan(html.indexOf('href="/clients"'));
  });

  it("shows Galleria only when asked (account/sales/social)", () => {
    expect(render({ showNewCaseStudy: false, showCaseStudies: false, showLibrary: true })).toContain('href="/library"');
    expect(render({ showNewCaseStudy: true, showCaseStudies: true })).not.toContain('href="/library"');
  });

  it("shows Raccolte only when asked (every role, Story 5.10a), after Clienti and before Organizzazione", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true, showCollections: true, showOrganization: true });
    const hrefs = [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs.slice(-3)).toEqual(["/clients", "/collections", "/organization"]);
    expect(html).toContain("Raccolte");
    expect(render({ showNewCaseStudy: false, showCaseStudies: false, showLibrary: true, showCollections: true }).indexOf('href="/collections"')).toBeGreaterThan(
      render({ showNewCaseStudy: false, showCaseStudies: false, showLibrary: true, showCollections: true }).indexOf('href="/library"'),
    );
    expect(render({ showNewCaseStudy: true, showCaseStudies: true })).not.toContain('href="/collections"');
  });

  it.each(["/collections", "/collections/cccccccc-0000-4000-8000-000000000001"])("marks Raccolte active on %s", (path) => {
    pathname.current = path;
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showCollections: true });
    const active = [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map((m) => m[0]);
    expect(active).toHaveLength(1);
    expect(active[0]).toContain('href="/collections"');
  });

  it("shows the cases to review after Case only when there are some", () => {
    expect(render({ showNewCaseStudy: true, showCaseStudies: true, toReviewCount: 2 })).toContain("2 da approvare");
    expect(render({ showNewCaseStudy: true, showCaseStudies: true, toReviewCount: 0 })).not.toContain("da approvare");
  });

  it("shows the count as a solid circle in the Da approvare orange, with just the number (owner, 2026-12-11)", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, toReviewCount: 3 });
    const badge = html.match(/<a [^>]*stato=in_review[^>]*>3<\/a>/)?.[0] ?? "";
    expect(badge).toContain("rounded-full");
    expect(badge).toContain("bg-primary");
    expect(badge).not.toMatch(/\bborder\b|ring-|shadow-/);
  });

  it("opens the Da approvare queue from the note, a link of its own beside Case (owner, 2026-10-28)", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, toReviewCount: 2 });
    expect(html).toMatch(/<a [^>]*href="\/case-studies\?stato=in_review"[^>]*>2<\/a>/);
    expect(html).toMatch(/<a [^>]*aria-label="2 da approvare"[^>]*href="\/case-studies\?stato=in_review"/);
    // Case itself still goes to the whole list, and no link sits inside another.
    const caseLink = html.match(/<a [^>]*title="Case history"[^>]*>.*?<\/a>/s)?.[0] ?? "";
    expect(caseLink).toContain('href="/case-studies"');
    expect(caseLink).not.toContain("da approvare");
    expect(render({ showNewCaseStudy: true, showCaseStudies: true, toReviewCount: 0 })).not.toContain("stato=in_review");
  });

  it("shows no number after Clienti (owner, 2026-10-28)", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true, toReviewCount: 2 });
    const clients = html.match(/<a [^>]*href="\/clients"[^>]*>.*?<\/a>/)?.[0] ?? "";
    expect(clients).toContain("Clienti");
    expect(clients).not.toContain("tabular-nums");
    expect(clients.replace(/<[^>]*>/g, "")).toBe("Clienti");
    expect(html).toContain("2 da approvare");
  });

  it("marks Home active on /home", () => {
    pathname.current = "/home";
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    expect(html.match(/<a [^>]*aria-current="page"[^>]*>/)?.[0]).toContain('href="/home"');
  });

  it("checks the theme from the cookie", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, theme: "dark" });
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="Scuro"/);
  });

  it("keeps labels for screen readers when collapsed to icons below 1280 px", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    expect(html.match(/sr-only xl:not-sr-only/g)?.length).toBe(3);
  });

  it("puts Clienti right after Case when allowed", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true });
    const hrefs = [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(["/case-studies/new", "/home", "/case-studies", "/clients"]);
    expect(html).toContain("Clienti");
    expect(html.match(/sr-only xl:not-sr-only/g)?.length).toBe(4);
  });

  it.each(["/clients", "/clients/cccccccc-0000-4000-8000-000000000001"])("marks Clienti active on %s", (path) => {
    pathname.current = path;
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true });
    const active = [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map((m) => m[0]);
    expect(active).toHaveLength(1);
    expect(active[0]).toContain('href="/clients"');
  });

  it.each(["/case-studies", "/case-studies/aaaaaaaa-0000-4000-8000-000000000001"])("marks Case history active on %s", (path) => {
    pathname.current = path;
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true });
    const active = [...html.matchAll(/<a [^>]*aria-current="page"[^>]*>/g)].map((m) => m[0]);
    expect(active).toHaveLength(1);
    expect(active[0]).toContain('href="/case-studies"');
  });

  it("does not mark Clienti active on a lookalike path", () => {
    pathname.current = "/clientsx";
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true });
    expect(html).not.toContain('aria-current="page"');
  });

  it("omits items the policy denies instead of disabling them", () => {
    const html = render({ showNewCaseStudy: false, showCaseStudies: false });
    expect(html).not.toContain("Nuova case");
    expect(html).not.toContain('href="/case-studies"');
    expect(html).not.toContain('href="/home"');
    expect(html).not.toContain('href="/clients"');
    expect(html).not.toMatch(/ disabled=""|aria-disabled="true"/);
  });
});

describe("Sidebar for the editor (owner 2026-12-14)", () => {
  it("puts Raccolte second, after the Dashboard, then Case history and Clienti", () => {
    const html = render({ showNewCaseStudy: false, showCaseStudies: true, showClients: true, showCollections: true, collectionsFirst: true });
    const order = ['href="/home"', 'href="/collections"', 'href="/case-studies"', 'href="/clients"'].map((href) => html.indexOf(href));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.split('href="/collections"').length).toBe(2);
  });

  it("puts + Nuova raccolta before the Dashboard, opening Raccolte's create dialog; none for the owner", () => {
    const html = render({ showNewCaseStudy: false, showCaseStudies: true, showCollections: true, collectionsFirst: true, showNewCollection: true });
    expect(html).toContain('href="/collections?nuova=1"');
    expect(html.indexOf('href="/collections?nuova=1"')).toBeLessThan(html.indexOf('href="/home"'));
    expect(html).toContain(">Nuova raccolta<");
    expect(render({ showNewCaseStudy: true, showCaseStudies: true, showCollections: true })).not.toContain("nuova=1");
  });

  it("draws Nuova case history like + Nuova raccolta: grey, not lime (owner 2026-12-14)", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true });
    const button = html.match(/<a [^>]*href="\/case-studies\/new"[^>]*>/)?.[0] ?? "";
    expect(button).toContain("bg-surface-hover");
    expect(button).not.toContain("bg-primary");
  });

  it("keeps Raccolte after Clienti for the owner", () => {
    const html = render({ showNewCaseStudy: true, showCaseStudies: true, showClients: true, showCollections: true });
    expect(html.indexOf('href="/collections"')).toBeGreaterThan(html.indexOf('href="/clients"'));
  });
});
