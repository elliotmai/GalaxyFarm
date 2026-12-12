/**
 * A customer's calves, as the farm and the customer each see them (spec §5.2).
 *
 * A calf born to one of a customer's cows is an ordinary Animal with
 * `ownership: client`, `ownerId` = the customer, and a pedigree dam. What
 * differs is only how it is shown: grouped under the cow that raised it, with
 * its sire, age, and whether it is ready to come off her.
 *
 * Pure: every input is passed in, so the customer page, the customers list, the
 * portal and the tests all read one definition of "a calf here".
 */

import {
  ageInDays,
  displayName,
  isOnFarm,
  taggedOf,
  type Animal,
  type TaggedAnimal,
  type Ulid,
} from "@galaxy-farm/core";
import {
  WEANED_BY_DAYS,
  calfIdsOf,
  cowsStillHere,
  weaningCandidates,
  type GroupDropOff,
  type CalvingRecord,
  type CattleProfile,
  type ParentRef,
  type WeightRecord,
} from "@galaxy-farm/module-cattle";

export type CalfFlag = "not_yet_weaned" | "needs_tag" | "needs_birth_weight" | "sire_unknown";

export interface CalfFacts {
  readonly id: Ulid;
  /** What the calf is called on screen: its name, or its tag, or its color. */
  readonly label: string;
  readonly tag?: string | undefined;
  /** What its card is drawn from: its coat, its tag, and how it is called. */
  readonly mark: TaggedAnimal;
  readonly sex: Animal["sex"];
  readonly ownerId?: Ulid | undefined;
  readonly bornOn?: Date | undefined;
  readonly ageDays?: number | undefined;
  /** The sire's name, or undefined when none is on file. */
  readonly sire?: string | undefined;
  readonly damId?: Ulid | undefined;
  /** The cow it is with, as the farm calls her. */
  readonly damLabel?: string | undefined;
  /**
   * Here now: a calf at side is here exactly when its dam is (one rule for the
   * calves list, the herd list and the customers list). False when its dam is
   * not on a present drop-off.
   */
  readonly here: boolean;
  readonly weanedOn?: Date | undefined;
  /** The day it may come off (120 days), when its age is known and it is not weaned. */
  readonly readyOn?: Date | undefined;
  /** The day it must be off by (150 days). */
  readonly mustGoBy?: Date | undefined;
  readonly daysUntilReady?: number | undefined;
  readonly flags: readonly CalfFlag[];
}

export interface CalfInput {
  readonly animals: readonly Animal[];
  readonly profiles: readonly Pick<
    CattleProfile,
    "animalId" | "dam" | "sire" | "weanedOn" | "raisedById"
  >[];
  /** The calving that made each calf, for its birth date when the calf has none on file. */
  readonly calvings?:
    | readonly (Pick<CalvingRecord, "damId" | "calfAnimalId" | "twin"> & {
        readonly date?: Date | undefined;
      })[]
    | undefined;
  /** Cows on a drop-off that is present right now and not yet picked up (see `presentCowIds`). */
  readonly presentIds?: ReadonlySet<Ulid> | undefined;
  readonly weights?: readonly Pick<WeightRecord, "animalId" | "context">[] | undefined;
  readonly asOf: Date;
  /** Only this customer's calves. Omitted, every calf on the farm counts. */
  readonly ownerId?: Ulid | undefined;
  /** How a cow or animal is named. Defaults to its name or tag. */
  readonly label?: ((animal: Animal) => string) | undefined;
  /** The name of a sire, for an external sire. Animals on the farm are named by `label`. */
  readonly sireName?: ((ref: ParentRef) => string | undefined) | undefined;
}

/** Whether a ParentRef points at a cow or bull with a record on the farm. */
function refName(
  ref: ParentRef | undefined,
  byId: ReadonlyMap<Ulid, Animal>,
  label: (animal: Animal) => string,
  sireName: ((ref: ParentRef) => string | undefined) | undefined,
): string | undefined {
  if (ref === undefined) return undefined;
  if (ref.kind === "animal") {
    const animal = byId.get(ref.id);
    return animal === undefined ? undefined : label(animal);
  }
  return sireName?.(ref);
}

/**
 * Every calf on the farm, grouped by its dam, oldest first. A calf is a cattle
 * animal with a dam on record and at most a year old (the same line the weaning
 * watch draws); it may be weaned, and then it still counts, because it is still
 * here and still theirs.
 */
