import {
  animalSchema,
  encodeUlid,
  herdClash,
  type Animal,
  type SafetyLevel,
  type Sex,
  type Ulid,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  carrierSummary,
  cowsStillHere,
  cattleProfileSchema,
  withCarriers,
  type BreedingRecord,
  type CarrierCondition,
  type HouseDefectCarriers,
  type CattleProfile,
  type GroupDropOff,
  type GroupCowPlan,
  type SemenSource,
} from "@galaxy-farm/module-cattle";

import { database } from "@/lib/credential-store";
import { tombstoned, writeRecords, type WriteOutcome } from "@/lib/server-write";

/**
 * The cattle a customer lists themselves (Eli, 2026-11-30): each cow with her
 * color (required), tag and other identification such as a brand (both
 * optional), breed and birth month and year or age, and the calf at her side
 * with the same.
 *
 * A cow they list is "expected": theirs, not here yet, off every count, pen
 * and chore. They can change or remove her until she arrives. After that the
 * farm's record is the truth.
 *
 * The calf at her side is an animal of its own whose profile names her as its
 * dam. Which calf goes with which cow in a group is decided per group, on the
 * drop-off, because a calf can be born or weaned between groups.
 */

export interface OwnerCattleInput {
  readonly tag: string;
  readonly name?: string | undefined;
  /** Required (Eli): with no tag, color is how she's told apart. */
  readonly color: string;
  /** Brands, unique markings, anything else that tells her apart. */
  readonly identification?: string | undefined;
  readonly breed?: string | undefined;
  /** "2021-04", from a month field. */
  readonly bornMonth?: string | undefined;
  /** Whole years, when they know the age and not the month. */
  readonly ageYears?: number | undefined;
  /** TH, PHA and DS as the owner knows them. Left alone when not given. */
  readonly carriers?: HouseDefectCarriers | undefined;
}

export interface OwnerCalfInput extends OwnerCattleInput {
  readonly sex: "male" | "female";
}

export interface OwnerCow {
  readonly id: Ulid;
  readonly tag: string;
  readonly name?: string | undefined;
  readonly color?: string | undefined;
  readonly identification?: string | undefined;
  readonly breed?: string | undefined;
  readonly born?: Date | undefined;
  readonly bornIsEstimate: boolean;
  readonly status: Animal["status"];
  /** Still theirs to change: listed, and not here yet. */
  readonly editable: boolean;
  readonly calf?: OwnerCalf | undefined;
  /** TH, PHA and DS as recorded: free, carrier or unknown. */
  readonly carriers: Required<HouseDefectCarriers>;
}

export interface OwnerCalf {
  readonly id: Ulid;
  readonly tag: string;
  readonly sex: Sex;
  readonly color?: string | undefined;
  readonly identification?: string | undefined;
  readonly breed?: string | undefined;
  readonly born?: Date | undefined;
  readonly bornIsEstimate: boolean;
  readonly editable: boolean;
}

const MONTH = /^(\d{4})-(\d{2})$/;

/** When she was born, from a month or an age. Undefined if neither reads. */
export function birthDate(
  input: Pick<OwnerCattleInput, "bornMonth" | "ageYears">,
  now: Date,
): { readonly dob: Date; readonly estimate: boolean } | undefined {
  const month = input.bornMonth?.trim();
  if (month !== undefined && month !== "") {
    const match = MONTH.exec(month);
    if (match === null) return undefined;
    const year = Number(match[1]);
    const index = Number(match[2]) - 1;
    if (index < 0 || index > 11) return undefined;
    const dob = new Date(Date.UTC(year, index, 15, 12));
    // The month is known and the day is not, so the date is an estimate.
    return dob > now ? undefined : { dob, estimate: true };
  }
  if (input.ageYears !== undefined && Number.isFinite(input.ageYears)) {
    if (input.ageYears < 0 || input.ageYears > 30) return undefined;
    const dob = new Date(now);
    dob.setUTCFullYear(dob.getUTCFullYear() - Math.floor(input.ageYears));
    return { dob, estimate: true };
  }
  return undefined;
}

