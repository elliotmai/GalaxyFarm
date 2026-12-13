import type { Animal, Ulid } from "@galaxy-farm/core";

import { saleKind } from "@/lib/cattle-transfer";
import { canRecordDeath, canTestFertility } from "@/lib/herd-events";

/**
 * What the ＋ Log flow can write, and who each kind is for.
 *
 * Pure data and pure functions, so the query contract other screens link with
 * (`/admin/log?kind=…&animals=…`) is pinned by a test rather than by reading
 * the component.
 */

export const LOG_KINDS = [
  "treatment",
  "weight",
  "calving",
  "heat",
  "breeding",
  "move",
  "photo",
  "note",
  "eggs",
  "feeding",
  "supplies",
  "sale",
  "death",
  "fertility",
] as const;

export type LogKind = (typeof LOG_KINDS)[number];

export function isLogKind(value: string | null | undefined): value is LogKind {
  return value !== null && value !== undefined && (LOG_KINDS as readonly string[]).includes(value);
}

/**
 * The tiles on step 1, in the mockup's order.
 *
 * Twelve tiles for fourteen kinds: heat and breeding are one trip to the cow, and
 * a note and a photo are both "anything else". Each pair shares step 2's
 * animals, and step 3 switches between the two without going back.
 */
export const LOG_GROUPS = ["Animals", "Breeding", "Stock"] as const;
export type LogGroup = (typeof LOG_GROUPS)[number];

/**
 * The tiles, in three groups (Animals, Breeding, Stock; audit flow "Log menu").
 *
 * Twelve tiles for fourteen kinds: heat and breeding are one trip to the cow, and
 * a note and a photo are both "anything else". Each pair shares step 2's
 * animals, and step 3 switches between the two without going back. The
 * group is data only; the icons live with the flow so this module, which the
 * shell imports, carries no markup.
 */
export const TILES: readonly {
  readonly kind: LogKind;
  readonly group: LogGroup;
  readonly label: string;
  readonly hint: string;
  /** The other kinds this tile stands for, so a linked kind lights it. */
  readonly also?: readonly LogKind[];
}[] = [
  { kind: "treatment", group: "Animals", label: "Treatment", hint: "Shot, drench, pour-on" },
  { kind: "weight", group: "Animals", label: "Weight", hint: "One or a run of animals" },
  { kind: "move", group: "Animals", label: "Move", hint: "To a pen or pasture" },
  {
    kind: "note",
    group: "Animals",
    label: "Note or photo",
    hint: "Anything else",
    also: ["photo"],
  },
  { kind: "sale", group: "Animals", label: "Sale", hint: "Sold to a buyer" },
  { kind: "death", group: "Animals", label: "Death", hint: "Died or put down" },
  { kind: "calving", group: "Breeding", label: "Calving", hint: "Calf, ease, vigor" },
  {
    kind: "heat",
    group: "Breeding",
    label: "Heat / breeding",
    hint: "Seen in heat, AI, bull",
    also: ["breeding"],
  },
  { kind: "fertility", group: "Breeding", label: "Fertility test", hint: "Bull breeding exam" },
  { kind: "eggs", group: "Stock", label: "Eggs", hint: "Today’s basket" },
  { kind: "feeding", group: "Stock", label: "Feeding", hint: "Tick or log amounts" },
  { kind: "supplies", group: "Stock", label: "Feed or supplies in", hint: "Restock the shed" },
];

/** The heading for a kind, as step 2 and step 3 say it. */
export const KIND_LABELS: Readonly<Record<LogKind, string>> = {
  treatment: "Treatment",
  weight: "Weight",
  calving: "Calving",
  heat: "Heat",
  breeding: "Breeding",
  move: "Move",
  photo: "Photo",
  note: "Note",
  eggs: "Eggs",
  feeding: "Feeding",
  supplies: "Feed or supplies in",
  sale: "Sale",
  death: "Death",
  fertility: "Fertility test",
};

/**
 * Kinds that are about the place rather than an animal.
 *
 * A basket of eggs belongs to a flock, a feeding to a plan and a pallet of
 * mineral to the shed — none of them has a "who", so step 2 is skipped.
 */
export function needsAnimals(kind: LogKind): boolean {
  return kind !== "eggs" && kind !== "feeding" && kind !== "supplies";
}

/** A calving makes one calf from one cow, and a sale is one animal to one buyer. Everything else can be a run. */
export function singleAnimal(kind: LogKind): boolean {
  return kind === "calving" || kind === "sale";
}

/** The kinds written against an animal, which is every kind with a step 2. */
export type AnimalKind = Exclude<LogKind, "eggs" | "feeding" | "supplies">;

