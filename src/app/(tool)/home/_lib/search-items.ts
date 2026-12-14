import { caseHref, clientHref, collectionHref } from "@/app/_lib/routes";
import { can, type Actor } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import { clientsAccess } from "../../clients/_lib/clients-surface";
import type { SearchItem } from "../_components/dashboard-search";

/**
 * What the Dashboard's search can find (owner 2026-12-14): the cases the person may list
 * (only those that open somewhere), the clients when they have Clienti, the raccolte they
 * can see. Read once per Dashboard render; a list that can't be read is left out, never
 * breaking the page.
 */
export async function searchItems(actor: Actor, cases: readonly caseStudy.ListedCaseStudy[]): Promise<SearchItem[]> {
  const [clients, collections] = await Promise.all([
    clientsAccess(actor) === null ? null : caseStudy.listClients(),
    can(actor, "manage collections") ? collection.listCollections(actor) : null,
  ]);
  const canEdit = can(actor, "edit");
  const items: SearchItem[] = [];
  for (const c of cases) {
    const href = caseHref(c.id, c.status, canEdit, c.headRevisionId !== null);
    if (href !== null)
      items.push({ id: c.id, type: "case", title: c.name, keywords: `${c.client.name} ${c.code}`, href });
  }
  if (clients?.ok)
    for (const c of clients.value)
      items.push({ id: c.id, type: "client", title: c.name, keywords: c.code, href: clientHref(c.id) });
  if (collections?.ok)
    for (const c of collections.value)
      items.push({ id: c.id, type: "collection", title: c.name, href: collectionHref(c.id) });
  return items;
}
