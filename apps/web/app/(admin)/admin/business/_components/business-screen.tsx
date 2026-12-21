"use client";

import Link from "next/link";
import { Suspense, use, useEffect, useState, type ReactNode } from "react";
import { Heart, Phone } from "@phosphor-icons/react/dist/ssr";

import { NeedRow, PageHeader, Skeleton, buttonClass } from "@galaxy-farm/ui";
import { formatMoney, type Ulid } from "@galaxy-farm/core";

import { BUSINESS_TABS } from "@/app/(admin)/_components/nav-groups";
import { useGroup } from "@/app/(admin)/admin/cattle/group/_components/use-group";
import { MoneyList } from "./money-list";
import { catchWords, runningGroup } from "./running-group";
import { ServerHint, ServerPanel, type Read } from "./server-panel";
import { OfficeBoard } from "@/app/_components/office-board";
import type { ShowStringSummary } from "@/lib/glxy-portal-store";
import type { OfficeNote, OfficeView } from "@/lib/office-store";

/**
 * The Business room, top to bottom: the four doors (Customers, ZNT, GLXY,
 * Tanks), then only what needs attention, then the rest folded away.
 *
 * The group is read from this device, as the group page reads it, so it is on
 * screen at once and is never reported missing because a server was slow. What
 * only the server holds (asks, the office's movements, the board, the show
 * string) arrives as a promise each and fills its own panel (server-panel.tsx).
 * A read that failed opens the folded part, so its "Could not load" is never
 * hidden behind a closed panel.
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

/**
 * A day in the farm's zone. The server and the device must write the same text,
 * so neither may use its own zone (audit A27).
 */
export function day(date: Date, timeZone: string): string {
  return new Date(date).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  });
}

