import { ThemeSwitch } from "@/app/_components/theme-switch";
import type { ThemeChoice } from "@/app/_lib/theme";
import { DashboardSearch, type SearchItem } from "./dashboard-search";

/**
 * The Dashboard's top bar (owner 2026-12-14, every account): the search, with a live list of
 * what matches, and the appearance switch, moved here from the sidebar.
 */
export function DashboardTopBar({ theme, items }: { theme: ThemeChoice; items: readonly SearchItem[] }) {
  return (
    <div className="flex items-center justify-end gap-3">
      <DashboardSearch items={items} />
      <ThemeSwitch initial={theme} layout="row" />
    </div>
  );
}
