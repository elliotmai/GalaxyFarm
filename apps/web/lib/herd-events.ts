import type { Animal } from "@galaxy-farm/core";
import { FERTILITY_TEST_VALID_DAYS } from "@galaxy-farm/module-cattle";

/**
 * The rules behind two entries in the Log: a death, and a bull's fertility
 * test. Pure, so the forms only collect what somebody typed.
 */

/** Animals that can die on the place: anything still counted as here or away from it. */
export function canRecordDeath(animal: Pick<Animal, "status" | "deletedAt">): boolean {
  return (
    animal.deletedAt === undefined && ["active", "retired", "boarding"].includes(animal.status)
  );
}

/**
 * The fields a death writes onto the animal. Status and date of death travel
 * together: the animal schema refuses a date of death on a living animal, so
 * a death with no status would not save at all.
 */
export function deathPatch(input: {
  readonly diedOn: Date;
  readonly cause?: string | undefined;
}): Partial<Animal> {
  const cause = input.cause?.trim() ?? "";
  return {
    status: "deceased",
    diedOn: input.diedOn,
    ...(cause === "" ? {} : { causeOfDeath: cause }),
  };
}

/** What a death wrote, so it can be put back exactly: `deathPatch` in reverse. */
export function beforeDeath(
  animal: Pick<Animal, "status" | "diedOn" | "causeOfDeath">,
): Partial<Animal> {
  // Explicit `undefined`s: a field the patch never mentions keeps its value,
  // and a date of death left on a living animal does not save.
  return { status: animal.status, diedOn: animal.diedOn, causeOfDeath: animal.causeOfDeath };
}

/** A bull that can be tested: a male cattle beast on the place, not a cow or a steer. */
export function canTestFertility(
  animal: Pick<Animal, "species" | "sex" | "status" | "deletedAt">,
): boolean {
  return (
    animal.deletedAt === undefined &&
    animal.species === "cattle" &&
    animal.sex === "male" &&
    ["active", "retired"].includes(animal.status)
  );
}

/**
 * When the next exam is due by default: a year on, the same interval the
 * fertility module uses for "valid". Shown as a starting point, never forced.
 */
export function defaultRetestDate(testedOn: Date): Date {
  return new Date(testedOn.getTime() + FERTILITY_TEST_VALID_DAYS * 86_400_000);
}
