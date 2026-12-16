import { z } from "zod";

import { safetyLevelSchema, type SafetyLevel } from "../value-objects/safety-level.js";
import { ulidSchema, type Ulid } from "../types/ids.js";
import { baseRecordSchema, type BaseRecord } from "./record.js";
import { animalIdentifiersSchema, type AnimalIdentifier } from "./identifier.js";
import { animalPapersSchema, type AnimalPaper } from "./paper.js";
import { isBusiness, splitFullName, surnameOf, type Contact } from "./contact.js";

/**
 * One Animal model, many species (spec §2).
 *
 * Cattle, flocks, pets, client calves, and future horses share this kernel and
 * extend it per species. The boarding business reuses it with an owner attached
 * — there is no parallel system for client animals, which is what makes a
 * client calf and an own calf run through the identical program pipeline.
 */

export const SPECIES = ["cattle", "chicken", "quail", "horse", "dog", "cat", "reptile"] as const;
export type Species = (typeof SPECIES)[number];

/**
 * Pet or livestock — the household or the operation.
 *
 * It decides what a species is fed and from what (a bowl, not a bunk), where
 * (the kitchen, not a pen), and which pages and sitter-guide sections it
 * belongs to. Declared per species so a new one has to say which it is.
 */
export const AUDIENCES = ["livestock", "pet"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const SPECIES_AUDIENCE: Readonly<Record<Species, Audience>> = {
  cattle: "livestock",
  chicken: "livestock",
  quail: "livestock",
  horse: "livestock",
  dog: "pet",
  cat: "pet",
  reptile: "pet",
};

export function audienceOf(species: Species): Audience {
  return SPECIES_AUDIENCE[species];
}

export const SPECIES_LABELS: Readonly<Record<Species, string>> = {
  cattle: "Cattle",
  chicken: "Chickens",
  quail: "Quail",
  horse: "Horses",
  dog: "Dogs",
  cat: "Cats",
  reptile: "Reptiles",
};

/**
 * The kind within a species, for the species broad enough to need one.
 *
 * "Reptile" covers a leopard gecko and a ball python, which share a heat lamp
 * and a feeder-insect order and almost nothing else, so a reptile always says
 * which it is. One list per species rather than a species per animal: a snake
 * becomes one more word here, not a new species with its own pages, nav entry
 * and routes. Species without a list carry no kind at all — a cow is a cow,
 * and breed lives on its registration papers.
 */
export const REPTILE_KINDS = ["gecko"] as const;
export type ReptileKind = (typeof REPTILE_KINDS)[number];

export const SPECIES_KINDS: Readonly<Partial<Record<Species, readonly string[]>>> = {
  reptile: REPTILE_KINDS,
};

export const KIND_LABELS: Readonly<Record<string, string>> = {
  gecko: "Gecko",
};

/** The kinds a species can be, or an empty list when it has none. */
export function kindsOf(species: Species): readonly string[] {
  return SPECIES_KINDS[species] ?? [];
}

/**
 * Ear tag colors, as they come from the tag makers. A tag is read by its
 * color first across a pen and its number second, and two owners' cows can
 * share a number but rarely a number and a color.
 */
export const TAG_COLORS = [
  "yellow",
  "white",
  "orange",
  "red",
  "pink",
  "purple",
  "blue",
  "green",
  "black",
] as const;
export type TagColor = (typeof TAG_COLORS)[number];

export const TAG_COLOR_LABELS: Readonly<Record<TagColor, string>> = {
  yellow: "Yellow",
  white: "White",
  orange: "Orange",
  red: "Red",
  pink: "Pink",
  purple: "Purple",
  blue: "Blue",
  green: "Green",
  black: "Black",
};

/**
 * A dog's collar, picked by its color the way a tag is (Eli, 2026-12-16: "dogs
 * have collars"). The tag makers' colors plus brown, which is what a leather
 * collar is.
 */
export const COLLAR_COLORS = [...TAG_COLORS, "brown"] as const;
export type CollarColor = (typeof COLLAR_COLORS)[number];

export const COLLAR_COLOR_LABELS: Readonly<Record<CollarColor, string>> = {
  ...TAG_COLOR_LABELS,
  brown: "Brown",
};

/**
 * Her horns, as the crew says it: "Horned Brahman" (Eli, 2026-12-03). Left
 * blank when nobody has said.
 */
// The same H/S/P words as the cattle profile's hornStatus (horned, scurred,
// polled), plus dehorned for records that already say so. A text column, so
// no migration is needed to accept scurred.
export const HORNS = ["horned", "scurred", "polled", "dehorned"] as const;
export type Horns = (typeof HORNS)[number];

export const HORNS_LABELS: Readonly<Record<Horns, string>> = {
  horned: "Horned",
  scurred: "Scurred",
  polled: "Polled",
  dehorned: "Dehorned",
};

/**
 * The pieces a customer's animal can be called by, in the order they are
 * said (Eli, 2026-12-03): "Philly", "Butch's Longhorn", "Edwin's Green 75",
 * "Horned Brahman". Each animal picks which of them make her name; the order
 * is fixed so a pick always reads the way the crew says it.
 */
export const NAME_PARTS = [
  "callName",
  "name",
  "ownerFirst",
  "ownerLast",
  "color",
  "horns",
  "tagColor",
  "tagNumber",
  "breed",
] as const;
export type NamePart = (typeof NAME_PARTS)[number];

export const NAME_PART_LABELS: Readonly<Record<NamePart, string>> = {
  callName: "What we call her",
  name: "Owner's name for her",
  ownerFirst: "Owner's first name",
  ownerLast: "Owner's last name",
  color: "Color",
  horns: "Horns",
  tagColor: "Tag color",
  tagNumber: "Tag number",
  breed: "Breed",
};

/** A customer's cattle go by their tag unless somebody picks otherwise. */
export const DEFAULT_NAME_PARTS: readonly NamePart[] = ["tagColor", "tagNumber"];

export const SEXES = ["male", "female", "steer", "unknown"] as const;
export type Sex = (typeof SEXES)[number];

export const ANIMAL_STATUSES = [
  "active",
  // Still here and still fed, but out of the breeding or show program. A
  // retired cow is not a sold one and not a dead one, and rolling her into
  // "active" hides her from every question about who is actually working.
  "retired",
  "sold",
  "deceased",
  "processed",
  "boarding",
  "departed",
  // A customer's cow the owner has listed in the portal that has not come to
  // the farm yet. Not on the place, so not fed, penned or counted: arriving
  // turns her into "boarding".
  "expected",
] as const;
export type AnimalStatus = (typeof ANIMAL_STATUSES)[number];

export const OWNERSHIP = ["own", "client"] as const;
export type Ownership = (typeof OWNERSHIP)[number];

export interface Animal extends BaseRecord {
  readonly species: Species;
  /** Which kind of reptile (or of any species in `SPECIES_KINDS`). */
  readonly kind?: string | undefined;
  readonly name?: string | undefined;
  /**
   * What the farm calls her when it is not what her owner does: the owner's
   * tag says Paisley, but she was ours and is still Philly in every record
   * (Eli, 2026-12-03).
   */
  readonly callName?: string | undefined;
  /**
   * What is written on her ear tag, word for word, when that is not her
   * number or what we call her: the tag says Cass, her name is Cassiopeia
   * (Eli, 2026-12-16). The ear-tag drawing always shows this (else the tag
   * number) and never a name; titles never use it.
   */
  readonly tagSays?: string | undefined;
  /**
   * Her registered name with its herd prefix, "GLXY Cassiopeia". With a tag
   * number (her ID, "601P") it is her title: "GLXY Cassiopeia 601P". Commercial
   * cattle have none and are titled by name alone.
   */
  readonly registeredName?: string | undefined;
  /**
   * Which pieces make her name in lists and records, in `NAME_PARTS` order.
   * Blank is the default: tag color and number for a customer's animal.
   */
  readonly nameParts?: readonly NamePart[] | undefined;
  readonly horns?: Horns | undefined;
  readonly tagNumber?: string | undefined;
  readonly tagColor?: TagColor | undefined;
  /** A second ear tag, when she carries two (one in each ear, often). */
  readonly secondTag?: string | undefined;
  readonly secondTagColor?: TagColor | undefined;
  /**
   * The numbers she is known by off the farm: the official eartag, the
   * calfhood vaccination tag, a tattoo (CATTLE-R8). One of each kind.
   */
  readonly identifiers?: readonly AnimalIdentifier[] | undefined;
  /**
   * The papers she travels on: health papers, tests, permits (CATTLE-R9,
   * SHOW-R7). Newest first.
   */
  readonly papers?: readonly AnimalPaper[] | undefined;
  /**
   * Her color, in the farm's words: "red", "black baldie", "light red".
   *
   * Required when an animal is added or edited (Eli, 2026-12-01): with no tag
   * it is how she is told apart, and with a tag it is half of reading one
   * across a pen. Optional on the record only because animals entered before
   * the rule have none; `needsColor` finds them.
   */
  readonly color?: string | undefined;
  /**
   * What else tells her apart: brands, build, markings. "H122 brand",
   * "taller", "white sock". The physical identifier of the herd key.
   */
  readonly marks?: string | undefined;
  readonly breed?: string | undefined;
  /** The halter she wears on GLXY's program. Only GLXY pages show it. */
  readonly halterColor?: string | undefined;
  readonly sex: Sex;
  readonly dob?: Date | undefined;
  /** True when `dob` is a best guess — affects every age-based rule (§5.7). */
  readonly dobIsEstimate: boolean;
  readonly status: AnimalStatus;
  readonly ownership: Ownership;
  readonly ownerId?: Ulid | undefined;
  readonly safetyLevel: SafetyLevel;
  /** Why. "Kicks when cornered." Required by the guide to be useful (§5.1). */
  readonly safetyNotes?: string | undefined;
  readonly photoKeys: readonly string[];
  readonly customInstructions?: string | undefined;
  /**
   * When she died, and of what.
   *
   * Separate from `status`, because "deceased" is a state and these are the
   * facts about how it happened — and the cause is the field that turns a herd
   * of individual losses into a pattern somebody can act on.
   */
  readonly diedOn?: Date | undefined;
  readonly causeOfDeath?: string | undefined;
  readonly notes?: string | undefined;
  /**
   * Barn cats kept as one record: how many in the colony (PETS-R19; the
   * owner, 2026-12-10: "all default", cats by colony count). Unset is one cat.
   * Feeding counts the colony as that many head.
   */
  readonly colonyCount?: number | undefined;
  /** A farm dog that works stock or guards (PETS-R19: dogs by a working flag). */
  readonly working?: boolean | undefined;
  /** Spayed or neutered (PETS-R19). Unset is not known, not "intact". */
  readonly fixed?: boolean | undefined;
  /** A dog's collar color, drawn on his face. Dogs only. */
  readonly collarColor?: CollarColor | undefined;
}

/** How many head one record stands for: a barn-cat colony's count, else one. */
export function headCountOf(animal: Pick<Animal, "colonyCount">): number {
  const count = animal.colonyCount;
  return count !== undefined && Number.isInteger(count) && count > 1 ? count : 1;
}

export const animalSchema = baseRecordSchema
  .extend({
    species: z.enum(SPECIES),
    kind: z.string().max(40).optional(),
    name: z.string().max(80).optional(),
    callName: z.string().trim().min(1).max(80).optional(),
    tagSays: z.string().trim().min(1).max(40).optional(),
    registeredName: z.string().trim().min(1).max(120).optional(),
    nameParts: z.array(z.enum(NAME_PARTS)).max(NAME_PARTS.length).optional(),
    horns: z.enum(HORNS).optional(),
    tagNumber: z.string().max(40).optional(),
    tagColor: z.enum(TAG_COLORS).optional(),
    secondTag: z.string().max(40).optional(),
    secondTagColor: z.enum(TAG_COLORS).optional(),
    identifiers: animalIdentifiersSchema.optional(),
    papers: animalPapersSchema.optional(),
    color: z.string().trim().min(1).max(80).optional(),
    marks: z.string().max(300).optional(),
    breed: z.string().max(80).optional(),
    halterColor: z.string().max(40).optional(),
    collarColor: z.enum(COLLAR_COLORS).optional(),
    sex: z.enum(SEXES),
    dob: z.coerce.date().optional(),
    dobIsEstimate: z.boolean(),
    status: z.enum(ANIMAL_STATUSES),
    ownership: z.enum(OWNERSHIP),
    ownerId: ulidSchema.optional(),
    safetyLevel: safetyLevelSchema,
    safetyNotes: z.string().max(1000).optional(),
    photoKeys: z.array(z.string()),
    customInstructions: z.string().max(5000).optional(),
    diedOn: z.coerce.date().optional(),
    causeOfDeath: z.string().max(500).optional(),
    notes: z.string().max(5000).optional(),
    colonyCount: z
      .number()
      .int("A whole number of cats")
      .min(1, "At least one")
      .max(200, "That is more cats than one record should hold")
      .optional(),
    working: z.boolean().optional(),
    fixed: z.boolean().optional(),
  })
  .refine((animal) => animal.colonyCount === undefined || animal.species === "cat", {
    message: "Only barn cats are kept as a colony",
    path: ["colonyCount"],
  })
  .refine((animal) => animal.collarColor === undefined || animal.species === "dog", {
    message: "Only a dog wears a collar here",
    path: ["collarColor"],
  })
  .refine((animal) => animal.working === undefined || animal.species === "dog", {
    message: "Only a dog is marked as working",
    path: ["working"],
  })
  .refine(
    (animal) => {
      const kinds = kindsOf(animal.species);
      return kinds.length === 0
        ? animal.kind === undefined
        : animal.kind !== undefined && kinds.includes(animal.kind);
    },
    {
      // A gecko and a python are fed and housed nothing alike, so a reptile
      // with no kind is a record nobody can look after from.
      message: "Choose which kind",
      path: ["kind"],
    },
  )
  .refine((animal) => animal.ownership !== "client" || animal.ownerId !== undefined, {
    message: "A client animal must name its owner",
    path: ["ownerId"],
  })
  .refine(
    // Not every cow is tagged (Eli, 2026-12-01): her color is enough to find
    // her by in her owner's herd, with marks to tell look-alikes apart.
    (animal) =>
      animal.name !== undefined ||
      animal.callName !== undefined ||
      animal.tagNumber !== undefined ||
      animal.tagSays !== undefined ||
      animal.color !== undefined,
    {
      message: "An animal needs a name, a tag number or her color to be findable",
      path: ["tagNumber"],
    },
  )
  .refine(
    // A date of death on a living animal is a status somebody forgot to
    // change, and it is the sort of mistake that quietly keeps a dead cow in
    // the breeding rotation.
    (animal) =>
      animal.diedOn === undefined || animal.status === "deceased" || animal.status === "processed",
    {
      message: "An animal with a date of death has to be marked deceased or processed",
      path: ["status"],
    },
  ) as unknown as z.ZodType<Animal>;

/**
 * Age in whole calendar days, or undefined when the birth date is unknown.
 *
 * Counted between calendar dates, not elapsed hours: a date-only birth date is
 * stored at midday, so an elapsed-time floor reads a calf born the 5th as one
 * day old at 9 am on the 7th. Both sides are read in local time, as the
 * kernel's day arithmetic is. The birth day itself comes from birthDay.
 */
export function ageInDays(animal: Pick<Animal, "dob">, now: Date): number | undefined {
  if (animal.dob === undefined) return undefined;
  const born = birthDay(animal.dob);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - born) / 86_400_000);
}

