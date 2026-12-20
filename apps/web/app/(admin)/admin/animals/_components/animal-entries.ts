import {
  animalsWithoutOutside,
  endOfDay,
  isOnFarm,
  KIND_LABELS,
  startOfDay,
  type Animal,
  type AnimalLabel,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import {
  animalsUnderWithdrawal,
  awaitingCalving,
  ourBreedings,
  CATTLE_CLASS_SINGULAR,
  cattleClass,
  damsThatHaveCalved,
  projectedDueDate,
  type BreedingRecord,
  type CalvingRecord,
  type HealthRecord,
} from "@galaxy-farm/module-cattle";
import { outstandingPetCare } from "@galaxy-farm/module-pets";
import { faceOf, type AnimalFaceProps } from "@galaxy-farm/ui";
import {
  headCountOn,
  type EggLog,
  type Flock,
  type FlockAdjustment,
} from "@galaxy-farm/module-poultry";

import { ageLabel, flagFor, type HerdFlag } from "@/app/(admin)/admin/cattle/_components/herd-row";
import { animalHref, animalTitle, horseHref, petHref } from "@/lib/animal-slug";
import { birdHref, flockHref } from "@/lib/flock-slug";
import { careRecordsFor } from "@/lib/pet-care";

/**
 * Every animal on the place as one list (V2 Animals).
 *
 * Built as plain data from the same records each species' own screen reads,
 * so the row here and the row there are worked out the same way: a cow's chip
 * comes from the herd's own `flagFor`, a flock's count from the poultry log.
 * Kept out of the component so the rules can be read, and tested, without
 * rendering a list.
 */

export const GROUPS = ["cattle", "horses", "chickens", "dogs", "cats", "reptiles"] as const;
export type AnimalGroup = (typeof GROUPS)[number];

export const GROUP_LABELS: Readonly<Record<AnimalGroup, string>> = {
  cattle: "Cattle",
  horses: "Horses",
  chickens: "Chickens",
  dogs: "Dogs",
  cats: "Cats",
  reptiles: "Reptiles",
};

/** Each species' own page — what its chip on the Animals list opens. */
export const GROUP_HOMES: Readonly<Record<AnimalGroup, string>> = {
  cattle: "/admin/cattle",
  horses: "/admin/horses",
  chickens: "/admin/chickens/flock",
  dogs: "/admin/pets/dogs",
  cats: "/admin/pets/cats",
  reptiles: "/admin/pets/reptiles",
};

/** The groups that are pets — the household, not the operation. */
export const PET_GROUPS: ReadonlySet<AnimalGroup> = new Set(["dogs", "cats", "reptiles"]);

export interface AnimalEntry {
  /** The record's id — an animal's, or a flock's for a flock row. */
  readonly id: Ulid;
  readonly group: AnimalGroup;
  /** What the round badge says: the ear tag, a flock's headcount, or a letter. */
  readonly badge: string | undefined;
  /** An animal's face: her coat, and her ear tag or her letter by how she is called. */
  readonly face?: AnimalFaceProps | undefined;
  readonly title: string;
  /** What the list is sorted by, when that is not the title: an animal's name or tag as before. */
  readonly sortTitle?: string | undefined;
  /** "Cow · 7 yr · Pasture 3" — already joined. */
  readonly line: string;
  readonly flag: HerdFlag | undefined;
  /** The animal's own page, or the screen that species is kept on. */
  readonly href: string;
  /**
   * Can be picked for the Log. A flock row is not an `Animal`, and the Log's
   * `?animals=` only answers for animals, so a flock is logged from inside
   * the Log (eggs, feeding) rather than picked here.
   */
  readonly selectable: boolean;
  /** Still here: sold, dead and retired animals are folded away by default. */
  readonly onFarm: boolean;
  /** Lower-cased text the search box matches against. */
  readonly haystack: string;
  /** Where it stands outdoors — a pen or pasture — if anywhere is recorded. */
  readonly outside: Place | undefined;
  /** The barn or stall it is in tonight, if any. Optional, always. */
  readonly inside: Place | undefined;
  /** Whose she is, when she is not ours: the owner's name, for "Group by whose". */
  readonly owner?: string | undefined;
  /** For the Sex filter. A flock has none. */
  readonly sex: string | undefined;
  /** The record's status — active, sold, dead… — or a flock's active/retired. */
  readonly status: string;
  /** "Cow", "Heifer", "Dog" — the words on the Class chips and the group headings. */
  readonly kind: string;
  /**
   * The class as the address holds it (`class=cow`): `kind` lower-cased and
   * hyphenated. Stable across labels, so a link never carries a word that the
   * screen would have to spell the same way every time.
   */
  readonly classKey: string;
}

/** The class key for a class label: "Quail flock" is `quail-flock`. */
export function classKeyOf(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** One Class choice on the list: its key in the address, and what it reads as. */
export interface ClassChoice {
  readonly key: string;
  readonly label: string;
}

/** The classes present in these entries, by name, each once. */
export function classChoices(
  entries: readonly Pick<AnimalEntry, "classKey" | "kind">[],
): ClassChoice[] {
  const byKey = new Map<string, ClassChoice>();
  for (const entry of entries) {
    if (!byKey.has(entry.classKey))
      byKey.set(entry.classKey, { key: entry.classKey, label: entry.kind });
  }
  return [...byKey.values()].sort((left, right) =>
    left.label.localeCompare(right.label, undefined, { numeric: true }),
  );
}

/**
 * The key a Class value in the address stands for, or "" for all of them.
 *
 * The address may hold the key (`class=cow`, the form this screen writes), or
 * a label from before keys existed (`class=Cow`, `class=Quail%20flock`). Both
 * are read, case-insensitively. A value that names no class on this list reads
 * as "" rather than as an empty list.
 */
export function resolveClass(raw: string | undefined, choices: readonly ClassChoice[]): string {
  if (raw === undefined || raw.trim() === "") return "";
  const label = raw.trim().toLowerCase();
  const key = classKeyOf(raw);
  const hit =
    choices.find((choice) => choice.key === key) ??
    choices.find((choice) => choice.label.toLowerCase() === label);
  return hit?.key ?? "";
}

/** A zone as a row names it. */
export interface Place {
  readonly id: Ulid;
  readonly name: string;
}

export interface EntryInputs {
  readonly animals: readonly Animal[];
  readonly flocks: readonly Flock[];
  readonly adjustments: readonly FlockAdjustment[];
  readonly zones: readonly Zone[];
  readonly assignments: readonly ZoneAssignment[];
  readonly health: readonly HealthRecord[];
  readonly breedings: readonly BreedingRecord[];
  readonly calvings: readonly CalvingRecord[];
  /** For a flock row's eggs today. Optional: only the lists that show it read it. */
  readonly eggLogs?: readonly EggLog[];
  /** The farm's gestation setting. Optional: the default when a list does not pass it. */
  readonly defaultGestationDays?: number;
  /** Names an animal the way every cattle list does (decision 68). */
  readonly label: AnimalLabel;
  /** Owners by contact id, for grouping the list under each. Optional. */
  readonly owners?: ReadonlyMap<Ulid, string>;
  readonly now: Date;
}

function groupOf(animal: Animal): AnimalGroup {
  if (animal.species === "cattle") return "cattle";
  if (animal.species === "horse") return "horses";
  if (animal.species === "dog") return "dogs";
  if (animal.species === "cat") return "cats";
  if (animal.species === "reptile") return "reptiles";
  // A bird kept as its own record is still part of the flock people look for.
  return "chickens";
}

/** Where a row goes: the animal's own page, or a bird's flock's page. */
function hrefOf(animal: Animal, group: AnimalGroup, input: EntryInputs): string {
  if (group === "cattle") return animalHref(animal);
  if (group === "horses") return horseHref(animal);
  if (PET_GROUPS.has(group)) return petHref(animal);
  return birdHref(animal, input.flocks, input.assignments);
}

const SPECIES_WORD: Readonly<Record<string, string>> = {
  horse: "Horse",
  dog: "Dog",
  cat: "Cat",
  reptile: "Reptile",
  chicken: "Chicken",
  quail: "Quail",
};

export function animalEntries(input: EntryInputs): AnimalEntry[] {
  const { animals, now } = input;

  // Every whole-herd rule computed once, never per row — each one reads a
  // whole table, and doing it inside the map would read it once per animal.
  const indoorZoneIds = new Set(input.zones.filter((zone) => zone.indoor).map((zone) => zone.id));
  const zoneById = new Map(input.zones.map((zone) => [zone.id, zone]));
  const withheld = new Set(
    animalsUnderWithdrawal(input.health, now).map((entry) => entry.animalId),
  );
  const calved = damsThatHaveCalved(input.calvings, input.breedings);
  const cattle = animals.filter((animal) => animal.species === "cattle");
  const unplaced = new Set(animalsWithoutOutside(cattle, input.assignments, indoorZoneIds));

  const dueByAnimal = new Map<Ulid, Date>();
  const gestation = { defaultGestationDays: input.defaultGestationDays };
  for (const record of awaitingCalving(
    ourBreedings(input.breedings, animals),
    input.calvings,
    now,
    gestation,
  )) {
    const due = projectedDueDate(record, gestation.defaultGestationDays);
    const was = dueByAnimal.get(record.damId);
    if (was === undefined || due < was) dueByAnimal.set(record.damId, due);
  }

  // Where each animal stands, in both places at once: the pasture it is on and
  // the barn it may be shut in tonight. The latest open assignment wins each.
  const outsideOf = new Map<Ulid, Zone>();
  const insideOf = new Map<Ulid, Zone>();
  for (const assignment of [...input.assignments].sort(
    (left, right) => left.periodFrom.getTime() - right.periodFrom.getTime(),
  )) {
    if (assignment.periodTo !== undefined) continue;
    const zone = zoneById.get(assignment.zoneId);
    if (zone === undefined) continue;
    (zone.indoor ? insideOf : outsideOf).set(assignment.animalId, zone);
  }

  // A pet whose shots have lapsed — the pets screen's red line, as a chip.
  const petIds = new Set(
    animals.filter((animal) => PET_GROUPS.has(groupOf(animal))).map((animal) => animal.id),
  );
  const petNeeds = outstandingPetCare(
    careRecordsFor(input.health.filter((record) => petIds.has(record.animalId))),
    now,
  );
  const careOverdue = new Set(
    petNeeds.filter((need) => need.status === "overdue").map((need) => need.animalId),
  );
  // The next thing each pet is due — "Rabies due 3 Nov" — for its row.
  const nextNeed = new Map<Ulid, (typeof petNeeds)[number]>();
  for (const need of [...petNeeds].sort((a, b) => a.dueOn.getTime() - b.dueOn.getTime())) {
    if (!nextNeed.has(need.animalId)) nextNeed.set(need.animalId, need);
  }

  // Each flock's basket today, for its row.
  const eggsToday = new Map<Ulid, number>();
  for (const log of input.eggLogs ?? []) {
    if (log.flockId === undefined || startOfDay(log.collectedOn) < startOfDay(now)) continue;
    if (log.collectedOn > endOfDay(now)) continue;
    eggsToday.set(log.flockId, (eggsToday.get(log.flockId) ?? 0) + log.total);
  }

  const rows: AnimalEntry[] = animals.map((animal) => {
    const group = groupOf(animal);
    const title = input.label(animal);
    const outside = outsideOf.get(animal.id);
    const inside = insideOf.get(animal.id);
    const kind =
      group === "cattle"
        ? cattleClass(animal, now, { hasCalved: calved.has(animal.id) })
        : undefined;
    const what =
      group === "cattle"
        ? kind === undefined
          ? capitalize(animal.sex)
          : CATTLE_CLASS_SINGULAR[kind]
        : group === "horses"
          ? animal.sex === "female"
            ? "Mare"
            : "Horse"
          : // A reptile is called by its kind: "Gecko" is what it is.
            animal.kind !== undefined
            ? (KIND_LABELS[animal.kind] ?? capitalize(animal.kind))
            : (SPECIES_WORD[animal.species] ?? capitalize(animal.species));
    // What each species' row adds after where it stands (decision 45): a pet's
    // next shot or medicine, a horse that needs care to handle.
    const need = nextNeed.get(animal.id);
    const extra = PET_GROUPS.has(group)
      ? need === undefined
        ? undefined
        : `${need.label} ${need.status === "overdue" ? "overdue" : `due ${shortDay(need.dueOn)}`}`
      : group === "horses" && animal.safetyLevel >= 4
        ? "handle with care"
        : undefined;
    // A pet with no place recorded is in the house (Eli, 2026-12-15).
    const inHouse =
      PET_GROUPS.has(group) && isOnFarm(animal) && outside === undefined && inside === undefined;
    const line = [
      what,
      ageLabel(animal, now),
      outside?.name,
      inside === undefined ? undefined : `inside ${inside.name}`,
      inHouse ? "in the house" : undefined,
      extra,
    ]
      .filter((part) => part !== undefined && part !== "")
      .join(" · ");

    let flag = flagFor({
      animal,
      withdrawn: withheld.has(animal.id),
      unplaced: unplaced.has(animal.id),
      due: dueByAnimal.get(animal.id),
      now,
    });
    // A customer's cow already goes by her owner's name, so "Boarding" on
    // every one of their rows says it a second time (audit B9).
    if (flag?.kind === "pill" && flag.label === "Boarding" && animal.ownerId !== undefined) {
      flag = undefined;
    }
    if (flag === undefined && careOverdue.has(animal.id)) {
      flag = { kind: "pill", tone: "danger", label: "Care overdue" };
    }

    const tag =
      animal.tagNumber === undefined || animal.tagNumber === "" ? undefined : animal.tagNumber;
    return {
      id: animal.id,
      group,
      // Untagged animals other than cattle get their species' letter, so a
      // dog's row is not a dash in a circle; an untagged calf keeps the dash,
      // which is the herd's way of saying "tag her".
      badge: tag ?? (group === "cattle" ? undefined : what.charAt(0)),
      face: faceOf(animal, title),
      title,
      sortTitle: animalTitle(animal),
      line,
      flag,
      href: hrefOf(animal, group, input),
      selectable: true,
      onFarm: isOnFarm(animal),
      haystack: [animal.name, animal.tagNumber, line].filter(Boolean).join(" ").toLowerCase(),
      outside: outside === undefined ? undefined : { id: outside.id, name: outside.name },
      inside: inside === undefined ? undefined : { id: inside.id, name: inside.name },
      owner:
        animal.ownerId === undefined
          ? undefined
          : (input.owners?.get(animal.ownerId) ?? "A customer"),
      sex: animal.sex,
      status: animal.status,
      kind: what,
      classKey: classKeyOf(what),
    };
  });

  // One row per flock, counted from the log the flock screen keeps (§4.5):
  // a headcount is derived, never stored, so it is asked as of today.
  const today = endOfDay(now);
  for (const flock of input.flocks) {
    const count = headCountOn(flock, input.adjustments, today);
    const zone = flock.zoneId === undefined ? undefined : zoneById.get(flock.zoneId)?.name;
    const line = [
      `${count} ${flock.species === "quail" ? "quail" : count === 1 ? "bird" : "birds"}`,
      zone,
      eggsToday.has(flock.id) ? `${eggsToday.get(flock.id)} eggs today` : undefined,
    ]
      .filter((part) => part !== undefined && part !== "")
      .join(" · ");
    rows.push({
      id: flock.id,
      group: "chickens",
      badge: String(count),
      title: flock.name,
      line,
      flag: undefined,
      href: flockHref(flock),
      selectable: false,
      onFarm: flock.active,
      haystack: [flock.name, line].join(" ").toLowerCase(),
      outside:
        zone === undefined || flock.zoneId === undefined
          ? undefined
          : { id: flock.zoneId, name: zone },
      inside: undefined,
      sex: undefined,
      status: flock.active ? "active" : "retired",
      kind: flock.species === "quail" ? "Quail flock" : "Flock",
      classKey: classKeyOf(flock.species === "quail" ? "Quail flock" : "Flock"),
    });
  }

  return rows.sort(
    (left, right) =>
      GROUPS.indexOf(left.group) - GROUPS.indexOf(right.group) ||
      (left.sortTitle ?? left.title).localeCompare(right.sortTitle ?? right.title, undefined, {
        numeric: true,
      }),
  );
}

function shortDay(date: Date): string {
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * How the list is narrowed and laid out: where, sex, status, class, and what
 * it is grouped by. Each is "" for "any", because they come straight out of a
 * `<select>` and out of the address bar, neither of which has an undefined.
 *
 * Kept in the address rather than in component state, so a list narrowed to
 * "heifers in Pasture 3" is still narrowed after opening one of them and
 * coming Back.
 */
export interface EntryView {
  /**
   * A zone id (outside or inside), `none` for nowhere recorded outside, `house`
   * for pets with no place (they live in the house), or "".
   */
  readonly where: string;
  readonly sex: string;
  /** A status, or "" for whatever is on the farm. */
  readonly status: string;
  /** A class key (`cow`, see `classKeyOf`), or "" for any class. */
  readonly kind: string;
  readonly groupBy: GroupBy;
}

export const GROUP_BYS = ["", "owner", "where", "kind", "sex", "status"] as const;
export type GroupBy = (typeof GROUP_BYS)[number];

export const GROUP_BY_LABELS: Readonly<Record<GroupBy, string>> = {
  "": "No grouping",
  owner: "Whose",
  where: "Where",
  kind: "Class",
  sex: "Sex",
  status: "Status",
};

export const NO_VIEW: EntryView = { where: "", sex: "", status: "", kind: "", groupBy: "" };

/** Read a view out of the address bar, ignoring anything it does not know. */
export function viewFrom(params: { get(name: string): string | null }): EntryView {
  const groupBy = params.get("by") ?? "";
  return {
    where: params.get("where") ?? "",
    sex: params.get("sex") ?? "",
    status: params.get("status") ?? "",
    // Raw, as the address has it; the screen resolves it against the list (`resolveClass`).
    kind: params.get("class") ?? "",
    groupBy: (GROUP_BYS as readonly string[]).includes(groupBy) ? (groupBy as GroupBy) : "",
  };
}

/** The filters in force, as the line under the chips says them. */
export function viewFacts(
  view: EntryView,
  zones: readonly Pick<Zone, "id" | "name">[],
  classes: readonly ClassChoice[] = [],
): string[] {
  return [
    view.where === ""
      ? undefined
      : view.where === "none"
        ? "Not placed"
        : view.where === "house"
          ? "The house"
          : (zones.find((zone) => zone.id === view.where)?.name ?? "A pen"),
    view.sex === "" ? undefined : capitalize(view.sex),
    view.status === "" ? undefined : capitalize(view.status),
    view.kind === ""
      ? undefined
      : (classes.find((choice) => choice.key === view.kind)?.label ?? view.kind),
  ].filter((part): part is string => part !== undefined);
}

/** A pet still here with no place recorded: it is in the house (Eli, 2026-12-15). */
function inTheHouse(entry: AnimalEntry): boolean {
  return (
    PET_GROUPS.has(entry.group) &&
    entry.onFarm &&
    entry.outside === undefined &&
    entry.inside === undefined
  );
}

export function filterEntries(entries: readonly AnimalEntry[], view: EntryView): AnimalEntry[] {
  return entries.filter((entry) => {
    const pet = PET_GROUPS.has(entry.group);
    // A pet is never "not placed": with no place it is in the house.
    if (view.where === "none" && (entry.outside !== undefined || pet)) return false;
    if (view.where === "house" && !inTheHouse(entry)) return false;
    if (
      view.where !== "" &&
      view.where !== "none" &&
      view.where !== "house" &&
      entry.outside?.id !== view.where &&
      entry.inside?.id !== view.where
    ) {
      return false;
    }
    if (view.sex !== "" && entry.sex !== view.sex) return false;
    if (view.status !== "" && entry.status !== view.status) return false;
    if (view.kind !== "" && entry.classKey !== view.kind) return false;
    return true;
  });
}

export interface EntrySection {
  readonly label: string;
  readonly entries: readonly AnimalEntry[];
}

/**
 * The list cut into headed sections — by pasture, by class, by sex, by status.
 *
 * By "where" reads the outside place, the one every animal has; a barn it is
 * shut in tonight still shows on its row. Sections come in name order, with
 * the catch-all ("Not placed", "Unknown") last, where a list of loose ends
 * belongs.
 */
export function groupEntries(
  entries: readonly AnimalEntry[],
  by: GroupBy,
  // The tiles file an animal with no pen or pasture under the barn or stall she is in, as the cattle page does.
  { standing = false }: { readonly standing?: boolean } = {},
): EntrySection[] {
  if (by === "") return [{ label: "", entries }];

  const LAST = "￿";
  // Sorts ahead of any name, as LAST sorts after: what is ours leads, then each
  // owner. A control character would not do it: the collation skips those.
  const FIRST = "\uFFFE";
  const labelOf = (entry: AnimalEntry): string => {
    switch (by) {
      case "owner":
        return entry.owner ?? `${FIRST}Ours`;
      case "where":
        // A pet is in one place, inside or out, and with none it is in the house.
        if (PET_GROUPS.has(entry.group)) {
          return (
            entry.outside?.name ??
            entry.inside?.name ??
            (inTheHouse(entry) ? "The house" : `${LAST}Not placed`)
          );
        }
        return (
          entry.outside?.name ?? (standing ? entry.inside?.name : undefined) ?? `${LAST}Not placed`
        );
      case "kind":
        return entry.kind;
      case "sex":
        return entry.sex === undefined ? `${LAST}Not recorded` : capitalize(entry.sex);
      case "status":
        return capitalize(entry.status);
    }
  };

  const sections = new Map<string, AnimalEntry[]>();
  for (const entry of entries) {
    const label = labelOf(entry);
    sections.set(label, [...(sections.get(label) ?? []), entry]);
  }
  return [...sections.entries()]
    .sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true }))
    .map(([label, held]) => ({
      label: label.replace(LAST, "").replace(FIRST, ""),
      entries: held,
    }));
}
