import {
  displayNameOr,
  isOnFarm,
  type Animal,
  type FeedingPlan,
  type MarkedAnimal,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import {
  CATTLE_CLASS_LABELS,
  CATTLE_CLASS_SINGULAR,
  type CattleClass,
} from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";

import { describePlanLine } from "@/lib/feed-lines";

/**
 * The herd by pen (spec §5.1; Eli, 2026-12-01).
 *
 * The farm runs its cattle in groups, one group to a pen: cows and pairs,
 * heifers, bulls and steers, with the show calves living among the heifers
 * and bulls but eating their own mixes. So a pen is the answer to most
 * questions — who is in it, how many of what, and what each of them is fed.
 *
 * A pen shows whoever is standing in it, ours and customers' alike, and every
 * plan that feeds there: one placed in the pen, or one that feeds an animal in
 * it. That is how two rations in one pen show up as two, not as one.
 */

export interface PenAnimal {
  readonly id: Ulid;
  /** "Andromeda 6001A". */
  readonly label: string;
  readonly cattleClass?: CattleClass | undefined;
  /** What her face is drawn from: her coat, her tag, and how she is called. */
  readonly mark: MarkedAnimal;
}

export interface PenFeeding {
  /** The plan's name: "Show heifers". */
  readonly name: string;
  readonly head: number;
  /** Each line as a sentence: "8 lb of Show mix, in the feed pan, twice a day, morning". */
  readonly lines: readonly string[];
}

export interface CattlePen {
  /** Undefined for the cattle in no pen at all. */
  readonly zone?: Zone | undefined;
  readonly name: string;
  readonly animals: readonly PenAnimal[];
  /** "3 heifers · 1 bull". */
  readonly makeup: string;
  readonly feeding: readonly PenFeeding[];
}

function makeupOf(animals: readonly PenAnimal[]): string {
  const counts = new Map<CattleClass | "other", number>();
  for (const animal of animals) {
    const key = animal.cattleClass ?? "other";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => {
      if (key === "other") return `${count} other`;
      const word = count === 1 ? CATTLE_CLASS_SINGULAR[key] : CATTLE_CLASS_LABELS[key];
      return `${count} ${word.toLowerCase()}`;
    })
    .join(" · ");
}

export function cattlePens({
  animals,
  zones,
  assignments,
  plans,
  feeds,
  classOf,
  labelOf = (animal) => displayNameOr(animal, "No tag"),
}: {
  readonly animals: readonly Animal[];
  readonly zones: readonly Zone[];
  readonly assignments: readonly ZoneAssignment[];
  readonly plans: readonly FeedingPlan[];
  readonly feeds: readonly Pick<FeedType, "id" | "name">[];
  readonly classOf: (animal: Animal) => CattleClass | undefined;
  /** How a cow is named: a customer's by the owner's last name ("Waller 52"). */
  readonly labelOf?: (animal: Animal) => string;
}): CattlePen[] {
  const cattle = animals.filter((animal) => animal.species === "cattle" && isOnFarm(animal));
  const herd = new Set(cattle.map((animal) => animal.id));
  const byZone = new Map<Ulid, Animal[]>();
  const placed = new Set<Ulid>();

  for (const assignment of assignments) {
    if (assignment.periodTo !== undefined || assignment.deletedAt !== undefined) continue;
    if (!herd.has(assignment.animalId)) continue;
    const animal = cattle.find((candidate) => candidate.id === assignment.animalId);
    if (animal === undefined) continue;
    const list = byZone.get(assignment.zoneId) ?? [];
    if (!list.includes(animal)) list.push(animal);
    byZone.set(assignment.zoneId, list);
    placed.add(animal.id);
  }

  const cattlePlans = plans.filter((plan) => plan.active && plan.species === "cattle");

  const penOf = (zone: Zone | undefined, name: string, members: readonly Animal[]): CattlePen => {
    const ids = new Set(members.map((animal) => animal.id));
    const penAnimals = members
      .map((animal) => ({
        id: animal.id,
        label: labelOf(animal),
        cattleClass: classOf(animal),
        mark: animal,
      }))
      .sort((left, right) => left.label.localeCompare(right.label, undefined, { numeric: true }));
    const feeding = cattlePlans
      .filter(
        (plan) =>
          (zone !== undefined && plan.placeZoneId === zone.id) ||
          plan.animalIds.some((animalId) => ids.has(animalId)),
      )
      .map((plan) => ({
        name: plan.name,
        // The head this pen feeds from the plan: the plan's animals that are in
        // this pen now, not every animal on it. A plan that feeds cattle in
        // three pens reads as each pen's own share.
        head: plan.animalIds.filter((animalId) => ids.has(animalId)).length,
        lines: plan.lines.map((line) => describePlanLine(line, feeds)),
      }));
    return { zone, name, animals: penAnimals, makeup: makeupOf(penAnimals), feeding };
  };

  const pens = zones
    .filter((zone) => (byZone.get(zone.id)?.length ?? 0) > 0)
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }))
    .map((zone) => penOf(zone, zone.name, byZone.get(zone.id) ?? []));

  const loose = cattle.filter((animal) => !placed.has(animal.id));
  return loose.length === 0 ? pens : [...pens, penOf(undefined, "Not in a pen", loose)];
}
