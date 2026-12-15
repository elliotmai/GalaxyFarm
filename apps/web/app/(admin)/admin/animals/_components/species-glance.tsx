"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import {
  animalsOf,
  addCalendarDays,
  endOfDay,
  isOnFarm,
  startOfDay,
  type Animal,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import {
  animalsUnderWithdrawal,
  isFinished,
  type BreedingGroup,
  type GroupDropOff,
  type HealthRecord,
} from "@galaxy-farm/module-cattle";
import type { FeedingPlan } from "@galaxy-farm/core";
import { outstandingPetCare, type PetSpecies } from "@galaxy-farm/module-pets";
import {
  layRate,
  lossesIn,
  totalBirdsOn,
  type EggLog,
  type Flock,
  type FlockAdjustment,
} from "@galaxy-farm/module-poultry";

import {
  ArrowsLeftRight,
  Barn,
  BowlFood,
  ClipboardText,
  Egg,
  Fire,
  FirstAidKit,
  NotePencil,
  Pill,
  Scales,
} from "@phosphor-icons/react/dist/ssr";

import type { QuickAction } from "@/app/(admin)/admin/animals/_components/animals-screen";
import { useCalvingWatch } from "@/app/(admin)/admin/_components/calving-watch-card";
import { useWeaningWatch } from "@/app/(admin)/admin/_components/weaning-card";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { useRecords } from "@/lib/local/use-records";
import { careRecordsFor } from "@/lib/pet-care";

/**
 * What each species' page says first, and the jobs it offers (decision 45).
 *
 * The list under it is the same shape for every species; this is what makes
 * the page that species' own. The cattle page leads with calving, weaning and
 * withdrawals; the chickens with today's eggs and losses; the horses with
 * where they are turned out and who needs care to handle; the dogs and cats
 * with the medicine and shots coming due. Each fact is a door: tapping it goes
 * where the thing is dealt with.
 *
 * Read from the same records and the same domain rules the species' own
 * screens and Today use, so a number here never disagrees with one there.
 */

/** One fact: a number, what it counts, and — when there is somewhere to go — a link. */
function Fact({
  value,
  label,
  href,
  tone = "neutral",
}: {
  readonly value: ReactNode;
  readonly label: string;
  readonly href?: string;
  readonly tone?: "neutral" | "attention";
}) {
  const body = (
    <>
      <span
        className={`gf-numeric text-xl font-semibold leading-tight ${tone === "attention" ? "text-danger" : "text-ink"}`}
      >
        {value}
      </span>
      <span className="text-xs text-muted">{label}</span>
    </>
  );
  // A zero is news on a laptop, where there is room for "0 due to calve" to
  // say all is well. On a phone it is a row of nothing between somebody and
  // the herd: status by exception, so a zero steps aside there.
  const quiet = value === 0 ? "hidden sm:flex" : "flex";
  const box = `${quiet} min-h-[64px] flex-col justify-center gap-0.5 rounded-density border border-rule bg-panel px-3 py-2`;
  return href === undefined ? (
    <div className={box}>{body}</div>
  ) : (
    <Link
      href={href}
      className={`${box} hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action`}
    >
      {body}
    </Link>
  );
}

function Glance({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {children}
    </section>
  );
}

function shortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

// ── Cattle ──────────────────────────────────────────────────────────────────

export const CATTLE_ACTIONS: readonly QuickAction[] = [
  {
    label: "Treat",
    icon: FirstAidKit,
    href: logHref({ kind: "treatment", from: "/admin/cattle" }),
  },
  { label: "Weigh", icon: Scales, href: logHref({ kind: "weight", from: "/admin/cattle" }) },
  { label: "Move", icon: ArrowsLeftRight, href: logHref({ kind: "move", from: "/admin/cattle" }) },
  { label: "Heat", icon: Fire, href: logHref({ kind: "heat", from: "/admin/cattle" }) },
];

