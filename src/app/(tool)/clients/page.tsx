import { redirect } from "next/navigation";
import { requireSurface } from "@/app/_lib/surface";
import { listScopeFor } from "@/app/_lib/list-scope";
import { authorize, can } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import { PageHeader } from "@/app/_components/page-header";
import { it } from "@/shared/i18n/it";
import { log } from "@/shared/log";
import { approvedCandidates } from "../collections/_lib/candidates";
import type { CreateCandidate } from "../collections/_components/create-steps";
import { ClientPanel } from "./_components/client-panel";
import { ClientSelection } from "./_components/client-selection";
import { ClientsTable } from "./_components/clients-table";
import type { ClientRow } from "./_components/filter-sort";
import { clientLimits } from "./_lib/client-limits";
import { CLIENTS_SURFACE, clientsAccess } from "./_lib/clients-surface";
import { CLIENT_INTRO_ENABLED } from "@/shared/features";

/** AI writing runs in the background of this page's actions (AD-10 amended): up to 300 s. */
export const maxDuration = 300;

export interface ClientsPageProps {
  searchParams?: Promise<{ nuovo?: string | string[] }>;
}

/**
 * The Clients page (Story 2.13), for `list clients` (owner/designer, admin); any other
 * role goes to its landing, except one that may `download client pack` (Story 5.9b,
 * account/sales/social), which gets a read-only list: only the clients with an approved
 * case, counted by approved cases, without the profile's status. Every client with its
 * non-deleted case count loads once; search and sort run in the browser. **Aggiungi
 * cliente** exists only with `manage clients`. A card with approved cases offers
 * **Scarica** (the client pack, Story 5.9a; its dialog notes when the client's intro isn't
 * approved).
 * A failed load throws into Next's error boundary: no partial table. With
 * `?nuovo=1` and `manage clients`, the add panel (**Nuovo cliente**) opens over the list.
 * With `manage collections` (owner 2026-12-01), the cards of clients with an approved case get a
 * tick box, and the ticked clients' approved cases make a new collection (**Crea raccolta**). A
 * failed read of those cases leaves the tick boxes out (logged), never the list; a failed sector
 * read keeps them, and the dialog says it couldn't load the industries.
 */
export default async function ClientsPage({ searchParams }: ClientsPageProps = {}) {
  const shell = await requireSurface(CLIENTS_SURFACE);
  if (shell === null) return null;
  const { actor, landing } = shell;
  const readOnly = clientsAccess(actor) === "read-only";
  // Story 5.9b: a read-only actor lists approved cases only, whatever its own list scope.
  if (!(readOnly ? authorize(actor, "download client pack", { status: "approved" }) : authorize(actor, "list clients")).ok) redirect(landing);
  if (readOnly && !authorize(actor, "list cases", { status: "approved" }).ok) redirect(landing);
  const scope = listScopeFor(actor);
  const caseScope = readOnly ? ({ status: "approved" } as const) : scope !== null && can(actor, "list cases") ? scope : null;

  const listed = await caseStudy.listClientSummaries();
  if (!listed.ok) throw new Error(`Clients could not be listed: ${listed.error.code}`);

  // Approved cases per client: the card's Scarica (the client pack) and, read-only, which clients show.
  const approved = new Map<string, number>();
  let listedCases: caseStudy.ListedCaseStudy[] | undefined;
  if (caseScope !== null) {
    const cases = await caseStudy.list(caseScope);
    if (!cases.ok) throw new Error(`Case studies could not be listed: ${cases.error.code}`);
    // Every scope here holds every approved case: picking clients for a collection reuses it.
    listedCases = cases.value;
    for (const c of cases.value) {
      if (c.status === "approved") approved.set(c.client.id, (approved.get(c.client.id) ?? 0) + 1);
    }
  }

  // Story 5.9a: whether each pack's intro is approved (the dialog's note), read only for cards with Scarica.
  // A failed read leaves it unknown (null): the card keeps Scarica, the dialog claims nothing.
  const introApproved = new Map<string, boolean | null>();
  // The client intro is set aside: unknown (null), so the dialog claims no intro and adds no note.
  await Promise.all(
    [...(CLIENT_INTRO_ENABLED ? approved.keys() : [])].map(async (clientId) => {
      const intro = await caseStudy.getClientIntro(clientId);
      if (!intro.ok) {
        log.warn(`client intro not read for the pack: ${intro.error.code}`, { clientId });
        introApproved.set(clientId, null);
        return;
      }
      introApproved.set(clientId, intro.value !== null && intro.value.approvedRevisionId !== null);
    }),
  );

  // Read-only: only clients with an approved case, counted by approved cases (no draft counts).
  const summaries = readOnly ? listed.value.filter(({ id }) => approved.has(id)) : listed.value;
  const rows: ClientRow[] = summaries.map(({ id, code, name, caseCount, complete, logoUrl }) => ({
    id,
    code,
    name,
    caseCount: readOnly ? (approved.get(id) ?? 0) : caseCount,
    approvedCount: approved.get(id) ?? 0,
    introApproved: introApproved.get(id) ?? null,
    complete,
    logoUrl,
  }));

  const canManage = can(actor, "manage clients");
  const adding = canManage && (await searchParams)?.nuovo === "1";

  const selectable = can(actor, "manage collections");
  // The shared sector list: the panel's Settore pills (read fresh each time it opens) and the
  // collection dialog's industries. The panel can't do without it; the dialog says it's missing.
  const listedSectors = adding || selectable ? await caseStudy.listClientSectors() : null;
  if (adding && listedSectors?.ok === false) throw new Error(`Client sectors could not be listed: ${listedSectors.error.code}`);
  const sectors: caseStudy.ClientSector[] = listedSectors?.ok === true ? listedSectors.value : [];

  // Clients picked for a new collection: every approved case, read with its client's industry.
  let candidates: CreateCandidate[] | null = null;
  if (selectable) {
    const read = await approvedCandidates(listedCases);
    if (read.ok) candidates = read.value;
    else log.warn(`clients selection without cases: ${read.error.code}`);
  }
  const table = <ClientsTable rows={rows} canManage={canManage} readOnly={readOnly} />;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={it.clients.heading} lead={it.clients.lead} />
      {candidates === null ? (
        table
      ) : (
        <ClientSelection options={{ businessLines: caseStudy.BUSINESS_LINES, sectors, sectorsFailed: listedSectors?.ok !== true }} cases={candidates}>
          {table}
        </ClientSelection>
      )}
      {adding && (
        <ClientPanel
          client={null}
          caseCount={null}
          sectors={sectors}
          limits={clientLimits()}
        />
      )}
    </div>
  );
}
