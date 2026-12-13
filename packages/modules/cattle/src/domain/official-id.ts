import { ageInMonths, identifierOf, type Animal, type Ulid } from "@galaxy-farm/core";

/**
 * Who has to carry an official eartag before she crosses a state line
 * (CATTLE-R8, AI-R23; 9 CFR 86.4, in force since 5 November 2024).
 *
 * The rule covers sexually intact cattle 18 months and older, and cattle of
 * any age going to a show or exhibition. Dairy cattle are covered at any age
 * too, but nothing on an animal's record here says "dairy", so that one is
 * not judged. A steer under the rule only when he is shown.
 *
 * This says who is owed a tag, not whether a given trip is legal: the state
 * she is going to can ask for more, and its vet decides.
 */

/** The age the rule starts at for intact cattle. */
export const OFFICIAL_TAG_MONTHS = 18;

export type OfficialTagReason = "intact" | "shown";

/** Still on the place, so still able to leave it: a retired cow is sold too. */
const HERE: ReadonlySet<Animal["status"]> = new Set(["active", "retired", "boarding"]);

export interface OfficialTagOwed {
  readonly animal: Animal;
  readonly reason: OfficialTagReason;
}

/**
 * Why this animal should have an official eartag on file, or undefined when
 * she has one or the rule does not reach her.
 *
 * `shown` is whether she is on the show string. Thin records owe nothing: an
 * animal with no birth date or no sex written down is not flagged, because a
 * flag nobody can act on gets the whole list ignored.
 */
export function officialTagOwed(
  animal: Animal,
  now: Date,
  shown: boolean,
): OfficialTagReason | undefined {
  if (animal.species !== "cattle" || !HERE.has(animal.status)) return undefined;
  if (identifierOf(animal, "official_eartag") !== undefined) return undefined;
  if (shown) return "shown";

  const intact = animal.sex === "female" || animal.sex === "male";
  const months = ageInMonths(animal, now);
  return intact && months !== undefined && months >= OFFICIAL_TAG_MONTHS ? "intact" : undefined;
}

/**
 * The farm's own cattle, and anything on the show string, with no official
 * eartag on file. A customer's cow that is not shown is her owner's to tag,
 * so she is left off.
 */
export function cattleOwingOfficialTag(
  animals: readonly Animal[],
  now: Date,
  shownIds: ReadonlySet<Ulid>,
): OfficialTagOwed[] {
  const owed: OfficialTagOwed[] = [];
  for (const animal of animals) {
    const shown = shownIds.has(animal.id);
    if (animal.ownership !== "own" && !shown) continue;
    const reason = officialTagOwed(animal, now, shown);
    if (reason !== undefined) owed.push({ animal, reason });
  }
  return owed;
}
