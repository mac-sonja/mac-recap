import { ViewsToggle } from "@/app/_components/views-toggle";
import { it } from "@/shared/i18n/it";

/** The two views of the cases, in order. */
const VIEWS = [
  { key: "table", href: "/case-studies", label: it.caseViews.table },
  { key: "library", href: "/case-studies?view=gallery", label: it.caseViews.library },
] as const;

export type CaseViewKey = (typeof VIEWS)[number]["key"];

/**
 * **Tabella / Galleria** (Story 5.1; every role, owner 2026-12-14): the switch between the Case history
 * table and the library of approved cases, in both pages' headers. Styled like the status
 * filter's segmented control; each segment is a link, the current one marked as the page.
 */
export function CaseViewsToggle({ current }: { current: CaseViewKey }) {
  return <ViewsToggle views={VIEWS} current={current} />;
}