/** What is wrong with a cow or calf as typed, if anything. */
export function cattleProblem(input: OwnerCattleInput, now: Date): string | undefined {
  if (input.color.trim() === "") return "Give her color.";
  if (input.tag.length > 40) return "Keep the tag under 40 characters.";
  if ((input.name?.length ?? 0) > 80) return "Keep the name under 80 characters.";
  if (input.color.length > 120) return "Keep the color short.";
  if ((input.identification?.length ?? 0) > 500)
    return "Keep the identification under 500 characters.";
  if ((input.breed?.length ?? 0) > 60) return "Keep the breed short.";
  const hasBirth = (input.bornMonth?.trim() ?? "") !== "" || input.ageYears !== undefined;
  if (hasBirth && birthDate(input, now) === undefined) {
    return "The birth month or age did not read right.";
  }
  return undefined;
}

const optional = (value: string | undefined) => {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
};

function animalFrom(
  base: Animal | undefined,
  input: OwnerCattleInput,
  sex: Sex,
  ids: { readonly id: Ulid; readonly propertyId: Ulid; readonly ownerId: Ulid },
  now: Date,
): Animal {
  const born = birthDate(input, now);
  const record: Animal = {
    ...(base ?? {
      id: ids.id,
      propertyId: ids.propertyId,
      createdAt: now,
      species: "cattle",
      status: "expected",
      ownership: "client",
      ownerId: ids.ownerId,
      safetyLevel: 1 as SafetyLevel,
      photoKeys: [],
    }),
    updatedAt: now,
    sex,
    tagNumber: optional(input.tag),
    // With no tag she is known by how she looks: her color and marks are on
    // her record, and with the owner's last name she reads as said, the
    // Morrison black horned cow (Eli, 2026-12-01).
    // A name the form sent (even blank, which clears it) wins; none sent keeps hers.
    name: input.name === undefined ? base?.name : optional(input.name),
    color: optional(input.color),
    marks: optional(input.identification),
    breed: optional(input.breed),
    dob: born?.dob,
    dobIsEstimate: born?.estimate ?? true,
  } as Animal;
  return record;
}

function profileFrom(
  base: CattleProfile | undefined,
  input: OwnerCattleInput,
  ids: { readonly id: Ulid; readonly propertyId: Ulid; readonly animalId: Ulid },
  dam: Ulid | undefined,
  now: Date,
): CattleProfile {
  const breed = optional(input.breed);
  return {
    ...(base ?? {
      id: ids.id,
      propertyId: ids.propertyId,
      createdAt: now,
      animalId: ids.animalId,
      breedComposition: [],
      geneticTests: [],
      registrations: [],
    }),
    updatedAt: now,
    color: optional(input.color),
    markings: optional(input.identification),
    breed: breed === undefined ? undefined : [breed],
    ...(input.carriers === undefined
      ? {}
      : { geneticTests: withCarriers(base?.geneticTests ?? [], input.carriers) }),
    ...(dam === undefined ? {} : { dam: { kind: "animal" as const, id: dam } }),
  } as CattleProfile;
}

async function owned(propertyId: Ulid, ownerId: Ulid, db: Database) {
  const [animals, profiles] = await Promise.all([
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    repositoryFor<CattleProfile>(db, "cattleProfiles").list({ propertyId }),
  ]);
  const theirs = animals.filter(
    (animal) => animal.ownership === "client" && animal.ownerId === ownerId,
  );
  const profileOf = new Map(profiles.map((profile) => [profile.animalId, profile]));
  return { theirs, profileOf };
}

/** The three house-rule conditions, each read from her tests. */
function carriersOf(
  tests: CattleProfile["geneticTests"] | undefined,
): Required<HouseDefectCarriers> {
  const summary = carrierSummary(tests ?? []);
  return Object.fromEntries(
    summary.map((row) => [row.defect, row.condition]),
  ) as Required<HouseDefectCarriers>;
}

const CONDITIONS: readonly CarrierCondition[] = ["free", "carrier", "unknown"];

/** Her tag as the owner typed it; "No tag" when she has none. */
const tagOf = (animal: Animal) => animal.tagNumber ?? "No tag";

/** How a cow is named on a list: her tag, or her color when she has none. */
export function cowLabel(cow: Pick<OwnerCow, "tag" | "color" | "identification">): string {
  if (cow.tag !== "No tag") return cow.tag;
  return [cow.color, cow.identification].filter(Boolean).join(", ") || "No tag";
}

