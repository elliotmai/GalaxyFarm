"use client";

import Link from "next/link";

import { HeroStat, PageHeader, Skeleton, buttonClass } from "@galaxy-farm/ui";
import { formatMoney, type Ulid } from "@galaxy-farm/core";

import { BUSINESS_TABS } from "@/app/(admin)/_components/nav-groups";
import { BreederLinkSection } from "@/app/(admin)/admin/cattle/group/_components/breeder-link-section";
import { useGroup } from "@/app/(admin)/admin/cattle/group/_components/use-group";
import { MoneyList } from "./money-list";
import { runningGroup } from "./running-group";
import { ServerHint, ServerPanel, ServerStat, type Read } from "./server-panel";
import { OfficeBoard } from "@/app/_components/office-board";
import type { ShowStringSummary } from "@/lib/glxy-portal-store";
import type { OfficeNote, OfficeView } from "@/lib/office-store";

/**
 * The Business room: one block per part of the work done for other people,
 * each with its numbers and a way into the full screen. Read top to bottom in
 * the order the work comes: the group, the people, the tank, the board, the
 * links.
 *
 * The group is read from this device, as the group page reads it, so it is on
 * screen at once and is never reported missing because a server was slow. What
 * only the server holds (asks, the office's movements, the board, the show
 * string) arrives as a promise each and fills its own panel (server-panel.tsx).
 */

/** How many asks stand where. */
export interface RequestCounts {
  readonly toContact: number;
  readonly ready: number;
}

const PHASE_WORDS = {
  before: "Starts soon",
  cidr: "CIDRs in",
  heat_watch: "Watching for heat",
  breeding: "Breeding days",
  after: "Breeding done",
} as const;

