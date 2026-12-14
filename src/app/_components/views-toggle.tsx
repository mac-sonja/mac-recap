import Link from "next/link";
import { it } from "@/shared/i18n/it";

/**
 * **Tabella / Galleria**: a list's two views, as a segmented control of links (Story 5.1;
 * Raccolte too, owner 2026-12-14). The current one is marked as the page.
 */
export function ViewsToggle({ views, current }: { views: readonly { key: string; href: string; label: string }[]; current: string }) {
  return (
    <nav aria-label={it.caseViews.label} className="inline-flex shrink-0 gap-0.5 rounded-full bg-surface-control p-[3px]">
      {views.map((view) => (
        <Link
          key={view.key}
          href={view.href}
          aria-current={view.key === current ? "page" : undefined}
          className="inline-flex h-[30px] items-center rounded-full px-3.5 font-label text-[13px] whitespace-nowrap text-foreground-muted transition-colors duration-150 hover:text-foreground aria-[current=page]:bg-surface-raised aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:shadow-control"
        >
          {view.label}
        </Link>
      ))}
    </nav>
  );
}