/**
 * The calendar day of a birth, as a UTC timestamp at midnight. Cattle save a
 * date-only birth at UTC midnight; horses and pets at local noon. Read in local
 * time, the first puts a calf born the 1st on the 30th west of UTC (audit A29),
 * so a value at exactly UTC midnight is read as the UTC day and anything else
 * as the local day: right in every zone for both.
 */
export function birthDay(value: Date): number {
  const dob = new Date(value);
  const dateOnly =
    dob.getUTCHours() === 0 &&
    dob.getUTCMinutes() === 0 &&
    dob.getUTCSeconds() === 0 &&
    dob.getUTCMilliseconds() === 0;
  return dateOnly
    ? Date.UTC(dob.getUTCFullYear(), dob.getUTCMonth(), dob.getUTCDate())
    : Date.UTC(dob.getFullYear(), dob.getMonth(), dob.getDate());
}

/** A birth date as printed, "5/1/2026", on the day birthDay reads. */
export function birthDateLabel(dob: Date): string {
  return new Date(birthDay(dob)).toLocaleDateString("en-US", { timeZone: "UTC" });
}

export function ageInMonths(animal: Pick<Animal, "dob">, now: Date): number | undefined {
  const days = ageInDays(animal, now);
  return days === undefined ? undefined : Math.floor(days / 30.437);
}

