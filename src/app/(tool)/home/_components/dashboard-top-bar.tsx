import { Search } from "lucide-react";
import { SEARCH_FIELD, SEARCH_ICON } from "@/app/_components/field-styles";
import { ThemeSwitch } from "@/app/_components/theme-switch";
import type { ThemeChoice } from "@/app/_lib/theme";
import { it } from "@/shared/i18n/it";

/**
 * The Dashboard's top bar (owner 2026-12-14, every account): a search that opens Case
 * history filtered by the text (`/case-studies?q=`), and the appearance switch, moved here
 * from the sidebar. A plain GET form: it works before the page's script loads.
 */
export function DashboardTopBar({ theme }: { theme: ThemeChoice }) {
  return (
    <div className="flex items-center justify-end gap-3">
      <form role="search" action="/case-studies" className="relative w-full max-w-xl">
        <Search aria-hidden="true" className={SEARCH_ICON} />
        <input
          type="search"
          name="q"
          aria-label={it.home.search.label}
          placeholder={it.home.search.placeholder}
          autoComplete="off"
          className={SEARCH_FIELD}
        />
      </form>
      <ThemeSwitch initial={theme} layout="row" />
    </div>
  );
}
