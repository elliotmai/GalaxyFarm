import {
  animalsOf,
  displayName,
  feedsAnimal,
  identifierOf,
  isTotal,
  type Animal,
  type FeedingPlan,
  type Ulid,
} from "@galaxy-farm/core";
import type { HealthRecord } from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";
import {
  dayHasBegun,
  heartwormWarnings,
  rabiesStatus,
  type PetCareRecord,
} from "@galaxy-farm/module-pets";

import { describePlanLine } from "@/lib/feed-lines";

/**
 * The joins between a pet and the records that describe it.
 *
 * Here rather than in `module-pets` because every one of them crosses a module
 * boundary: a health record is `module-cattle`'s, a feed is `module-feed`'s,
 * and §4.1 has those two talk only through ids. `apps/web` is where they are
 * allowed to meet, so the translation lives on this side and the pets module
 * keeps taking shapes it can reason about without importing anything.
 */

/**
 * A health record, as care that may come round again.
 *
 * The label is the product where there is one — "Rabies" and "Bravecto" are
 * what somebody would ask about, and two vaccinations both labeled
 * `vaccination` would satisfy each other's boosters.
 */
export function careRecordsFor(records: readonly HealthRecord[]): PetCareRecord[] {
  return records.map((record) => ({
    id: record.id,
    animalId: record.animalId,
    label: record.product ?? record.type,
    performedOn: record.date,
    nextDueOn: record.boosterDueOn,
  }));
}

const rabiesDay = (date: Date): string =>
  date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

/**
 * Where a dog or a cat stands on rabies, in one line (PETS-R25): the last shot
 * on file, or the day the first is due by for one under four months, with the
 * tag number when it is written down. Undefined for a reptile.
 *
 * Worded here, once, because the pet's page, the sitter's page, the kiosk and
 * the printed guide all say it and must say the same thing.
 */
export function rabiesLineFor(
  pet: Pick<Animal, "id" | "species" | "dob" | "dobIsEstimate" | "identifiers">,
  health: readonly HealthRecord[],
  now: Date,
): string | undefined {
  const shots = health.filter(
    (record) => record.animalId === pet.id && record.type === "vaccination",
  );
  const status = rabiesStatus(pet, careRecordsFor(shots), now);
  if (status === undefined) return undefined;

  // A vaccination saved with no product may be the rabies shot. "None on
  // file" would be a confident answer to the first thing a doctor asks after
  // a bite, so the line says what is on file and what it does not say.
  const unnamed =
    status.kind === "shot"
      ? undefined
      : shots
          .filter((record) => (record.product ?? "").trim() === "" && dayHasBegun(record.date, now))
          .sort((left, right) => right.date.getTime() - left.date.getTime())[0];

  const tag = identifierOf(pet, "rabies_tag")?.value;
  // The law's date holds for a pup whatever else is unclear, so it is said
  // after an unnamed vaccination as well as after none.
  const due =
    status.kind === "due"
      ? ` First shot due by 4 months old, ${status.estimate ? "about " : ""}${rabiesDay(status.by)}.`
      : "";
  const said =
    status.kind === "shot"
      ? `Last shot ${rabiesDay(status.on)}.`
      : unnamed !== undefined
        ? `No shot named rabies on file. A vaccination on ${rabiesDay(unnamed.date)} has no product written down.${due}`
        : status.kind === "due"
          ? `No shot yet.${due}`
          : "No rabies shot on file.";
  return tag === undefined ? said : `${said} Tag ${tag}.`;
}

/** The plans feeding one pet — including any bowl it shares with another. */
export function plansFeeding(petId: Ulid, plans: readonly FeedingPlan[]): FeedingPlan[] {
  return plans.filter((plan) => feedsAnimal(plan, petId));
}

/**
 * Every line of every live plan for one pet, worded.
 *
 * `animals` is passed so a shared bowl can name the cats on it. Without them
 * the sentence still reads correctly, just without the names — a screen that
 * has not got the herd to hand should degrade rather than refuse.
 */
export function feedingLinesFor(
  petId: Ulid,
  plans: readonly FeedingPlan[],
  feeds: readonly FeedType[],
  animals: readonly Pick<Animal, "id" | "name" | "tagNumber">[] = [],
): string[] {
  return plansFeeding(petId, plans)
    .filter((plan) => plan.active)
    .flatMap((plan) => {
      const between = isTotal(plan)
        ? animalsOf(plan)
            .map((id) => animals.find((animal) => animal.id === id))
            .filter(
              (animal): animal is Pick<Animal, "id" | "name" | "tagNumber"> => animal !== undefined,
            )
            .map(displayName)
        : [];

      // Where, once, after the first line: "… — in the Kitchen".
      const place = plan.placeLabel?.trim();
      return plan.lines.map((line, index) => {
        const text = describePlanLine(line, feeds, between);
        return index === 0 && place !== undefined && place !== "" ? `${text} (${place})` : text;
      });
    });
}

/**
 * Medicines a pet is on now, as a helper would need them.
 *
 * "On now" is the honest part. A dewormer given in March is history; what a
 * housesitter needs is the tablet that has to go in the food this week, and
 * the only marker we have for that is a treatment whose next dose has not yet
 * come round.
 */
export function currentMedicinesFor(
  petId: Ulid,
  records: readonly HealthRecord[],
  now: Date,
): string[] {
  return records
    .filter((record) => record.animalId === petId)
    .filter((record) => record.type === "treatment" || record.type === "deworming")
    .filter((record) => record.boosterDueOn !== undefined && record.boosterDueOn >= now)
    .sort((left, right) => right.date.getTime() - left.date.getTime())
    .map((record) => {
      const what = record.product ?? "a treatment";
      const dose = record.dose === undefined ? "" : `, ${record.dose.amount} ${record.dose.unit}`;
      return record.notes === undefined ? `${what}${dose}` : `${what}${dose} — ${record.notes}`;
    });
}

/**
 * The heartworm warnings for one pet, in words (PETS-R10): a dog's test over a
 * year old, or a heartworm dose past the day the last one set. Empty when the
 * records say nothing either way.
 */
export function heartwormLinesFor(
  pet: Pick<Animal, "id" | "species">,
  health: readonly HealthRecord[],
  now: Date,
): string[] {
  const mine = health.filter(
    (record) => record.animalId === pet.id && record.deletedAt === undefined,
  );
  const tests = mine
    .filter((record) => record.type === "exam" && record.heartwormTest !== undefined)
    .map((record) => record.date);
  const prevention = careRecordsFor(
    mine.filter((record) => record.type === "deworming" && record.parasite === "heartworm"),
  );
  return heartwormWarnings(pet, tests, prevention, now).map((warning) =>
    warning.kind === "test_old"
      ? `Heartworm test is over a year old: the last was ${rabiesDay(warning.lastTestOn)}.`
      : `Heartworm prevention lapsed: the next dose was due ${rabiesDay(warning.dueOn)}.`,
  );
}