export interface WhoRule {
  /** Which species the entry is for. */
  readonly species: "cattle" | "any";
  /** Cattle of one sex only. */
  readonly sex?: "female" | "male";
  /** Younger than this is left out: a two-week-old calf is not in heat. */
  readonly minMonths?: number;
  /**
   * `place`: everything standing here, ours and customers'. `ours`: our own
   * herd. `own-rule`: the screen behind the write decides (see `eligible`).
   */
  readonly whose: "place" | "ours" | "own-rule";
  /** What step 2 says when nobody fits, so a list is never just blank. */
  readonly empty: string;
}

const NOBODY_HERE = "No animals on the place yet. Add one under Animals.";

/** Old enough to breed, near enough. A birth date nobody recorded passes. */
const BREEDING_MONTHS = 10;

/**
 * Who each kind is for, in one table (audit A17). Step 2 used to offer a
 * different herd for every tile with no rule anybody could state.
 *
 * Health and weights take every species and customers' cattle too: a cat's
 * shot and a boarder's weight are logged the same way. Heats, breedings and
 * calvings stay our own herd (Eli, 2026-12-07): a customer's cow is logged in
 * her breeding group, and step 2 sends you there instead of saying nobody
 * matches (audit A5).
 */
export const WHO: Readonly<Record<AnimalKind, WhoRule>> = {
  treatment: { species: "any", whose: "place", empty: NOBODY_HERE },
  weight: { species: "any", whose: "place", empty: NOBODY_HERE },
  move: { species: "any", whose: "place", empty: NOBODY_HERE },
  note: { species: "any", whose: "place", empty: NOBODY_HERE },
  photo: { species: "any", whose: "place", empty: NOBODY_HERE },
  calving: {
    species: "cattle",
    sex: "female",
    minMonths: BREEDING_MONTHS,
    whose: "ours",
    empty: "No cows or heifers of ours old enough to calve.",
  },
  heat: {
    species: "cattle",
    sex: "female",
    minMonths: BREEDING_MONTHS,
    whose: "ours",
    empty:
      "No cows or heifers of ours old enough to breed. A customer's cow is logged in her breeding group.",
  },
  breeding: {
    species: "cattle",
    sex: "female",
    minMonths: BREEDING_MONTHS,
    whose: "ours",
    empty:
      "No cows or heifers of ours old enough to breed. A customer's cow is logged in her breeding group.",
  },
  // Ours to sell, and a customer's cow to hand to her new owner from the same step.
  sale: { species: "cattle", whose: "own-rule", empty: "No cattle here to sell or transfer." },
  death: { species: "any", whose: "own-rule", empty: "No animals on record that are still alive." },
  fertility: {
    species: "cattle",
    sex: "male",
    whose: "own-rule",
    empty: "No bulls on the place. A fertility test is for a bull.",
  },
};

function monthsOld(animal: Pick<Animal, "dob">, now: Date): number | undefined {
  if (animal.dob === undefined) return undefined;
  return (now.getTime() - animal.dob.getTime()) / (30.44 * 86_400_000);
}

/** Who a kind can be written against: the `WHO` table, applied to one animal. */
export function eligible(kind: LogKind, animal: Animal, now: Date = new Date()): boolean {
  if (!needsAnimals(kind)) return false;
  const rule = WHO[kind as AnimalKind];
  if (rule.species === "cattle" && animal.species !== "cattle") return false;
  if (rule.sex !== undefined && animal.sex !== rule.sex) return false;
  if (rule.minMonths !== undefined && (monthsOld(animal, now) ?? rule.minMonths) < rule.minMonths) {
    return false;
  }

  switch (kind) {
    case "sale":
      return saleKind(animal) !== undefined;
    case "death":
      return canRecordDeath(animal);
    case "fertility":
      return canTestFertility(animal);
    default:
      return rule.whose === "ours"
        ? animal.status === "active"
        : animal.status === "active" || animal.status === "boarding";
  }
}

/**
 * A customer's cow somebody searched for under Heat or Breeding. She is not
 * on the list, and step 2 says where her heat goes instead of "Nobody matches".
 */
export function belongsInGroup(kind: LogKind, animal: Animal): boolean {
  return (
    (kind === "heat" || kind === "breeding") &&
    animal.species === "cattle" &&
    animal.sex === "female" &&
    animal.status === "boarding"
  );
}

/** Her tile on the breeding group's Heats tab, by id (URLs use ids only). */
export function groupHeatHref(animalId: Ulid): string {
  return `/admin/cattle/group#heats&cow=${animalId}`;
}

/** The kind that pairs with this one on a shared tile, if any. */
export function partnerOf(kind: LogKind): LogKind | undefined {
  if (kind === "heat") return "breeding";
  if (kind === "breeding") return "heat";
  if (kind === "note") return "photo";
  if (kind === "photo") return "note";
  return undefined;
}

