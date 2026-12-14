"use client";

import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { ITEMS_MAX } from "./collection-fields";

/**
 * Cases ticked for a new collection, in the order they were ticked (Galleria, Case history table).
 * A tick past what a collection holds adds nothing and sets `full`, which the bar says.
 */
export function usePickedCases() {
  const [ids, setIds] = useState<readonly string[]>([]);
  const [full, setFull] = useState(false);
  const toggle = (id: string) => {
    if (ids.includes(id)) {
      setIds(ids.filter((x) => x !== id));
      setFull(false);
    } else if (ids.length >= ITEMS_MAX) setFull(true);
    else setIds([...ids, id]);
  };
  const clear = () => {
    setIds([]);
    setFull(false);
  };
  return { ids, full, toggle, clear };
}

/** The bar for picked cases: "{n} selezionate", the too-many note, **Annulla selezione** and **Crea raccolta**. */
export function PickedCasesBar({ count, full, onClear, onCreate }: { count: number; full: boolean; onClear: () => void; onCreate: () => void }) {
  const copy = it.library.select;
  return (
    <SelectionBar
      count={count === 1 ? copy.countOne : fill(copy.count, { n: count })}
      note={full && <span className="ml-3 font-normal text-danger">{fill(copy.tooMany, { max: ITEMS_MAX })}</span>}
      clearLabel={copy.clear}
      createLabel={copy.create}
      onClear={onClear}
      onCreate={onCreate}
    />
  );
}

/**
 * The bar a selection mode shows once something is ticked (Galleria, Case history, Clienti): how many, an
 * optional note, **Annulla selezione** and **Crea raccolta**.
 */
export function SelectionBar({
  count,
  note,
  clearLabel,
  createLabel,
  onClear,
  onCreate,
}: {
  count: string;
  note?: ReactNode;
  clearLabel: string;
  createLabel: string;
  onClear: () => void;
  onCreate: () => void;
}) {
  return (
    <div
      role="region"
      aria-label={count}
      data-selection-bar=""
      className="sticky top-4 z-10 flex items-center justify-between gap-4 rounded-xl bg-surface-raised px-4 py-3 shadow-popover motion-safe:animate-dialog-in"
    >
      <p aria-live="polite" className="font-label text-sm font-medium text-foreground-strong tabular-nums">
        {count}
        {note}
      </p>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onClear} className={SECONDARY_ACTION}>
          {clearLabel}
        </button>
        <button type="button" onClick={onCreate} className={PRIMARY_ACTION}>
          {createLabel}
        </button>
      </div>
    </div>
  );
}

/** A card's tick box, laid over the card (outside its link); `className` places it. */
export function SelectBox({
  checked,
  onChange,
  label,
  className,
  data,
  hoverOnly,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  className: string;
  /** Data attributes for the input (tests and styling hooks). */
  data?: Record<`data-${string}`, string>;
  /**
   * Hidden until its card (a `group/card` ancestor) is hovered (owner 2026-12-14, Clienti); shown
   * while ticked, focused, or while anything is ticked (`shown`).
   */
  hoverOnly?: { shown: boolean };
}) {
  return (
    <label
      className={cn(
        "absolute z-[1] flex size-7 cursor-pointer items-center justify-center rounded-md bg-surface-raised/90 shadow-control transition-[opacity,background-color] duration-150 hover:bg-surface-raised",
        "has-[:focus-visible]:opacity-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring",
        checked && "bg-primary hover:bg-primary-hover",
        hoverOnly !== undefined && !checked && !hoverOnly.shown && "opacity-0 group-hover/card:opacity-100",
        className,
      )}
    >
      <input type="checkbox" {...data} checked={checked} onChange={onChange} aria-label={label} className="peer sr-only" />
      <Check aria-hidden="true" className={cn("size-4 text-primary-foreground", !checked && "opacity-0")} strokeWidth={2.5} />
    </label>
  );
}

/**
 * A table row's tick box, in its own first cell: hidden until the row is hovered (the row has
 * `group`), shown while ticked, focused or `shown` (something is already ticked).
 */
export function RowSelectBox({
  checked,
  onChange,
  label,
  shown,
  data,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  shown: boolean;
  data?: Record<`data-${string}`, string>;
}) {
  return (
    <label
      className={cn(
        "flex size-5 cursor-pointer items-center justify-center rounded-[5px] bg-surface-raised shadow-control ring-1 ring-border-strong transition-[opacity,background-color] duration-150",
        "has-[:focus-visible]:opacity-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring",
        checked ? "bg-primary opacity-100 hover:bg-primary-hover" : shown ? "opacity-100" : "opacity-0 group-hover:opacity-100",
      )}
    >
      <input type="checkbox" {...data} checked={checked} onChange={onChange} aria-label={label} className="peer sr-only" />
      <Check aria-hidden="true" className={cn("size-3.5 text-primary-foreground", !checked && "opacity-0")} strokeWidth={2.75} />
    </label>
  );
}
