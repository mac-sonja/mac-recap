import { it } from "@/shared/i18n/it";

/**
 * The Editor's tag filters (owner 2026-12-14): the tags raccolte use, Servizi (business lines)
 * and Settori (client industries), on Case history (Tabella and Galleria) and Raccolte. Within a
 * group any picked tag matches (OR); both groups apply (AND). A tag is offered only while it
 * still finds something.
 */

/** What an item carries for the filter: its business lines and its industries (sector keys). */
export interface Tagged {
  businessLines: readonly string[];
  industries: readonly string[];
}

/** The tags picked; empty groups keep everything. */
export interface TagSelection {
  businessLines: readonly string[];
  industries: readonly string[];
}

export const NO_TAGS: TagSelection = { businessLines: [], industries: [] };

/** Whether `item` passes `selection`. */
export function matchesTags(item: Tagged, selection: TagSelection): boolean {
  return (
    (selection.businessLines.length === 0 || item.businessLines.some((b) => selection.businessLines.includes(b))) &&
    (selection.industries.length === 0 || item.industries.some((i) => selection.industries.includes(i)))
  );
}

/**
 * The tags worth offering over `items` (already searched): each one that, picked with the other
 * group as it is, finds at least one item, plus every tag already picked (so it can be taken
 * off). Business lines in `lineOrder`; industries by `industryLabel`.
 */
export function availableTags(
  items: readonly Tagged[],
  selection: TagSelection,
  lineOrder: readonly string[],
  industryLabel: (key: string) => string,
): TagSelection {
  const lines = new Set(selection.businessLines);
  const industries = new Set(selection.industries);
  for (const item of items) {
    if (matchesTags(item, { businessLines: [], industries: selection.industries })) for (const b of item.businessLines) lines.add(b);
    if (matchesTags(item, { businessLines: selection.businessLines, industries: [] })) for (const i of item.industries) industries.add(i);
  }
  const collator = new Intl.Collator("it", { sensitivity: "base" });
  return {
    businessLines: [...lineOrder.filter((b) => lines.has(b)), ...[...lines].filter((b) => !lineOrder.includes(b))],
    industries: [...industries].sort((a, b) => collator.compare(industryLabel(a), industryLabel(b))),
  };
}

/** `selection` with `key` of `group` picked or taken off. */
export function toggleTag(selection: TagSelection, group: keyof TagSelection, key: string): TagSelection {
  const values = selection[group];
  return { ...selection, [group]: values.includes(key) ? values.filter((v) => v !== key) : [...values, key] };
}

/** The business lines in their usual order (as the dictionary lists them). */
export const BUSINESS_LINE_ORDER: readonly string[] = Object.keys(it.businessLines);