function day(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function Block({
  title,
  href,
  action,
  children,
}: {
  readonly title: string;
  readonly href?: string;
  readonly action?: string;
  readonly children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-ink">{title}</h2>
        {href === undefined ? null : (
          <Link
            href={href}
            className="inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
          >
            {action}
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

function Figure({ value, label, warn = false }: { value: number; label: string; warn?: boolean }) {
  return (
    <div className="flex flex-col">
      <span
        className={`font-heading text-4xl font-semibold tabular-nums ${warn ? "text-danger" : "text-ink"}`}
      >
        {value}
      </span>
      <span className="text-sm text-muted">{label}</span>
    </div>
  );
}

export function BusinessScreen({
  propertyId,
  actorId,
  requests,
  office,
  notes,
  showString,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly requests: Promise<Read<RequestCounts>>;
  readonly office: Promise<Read<OfficeView>>;
  readonly notes: Promise<Read<readonly OfficeNote[]>>;
  readonly showString: Promise<Read<ShowStringSummary>>;
}) {
  const breeding = useGroup(propertyId, actorId, undefined);
  // Undefined while the device's store is still being read, and when no group runs.
  const group = breeding.loading ? undefined : runningGroup(breeding, new Date());

  return (
    <>
      <PageHeader
        title="Business"
        subtitle="ZNT breeding (Dad is the contact) and GLXY show prep (Eli is the contact)."
        actions={
          <Link href="/breeder/office" className={buttonClass("secondary")}>
            Open the office screen
          </Link>
        }
      />

      <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        <HeroStat
          label="Need bred now"
          value={group === undefined ? "–" : group.breedNow.length}
          sub={
            breeding.loading
              ? "Reading the group…"
              : group === undefined
                ? "No group running"
                : "In the running group"
          }
        />
        <ServerStat
          read={requests}
          label="To get in touch with"
          sub="New asks to call"
          pick={(counts) => counts.toContact}
        />
        <ServerStat
          read={requests}
          label="Ready for a group"
          sub="Talked to, waiting on a group"
          pick={(counts) => counts.ready}
        />
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <Block
          title={group?.name ?? "Breeding group"}
          href="/admin/cattle/group"
          action="Open the group"
        >
          {breeding.loading ? (
            // The height of the loaded block, so nothing under it moves.
            <Skeleton className="h-28 w-full" />
          ) : group === undefined ? (
            <p className="text-density text-muted">
              No group is running. Start one from the group screen.
            </p>
          ) : (
            <>
              <p className="text-density text-ink">
                {group.phase === "before"
                  ? `Starts ${day(group.startsOn)}`
                  : `Day ${group.day}: ${PHASE_WORDS[group.phase]}`}
              </p>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Figure
                  value={group.breedNow.length}
                  label="Need bred now"
                  warn={group.breedNow.length > 0}
                />
                <Figure value={group.ours} label="Ours" />
                <Figure value={group.theirs} label="Customers'" />
              </div>
              {group.breedNow.length === 0 ? null : (
                <p className="text-density text-ink">
                  Breed now: <span className="font-semibold">{group.breedNow.join(", ")}</span>
                </p>
              )}
            </>
          )}
        </Block>

        <Block title="GLXY show string" href="/admin/glxy" action="Open the show string">
          <ServerPanel read={showString} what="the show string" reserve="h-16">
            {(string) =>
              string.onProgram === 0 ? (
                <p className="text-density text-muted">
                  No calves on the program. Put one on from the show string.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-x-8 gap-y-3">
                    <Figure value={string.onProgram} label="On the program" />
                    <Figure value={string.customers} label="Customers'" />
                    <Figure
                      value={string.stepsToday - string.doneToday}
                      label="Barn day steps left"
                    />
                  </div>
                  {string.running === 0 ? null : (
                    <p className="text-density text-ink">
                      Customers&apos; bills so far:{" "}
                      <span className="font-semibold tabular-nums">
                        {formatMoney({ cents: string.running })}
                      </span>
                    </p>
                  )}
                </>
              )
            }
          </ServerPanel>
        </Block>

        <MoneyList propertyId={propertyId} />

        <Block title="Requests" href="/admin/requests" action="Open requests">
          <ServerPanel read={requests} what="the requests" reserve="h-16">
            {(counts) => (
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Figure
                  value={counts.toContact}
                  label="To get in touch with"
                  warn={counts.toContact > 0}
                />
                <Figure value={counts.ready} label="Ready for a group" />
              </div>
            )}
          </ServerPanel>
          {/* Its own read: who is coming and going is the office's, not the asks'. */}
          <ServerPanel read={office} what="who is due in and out" reserve="h-10">
            {(view) =>
              view.movements.length === 0 ? (
                <p className="text-density text-muted">
                  Nobody due in or out in the next two weeks.
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-rule">
                  {view.movements.map((move) => (
                    <li
                      key={move.id}
                      className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                    >
                      <span className="text-density text-ink">
                        {move.owner} {move.kind === "arriving" ? "drops off" : "picks up"}
                        {move.head > 0 ? `, ${move.head} head` : ""}
                      </span>
                      <span className="text-density tabular-nums text-muted">{day(move.on)}</span>
                    </li>
                  ))}
                </ul>
              )
            }
          </ServerPanel>
        </Block>

        <Block title="The board">
          <ServerPanel read={notes} what="the board" reserve="h-40">
            {(list) => <OfficeBoard notes={list} titled={false} />}
          </ServerPanel>
        </Block>
      </div>

      {/* Then the four places the work lives (Eli, 2026-12-05). The same four
          tabs sit on top of each of those pages. */}
      <nav aria-label="Business sections" className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {BUSINESS_TABS.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className="flex min-h-[88px] flex-col justify-between gap-1 rounded-density border border-rule bg-panel p-density hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <span className="font-heading text-xl font-semibold text-ink">{tab.label}</span>
            <span className="text-sm text-muted">
              {tab.label === "Tanks" ? (
                <ServerHint
                  read={office}
                  fallback={tab.hint}
                  pick={(view) => {
                    const low = view.tank.filter((line) => line.low).length;
                    return low > 0 ? `${low} running low` : undefined;
                  }}
                />
              ) : (
                tab.hint
              )}
            </span>
          </Link>
        ))}
      </nav>

      <div className="mt-8">
        <BreederLinkSection
          title="A link for Dad's phone"
          description="No account needed. The link opens his breeding page. Stop it and it stops working on the next tap."
        />
      </div>

      <section
        aria-labelledby="znt-office-tablet"
        className="mt-8 flex flex-col gap-2 rounded-density border border-rule bg-panel p-density"
      >
        <h2 id="znt-office-tablet" className="text-ink">
          The office tablet
        </h2>
        <p className="max-w-[65ch] text-density text-muted">
          Pair it like a barn screen: in Settings, Devices, add a screen and type its code on the
          tablet. Then lock it to the ZNT Office board. It stays signed in, shows the group, the
          board and the tank, and you can stop it from Settings if it goes missing.
        </p>
        <Link
          href="/admin/settings"
          className="inline-flex min-h-target items-center text-sm font-semibold text-action underline-offset-4 hover:underline"
        >
          Open Settings
        </Link>
      </section>
    </>
  );
}
