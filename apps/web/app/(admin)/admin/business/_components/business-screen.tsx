"use client";

import Link from "next/link";

import { PageHeader, buttonClass } from "@galaxy-farm/ui";
import { formatMoney } from "@galaxy-farm/core";

import { BreederLinkSection } from "@/app/(admin)/admin/cattle/group/_components/breeder-link-section";
import { OfficeBoard } from "@/app/_components/office-board";
import type { BreederView } from "@/lib/breeder-store";
import type { ShowStringSummary } from "@/lib/glxy-portal-store";
import type { OfficeNote, OfficeView } from "@/lib/office-store";

/**
 * The Business room: one block per part of the work done for other people,
 * each with its numbers and a way into the full screen. Read top to bottom in
 * the order the work comes: the group, the people, the tank, the board, the
 * links.
 */

const PHASE_WORDS = {
  before: "Starts soon",
  cidr: "CIDRs in",
  heat_watch: "Watching for heat",
  breeding: "Breeding days",
  after: "Breeding done",
} as const;

function day(date: Date): string {
  return new Date(date).toLocaleDateString(undefined, {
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
  group,
  groupUnavailable,
  toContact,
  ready,
  customersUnavailable,
  office,
  officeUnavailable,
  notes,
  notesUnavailable,
  showString,
  showStringUnavailable,
}: {
  readonly group: BreederView;
  readonly groupUnavailable: boolean;
  readonly toContact: number;
  readonly ready: number;
  readonly customersUnavailable: boolean;
  readonly office: OfficeView;
  readonly officeUnavailable: boolean;
  readonly notes: readonly OfficeNote[];
  readonly notesUnavailable: boolean;
  readonly showString: ShowStringSummary;
  readonly showStringUnavailable: boolean;
}) {
  const ours = group.cows.filter((cow) => cow.ours).length;
  const theirs = group.cows.length - ours;
  const low = office.tank.filter((line) => line.low);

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

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <Block
          title={group.group?.name ?? "Breeding group"}
          href="/admin/cattle/group"
          action="Open the group"
        >
          {groupUnavailable ? (
            <p className="text-density text-danger">The group could not be loaded just now.</p>
          ) : group.group === undefined ? (
            <p className="text-density text-muted">
              No group is running. Start one from the group screen.
            </p>
          ) : (
            <>
              <p className="text-density text-ink">
                {group.group.phase === "before"
                  ? `Starts ${day(group.group.startsOn)}`
                  : `Day ${group.group.day}: ${PHASE_WORDS[group.group.phase]}`}
              </p>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Figure
                  value={group.needsBred.length}
                  label="Need bred now"
                  warn={group.needsBred.length > 0}
                />
                <Figure value={ours} label="Ours" />
                <Figure value={theirs} label="Customers'" />
              </div>
              {group.needsBred.length === 0 ? null : (
                <p className="text-density text-ink">
                  Breed now:{" "}
                  <span className="font-semibold">
                    {group.needsBred.map((cow) => cow.label).join(", ")}
                  </span>
                </p>
              )}
            </>
          )}
        </Block>

        <Block title="GLXY show string" href="/admin/glxy" action="Open the show string">
          {showStringUnavailable ? (
            <p className="text-density text-danger">
              The show string could not be loaded just now.
            </p>
          ) : showString.onProgramme === 0 ? (
            <p className="text-density text-muted">
              No calves on the programme. Put one on from the show string.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Figure value={showString.onProgramme} label="On the programme" />
                <Figure value={showString.customers} label="Customers'" />
                <Figure
                  value={showString.stepsToday - showString.doneToday}
                  label="Barn day steps left"
                />
              </div>
              {showString.running === 0 ? null : (
                <p className="text-density text-ink">
                  Customers&apos; bills so far:{" "}
                  <span className="font-semibold tabular-nums">
                    {formatMoney({ cents: showString.running })}
                  </span>
                </p>
              )}
            </>
          )}
        </Block>

        <Block title="Requests" href="/admin/requests" action="Open requests">
          {customersUnavailable ? (
            <p className="text-density text-danger">The requests could not be loaded just now.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Figure value={toContact} label="To get in touch with" warn={toContact > 0} />
                <Figure value={ready} label="Ready for a group" />
              </div>
              {office.movements.length === 0 ? (
                <p className="text-density text-muted">
                  Nobody due in or out in the next two weeks.
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-rule">
                  {office.movements.map((move) => (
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
              )}
            </>
          )}
        </Block>

        <Block title="Tank" href="/admin/cattle/supplies" action="Open the tank">
          {officeUnavailable ? (
            <p className="text-density text-danger">The tank could not be read just now.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Figure value={office.straws} label="Straws in all" />
                <Figure
                  value={office.tank
                    .filter((line) => line.owner === undefined)
                    .reduce((total, line) => total + line.strawsOnHand, 0)}
                  label="Ours"
                />
                <Figure
                  value={office.tank
                    .filter((line) => line.owner !== undefined)
                    .reduce((total, line) => total + line.strawsOnHand, 0)}
                  label="Customers'"
                />
                <Figure value={low.length} label="Sires running low" warn={low.length > 0} />
              </div>
              {low.length === 0 ? null : (
                <ul className="flex flex-col divide-y divide-rule">
                  {low.map((line) => (
                    <li key={line.id} className="flex items-baseline justify-between gap-2 py-2">
                      <span className="text-density text-ink">{line.sireName}</span>
                      <span className="text-density font-semibold tabular-nums text-danger">
                        {line.strawsOnHand === 0 ? "Out" : `${line.strawsOnHand} left`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Block>

        <Block title="People" href="/admin/contacts" action="Open people">
          <p className="text-density text-muted">
            Customers of both businesses, the vet, the farrier and everyone else the farm deals
            with.
          </p>
        </Block>

        <div className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
          <OfficeBoard notes={notes} unavailable={notesUnavailable} />
        </div>
      </div>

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