/** Animals on the place right now — what the Pen Board and rosters count. */
export function isOnFarm(animal: Pick<Animal, "status">): boolean {
  return animal.status === "active" || animal.status === "boarding";
}

/**
 * How an animal is named in a list: "Andromeda 6001A" — name, a space, then
 * tag (Eli, 2026-12-01). Either alone when that is all it has.
 */
export function displayName(
  animal: Pick<Animal, "name" | "tagNumber"> & Partial<Pick<Animal, "registeredName">>,
): string {
  return displayNameOr(animal, "Unnamed");
}

/** `displayName`, with the words to use when it has neither name nor tag. */
export function displayNameOr(
  animal: Pick<Animal, "name" | "tagNumber"> & Partial<Pick<Animal, "registeredName">>,
  fallback: string,
): string {
  // A registered animal's title is her registered name and ID: "GLXY Cassiopeia 601P".
  const title = animal.registeredName?.trim() || animal.name;
  if (title !== undefined && animal.tagNumber !== undefined) {
    return `${title} ${animal.tagNumber}`;
  }
  return title ?? animal.tagNumber ?? fallback;
}

/**
 * An unnamed animal with no tag, or a blank one, by how she looks (Eli,
 * 2026-12-11): her color and what stands out about her, as they were typed
 * ("Red horned white sock"). Never lowercased: the color is the farm's word
 * for her. Her owner is said by the caller. The color of a blank tag is all
 * there is to say only when nothing about her looks is on file: "blue tag".
 */