export function CattleGlance({ propertyId }: { readonly propertyId: Ulid }) {
  const calving = useCalvingWatch(propertyId);
  const weaning = useWeaningWatch(propertyId);
  const { records: health } = useRecords<HealthRecord>("healthRecords", { propertyId });
  const withheld = new Set(animalsUnderWithdrawal(health, new Date()).map((e) => e.animalId)).size;
  const calves = weaning.batches.flatMap((batch) => batch.calves).length;
  const next = calving.cards[0];
  const group = currentGroup(
    useRecords<BreedingGroup>("breedingGroups", { propertyId }).records,
    useRecords<GroupDropOff>("groupDropOffs", { propertyId }).records,
    new Date(),
  );

  return (
    <Glance label="Cattle at a glance">
      <Fact
        value={calving.cards.length}
        label={next === undefined ? "due to calve" : `due to calve · next ${shortDate(next.dueOn)}`}
        href="/admin/cattle/calving"
        tone={calving.urgent ? "attention" : "neutral"}
      />
      <Fact
        value={calves}
        label={calves === 1 ? "calf to wean" : "calves to wean"}
        href="/admin"
        tone={weaning.late.length > 0 ? "attention" : "neutral"}
      />
      <Fact
        value={withheld}
        label="under withdrawal"
        href="/admin/cattle/health"
        tone={withheld > 0 ? "attention" : "neutral"}
      />
      {/* While a breeding group is running it is the cattle job of the day,
          so it takes the last fact; between groups, planning matings does. */}
      {group === undefined ? (
        <Fact value="Plan" label="the next matings" href="/admin/breeding" />
      ) : (
        <Fact
          value={group.day < 0 ? `${-group.day}d` : `Day ${group.day}`}
          label={group.day < 0 ? `until ${group.name}` : group.name}
          href="/admin/cattle/group"
          tone={group.day >= 0 ? "attention" : "neutral"}
        />
      )}
    </Glance>
  );
}

/**
 * The breeding group running now or starting within two weeks, with the day
 * of the protocol it is on (CIDR in is day 0; negative is days to go).
 */
function currentGroup(
  groups: readonly BreedingGroup[],
  dropOffs: readonly GroupDropOff[],
  now: Date,
): { readonly name: string; readonly day: number } | undefined {
  const today = startOfDay(now).getTime();
  const days = (date: Date) => Math.round((today - startOfDay(date).getTime()) / 86_400_000);
  return groups
    .filter((group) => !isFinished(group, dropOffs, now))
    .map((group) => ({ name: group.name, day: days(group.startsOn) }))
    .filter((group) => group.day >= -14 && group.day <= 30)
    .sort((a, b) => Math.abs(a.day) - Math.abs(b.day))[0];
}

// ── Horses ──────────────────────────────────────────────────────────────────

export const HORSE_ACTIONS: readonly QuickAction[] = [
  { label: "Move", icon: ArrowsLeftRight, href: logHref({ kind: "move", from: "/admin/horses" }) },
  { label: "Note", icon: NotePencil, href: logHref({ kind: "note", from: "/admin/horses" }) },
  { label: "Feeding", icon: BowlFood, href: logHref({ kind: "feeding", from: "/admin/horses" }) },
  { label: "Pens", icon: Barn, href: "/admin/horses/pens" },
];

export function HorsesGlance({ propertyId }: { readonly propertyId: Ulid }) {
  const query = { propertyId };
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);

  const horses = animals.filter((animal) => animal.species === "horse" && isOnFarm(animal));
  const ids = new Set(horses.map((horse) => horse.id));
  const outdoor = new Set(zones.filter((zone) => !zone.indoor).map((zone) => zone.id));
  const turnedOut = new Set(
    assignments
      .filter((a) => a.periodTo === undefined && ids.has(a.animalId) && outdoor.has(a.zoneId))
      .map((a) => a.animalId),
  ).size;
  const careful = horses.filter((horse) => horse.safetyLevel >= 4).length;

  return (
    <Glance label="Horses at a glance">
      <Fact value={horses.length} label={horses.length === 1 ? "horse here" : "horses here"} />
      <Fact value={turnedOut} label="turned out" href="/admin/horses/pens" />
      <Fact
        value={horses.length - turnedOut}
        label="with no turnout recorded"
        tone={horses.length - turnedOut > 0 ? "attention" : "neutral"}
      />
      <Fact
        value={careful}
        label="to handle with care"
        tone={careful > 0 ? "attention" : "neutral"}
      />
    </Glance>
  );
}

// ── Chickens ────────────────────────────────────────────────────────────────

// What to log. The places (Eggs, Headcount) are the tabs above, not tiles
// here as well (audit C10).
export const CHICKEN_ACTIONS: readonly QuickAction[] = [
  { label: "Log eggs", icon: Egg, href: logHref({ kind: "eggs", from: "/admin/chickens/flock" }) },
  {
    label: "Log feeding",
    icon: BowlFood,
    href: logHref({ kind: "feeding", from: "/admin/chickens/flock" }),
  },
];

