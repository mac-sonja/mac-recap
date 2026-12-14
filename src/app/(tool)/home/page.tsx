import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PRIMARY_ACTION } from "@/app/_components/button-styles";
import { CARD } from "@/app/_components/field-styles";
import { StatusBadge } from "@/app/_components/status-badge";
import { listScopeFor } from "@/app/_lib/list-scope";
import { caseHref, caseStudiesHref } from "@/app/_lib/routes";
import { requireSurface } from "@/app/_lib/surface";
import { THEME_COOKIE, parseTheme } from "@/app/_lib/theme";
import { authorize, can, type CaseStatus } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import { formatDateTime } from "@/shared/i18n/format";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { ActivityCard } from "../_components/activity-card";
import { DashboardTopBar } from "./_components/dashboard-top-bar";
import { EditorDashboard } from "./_components/editor-dashboard";
import { searchItems } from "./_lib/search-items";
import { Stat } from "./_components/stat";
import { activityLines } from "../_lib/activity-lines";

/** How many cases each list on the Dashboard shows before *Vedi tutte*. */
const LIST_SIZE = 5;

interface HomeCase {
  id: string;
  code: string;
  name: string;
  clientName: string;
  status: CaseStatus;
  updatedAt: string;
  /** When a Da approvare case entered that status; null otherwise. */
  inReviewSince: string | null;
  /** Where the row opens (`caseHref`): the wizard, the configurator, the detail page, or nothing. */
  href: string | null;
}

