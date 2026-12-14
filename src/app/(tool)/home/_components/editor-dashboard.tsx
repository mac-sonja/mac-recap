import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { PRIMARY_ACTION } from "@/app/_components/button-styles";
import { CARD } from "@/app/_components/field-styles";
import { StatusBadge } from "@/app/_components/status-badge";
import {
  caseHref,
  collectionEditHref,
  collectionsHref,
} from "@/app/_lib/routes";
import { can, type Actor } from "@/modules/access";
import * as caseStudy from "@/modules/case-study";
import * as collection from "@/modules/collection";
import { formatDateTime } from "@/shared/i18n/format";
import { fill, it } from "@/shared/i18n/it";
import { cn } from "@/shared/utils";
import { ActivityCard } from "../../_components/activity-card";
import { activityLines } from "../../_lib/activity-lines";
import { Stat } from "./stat";

/** How many raccolte the Da approvare card shows before *Tutte le raccolte*. */
const LIST_SIZE = 5;

/**
 * The editor's Dashboard (owner 2026-12-14), laid out like the owner's: three totals (the
 * approved case histories, the clients they belong to, the raccolte the editor can see), the
 * editor's own raccolte still to approve (each opens its configurator, where **Approva** is), the
 * latest activity on approved cases, and a start on a presentation for a client (to Raccolte).
 * Clienti counts what the editor's read-only Clienti list shows: every client.
 * A raccolte list that can't be read leaves the rest working, counted as none.
 */
export async function EditorDashboard({
  actor,
  scope,
}: {
  actor: Actor;
  scope: caseStudy.ListScope;
}) {
  const canCollect = can(actor, "manage collections");

  const [listed, activity, clients, collections] = await Promise.all([
    caseStudy.list(scope),
    caseStudy.listActivity(scope),
    caseStudy.listClients(),
    canCollect ? collection.listCollections(actor) : Promise.resolve(null),
  ]);
  if (!listed.ok)
    throw new Error(`Case studies could not be listed: ${listed.error.code}`);

  const approved = listed.value.filter((c) => c.status === "approved");
  // Every client (owner 2026-12-14), as the Clienti list shows them; a failed read counts those with an approved case.
  const clientCount = clients.ok ? clients.value.length : new Set(approved.map((c) => c.client.id)).size;
  const visible = collections?.ok === true ? collections.value : [];
  const toApprove = visible
    .filter((c) => c.approvedAt === null && c.createdBy.id === actor.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const withPages = new Set(
    listed.value.filter((c) => c.headRevisionId !== null).map((c) => c.id),
  );
  const lines = activity.ok
    ? activityLines(activity.value).map((line) => ({
        ...line,
        href: caseHref(
          line.caseId,
          line.caseStatus,
          false,
          withPages.has(line.caseId),
        ),
      }))
    : null;

  const firstName = actor.displayName.trim().split(/\s+/)[0] ?? "";
  const copy = it.home.editor;
  const now = new Date();

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1.5">
        <h1 className="font-heading text-[2rem] leading-tight font-semibold tracking-[-0.025em] text-foreground-strong">
          {firstName === ""
            ? it.app.name
            : fill(it.home.greeting, { name: firstName })}
        </h1>
        <p className="font-body text-[15px] text-foreground-muted">
          {copy.lead}
        </p>
      </header>

      {/* One 26 px gutter for the whole grid, as on the owner's Dashboard. */}
      <div className="flex flex-col gap-[26px]">
        <ul
          aria-label={it.home.stats.label}
          className="grid grid-cols-3 gap-[26px]"
        >
          <Stat
            index={0}
            label={copy.stats.cases}
            value={approved.length}
            accent
          />
          <Stat index={1} label={copy.stats.clients} value={clientCount} />
          <Stat
            index={2}
            label={copy.stats.collections}
            value={visible.length}
          />
        </ul>

        {/* Owner 2026-12-14: only while the editor has a raccolta still to approve. */}
        {canCollect && toApprove.length > 0 && (
          <section
            aria-labelledby="home-collections-review"
            className={cn(CARD, "flex flex-col")}
          >
            <div className="flex items-center justify-between gap-4 px-5 pt-4 pb-2">
              <h2
                id="home-collections-review"
                className="font-heading text-[15px] font-semibold text-foreground-strong"
              >
                {copy.review.heading}
              </h2>
              <Link
                href={collectionsHref()}
                className="inline-flex items-center gap-1 rounded-sm font-label text-[13px] text-foreground-muted transition-colors hover:text-foreground"
              >
                {copy.review.seeAll}
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </div>
            <ul className="flex flex-col px-2 pb-2">
              {toApprove.slice(0, LIST_SIZE).map((c) => (
                <li key={c.id}>
                  <Link
                    href={collectionEditHref(c.id)}
                    className="flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors duration-150 hover:bg-surface-hover"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-label text-sm font-medium text-foreground-strong">
                        {c.name}
                      </span>
                      <span className="truncate font-label text-xs text-foreground-muted">
                        {fill(copy.review.count, { n: c.caseCount })}
                      </span>
                    </span>
                    <span className="ml-auto flex shrink-0 items-center gap-3">
                      <time
                        dateTime={c.updatedAt}
                        className="hidden font-label text-xs text-foreground-muted tabular-nums xl:inline"
                      >
                        {formatDateTime(c.updatedAt, now)}
                      </time>
                      <StatusBadge status="draft" />
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-foreground-muted"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div
          className={cn(
            "grid gap-[26px]",
            canCollect && "xl:grid-cols-[1fr_20rem]",
          )}
        >
          <ActivityCard
            tall
            headingId="home-activity"
            empty={it.home.activity.empty}
            lines={lines}
          />
          {canCollect && (
            <section
              aria-labelledby="home-start"
              className="flex flex-col items-start justify-between gap-6 rounded-xl bg-surface-inverse p-6 text-surface-inverse-foreground shadow-card"
            >
              <div className="flex flex-col gap-2">
                <h2
                  id="home-start"
                  className="font-heading text-lg leading-snug font-semibold tracking-[-0.01em]"
                >
                  {copy.start.heading}
                </h2>
                <p className="font-body text-sm leading-relaxed opacity-70">
                  {copy.start.body}
                </p>
              </div>
              <Link href={collectionsHref()} className={PRIMARY_ACTION}>
                {copy.start.action}
                <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