function lookName(
  animal: Pick<Animal, "tagColor"> & Partial<Pick<Animal, "color" | "marks" | "horns">>,
): string {
  const horns = animal.horns === undefined ? undefined : HORNS_LABELS[animal.horns].toLowerCase();
  const looks = [animal.color, horns, animal.marks]
    .map((part) => part?.trim() ?? "")
    .filter((part) => part !== "")
    .join(" ");
  if (looks !== "") return looks;
  return animal.tagColor === undefined ? "" : `${animal.tagColor} tag`;
}

/** Her owner's names, as far as they are known. */
export interface OwnerNames {
  readonly first?: string | undefined;
  readonly last?: string | undefined;
}

/** What an animal is called and marked by, whoever owns her. */
export type MarkedAnimal = Pick<Animal, "name" | "tagNumber" | "tagColor"> &
  Partial<
    Pick<
      Animal,
      | "color"
      | "marks"
      | "callName"
      | "nameParts"
      | "horns"
      | "breed"
      | "halterColor"
      | "tagSays"
      | "registeredName"
    >
  >;

export type NamedAnimal = MarkedAnimal & Pick<Animal, "ownership">;

const clean = (value: string | undefined): string => value?.trim().replace(/\s+/g, " ") ?? "";

/** Only the pieces this animal can be named by, once each, in saying order. */
export function normalNameParts(parts: readonly string[] | undefined): NamePart[] | undefined {
  if (parts === undefined) return undefined;
  const picked = NAME_PARTS.filter((part) => parts.includes(part));
  return picked.length === 0 ? undefined : picked;
}