/** An owner's cows, each with her calf at side, by tag. */
export async function ownerCows(
  propertyId: Ulid,
  ownerId: Ulid,
  db: Database = database(),
  now: Date = new Date(),
): Promise<OwnerCow[]> {
  const { theirs, profileOf } = await owned(propertyId, ownerId, db);
  const calfOf = new Map<Ulid, Animal>();
  const calves = new Set<Ulid>();
  // A calf at side is young: a heifer born to one of their cows years ago is
  // a cow of her own now, whatever her record says about her dam.
  const yearAgo = now.getTime() - 400 * 24 * 60 * 60 * 1000;
  const young = (animal: Animal) =>
    animal.dob === undefined
      ? animal.status === "expected"
      : new Date(animal.dob).getTime() > yearAgo;
  for (const animal of theirs) {
    const dam = profileOf.get(animal.id)?.dam;
    if (dam?.kind === "animal" && animal.status !== "departed" && young(animal)) {
      calves.add(animal.id);
      const known = calfOf.get(dam.id);
      // The youngest calf is the one at her side.
      if (known === undefined || (animal.dob ?? new Date(0)) > (known.dob ?? new Date(0))) {
        calfOf.set(dam.id, animal);
      }
    }
  }
  return theirs
    .filter((animal) => !calves.has(animal.id) && animal.sex === "female")
    .map((cow): OwnerCow => {
      const profile = profileOf.get(cow.id);
      const calf = calfOf.get(cow.id);
      const calfProfile = calf === undefined ? undefined : profileOf.get(calf.id);
      return {
        id: cow.id,
        tag: tagOf(cow),
        name: cow.name,
        color: cow.color ?? profile?.color,
        identification: cow.marks ?? profile?.markings,
        breed: cow.breed ?? profile?.breed?.join(", "),
        born: cow.dob,
        bornIsEstimate: cow.dobIsEstimate,
        status: cow.status,
        editable: cow.status === "expected",
        carriers: carriersOf(profile?.geneticTests),
        calf:
          calf === undefined
            ? undefined
            : {
                id: calf.id,
                tag: tagOf(calf),
                sex: calf.sex,
                color: calf.color ?? calfProfile?.color,
                identification: calf.marks ?? calfProfile?.markings,
                breed: calf.breed ?? calfProfile?.breed?.join(", "),
                born: calf.dob,
                bornIsEstimate: calf.dobIsEstimate,
                editable: calf.status === "expected",
              },
      };
    })
    .sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true }));
}

/** The cattle form's fields as the browser sent them: every one a string. */
export interface CattleForm {
  readonly tag: string;
  readonly name?: string | undefined;
  readonly color: string;
  readonly identification: string;
  readonly breed: string;
  readonly bornMonth: string;
  readonly ageYears: string;
  /** TH, PHA and DS: "free", "carrier" or "unknown". Anything else is unknown. */
  readonly carriers?: Partial<Record<string, string>> | undefined;
}

/** Reads the form's strings, whatever the browser sent; the checks come after. */
export function cattleFromForm(form: CattleForm): OwnerCattleInput {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const age = text(form?.ageYears).trim();
  return {
    tag: text(form?.tag),
    ...(typeof form?.name === "string" ? { name: form.name.trim() } : {}),
    color: text(form?.color),
    identification: text(form?.identification),
    breed: text(form?.breed),
    bornMonth: text(form?.bornMonth),
    ageYears: age === "" ? undefined : Number(age),
    ...(form?.carriers === undefined ? {} : { carriers: carriersFromForm(form.carriers) }),
  };
}

function carriersFromForm(raw: Partial<Record<string, string>>): HouseDefectCarriers {
  const out: HouseDefectCarriers = {};
  for (const defect of ["TH", "PHA", "DS"] as const) {
    const value = raw[defect];
    out[defect] = CONDITIONS.find((condition) => condition === value) ?? "unknown";
  }
  return out;
}

/** The calf part of the form: null takes a listed calf off, undefined leaves it. */
export function calfFromForm(
  form: (CattleForm & { readonly sex: string }) | null | undefined,
): OwnerCalfInput | null | undefined {
  if (form === null) return null;
  if (form === undefined) return undefined;
  return { ...cattleFromForm(form), sex: form.sex === "male" ? "male" : "female" };
}

/** Whose change it was, as the sync log records it. */
function device(input: { readonly userId: Ulid; readonly by?: "customer" | "farm" | undefined }) {
  return `${input.by ?? "customer"}:${input.userId}`;
}

function takenOffBy(by: "customer" | "farm" | undefined): string {
  return by === "farm" ? "Taken off by the farm" : "Taken off by the owner";
}

/**
 * Add or change a cow of theirs, and her calf at side. Only a cow that is
 * still expected can be changed from the portal.
 */
