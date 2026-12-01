"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { PRIMARY_ACTION, SECONDARY_ACTION } from "@/app/_components/button-styles";
import { cn } from "@/shared/utils";

/**
 * The bar a selection mode shows once something is ticked (Libreria, Clienti): how many, an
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
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  className: string;
  /** Data attributes for the input (tests and styling hooks). */
  data?: Record<`data-${string}`, string>;
}) {
  return (
    <label
      className={cn(
        "absolute z-[1] flex size-7 cursor-pointer items-center justify-center rounded-md bg-surface-raised/90 shadow-control transition-colors duration-150 hover:bg-surface-raised",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring",
        checked && "bg-primary hover:bg-primary-hover",
        className,
      )}
    >
      <input type="checkbox" {...data} checked={checked} onChange={onChange} aria-label={label} className="peer sr-only" />
      <Check aria-hidden="true" className={cn("size-4 text-primary-foreground", !checked && "opacity-0")} strokeWidth={2.5} />
    </label>
  );
}