/**
 * Her name from the pieces picked for her: "Edwin's Green 75", "Horned
 * Brahman". Pieces she has no value for are left out; an owner's first name
 * is said as whose she is.
 */
export function composeName(
  animal: MarkedAnimal,
  parts: readonly NamePart[],
  owner: OwnerNames | undefined,
): string {
  const pick = new Set(parts);
  const words: string[] = [];
  const first = pick.has("ownerFirst") ? clean(owner?.first) : "";
  const last = pick.has("ownerLast") ? clean(owner?.last) : "";
  for (const part of NAME_PARTS) {
    switch (part) {
      case "callName":
      case "name":
      case "color":
      case "breed":
      case "tagNumber":
        if (pick.has(part)) words.push(clean(animal[part]));
        break;
      case "ownerFirst":
        if (first !== "") words.push(last === "" ? `${first}'s` : first);
        break;
      case "ownerLast":
        if (last !== "") words.push(first === "" ? last : `${last}'s`);
        break;
      case "horns":
        if (pick.has(part) && animal.horns !== undefined) words.push(HORNS_LABELS[animal.horns]);
        break;
      case "tagColor":
        if (pick.has(part) && animal.tagColor !== undefined && clean(animal.tagNumber) !== "") {
          words.push(TAG_COLOR_LABELS[animal.tagColor]);
        } else if (pick.has(part) && animal.tagColor !== undefined && !pick.has("tagNumber")) {
          words.push(`${TAG_COLOR_LABELS[animal.tagColor]} tag`);
        }
        break;
    }
  }
  const said = words.filter((word) => word !== "").join(" ");
  // Only whose she is, with nothing of hers: "Butch's" alone is not a name.
  // Her own name may end the same way ("Moe's"), and that one stands.
  return first !== "" && said === `${first}'s` ? "" : said;
}

