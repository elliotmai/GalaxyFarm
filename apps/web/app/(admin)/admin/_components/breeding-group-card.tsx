"use client";

import Link from "next/link";
import { Heart, Syringe, Truck } from "@phosphor-icons/react/dist/ssr";

import { TAG_SWATCH, buttonClass, showBorder } from "@galaxy-farm/ui";
import {
  cardMark,
  labelerFor,
  surnameOf,
  type Animal,
  type AnimalLabel,
  type Contact,
  type Ulid,
} from "@galaxy-farm/core";
import {
  breedingBatches,
  catchList,
  daysBetween,
  groupCattle,
  heatWatchStart,
  lutalyseGivenAt,
  phaseOf,
  STEP_DAYS,
  type CatchJob,
} from "@galaxy-farm/module-cattle";

import { coatOf } from "@/app/_components/ear-tag";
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

function names(cows: readonly Animal[], label: AnimalLabel, max = 4): string {
  const shown = cows.slice(0, max).map((cow) => label(cow));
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

  const label = labelerFor(contacts);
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
          title: cows.length === 1 ? `${label(cows[0]!)} is in heat` : `${cows.length} in heat`,
          line: cows.length === 1 ? when : `${names(cows, label)} · ${when}`,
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
        line: names(job.cows, label),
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
      line: [job.late ? "Late" : undefined, names(job.cows, label)].filter(Boolean).join(" · "),
      action: "Run sheet",
      href: "/admin/cattle/group",
    });
  }
  return rows;
}

/**
 * One cow's tag on the card (decision 80): the tag in its own color with its
 * number, on a ground of her coat. One who goes by a name shows its first
 * letter on a paper tag. No tag color on record is paper; no coat on file is
 * no ground, since a made-up coat would be a wrong one.
 */
function CardTag({ cow }: { readonly cow: Animal }) {
  const mark = cardMark(cow);
  const swatch = mark.by === "tag" && mark.color !== undefined ? TAG_SWATCH[mark.color] : undefined;
  const coat = coatOf(cow);
  const tag = (
    <span
      className="look-tag-shape"
      style={swatch === undefined ? undefined : { backgroundColor: swatch.bg, color: swatch.ink }}
    >
      {mark.by === "tag" ? mark.number : mark.name.trim().charAt(0).toUpperCase()}
    </span>
  );
  const tile =
    coat === undefined ? (
      tag
    ) : (
      <span data-coat={coat.pattern} className="rounded-sm p-[3px]" style={coat.style}>
        {tag}
      </span>
    );
  return cow.halterColor === undefined ? (
    tile
  ) : (
    <span className="inline-flex rounded-sm" style={showBorder(cow.halterColor)}>
      {tile}
    </span>
  );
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

  // The fact grid holds only dates the record has. Heat checks start is worked
  // out from the Lutalyse date, not recorded, so it is not in the grid; neither
  // is breeding, which has no date of its own.
  const dates = [
    { label: "CIDR in", on: group.startsOn },
    { label: "Lutalyse", on: lutalyseGivenAt(facts) },
  ].filter((fact): fact is { label: string; on: Date } => fact.on !== undefined);

  // Ear tags are for customer cattle. The tag carries her number, so the line
  // under it says only whose she is (the herd goes by name, customers show
  // their owner).
  const owners = new Map<Ulid, Contact>(breeding.contacts.map((contact) => [contact.id, contact]));
  const customers = groupCattle(facts).filter((cow) => cow.ownership === "client");
  const tagged = customers.filter((cow) => (cow.tagNumber ?? "").trim() !== "").slice(0, 4);
  // The count under the tags is the customer cattle not drawn: our own cattle
  // never get a tag here, so they are not "more to come".
  const untagged = customers.length - tagged.length;

  return (
    <section className="look-breed">
      <p className="look-kicker">{day < 0 ? `${head} head` : `${head} head · day ${day}`}</p>
      <h2 className="look-group-name">{group.name}</h2>
      <p className="look-group-dek">{stage(day, group.startsOn, heatWatchStart(facts), now)}</p>
      {dates.length === 0 ? null : (
        <dl className="look-facts">
          {dates.map((fact) => (
            <div key={fact.label} className="look-fact">
              <dt className="look-fact-label">{fact.label}</dt>
              <dd className="look-fact-value m-0">{formatDay(fact.on)}</dd>
            </div>
          ))}
        </dl>
      )}
      {tagged.length === 0 ? null : (
        <div className="look-tags">
          <div className="look-tag-group">
            {tagged.map((cow) => (
              <span key={cow.id} className="look-tag">
                <CardTag cow={cow} />
                {cow.ownerId !== undefined && owners.has(cow.ownerId) ? (
                  <span className="look-tag-caption">{surnameOf(owners.get(cow.ownerId)!)}</span>
                ) : null}
              </span>
            ))}
          </div>
          {untagged === 0 ? null : <span className="look-tags-more">{`and ${untagged} more`}</span>}
        </div>
      )}
      <p className="look-group-foot">
        {bred} bred{comingIn === 0 ? "" : ` · ${comingIn} coming in`}
      </p>
      {/* The quiet button: paper and an ink edge on the day palette (look-raise),
          and the app's own secondary button everywhere else, so night still has one. */}
      <Link
        href={heatCheck ? "/admin/cattle/group#heats" : "/admin/cattle/group"}
        className={`look-btn look-raise ${buttonClass("secondary")}`}
      >
        {heatCheck ? "Heat check" : "Open run sheet"}
      </Link>
    </section>
  );
}

/** The head in the open group as its entry counts them, or undefined when no group is showing. */
export function breedingHead(breeding: GroupData, now: Date): number | undefined {
  const { group, facts } = breeding;
  if (group === undefined || facts === undefined) return undefined;
  const { day } = phaseOf(group, now);
  if (day < SHOW_FROM_DAY || day > SHOW_TO_DAY) return undefined;
  return groupCattle(facts).length;
}
