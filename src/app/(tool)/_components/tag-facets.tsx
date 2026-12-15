"use client";

import { Check } from "lucide-react";
import { useId } from "react";
import { PRESSABLE } from "@/app/_components/button-styles";
import { it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import type { TagSelection } from "../_lib/tag-filter";

const CHIP = cn(
  "inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-label text-[13px] whitespace-nowrap transition-colors duration-150",
  PRESSABLE,
);
const CHIP_ON = "bg-surface-raised font-medium text-foreground-strong shadow-control";
const CHIP_OFF = "bg-surface-control text-foreground-muted hover:bg-surface-selected hover:text-foreground";
const COLLATOR = new Intl.Collator("it", { sensitivity: "base" });

/** One facet: its label and a chip per value, each pressed while selected. */
/** Shared with the Galleria's Cliente and Anno facets. */
export function Facet<T extends string | number>({
  label,
  values,
  selected,
  labelOf,
  onToggle,
}: {
  label: string;
  values: readonly T[];
  selected: readonly T[];
  labelOf: (value: T) => string;
  onToggle: (value: T) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-wrap items-center gap-2">
      <span id={id} className="w-14 shrink-0 font-label text-xs font-medium text-foreground-muted">
        {label}
      </span>
      {values.map((value) => {
        const on = selected.includes(value);
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(value)}
            className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}
          >
            {on && <Check aria-hidden="true" className="size-3.5" />}
            {labelOf(value)}
          </button>
        );
      })}
    </div>
  );
}


/**
 * The Editor's tag filters (owner 2026-12-14): a Servizi row and a Settori row of chips, as the
 * Galleria's facets look; a group with nothing to offer is left out. `oneRow` (Raccolte, owner
 * 2026-12-15): every tag in one unlabelled row, the Servizi first, then the Settori, each A–Z.
 */
export function TagFacets({
  available,
  selected,
  onToggle,
  industryLabel,
  oneRow = false,
}: {
  available: TagSelection;
  selected: TagSelection;
  onToggle: (group: keyof TagSelection, key: string) => void;
  industryLabel: (key: string) => string;
  oneRow?: boolean;
}) {
  const lineLabel = (key: string) => (it.businessLines as Readonly<Record<string, string>>)[key] ?? key;
  if (oneRow) {
    const byLabel = (labelOf: (key: string) => string) => (a: string, b: string) => COLLATOR.compare(labelOf(a), labelOf(b));
    const chips = [
      ...[...available.businessLines].sort(byLabel(lineLabel)).map((key) => ({ group: "businessLines" as const, key, label: lineLabel(key) })),
      ...[...available.industries].sort(byLabel(industryLabel)).map((key) => ({ group: "industries" as const, key, label: industryLabel(key) })),
    ];
    if (chips.length === 0) return null;
    return (
      <div data-tag-facets="" role="group" aria-label={it.tagFilters.all} className="flex flex-wrap items-center gap-2">
        {chips.map(({ group, key, label }) => {
          const on = selected[group].includes(key);
          return (
            <button
              key={`${group}:${key}`}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(group, key)}
              className={cn(CHIP, on ? CHIP_ON : CHIP_OFF)}
            >
              {on && <Check aria-hidden="true" className="size-3.5" />}
              {label}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div data-tag-facets="" className="flex flex-col gap-3">
      {available.businessLines.length > 0 && (
        <Facet
          label={it.tagFilters.businessLines}
          values={available.businessLines}
          selected={selected.businessLines}
          labelOf={lineLabel}
          onToggle={(key) => onToggle("businessLines", key)}
        />
      )}
      {available.industries.length > 0 && (
        <Facet
          label={it.tagFilters.industries}
          values={available.industries}
          selected={selected.industries}
          labelOf={industryLabel}
          onToggle={(key) => onToggle("industries", key)}
        />
      )}
    </div>
  );
}