/** A server read's value with the farm's zone, read alongside it so both come in one read. */
export interface Zoned<T> {
  readonly timeZone: string;
  readonly data: T;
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

/** A count, shown only when there is something to count (audit C3). */
function Figure({ value, label, warn = false }: { value: number; label: string; warn?: boolean }) {
  if (value === 0) return null;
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

/** A read the page handed over, drawn once it lands (audit A13). */
function Settled<T>({
  read,
  children,
}: {
  readonly read: Promise<Read<T>>;
  readonly children: (result: Read<T>) => ReactNode;
}) {
  return <>{children(use(read))}</>;
}

function GroupNeed({
  loading,
  group,
}: {
  readonly loading: boolean;
  readonly group: ReturnType<typeof runningGroup>;
}) {
  const action = (
    <Link
      href="/admin/cattle/group"
      className="inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
    >
      Open the group
    </Link>
  );
  if (loading) {
    return (
      <NeedRow
        icon={<Heart aria-hidden size={22} />}
        title="Breeding group"
        sub="Reading the group…"
      />
    );
  }
  if (group === undefined) {
    return (
      <NeedRow
        icon={<Heart aria-hidden size={22} />}
        title="Breeding group"
        sub="No group running"
        action={action}
      />
    );
  }
  const need = group.breedNow.length;
  return (
    <NeedRow
      icon={<Heart aria-hidden size={22} />}
      kind={need > 0 ? "heat" : "neutral"}
      title={
        need === 0 ? (
          "No one needs bred now"
        ) : (
          <>
            <span className="tabular-nums">{need}</span> need bred now
          </>
        )
      }
      sub={
        group.catches.length === 0
          ? "In the running group"
          : `To catch: ${catchWords(group.catches)}`
      }
      action={action}
    />
  );
}

function RequestNeeds({ read }: { readonly read: Promise<Read<RequestCounts>> }) {
  return (
    <Suspense fallback={<Skeleton className="h-16 w-full" />}>
      <Settled read={read}>
        {(result) => {
          if (!result.ok) {
            return (
              <>
                <NeedRow
                  icon={<Phone aria-hidden size={22} />}
                  title="To get in touch with"
                  sub="Could not load"
                />
                <NeedRow
                  icon={<Phone aria-hidden size={22} />}
                  title="Ready for a group"
                  sub="Could not load"
                />
              </>
            );
          }
          const { toContact, ready } = result.value;
          return (
            <>
              {toContact === 0 ? null : (
                <NeedRow
                  icon={<Phone aria-hidden size={22} />}
                  kind="due"
                  title={
                    <>
                      <span className="tabular-nums">{toContact}</span> to get in touch with
                    </>
                  }
                  sub="New asks to call"
                />
              )}
              {ready === 0 ? null : (
                <NeedRow
                  icon={<Phone aria-hidden size={22} />}
                  kind="due"
                  title={
                    <>
                      <span className="tabular-nums">{ready}</span> ready for a group
                    </>
                  }
                  sub="Talked to, waiting on a group"
                />
              )}
            </>
          );
        }}
      </Settled>
    </Suspense>
  );
}

/** Shown only when the device-side read worked and no barn or office screen is paired. */
function SetUpLine({ read }: { readonly read: Promise<Read<number>> }) {
  return (
    <Suspense fallback={null}>
      <Settled read={read}>
        {(result) =>
          result.ok && result.value === 0 ? (
            <p className="flex flex-wrap items-center justify-between gap-2 py-3 text-density text-muted">
              <span>No barn or office screen is paired yet.</span>
              <Link
                href="/admin/settings/devices"
                className="inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
              >
                Set one up in Settings, Devices
              </Link>
            </p>
          ) : null
        }
      </Settled>
    </Suspense>
  );
}

export function BusinessScreen({
  propertyId,
  actorId,
  requests,
  office,
  notes,
  showString,
  screens,
  timeZone,
  fallbackTimeZone,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly requests: Promise<Read<RequestCounts>>;
  readonly office: Promise<Read<Zoned<OfficeView>>>;
  readonly notes: Promise<Read<Zoned<readonly OfficeNote[]>>>;
  readonly showString: Promise<Read<ShowStringSummary>>;
  /** How many barn and office screens are paired. Absent: no set-up line. */
  readonly screens?: Promise<Read<number>>;
  /**
   * The farm's zone on its own, so the group line gets it even when the office
   * read fails. Absent: the zone is taken from the office read.
   */
  readonly timeZone?: Promise<string>;
  /**
   * The zone the group line uses until the farm's is known.
   * The group is read from the device, so it cannot wait for the server's zone.
   */
  readonly fallbackTimeZone: string;
}) {
  const breeding = useGroup(propertyId, actorId, undefined);
  // Undefined while the device's store is still being read, and when no group runs.
  const group = breeding.loading ? undefined : runningGroup(breeding, new Date());

  // The group is drawn only after the device has read it, never on the server,
  // so its zone can arrive after the first paint without a hydration mismatch.
  const [zone, setZone] = useState(fallbackTimeZone);
  useEffect(() => {
    let live = true;
    const farm =
      timeZone ?? office.then((result) => (result.ok ? result.value.timeZone : undefined));
    void farm.then((found) => {
      if (live && found !== undefined) setZone(found);
    });
    return () => {
      live = false;
    };
  }, [timeZone, office]);

  const [anyFailed, setAnyFailed] = useState(false);
  useEffect(() => {
    let live = true;
    for (const read of [requests, office, notes, showString]) {
      void read.then((result) => {
        if (live && !result.ok) setAnyFailed(true);
      });
    }
    return () => {
      live = false;
    };
  }, [requests, office, notes, showString]);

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

      <nav aria-label="Business sections" className="mt-6 grid grid-cols-2 gap-3">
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
                  pick={({ data: view }) => {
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

      <section aria-label="Needs attention" className="mt-6 flex flex-col">
        <GroupNeed loading={breeding.loading} group={group} />
        <RequestNeeds read={requests} />
        {screens === undefined ? null : <SetUpLine read={screens} />}
      </section>

      <details open={anyFailed} className="group mt-8">
        {/* Show and Hide are what make this read as a fold and not a heading. */}
        <summary className="flex min-h-target cursor-pointer list-none flex-wrap items-center gap-x-2 font-semibold text-ink focus-visible:outline-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
          <span>The group, the show string, the money and the board</span>
          <span className="font-normal text-action group-open:hidden">· Show</span>
          <span className="hidden font-normal text-action group-open:inline">· Hide</span>
        </summary>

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
                    ? `Starts ${day(group.startsOn, zone)}`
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
                {group.catches.length === 0 ? null : (
                  <p className="text-density text-ink">
                    To catch: <span className="font-semibold">{catchWords(group.catches)}</span>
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
              {(counts) =>
                counts.toContact === 0 && counts.ready === 0 ? (
                  <p className="text-density text-muted">No requests waiting.</p>
                ) : (
                  <div className="flex flex-wrap gap-x-8 gap-y-3">
                    <Figure
                      value={counts.toContact}
                      label="To get in touch with"
                      warn={counts.toContact > 0}
                    />
                    <Figure value={counts.ready} label="Ready for a group" />
                  </div>
                )
              }
            </ServerPanel>
            {/* Its own read: who is coming and going is the office's, not the asks'. */}
            <ServerPanel read={office} what="who is due in and out" reserve="h-10">
              {({ data: view, timeZone }) =>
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
                        <span className="text-density tabular-nums text-muted">
                          {day(move.on, timeZone)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )
              }
            </ServerPanel>
          </Block>

          <Block title="The board">
            <ServerPanel read={notes} what="the board" reserve="h-40">
              {({ data: list, timeZone }) => (
                <OfficeBoard notes={list} timeZone={timeZone} titled={false} />
              )}
            </ServerPanel>
          </Block>
        </div>
      </details>
    </>
  );
}
