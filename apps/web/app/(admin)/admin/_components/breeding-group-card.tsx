"use client";

import Link from "next/link";

import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import {
  dropHead,
  breedingBatches,
  catchList,
  daysBetween,
  heatWatchStart,
  phaseOf,
  STEP_DAYS,
  type CatchJob,
} from "@galaxy-farm/module-cattle";

import {
  batchLabel,
  formatDay,
  cowLabel,
} from "@/app/(admin)/admin/cattle/group/_components/format";
import { useGroup } from "@/app/(admin)/admin/cattle/group/_components/use-group";

/**
 * The breeding group, on Today (spec §5.2, §7).
 *
 * While a group runs, its work is the day's work: who to catch and for what,
 * who to breed this evening or tomorrow morning, who is coming in and who is
 * going home. So it sits with the chores rather than two taps away, and each
 * line opens the group screen where it is done. Quiet the rest of the year:
 * nothing shows until three days before the CIDRs go in.
 */

/** From three days before CIDR in to three weeks after it: pick-ups and stragglers. */
const SHOW_FROM_DAY = -3;
const SHOW_TO_DAY = 21;

function stage(day: number, startsOn: Date, watchFrom: Date | undefined, now: Date): string {
  if (day < 0) return `CIDRs go in ${formatDay(startsOn)}`;
  if (day < STEP_DAYS.cidr_out) return `Day ${day}: CIDRs in`;
  if (watchFrom === undefined && day <= 11) {
    return day === STEP_DAYS.cidr_out
      ? `Day ${day}: CIDR out and Lutalyse due`
      : `Day ${day}: Lutalyse not marked given yet`;
  }
  if (watchFrom !== undefined && now.getTime() < watchFrom.getTime()) {
    return `Lutalyse given. Heat checks start ${formatDay(watchFrom)}`;
  }
  if (day < 9) return `Day ${day}: watching for heats`;
  if (day <= 11) return `Day ${day}: breeding days`;
  return `Day ${day}: after breeding`;
}

function tags(cows: readonly Pick<Animal, "tagNumber" | "name" | "secondTag">[], max = 10): string {
  const shown = cows.slice(0, max).map(cowLabel).join(", ");
  return cows.length > max ? `${shown} and ${cows.length - max} more` : shown;
}

export function BreedingGroupCard({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { group, facts, drops, contacts } = useGroup(propertyId, actorId, undefined);
  if (group === undefined || facts === undefined) return null;

  const now = new Date();
  const { day } = phaseOf(group, now);
  if (day < SHOW_FROM_DAY || day > SHOW_TO_DAY) return null;

  const jobs = catchList(facts, now);
  const owners = new Map<Ulid, Contact>(contacts.map((contact) => [contact.id, contact]));
  const comingIn = drops.filter((drop) => {
    if (drop.droppedOffOn === undefined) return false;
    const away = daysBetween(now, drop.droppedOffOn);
    return away >= 0 && away <= 2;
  });

  return (
    <section
      aria-labelledby="today-group"
      className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="today-group" className="text-ink">
          {group.name}
        </h2>
        <Link
          href="/admin/cattle/group"
          className="inline-flex min-h-target items-center text-sm font-semibold text-action underline-offset-4 hover:underline"
        >
          Open the group
        </Link>
      </div>
      <p className="text-density text-muted">
        {stage(day, group.startsOn, heatWatchStart(facts), now)}
      </p>

      {jobs.length === 0 && comingIn.length === 0 ? (
        <p className="text-density text-ink">Nobody to catch or breed right now.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule">
          {jobs.map((job) => (
            <JobLine key={job.key} job={job} now={now} />
          ))}
          {comingIn.map((drop) => (
            <li key={drop.id} className="flex flex-col gap-0.5 py-2">
              <span className="text-density font-semibold text-ink">
                {owners.get(drop.ownerId)?.name ?? "A customer"} drops off{" "}
                {daysBetween(now, drop.droppedOffOn!) === 0
                  ? "today"
                  : formatDay(drop.droppedOffOn!)}
              </span>
              <span className="text-sm text-muted">
                {dropHead(drop) === 0 ? "No head count yet" : `${dropHead(drop)} head`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function JobLine({ job, now }: { readonly job: CatchJob<Animal>; readonly now: Date }) {
  if (job.kind === "breed") {
    return (
      <>
        {breedingBatches(job.cows, now).map((batch) => (
          <li key={batch.at.getTime()} className="flex flex-col gap-0.5 py-2">
            <span className="text-density font-semibold text-ink">
              {batchLabel(batch.at, batch.late, now)}: {batch.cows.length}
            </span>
            <span className="text-sm text-muted tabular-nums">
              {tags(batch.cows.map((hot) => hot.cow))}
            </span>
          </li>
        ))}
      </>
    );
  }
  return (
    <li className="flex flex-col gap-0.5 py-2">
      <span className="text-density font-semibold text-ink">
        {job.label}: {job.cows.length}
        {job.kind === "steps" && job.late ? (
          <span className="ml-2 text-sm font-semibold text-danger">late</span>
        ) : null}
      </span>
      <span className="text-sm text-muted tabular-nums">{tags(job.cows)}</span>
    </li>
  );
}