/**
 * How a customer's animal is named in a list (decision 71): by the pieces
 * picked for her, or by default her owner's last name and her tag color and
 * number, "Waller Green 75" (customer cattle always carry their owner, so a
 * tag that repeats across owners still says whose cow it is). With no tag
 * color on file a bare number says too little, so she goes by her owner's last
 * name, "Waller 52"; one with no tag, or a blank one, by her owner's last name,
 * her color and what stands out about her: "Morrison Red horned white sock"
 * (Eli, 2026-12-11), and by the blank tag's color only when nothing about her
 * looks is on file: "Haney blue tag".
 *
 * Our own animals read as `displayName` does unless pieces were picked for
 * them, and so does a customer's whose owner is not known here. `owner` may
 * be just the last name, as it was before first names were asked for.
 */
export function ownedName(animal: NamedAnimal, owner: OwnerNames | string | undefined): string {
  const names: OwnerNames | undefined = typeof owner === "string" ? { last: owner } : owner;
  const surname = clean(names?.last);
  const parts = normalNameParts(animal.nameParts);
  if (parts !== undefined) {
    const picked = composeName(animal, parts, names);
    if (picked !== "") {
      // A customer's cow always says whose she is. A pick that already said so
      // (her owner's first or last name) is left as picked.
      const saidOwner = parts.some(
        (part) =>
          (part === "ownerFirst" && clean(names?.first) !== "") ||
          (part === "ownerLast" && surname !== ""),
      );
      return animal.ownership === "client" && surname !== "" && !saidOwner
        ? `${surname} ${picked}`
        : picked;
    }
  }
  const own = displayNameOr(animal, lookName(animal));
  if (animal.ownership !== "client") return own === "" ? "Unnamed" : own;
  if (clean(animal.tagNumber) !== "" && animal.tagColor !== undefined) {
    const tagged = composeName(animal, DEFAULT_NAME_PARTS, undefined);
    return surname === "" ? tagged : `${surname} ${tagged}`;
  }
  const goesBy = own === "" ? clean(animal.callName) : own;
  if (surname === "") return goesBy === "" ? "Unnamed" : goesBy;
  return goesBy === "" ? `${surname} cow` : `${surname} ${goesBy}`;
}