export type Step = 1 | 2 | 3 | 4;

export interface LogStart {
  readonly kind: LogKind | undefined;
  readonly animalIds: readonly Ulid[];
  readonly step: Step;
}

/**
 * Where the flow opens, from the query string.
 *
 * A kind skips step 1. Animals preselect step 2, and skip it too when a kind
 * came with them — "Treatment" on her page means *her* treatment, and asking
 * who again would be a tap for nothing. Animals that cannot take the kind (a
 * steer sent to Heat) are dropped, and if that leaves nobody, step 2 opens so
 * somebody can choose. A calving keeps only the first cow.
 */
export function startFrom(
  params: { readonly kind: string | null; readonly animals: string | null },
  animals: readonly Animal[],
): LogStart {
  const kind = isLogKind(params.kind) ? params.kind : undefined;
  const asked = (params.animals ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "") as Ulid[];

  const known = new Map(animals.map((animal) => [animal.id, animal]));
  let ids = [...new Set(asked)].filter((id) => {
    const animal = known.get(id);
    if (animal === undefined) return false;
    return kind === undefined || !needsAnimals(kind) || eligible(kind, animal);
  });
  if (kind !== undefined && singleAnimal(kind)) ids = ids.slice(0, 1);

  if (kind === undefined) return { kind, animalIds: ids, step: 1 };
  if (!needsAnimals(kind)) return { kind, animalIds: ids, step: 3 };
  return { kind, animalIds: ids, step: ids.length > 0 ? 3 : 2 };
}

/**
 * Where the flow stands, from the address. `step` is the one the address
 * carries (absent means "as startFrom says"). An address that makes no sense is
 * repaired to the step before it, never trusted: a step with no kind is step 1,
 * and step 3 for a kind that needs animals with nobody picked is step 2.
 */
export function addressStart(
  params: {
    readonly kind: string | null;
    readonly animals: string | null;
    readonly step: string | null;
  },
  animals: readonly Animal[],
): LogStart {
  const start = startFrom(params, animals);
  const asked = params.step === null ? undefined : Number(params.step);
  if (asked === undefined || ![1, 2, 3].includes(asked)) return start;
  if (start.kind === undefined || asked === 1) return { ...start, step: 1 };
  if (!needsAnimals(start.kind)) return { ...start, step: 3 };
  if (asked === 2) return { ...start, step: 2 };
  return { ...start, step: start.animalIds.length > 0 ? 3 : 2 };
}

export function plural(count: number, noun: string, many = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : many}`;
}

/** Where Close and Done go when the Log was not opened from anywhere in particular. */
export const LOG_HOME = "/admin";

/**
 * Where Close and Done go: back to the page the Log was opened from.
 *
 * Every way in carries `?from=` — Weight on Andromeda's page closes back to
 * her page, ＋ Log in the tab bar back to whatever was underneath. Only an
 * admin page is honored, so a crafted link cannot send someone off the site
 * or round in a loop back into the Log.
 */
export function returnTo(from: string | null | undefined): string {
  if (from === null || from === undefined) return LOG_HOME;
  const inAdmin = from === "/admin" || from.startsWith("/admin/") || from.startsWith("/admin?");
  const isLog =
    from === "/admin/log" || from.startsWith("/admin/log/") || from.startsWith("/admin/log?");
  if (!inAdmin || isLog || from.includes("\\") || from.includes("//")) return LOG_HOME;
  return from;
}

/**
 * The Log's address, opened part-way and knowing where to close back to.
 *
 * `flock` preselects the flock on the eggs form — "Collect eggs" on a flock's
 * page means *that* coop's basket. It is a separate parameter rather than one
 * more id in `animals`, because a flock is not an `Animal` and the who step
 * would quietly drop it.
 *
 * `to` is the place a move starts with picked: "Move animals in" on an empty
 * pasture's page means into that pasture.
 */
export function logHref({
  kind,
  animals = [],
  flock,
  to,
  from,
}: {
  readonly kind?: LogKind;
  readonly animals?: readonly Ulid[];
  readonly flock?: Ulid | undefined;
  readonly to?: Ulid | undefined;
  readonly from?: string | null;
}): string {
  const query = [
    kind === undefined ? undefined : `kind=${kind}`,
    animals.length === 0 ? undefined : `animals=${animals.join(",")}`,
    flock === undefined ? undefined : `flock=${flock}`,
    to === undefined ? undefined : `to=${to}`,
    returnTo(from) === LOG_HOME ? undefined : `from=${encodeURIComponent(returnTo(from))}`,
  ].filter((part) => part !== undefined);
  return query.length === 0 ? "/admin/log" : `/admin/log?${query.join("&")}`;
}
