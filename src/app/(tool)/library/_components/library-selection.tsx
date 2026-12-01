"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { CreateCollectionDialog } from "@/app/(tool)/collections/_components/create-collection-dialog";
import { ITEMS_MAX, type TagOptions } from "@/app/(tool)/collections/_components/collection-fields";
import { casesOfIds, type CreateCandidate } from "@/app/(tool)/collections/_components/create-steps";
import { SelectBox, SelectionBar } from "@/app/(tool)/collections/_components/selection";
import { fill, it } from "@/shared/i18n/it";

/** The cards picked for a new collection, in the order they were picked (Story 5.10a). */
interface Selection {
  ids: readonly string[];
  toggle: (id: string) => void;
}

const SelectionContext = createContext<Selection | null>(null);

/**
 * The library's selection mode (Story 5.10a), for a role that may `manage collections`: each card
 * gets a checkbox (outside its link), and once one is ticked a bar says "{n} selezionate" with
 * **Crea raccolta** and **Annulla selezione**. The order the cards were ticked in is kept; it
 * survives the library's pages, searches and filters. **Crea raccolta** opens the two-step
 * dialog (owner 2026-12-01) with the ticked cases, read from `cases` (every approved case).
 */
export function LibrarySelection({ options, cases, children }: { options: TagOptions; cases: readonly CreateCandidate[]; children: ReactNode }) {
  const [ids, setIds] = useState<readonly string[]>([]);
  const [creating, setCreating] = useState(false);
  /** Set when a tick would go past what a collection holds: said in the bar, nothing added. */
  const [full, setFull] = useState(false);
  const toggle = (id: string) => {
    if (ids.includes(id)) {
      setIds(ids.filter((x) => x !== id));
      setFull(false);
    } else if (ids.length >= ITEMS_MAX) setFull(true);
    else setIds([...ids, id]);
  };
  const copy = it.library.select;
  const count = ids.length === 1 ? copy.countOne : fill(copy.count, { n: ids.length });
  return (
    <SelectionContext value={{ ids, toggle }}>
      {ids.length > 0 && (
        <SelectionBar
          count={count}
          note={full && <span className="ml-3 font-normal text-danger">{fill(copy.tooMany, { max: ITEMS_MAX })}</span>}
          clearLabel={copy.clear}
          createLabel={copy.create}
          onClear={() => {
            setIds([]);
            setFull(false);
          }}
          onCreate={() => setCreating(true)}
        />
      )}
      {children}
      {/* Mounted while open: each opening starts from step 1, empty. */}
      {creating && <CreateCollectionDialog open onClose={() => setCreating(false)} source={{ kind: "picked", cases: casesOfIds(ids, cases) }} options={options} />}
    </SelectionContext>
  );
}

/** A card's checkbox, laid over its cover's corner, outside its link. Nothing without a selection mode. */
export function CardCheckbox({ id, name }: { id: string; name: string }) {
  const selection = useContext(SelectionContext);
  if (selection === null) return null;
  return (
    <SelectBox
      checked={selection.ids.includes(id)}
      onChange={() => selection.toggle(id)}
      label={fill(it.library.select.card, { name })}
      className="top-3 left-3"
      data={{ "data-select-case": id }}
    />
  );
}