/** What marks an animal's card: her ear tag, or the name she goes by. */
export type CardMark =
  | { readonly by: "tag"; readonly number: string; readonly color?: TagColor | undefined }
  | { readonly by: "name"; readonly name: string };

const TAG_PARTS: readonly NamePart[] = ["tagColor", "tagNumber"];
const OWNER_PARTS: readonly NamePart[] = ["ownerFirst", "ownerLast"];

/**
 * What her card is marked with (decision 80, changed 2026-12-16): her ear tag,
 * in its color, with exactly what is written on it (`tagSays`, else her tag
 * number), whatever she is called. "Paisley" shows on the tag of the cow we
 * call Philly. One with no tag text has only a name to go by, and that name is
 * hers alone, without her owner's or her tag's: it is what the card's letter
 * is taken from, so "Philly Green tag" with no number on file is "Philly".
 */
export function cardMark(animal: MarkedAnimal): CardMark {
  // The tag shows what is written on it, whatever she is called (Eli,
  // 2026-12-16): "Paisley" on the tag of the cow we call Philly.
  const number = clean(animal.tagSays) || clean(animal.tagNumber);
  // Whose she is says nothing of her: "Butch's" alone is no pick, as in `ownedName`.
  const hers = (normalNameParts(animal.nameParts) ?? []).filter(
    (part) => !OWNER_PARTS.includes(part),
  );
  if (number !== "") return { by: "tag", number, color: animal.tagColor };
  const named = composeName(
    animal,
    hers.filter((part) => !TAG_PARTS.includes(part)),
    undefined,
  );
  return {
    by: "name",
    name: named || clean(animal.name) || clean(animal.callName) || lookName(animal),
  };
}

/** A marked animal with both her tags: what a card or an ear-tag tile is drawn from. */
export type TaggedAnimal = MarkedAnimal & Pick<Animal, "secondTag" | "secondTagColor">;

/** Only that much of her record, for a view that should not carry the rest of it. */
export function taggedOf(animal: Animal): TaggedAnimal {
  return {
    name: animal.name,
    callName: animal.callName,
    tagSays: animal.tagSays,
    nameParts: animal.nameParts,
    tagNumber: animal.tagNumber,
    tagColor: animal.tagColor,
    secondTag: animal.secondTag,
    secondTagColor: animal.secondTagColor,
    color: animal.color,
    marks: animal.marks,
    horns: animal.horns,
    breed: animal.breed,
    halterColor: animal.halterColor,
  };
}

/**
 * The same for her owner's own pages. What the farm calls her and the pieces
 * it picked to say her by are the farm's words, not her owner's, so they stay
 * here: her owner's card shows her tag, or the name her owner gave her.
 */
export function taggedForOwner(animal: Animal): TaggedAnimal {
  return { ...taggedOf(animal), callName: undefined, nameParts: undefined };
}

