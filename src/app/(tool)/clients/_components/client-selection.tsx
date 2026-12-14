"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { CreateCollectionDialog } from "@/app/(tool)/collections/_components/create-collection-dialog";
import type { TagOptions } from "@/app/(tool)/collections/_components/collection-fields";
import { casesOfClients, type CreateCandidate } from "@/app/(tool)/collections/_components/create-steps";
import { SelectBox, SelectionBar } from "@/app/(tool)/collections/_components/selection";
import { fill, it } from "@/shared/i18n/it";

/** The clients ticked for a new collection, in the order they were ticked, and those that can be. */
interface Selection {
  ids: readonly string[];
  toggle: (id: string) => void;
  /** Clients with at least one approved case: only their cards get a tick box. */
  tickable: ReadonlySet<string>;
}

const SelectionContext = createContext<Selection | null>(null);

/**
 * Clienti's selection mode (owner 2026-12-01), for a role that may `manage collections`: the card
 * of a client with an approved case gets a tick box (outside its link). Once one is ticked a bar
 * says "{n} clienti selezionati" with **Annulla selezione** and **Crea raccolta**, which opens the
 * two-step dialog with every approved case of the ticked clients (in the order the clients were
 * ticked, each client's cases newest first). The ticks survive search and sort.
 */
export function ClientSelection({ options, cases, children }: { options: TagOptions; cases: readonly CreateCandidate[]; children: ReactNode }) {
  const [ids, setIds] = useState<readonly string[]>([]);
  const [creating, setCreating] = useState(false);
  const tickable = new Set(cases.map((c) => c.clientId));
  const toggle = (id: string) => setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  const copy = it.clients.select;
  const count = ids.length === 1 ? copy.countOne : fill(copy.count, { n: ids.length });
  return (
    <SelectionContext value={{ ids, toggle, tickable }}>
      {ids.length > 0 && <SelectionBar count={count} clearLabel={copy.clear} createLabel={copy.create} onClear={() => setIds([])} onCreate={() => setCreating(true)} />}
      {children}
      {/* Mounted while open: each opening starts from step 1, empty. */}
      {creating && <CreateCollectionDialog open onClose={() => setCreating(false)} source={{ kind: "picked", cases: casesOfClients(ids, cases) }} options={options} />}
    </SelectionContext>
  );
}

/** Whether a client's card has a tick box: a selection mode, and the client has an approved case. */
export function useClientTickable(id: string): boolean {
  return useContext(SelectionContext)?.tickable.has(id) ?? false;
}

/** A client card's tick box, at its top right, outside its link. Nothing without a selection mode or an approved case. */
export function ClientCheckbox({ id, name }: { id: string; name: string }) {
  const selection = useContext(SelectionContext);
  if (selection === null || !selection.tickable.has(id)) return null;
  return (
    <SelectBox
      checked={selection.ids.includes(id)}
      onChange={() => selection.toggle(id)}
      label={fill(it.clients.select.card, { name })}
      className="top-3 right-3"
      data={{ "data-select-client": id }}
      // Owner 2026-12-14: shown on the card's hover only, until something is ticked.
      hoverOnly={{ shown: selection.ids.length > 0 }}
    />
  );
}