export async function saveOwnerCow(
  input: {
    readonly propertyId: Ulid;
    readonly ownerId: Ulid;
    readonly userId: Ulid;
    /** The farm entering cows for a customer who has no account. */
    readonly by?: "customer" | "farm" | undefined;
    readonly id?: Ulid | undefined;
    readonly cow: OwnerCattleInput;
    /** The calf at her side; null takes a listed calf off her. */
    readonly calf?: OwnerCalfInput | null | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<WriteOutcome & { readonly id?: Ulid }> {
  const problem =
    cattleProblem(input.cow, now) ??
    (input.calf ? cattleProblemForCalf(input.calf, now) : undefined);
  if (problem !== undefined) return { ok: false, error: problem };

  const { theirs, profileOf } = await owned(input.propertyId, input.ownerId, db);
  const existing =
    input.id === undefined ? undefined : theirs.find((animal) => animal.id === input.id);
  if (input.id !== undefined && existing === undefined) {
    return { ok: false, error: "That cow is not one of yours." };
  }
  if (existing !== undefined && existing.status !== "expected") {
    return { ok: false, error: "She is at the farm now, so the farm keeps her record." };
  }

  let n = 0;
  const id = () => encodeUlid(now.getTime() + n++) as Ulid;
  const cowId = existing?.id ?? id();
  const writes = [];
  const cow = animalFrom(
    existing,
    input.cow,
    "female",
    { id: cowId, propertyId: input.propertyId, ownerId: input.ownerId },
    now,
  );
  const cowProfileBefore = profileOf.get(cowId);
  const cowProfile = profileFrom(
    cowProfileBefore,
    input.cow,
    { id: cowProfileBefore?.id ?? id(), propertyId: input.propertyId, animalId: cowId },
    undefined,
    now,
  );
  if (!animalSchema.safeParse(cow).success || !cattleProfileSchema.safeParse(cowProfile).success) {
    return { ok: false, error: "Those details could not be saved." };
  }
  // One herd, no look-alikes: tag color, tag, color and marks tell them apart.
  if (herdClash(cow, theirs, cowId) !== undefined) {
    return {
      ok: false,
      error:
        "There is already a cow in this herd with that tag and color. Add marks that tell them apart, like a brand or how she is built.",
    };
  }
  writes.push(
    {
      entity: "animals",
      operation: existing === undefined ? ("create" as const) : ("update" as const),
      recordId: cowId,
      before: existing,
      after: cow,
    },
    {
      entity: "cattleProfiles",
      operation: cowProfileBefore === undefined ? ("create" as const) : ("update" as const),
      recordId: cowProfile.id,
      before: cowProfileBefore,
      after: cowProfile,
    },
  );

  // Her calf at side: the expected calf whose dam she is.
  const calfBefore = theirs.find(
    (animal) =>
      animal.status === "expected" &&
      profileOf.get(animal.id)?.dam?.kind === "animal" &&
      profileOf.get(animal.id)?.dam?.id === cowId,
  );
  if (input.calf === null && calfBefore !== undefined) {
    writes.push({
      entity: "animals",
      operation: "delete" as const,
      recordId: calfBefore.id,
      before: calfBefore,
      after: tombstoned(calfBefore, input.userId, takenOffBy(input.by), now),
    });
  } else if (input.calf) {
    const calfId = calfBefore?.id ?? id();
    const calf = animalFrom(
      calfBefore,
      input.calf,
      input.calf.sex,
      { id: calfId, propertyId: input.propertyId, ownerId: input.ownerId },
      now,
    );
    const calfProfileBefore = profileOf.get(calfId);
    const calfProfile = profileFrom(
      calfProfileBefore,
      input.calf,
      { id: calfProfileBefore?.id ?? id(), propertyId: input.propertyId, animalId: calfId },
      cowId,
      now,
    );
    if (
      !animalSchema.safeParse(calf).success ||
      !cattleProfileSchema.safeParse(calfProfile).success
    ) {
      return { ok: false, error: "The calf's details could not be saved." };
    }
    writes.push(
      {
        entity: "animals",
        operation: calfBefore === undefined ? ("create" as const) : ("update" as const),
        recordId: calfId,
        before: calfBefore,
        after: calf,
      },
      {
        entity: "cattleProfiles",
        operation: calfProfileBefore === undefined ? ("create" as const) : ("update" as const),
        recordId: calfProfile.id,
        before: calfProfileBefore,
        after: calfProfile,
      },
    );
  }

  const result = await writeRecords(db, input.propertyId, device(input), writes, now);
  return result.ok ? { ok: true, id: cowId } : result;
}

function cattleProblemForCalf(input: OwnerCalfInput, now: Date): string | undefined {
  if (input.sex !== "male" && input.sex !== "female")
    return "Say whether the calf is a bull or a heifer.";
  const problem = cattleProblem(input, now);
  return problem === undefined ? undefined : `Calf: ${problem.replace("her", "its")}`;
}

/**
 * Take a listed cow off, with her calf. Only while she is expected and not on
 * any group: once the farm has planned for her, they ask the farm.
 */
export async function removeOwnerCow(
  input: {
    readonly propertyId: Ulid;
    readonly ownerId: Ulid;
    readonly userId: Ulid;
    readonly by?: "customer" | "farm" | undefined;
    readonly id: Ulid;
  },
  now: Date,
  db: Database = database(),
): Promise<WriteOutcome> {
  const { theirs, profileOf } = await owned(input.propertyId, input.ownerId, db);
  const cow = theirs.find((animal) => animal.id === input.id);
  if (cow === undefined || cow.status !== "expected") {
    return { ok: false, error: "Only cows that have not come to the farm can be taken off." };
  }
  const drops = await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({
    propertyId: input.propertyId,
  });
  if (drops.some((drop) => cowsStillHere(drop).includes(cow.id))) {
    return { ok: false, error: "She is planned into a group. Ask the farm to take her off." };
  }
  const calves = theirs.filter(
    (animal) =>
      animal.status === "expected" &&
      profileOf.get(animal.id)?.dam?.kind === "animal" &&
      profileOf.get(animal.id)?.dam?.id === cow.id,
  );
  return writeRecords(
    db,
    input.propertyId,
    device(input),
    [cow, ...calves].map((animal) => ({
      entity: "animals",
      operation: "delete" as const,
      recordId: animal.id,
      before: animal,
      after: tombstoned(animal, input.userId, takenOffBy(input.by), now),
    })),
    now,
  );
}

/**
 * The owner changes the sire for one of their cows in a group, and where the
 * semen comes from. Only until she is bred: after that the breeding record
 * says who she was bred to.
 */
export async function setOwnerSire(
  input: {
    readonly propertyId: Ulid;
    readonly ownerId: Ulid;
    readonly userId: Ulid;
    readonly dropOffId: Ulid;
    readonly animalId: Ulid;
    readonly sireName: string;
    /** Null is "not decided", which clears an earlier choice. */
    readonly semenSource?: SemenSource | null | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<WriteOutcome> {
  const drop = await repositoryFor<GroupDropOff>(db, "groupDropOffs").findById(input.dropOffId);
  if (
    drop === undefined ||
    drop.propertyId !== input.propertyId ||
    drop.deletedAt !== undefined ||
    drop.ownerId !== input.ownerId ||
    !cowsStillHere(drop).includes(input.animalId)
  ) {
    return { ok: false, error: "That cow is not in a group of yours now." };
  }
  const breedings = await repositoryFor<BreedingRecord>(db, "breedingRecords").list({
    propertyId: input.propertyId,
  });
  if (
    breedings.some((record) => record.damId === input.animalId && record.groupId === drop.groupId)
  ) {
    return { ok: false, error: "She has been bred already, so the sire is on her record." };
  }
  const sireName = input.sireName.trim().slice(0, 120);
  const plans = drop.cows ?? [];
  const before = plans.find((plan) => plan.animalId === input.animalId);
  const semenSource =
    input.semenSource === null ? undefined : (input.semenSource ?? before?.semenSource);
  const nextSire = sireName === "" ? undefined : sireName;
  const plan: GroupCowPlan = {
    ...(before ?? { animalId: input.animalId }),
    sireName: nextSire,
    semenSource,
    // A straw from our tank is the farm's pick, of that bull: another bull or
    // another source clears it, and the farm picks again.
    semenInventoryId:
      semenSource === "stock" && nextSire === before?.sireName
        ? before?.semenInventoryId
        : undefined,
  };
  const cows = [...plans.filter((entry) => entry.animalId !== input.animalId), plan];
  return writeRecords(
    db,
    input.propertyId,
    `customer:${input.userId}`,
    [
      {
        entity: "groupDropOffs",
        operation: "update",
        recordId: drop.id,
        before: drop,
        after: { ...drop, cows, updatedAt: now },
      },
    ],
    now,
  );
}
