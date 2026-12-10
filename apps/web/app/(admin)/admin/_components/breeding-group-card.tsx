"use client";

import Link from "next/link";
import { CaretRight, Heart, Syringe, Truck } from "@phosphor-icons/react/dist/ssr";

import { Card } from "@galaxy-farm/ui";
import { ownedName, surnameOf, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  breedingBatches,
  catchList,
  daysBetween,
  groupCattle,
  heatWatchStart,
  phaseOf,
  STEP_DAYS,
  type CatchJob,
} from "@galaxy-farm/module-cattle";

import { batchLabel, formatDay } from "@/app/(admin)/admin/cattle/group/_components/format";
import type { useGroup } from "@/app/(admin)/admin/cattle/group/_components/use-group";
import type { Need } from "@/app/(admin)/admin/_components/needs-you";

/**
 * The open breeding group, on Today (spec §5.2, §7; audit pain 2).
 *
 * While a group runs, its work is the day's work. Each thing it asks for
 * (heats to breed, protocol steps due) is a row in "Needs you", and the group
 * itself is one entry here: its name, where it is in the protocol, the head
 * and how many are bred, and a link to its run sheet. The link goes by route
 * only. Nothing shows until three days before the CIDRs go in, and it folds
 * away three weeks after.
 */

/** From three days before CIDR in to three weeks after it: pick-ups and stragglers. */
const SHOW_FROM_DAY = -3;
const SHOW_TO_DAY = 21;

export type GroupData = ReturnType<typeof useGroup>;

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

/**
 * How a cow is called here: ours by her name, a customer's by her owner's
 * last name and what she goes by (decisions 68 and 71, `ownedName`).
 */
function calledBy(cow: Animal, owners: ReadonlyMap<Ulid, Contact>): string {
  const owner =
    cow.ownership === "client" && cow.ownerId !== undefined ? owners.get(cow.ownerId) : undefined;
  return ownedName(cow, owner === undefined ? undefined : { last: surnameOf(owner) });
}

function names(cows: readonly Animal[], owners: ReadonlyMap<Ulid, Contact>, max = 4): string {
  const shown = cows.slice(0, max).map((cow) => calledBy(cow, owners));
  return cows.length > max ? `${shown.join(", ")} and ${cows.length - max} more` : shown.join(", ");
}

/**
 * The group's work as rows for "Needs you": one row per batch of heats to
 * breed, one per protocol step that is due. Empty outside the show window.
 */
export function breedingNeeds(breeding: GroupData, now: Date): Need[] {
  const { group, facts, contacts } = breeding;
  if (group === undefined || facts === undefined) return [];
  const { day } = phaseOf(group, now);
  if (day < SHOW_FROM_DAY || day > SHOW_TO_DAY) return [];

  const owners = new Map<Ulid, Contact>(contacts.map((contact) => [contact.id, contact]));
  const rows: Need[] = [];
  for (const job of catchList(facts, now) as CatchJob<Animal>[]) {
    if (job.kind === "breed") {
      for (const batch of breedingBatches(job.cows, now)) {
        const cows = batch.cows.map((hot) => hot.cow);
        const when = batchLabel(batch.at, batch.late, now);
        rows.push({
          key: `breed-${batch.at.getTime()}`,
          kind: batch.late ? "overdue" : "heat",
          icon: Heart,
          title:
            cows.length === 1
              ? `${calledBy(cows[0]!, owners)} is in heat`
              : `${cows.length} in heat`,
          line: cows.length === 1 ? when : `${names(cows, owners)} · ${when}`,
          action: "Breed",
          href: "/admin/cattle/group",
        });
      }
      continue;
    }
    if (job.kind === "pickup") {
      rows.push({
        key: "pickup",
        kind: "due",
        icon: Truck,
        title: `${job.label}: ${job.cows.length}`,
        line: names(job.cows, owners),
        action: "Run sheet",
        href: "/admin/cattle/group",
      });
      continue;
    }
    rows.push({
      key: `step-${job.key}`,
      kind: job.late ? "overdue" : "due",
      icon: Syringe,
      title: `${job.label}: ${job.cows.length}`,
      line: [job.late ? "Late" : undefined, names(job.cows, owners)].filter(Boolean).join(" · "),
      action: "Run sheet",
      href: "/admin/cattle/group",
    });
  }
  return rows;
}

/** The group, as one entry: its name, stage, head and bred, and the way into its run sheet. */
export function BreedingGroupEntry({ breeding }: { readonly breeding: GroupData }) {
  const { group, facts } = breeding;
  if (group === undefined || facts === undefined) return null;

  const now = new Date();
  const { day, phase } = phaseOf(group, now);
  if (day < SHOW_FROM_DAY || day > SHOW_TO_DAY) return null;
  // On the days the job is "tap a tag, say what you saw", the card goes
  // straight to the tags: a heat is logged in three taps from Today (audit B2).
  const heatCheck = phase === "heat_watch" || phase === "breeding";

  // The group's own cattle, counted as the Heats tab counts them. `facts.animals`
  // is every animal on file (audit A3: "333 head" for a group of 13).
  const head = groupCattle(facts).length;
  const bred = facts.breedings.filter((record) => record.groupId === group.id).length;
  const comingIn = breeding.drops.filter((drop) => {
    if (drop.droppedOffOn === undefined) return false;
    const away = daysBetween(now, drop.droppedOffOn);
    return away >= 0 && away <= 2;
  }).length;

  return (
    <Card
      weight="action"
      title={group.name}
      actions={
        <Link
          href={heatCheck ? "/admin/cattle/group#heats" : "/admin/cattle/group"}
          className="inline-flex min-h-target items-center gap-1 text-sm font-semibold text-action-ink underline-offset-4 hover:underline"
        >
          {heatCheck ? "Heat check" : "Open run sheet"}
          <CaretRight aria-hidden size={16} weight="bold" />
        </Link>
      }
    >
      <p className="text-sm opacity-90">{stage(day, group.startsOn, heatWatchStart(facts), now)}</p>
      <p className="mt-1 text-sm [font-variant-numeric:tabular-nums]">
        {head} head · {bred} bred
        {comingIn === 0 ? "" : ` · ${comingIn} coming in`}
      </p>
    </Card>
  );
}
