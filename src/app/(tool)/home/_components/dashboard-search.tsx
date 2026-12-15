"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { normalizeForSearch } from "@/app/(tool)/case-studies/_components/filter-sort";
import { SEARCH_FIELD, SEARCH_ICON } from "@/app/_components/field-styles";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";

export type SearchItemType = "case" | "client" | "collection";

export interface SearchItem {
  id: string;
  type: SearchItemType;
  title: string;
  /** Matched too, never shown: a case's client and code, a client's code. */
  keywords?: string;
  href: string;
}

/** How many results the list shows at most. */
const MAX_RESULTS = 8;

/** Matches on every word of the query, in the title or the keywords, accents and case ignored. */
export function matchItems(items: readonly SearchItem[], query: string): SearchItem[] {
  const words = normalizeForSearch(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return items
    .filter((item) => {
      const hay = normalizeForSearch(`${item.title} ${item.keywords ?? ""}`);
      return words.every((w) => hay.includes(w));
    })
    .slice(0, MAX_RESULTS);
}

/**
 * The Dashboard's search (owner 2026-12-14): as the person types, a list under the field
 * shows what matches (cases, clients, raccolte they can open), each as its title and type.
 * Arrow keys move through the list, Enter opens the active result; Enter with no result
 * picked opens Case history filtered by the text (a plain GET form, so it also works
 * before the script loads). Escape closes the list.
 */
export function DashboardSearch({ items }: { items: readonly SearchItem[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const results = useMemo(() => matchItems(items, query), [items, query]);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;
  const typed = query.trim() !== "";
  const expanded = open && typed;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (results.length === 0) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + results.length) % results.length);
    } else if (event.key === "Enter" && expanded && active >= 0 && results[active]) {
      event.preventDefault();
      router.push(results[active].href);
    } else if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <form
      role="search"
      action="/case-studies"
      className="relative w-full max-w-[27rem]"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <Search aria-hidden="true" className={SEARCH_ICON} />
      <input
        type="search"
        name="q"
        role="combobox"
        aria-label={it.home.search.label}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        placeholder={it.home.search.placeholder}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={SEARCH_FIELD}
      />
      <div
        hidden={!expanded}
        className="absolute inset-x-0 top-full z-30 mt-1.5 origin-top rounded-lg bg-surface-raised p-1 shadow-popover motion-safe:animate-[popover-in_160ms_var(--ease-out)]"
      >
        <ul id={listId} role="listbox" aria-label={it.home.search.results} className="max-h-80 overflow-auto">
          {results.map((item, i) => (
            <li
              key={`${item.type}-${item.id}`}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              data-active={i === active ? "" : undefined}
              // Keeps focus in the field so the list doesn't close before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => router.push(item.href)}
              className={cn(
                "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 transition-colors duration-150",
                "data-active:bg-surface-hover",
              )}
            >
              <span className="min-w-0 flex-1 truncate font-label text-sm font-medium text-foreground-strong">
                {item.title}
              </span>
              <span className="shrink-0 font-label text-xs text-foreground-muted">
                {it.home.search.types[item.type]}
              </span>
            </li>
          ))}
        </ul>
        {results.length === 0 && (
          <p className="px-3 py-2 font-body text-sm text-foreground-muted">
            {fill(it.home.search.noResults, { query: query.trim() })}
          </p>
        )}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {expanded ? fill(it.home.search.count, { n: results.length }) : ""}
      </p>
    </form>
  );
}