/** A contact, as far as a label needs to know them. */
type OwnerContact = Pick<Contact, "id" | "name" | "lastName"> &
  Partial<Pick<Contact, "firstName" | "company">>;

/** Her owner's first and last name, as far as they are on file. */
export function ownerNamesOf(contact: OwnerContact): OwnerNames {
  const first = contact.firstName?.trim();
  const lastName = contact.lastName?.trim();
  return {
    first:
      first !== undefined && first !== ""
        ? first
        : // A contact entered as one line: everything before the last word. A
          // business is its company, so it has no first name to say.
          lastName !== undefined && lastName !== ""
          ? undefined
          : isBusiness(contact)
            ? undefined
            : splitFullName(contact.name).firstName,
    last: surnameOf(contact),
  };
}

/** Each owner's names, by their contact id. */
export function ownerNamesById(contacts: readonly OwnerContact[]): Map<Ulid, OwnerNames> {
  return new Map(contacts.map((contact) => [contact.id, ownerNamesOf(contact)]));
}

/**
 * How any cattle list names an animal (decision 68): ours by Name Tag, a
 * customer's by her owner's last name and what she goes by. `headed` is for a
 * list that is one owner's already (their card, their pick-up), which needs no
 * prefix.
 */
export type AnimalLabel = (
  animal: NamedAnimal & Pick<Animal, "ownerId">,
  options?: { readonly headed?: boolean },
) => string;

export function labelerFor(contacts: readonly OwnerContact[]): AnimalLabel {
  const owners = ownerNamesById(contacts);
  return (animal, { headed = false } = {}) =>
    ownedName(
      animal,
      headed || animal.ownerId === undefined ? undefined : owners.get(animal.ownerId),
    );
}

/**
 * An owner's herd, and the rule that keeps it readable (Eli, 2026-12-01).
 *
 * A herd is every animal one owner has, whatever her status: a cow who went
 * home is still in it when she comes back. Within a herd no two animals share
 * tag color, tag number, color and marks, because that is how the farm tells
 * them apart in a pen. Blank counts as a value; case and spacing do not.
 */
export type HerdKeyFields = Pick<
  Animal,
  "ownership" | "ownerId" | "tagColor" | "tagNumber" | "color" | "marks"
>;

function keyPart(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Whose herd she is in: an owner's id, or "own" for ours. */
export function herdOf(animal: Pick<Animal, "ownership" | "ownerId">): string {
  return animal.ownership === "client" && animal.ownerId !== undefined ? animal.ownerId : "own";
}

/** The identity within a herd, as one comparable string. */
export function herdKey(animal: HerdKeyFields): string {
  return [
    herdOf(animal),
    keyPart(animal.tagColor),
    keyPart(animal.tagNumber),
    keyPart(animal.color),
    keyPart(animal.marks),
  ].join("|");
}

/**
 * The live animal in the same herd already known by these four, if any.
 *
 * `selfId` is the animal being edited, so she does not clash with herself.
 * Animals with no color yet predate the rule and are not compared, the same
 * as the database's index.
 */
export function herdClash<T extends HerdKeyFields & Pick<Animal, "id" | "deletedAt">>(
  candidate: HerdKeyFields,
  animals: readonly T[],
  selfId?: Ulid,
): T | undefined {
  if (keyPart(candidate.color) === "") return undefined;
  // The tag is what says which cow is meant. Without one, two cows of a color
  // are not a clash: a cow with no tag yet is not a repeat of anyone.
  if (keyPart(candidate.tagNumber) === "") return undefined;
  const key = herdKey(candidate);
  return animals.find(
    (animal) =>
      animal.id !== selfId &&
      animal.deletedAt === undefined &&
      keyPart(animal.color) !== "" &&
      herdKey(animal) === key,
  );
}

/** Entered before color was required, and still waiting for one. */
export function needsColor(animal: Pick<Animal, "color">): boolean {
  return keyPart(animal.color) === "";
}