export function calvesHere(input: CalfInput): CalfFacts[] {
  const label = input.label ?? ((animal: Animal) => displayName(animal));
  const byId = new Map(input.animals.map((animal) => [animal.id, animal]));
  const profileOf = new Map(input.profiles.map((profile) => [profile.animalId, profile]));
  const calvedBy = new Map<Ulid, Ulid>();
  const calvedOn = new Map<Ulid, Date>();
  for (const calving of input.calvings ?? []) {
    // Both calves of twins: each was calved by her, on that day.
    for (const calfId of calfIdsOf(calving)) {
      calvedBy.set(calfId, calving.damId);
      if (calving.date !== undefined) calvedOn.set(calfId, calving.date);
    }
  }
  const birthWeighed = new Set(
    (input.weights ?? []).filter((w) => w.context === "birth").map((w) => w.animalId),
  );
  // The weaning watch already knows each calf's readiness and who it is with.
  const weaning = new Map(
    weaningCandidates({
      animals: input.animals,
      profiles: input.profiles,
      calvings: input.calvings,
      asOf: input.asOf,
    }).map((candidate) => [candidate.calfId, candidate]),
  );

  const found: CalfFacts[] = [];
  for (const animal of input.animals) {
    if (animal.deletedAt !== undefined || animal.species !== "cattle") continue;
    if (input.ownerId !== undefined && animal.ownerId !== input.ownerId) continue;
    if (!isOnFarm(animal)) continue;

    const profile = profileOf.get(animal.id);
    const pedigreeDam = profile?.dam?.kind === "animal" ? profile.dam.id : undefined;
    const damId = profile?.raisedById ?? calvedBy.get(animal.id) ?? pedigreeDam;
    if (damId === undefined) continue;

    // A calf born through the calving flow has its birth date on the calving
    // record; the animal's own date is the fallback, not the only source.
    const bornOn = animal.dob ?? calvedOn.get(animal.id);
    const ageDays = bornOn === undefined ? undefined : ageInDays({ dob: bornOn }, input.asOf);
    if (ageDays !== undefined && ageDays > WEANED_BY_DAYS) continue;

    const candidate = weaning.get(animal.id);
    const sire = refName(profile?.sire, byId, label, input.sireName);
    const tag = animal.tagNumber?.trim() ? animal.tagNumber.trim() : undefined;
    const weanedOn = profile?.weanedOn;
    const flags: CalfFlag[] = [];
    if (weanedOn === undefined) flags.push("not_yet_weaned");
    if (tag === undefined) flags.push("needs_tag");
    if (!birthWeighed.has(animal.id)) flags.push("needs_birth_weight");
    if (sire === undefined) flags.push("sire_unknown");

    const damAnimal = byId.get(damId);
    found.push({
      id: animal.id,
      label: label(animal),
      ...(tag === undefined ? {} : { tag }),
      mark: taggedOf(animal),
      sex: animal.sex,
      ...(animal.ownerId === undefined ? {} : { ownerId: animal.ownerId }),
      ...(bornOn === undefined ? {} : { bornOn }),
      here: input.presentIds?.has(damId) === true,
      ...(ageDays === undefined ? {} : { ageDays }),
      ...(sire === undefined ? {} : { sire }),
      damId,
      ...(damAnimal === undefined ? {} : { damLabel: label(damAnimal) }),
      ...(weanedOn === undefined ? {} : { weanedOn }),
      ...(candidate === undefined
        ? {}
        : {
            readyOn: candidate.readyOn,
            mustGoBy: candidate.mustGoBy,
            daysUntilReady: candidate.daysUntilReady,
          }),
      flags,
    });
  }

  return found.sort((a, b) => (a.bornOn?.getTime() ?? 0) - (b.bornOn?.getTime() ?? 0));
}

export interface CalfGroup {
  readonly damId?: Ulid | undefined;
  /** The cow's name as the farm says it, or "No dam on file" for a calf whose dam is unknown. */
  readonly damLabel: string;
  readonly calves: readonly CalfFacts[];
}

/** The calves under each cow, cows in tag order. Calves stay oldest first within a cow. */
export function groupCalvesByDam(calves: readonly CalfFacts[]): CalfGroup[] {
  const groups = new Map<string, { damId?: Ulid; damLabel?: string; calves: CalfFacts[] }>();
  for (const calf of calves) {
    const key = calf.damId ?? "";
    const group = groups.get(key) ?? { damId: calf.damId, damLabel: calf.damLabel, calves: [] };
    group.calves.push(calf);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({
      damId: group.damId,
      damLabel: group.damLabel ?? "No dam on file",
      calves: group.calves,
    }))
    .sort((a, b) => a.damLabel.localeCompare(b.damLabel, undefined, { numeric: true }));
}

/** How many of each owner's calves are here now (their dam is), for the customers list. */
export function calvesHereCountByOwner(input: Omit<CalfInput, "ownerId">): Map<Ulid, number> {
  const counts = new Map<Ulid, number>();
  for (const calf of calvesHere(input)) {
    if (calf.ownerId === undefined || !calf.here) continue;
    counts.set(calf.ownerId, (counts.get(calf.ownerId) ?? 0) + 1);
  }
  return counts;
}

/** The short weaning line for a calf: what the work is and when. */
export function weaningLine(
  calf: Pick<CalfFacts, "weanedOn" | "readyOn" | "daysUntilReady">,
): string {
  if (calf.weanedOn !== undefined) {
    return `Weaned ${calf.weanedOn.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
  }
  if (calf.readyOn === undefined || calf.daysUntilReady === undefined) return "Age not on file";
  if (calf.daysUntilReady > 0)
    return `Ready to wean in ${calf.daysUntilReady} day${calf.daysUntilReady === 1 ? "" : "s"}`;
  return "Ready to wean now";
}

/** The cows on a drop-off that is present now: dropped off, not yet picked up. */
export function presentCowIds(
  drops: readonly Pick<
    GroupDropOff,
    "droppedOffOn" | "pickedUpOn" | "animalIds" | "cows" | "deletedAt"
  >[],
  now: Date,
): Set<Ulid> {
  const present = new Set<Ulid>();
  for (const drop of drops) {
    if (drop.deletedAt !== undefined || drop.pickedUpOn !== undefined) continue;
    if (drop.droppedOffOn.getTime() > now.getTime()) continue;
    for (const id of cowsStillHere(drop)) present.add(id);
  }
  return present;
}
