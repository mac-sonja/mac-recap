import { matchesTags, type CollectionCandidate } from "@/app/(wizard)/collections/[collectionId]/_components/collection-file";

/**
 * Client-safe: the cases **Crea raccolta**'s second step lists, and in which order (owner
 * 2026-12-01). From tags: the approved cases matching one of the tags, clients A→Z, each
 * client's cases newest first. From picked cases (Galleria, Clienti): the order they came in,
 * each client's cases gathered where its first one was.
 */

/** An approved case the dialog can list: what **Aggiungi casi** offers, plus its client and dates. */
export interface CreateCandidate extends CollectionCandidate {
  clientId: string;
  /** When it was approved (ISO), or null when not known: its last update orders it then. */
  approvedAt: string | null;
  updatedAt: string;
}

/** Where the dialog's cases come from: every approved case, filtered by the tags in step 1; or cases already picked. */
export type CreateSource = { kind: "tags"; cases: readonly CreateCandidate[] } | { kind: "picked"; cases: readonly CreateCandidate[] };

/** One client's cases in step 2. */
export interface CandidateGroup {
  clientId: string;
  clientName: string;
  cases: CreateCandidate[];
}

const collator = new Intl.Collator("it", { sensitivity: "base", numeric: true });

/** Newest first: by approval, or by last update without one. */
const newest = (a: CreateCandidate, b: CreateCandidate) => Date.parse(b.approvedAt ?? b.updatedAt) - Date.parse(a.approvedAt ?? a.updatedAt);

/** `cases` in groups, one per client, in order of each group's first case. */
export function groupByClient(cases: readonly CreateCandidate[]): CandidateGroup[] {
  const groups: CandidateGroup[] = [];
  const byClient = new Map<string, CandidateGroup>();
  for (const c of cases) {
    let group = byClient.get(c.clientId);
    if (group === undefined) {
      group = { clientId: c.clientId, clientName: c.clientName, cases: [] };
      byClient.set(c.clientId, group);
      groups.push(group);
    }
    group.cases.push(c);
  }
  return groups;
}

/** The groups step 2 lists for `source`, given step 1's tags. */
export function stepGroups(source: CreateSource, tags: { businessLines: readonly string[]; industries: readonly string[] }): CandidateGroup[] {
  if (source.kind === "picked") return groupByClient(source.cases);
  return groupByClient(source.cases.filter((c) => matchesTags(c, tags)))
    .sort((a, b) => collator.compare(a.clientName, b.clientName))
    .map((group) => ({ ...group, cases: [...group.cases].sort(newest) }));
}

/**
 * Every approved case of the ticked clients, in the order the clients were ticked, each
 * client's cases newest first (Clienti's **Crea raccolta**).
 */
export function casesOfClients(clientIds: readonly string[], cases: readonly CreateCandidate[]): CreateCandidate[] {
  return clientIds.flatMap((clientId) => cases.filter((c) => c.clientId === clientId).sort(newest));
}

/** The picked cases, by id, in the order they were picked; an id no longer listed is dropped. */
export function casesOfIds(ids: readonly string[], cases: readonly CreateCandidate[]): CreateCandidate[] {
  const byId = new Map(cases.map((c) => [c.id, c]));
  return ids.flatMap((id) => {
    const found = byId.get(id);
    return found === undefined ? [] : [found];
  });
}