export function ChickensGlance({ propertyId }: { readonly propertyId: Ulid }) {
  const query = { propertyId };
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const { records: adjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);
  const { records: logs } = useRecords<EggLog>("eggLogs", query);

  // Whole days, as the flock screens count them: a headcount or a basket is
  // dated, not timed.
  const today = endOfDay(new Date());
  const week = { from: startOfDay(addCalendarDays(today, -6)), to: today };
  const month = { from: startOfDay(addCalendarDays(today, -29)), to: today };
  const birds = totalBirdsOn(flocks, adjustments, today);
  const eggsToday = logs
    .filter((log) => log.collectedOn >= startOfDay(today) && log.collectedOn <= today)
    .reduce((total, log) => total + log.total, 0);
  const eggsWeek = logs
    .filter((log) => log.collectedOn >= week.from && log.collectedOn <= week.to)
    .reduce((total, log) => total + log.total, 0);
  const rate = layRate(logs, birds, week);
  const lost = flocks
    .filter((flock) => flock.active)
    .reduce((total, flock) => {
      const byReason = lossesIn(flock.id, adjustments, month);
      return (
        total +
        (byReason.get("died") ?? 0) +
        (byReason.get("predator") ?? 0) +
        (byReason.get("culled") ?? 0)
      );
    }, 0);

  return (
    <Glance label="Chickens at a glance">
      <Fact value={eggsToday} label="eggs today" href="/admin/chickens/eggs" />
      <Fact
        value={eggsWeek}
        label={
          rate === undefined ? "eggs this week" : `this week · ${rate.toFixed(2)} a bird a day`
        }
        href="/admin/chickens/eggs#trends"
      />
      <Fact value={birds} label="birds" href="/admin/chickens/headcount" />
      <Fact
        value={lost}
        label="lost in 30 days"
        href="/admin/chickens/headcount"
        tone={lost > 0 ? "attention" : "neutral"}
      />
    </Glance>
  );
}

// ── Pets: dogs, cats, reptiles ───────────────────────────────────────────────

/** Each pet species' plural word — its page's slug and the glance's noun. */
const PET_PLURAL: Readonly<Record<PetSpecies, string>> = {
  dog: "dogs",
  cat: "cats",
  reptile: "reptiles",
};

export function petActions(species: PetSpecies): readonly QuickAction[] {
  const from = `/admin/pets/${PET_PLURAL[species]}`;
  return [
    { label: "Medicine", icon: Pill, href: `${from}/care?tab=health` },
    { label: "Feeding", icon: BowlFood, href: logHref({ kind: "feeding", from }) },
    { label: "Note", icon: NotePencil, href: logHref({ kind: "note", from }) },
    { label: "Feeding plans", icon: ClipboardText, href: `${from}/care?tab=feeding` },
  ];
}

export function PetsGlance({
  propertyId,
  species,
}: {
  readonly propertyId: Ulid;
  readonly species: PetSpecies;
}) {
  const query = { propertyId };
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);

  const pets = animals.filter((animal) => animal.species === species && isOnFarm(animal));
  const ids = new Set(pets.map((pet) => pet.id));
  const needs = outstandingPetCare(
    careRecordsFor(health.filter((record) => ids.has(record.animalId))),
    new Date(),
  );
  const overdue = needs.filter((need) => need.status === "overdue").length;
  const soon = needs.length - overdue;
  const fed = new Set(
    plans
      .filter((plan) => plan.active)
      .flatMap((plan) => [...animalsOf(plan)])
      .filter((id) => ids.has(id)),
  ).size;
  const plural = PET_PLURAL[species];
  const care = `/admin/pets/${plural}/care`;

  return (
    <Glance label={`${plural.charAt(0).toUpperCase()}${plural.slice(1)} at a glance`}>
      <Fact value={pets.length} label={pets.length === 1 ? `${species} here` : `${plural} here`} />
      <Fact
        value={overdue}
        label={species === "reptile" ? "medicine overdue" : "shots or medicine overdue"}
        href={`${care}?tab=health`}
        tone={overdue > 0 ? "attention" : "neutral"}
      />
      <Fact value={soon} label="due in two weeks" href={`${care}?tab=health`} />
      <Fact
        value={pets.length - fed}
        label="with no feeding plan"
        href={`${care}?tab=feeding`}
        tone={pets.length - fed > 0 ? "attention" : "neutral"}
      />
    </Glance>
  );
}