/** A titled card with a short list of cases, or a friendly line when it is empty. */
function CaseList({
  id,
  heading,
  empty,
  cases,
  more,
}: {
  id: string;
  heading: string;
  empty: string;
  cases: readonly HomeCase[];
  more?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn(CARD, "flex flex-col")}>
      <div className="flex items-center justify-between gap-4 px-5 pt-4 pb-2">
        <h2
          id={id}
          className="font-heading text-[15px] font-semibold text-foreground-strong"
        >
          {heading}
        </h2>
        {more}
      </div>
      {cases.length === 0 ? (
        <p className="px-5 pt-2 pb-6 font-body text-sm text-foreground-muted">
          {empty}
        </p>
      ) : (
        <ul className="flex flex-col px-2 pb-2">
          {cases.map((c) => {
            const content = (
              <>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-label text-sm font-medium text-foreground-strong">
                    {c.name}
                  </span>
                  <span className="truncate font-label text-xs text-foreground-muted">
                    {c.clientName} · <span className="font-mono">{c.code}</span>
                  </span>
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-3">
                  <time
                    dateTime={c.updatedAt}
                    className="hidden font-label text-xs text-foreground-muted tabular-nums xl:inline"
                  >
                    {formatDateTime(c.updatedAt)}
                  </time>
                  <StatusBadge status={c.status} />
                </span>
              </>
            );
            return (
              <li key={c.id}>
                {c.href === null ? (
                  <div className="flex items-center gap-3 rounded-md px-3 py-2.5">
                    {content}
                  </div>
                ) : (
                  <Link
                    href={c.href}
                    className="flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors duration-150 hover:bg-surface-hover"
                  >
                    {content}
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-foreground-muted"
                    />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * The Dashboard (owner/designer landing at `/home`, 2026-10-21): a greeting,
 * three numbers (to approve, being written, open drafts), the cases waiting for
 * a review, the drafts to pick up again and the latest activity (the case event
 * log: who did what, when). Same scope and policy as the Case page (`list cases`).
 */
export default async function HomePage() {
  // Owner 2026-12-14: the editor (approved cases only) gets a Dashboard of its own.
  const shell = await requireSurface("list cases", { status: "approved" });
  if (shell === null) return null;
  const { actor, landing } = shell;

  const scope = listScopeFor(actor);
  if (scope === null || !authorize(actor, "list cases", scope).ok)
    redirect(landing);
  const [listed, activity] = await Promise.all([
    caseStudy.list(scope),
    caseStudy.listActivity(scope),
  ]);
  if (!listed.ok)
    throw new Error(`Case studies could not be listed: ${listed.error.code}`);
  // The top bar (owner 2026-12-14): the search over what this person can open, and the
  // appearance switch, its choice from the cookie.
  const [cookieStore, items] = await Promise.all([cookies(), searchItems(actor, listed.value)]);
  const topBar = <DashboardTopBar theme={parseTheme(cookieStore.get(THEME_COOKIE)?.value)} items={items} />;
  // Called, not rendered as an element: the page resolves it here, in one pass.
  if (scope.status !== undefined)
    return (
      <div className="flex flex-col gap-8">
        {topBar}
        {await EditorDashboard({ actor, scope })}
      </div>
    );

  const canEdit = can(actor, "edit");
  // A log that can't be read leaves the rest of the Dashboard working: Attività says so.
  // Owner 2026-12-10: a Bozza with pages opens in the configurator.
  const withPages = new Set(listed.value.filter((c) => c.headRevisionId !== null).map((c) => c.id));
  const lines = activity.ok
    ? activityLines(activity.value).map((line) => ({
        ...line,
        href: caseHref(line.caseId, line.caseStatus, canEdit, withPages.has(line.caseId)),
      }))
    : null;

  const cases: HomeCase[] = listed.value
    .map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      clientName: c.client.name,
      status: c.status,
      updatedAt: c.updatedAt,
      inReviewSince: c.inReviewSince ?? null,
      href: caseHref(c.id, c.status, canEdit, c.headRevisionId !== null),
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  // Longest waiting first, like the To review queue it links to; without the time, the last update stands in.
  const waitingSince = (c: HomeCase) =>
    Date.parse(c.inReviewSince ?? c.updatedAt);
  const toReview = cases
    .filter((c) => c.status === "in_review")
    .sort((a, b) => waitingSince(a) - waitingSince(b));
  const drafts = cases.filter((c) => c.status === "draft");
  const generating = cases.filter((c) => c.status === "generating");
  const firstName = actor.displayName.trim().split(/\s+/)[0] ?? "";
  const canCreate = can(actor, "create case");

  const moreLink = (href: string, label: string) => (
    <Link
      href={href}
      className="inline-flex items-center gap-1 rounded-sm font-label text-[13px] text-foreground-muted transition-colors hover:text-foreground"
    >
      {label}
      <ArrowRight aria-hidden="true" className="size-3.5" />
    </Link>
  );
  const seeAll = moreLink("/case-studies", it.home.seeAll);

  return (
    <div className="flex flex-col gap-8">
      {topBar}
      <header className="flex flex-col gap-1.5">
        <h1 className="font-heading text-[2rem] leading-tight font-semibold tracking-[-0.025em] text-foreground-strong">
          {firstName === ""
            ? it.app.name
            : fill(it.home.greeting, { name: firstName })}
        </h1>
        <p className="font-body text-[15px] text-foreground-muted">
          {it.home.lead}
        </p>
      </header>

      {/* One 26 px gutter for the whole grid: rows sit as far apart as columns. */}
      <div className="flex flex-col gap-[26px]">
        <ul
          aria-label={it.home.stats.label}
          className="grid grid-cols-3 gap-[26px]"
        >
          <Stat
            index={0}
            label={it.home.stats.toReview}
            value={toReview.length}
            accent
          />
          <Stat
            index={1}
            label={it.home.stats.generating}
            value={generating.length}
          />
          <Stat index={2} label={it.home.stats.drafts} value={drafts.length} />
        </ul>

        <div className="grid gap-[26px] xl:grid-cols-2">
          <CaseList
            id="home-review"
            heading={it.home.review.heading}
            empty={it.home.review.empty}
            cases={toReview.slice(0, LIST_SIZE)}
            more={
              toReview.length > 0
                ? moreLink(caseStudiesHref("in_review"), it.home.review.seeAll)
                : undefined
            }
          />
          <CaseList
            id="home-drafts"
            heading={it.home.drafts.heading}
            empty={it.home.drafts.empty}
            cases={drafts.slice(0, LIST_SIZE)}
          />
        </div>

        <div
          className={cn(
            "grid gap-[26px]",
            canCreate && "xl:grid-cols-[1fr_20rem]",
          )}
        >
          <ActivityCard
            tall
            headingId="home-activity"
            empty={it.home.activity.empty}
            lines={lines}
            more={cases.length > 0 ? seeAll : undefined}
          />
          {canCreate && (
            <section
              aria-labelledby="home-start"
              className="flex flex-col items-start justify-between gap-6 rounded-xl bg-surface-inverse p-6 text-surface-inverse-foreground shadow-card"
            >
              <div className="flex flex-col gap-2">
                <h2
                  id="home-start"
                  className="font-heading text-lg leading-snug font-semibold tracking-[-0.01em]"
                >
                  {it.home.start.heading}
                </h2>
                <p className="font-body text-sm leading-relaxed opacity-70">
                  {it.home.start.body}
                </p>
              </div>
              <Link href="/case-studies/new" className={PRIMARY_ACTION}>
                {it.home.start.action}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
