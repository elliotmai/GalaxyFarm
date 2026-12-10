import { describe, expect, it } from "vitest";

import type { Animal } from "@galaxy-farm/core";

import {
  beforeDeath,
  canRecordDeath,
  canTestFertility,
  defaultRetestDate,
  deathPatch,
} from "@/lib/herd-events";

/**
 * A death writes its status and its date together, because the animal schema
 * refuses a date of death on a living animal. A bull's fertility exam is only
 * for bulls.
 */

describe("deathPatch", () => {
  const diedOn = new Date("2026-12-05T12:00:00");

  it("sets the status, the date and the cause together", () => {
    expect(deathPatch({ diedOn, cause: "  Bloat  " })).toEqual({
      status: "deceased",
      diedOn,
      causeOfDeath: "Bloat",
    });
  });

  it("leaves the cause out when none was given, rather than writing a blank", () => {
    const patch = deathPatch({ diedOn, cause: "   " });
    expect(patch).toEqual({ status: "deceased", diedOn });
    expect(patch).not.toHaveProperty("causeOfDeath");
  });
});

describe("beforeDeath", () => {
  it("names the date and the cause even when there were none, so Undo clears them", () => {
    const patch = beforeDeath({ status: "active" });
    expect(patch).toEqual({ status: "active", diedOn: undefined, causeOfDeath: undefined });
    expect(patch).toHaveProperty("diedOn");
    expect(patch).toHaveProperty("causeOfDeath");
  });
});

describe("canRecordDeath", () => {
  it("allows an animal that is here or away from the farm", () => {
    expect(canRecordDeath({ status: "active" })).toBe(true);
    expect(canRecordDeath({ status: "retired" })).toBe(true);
    expect(canRecordDeath({ status: "boarding" })).toBe(true);
  });

  it("does not record a second death, or a death for one already gone", () => {
    expect(canRecordDeath({ status: "deceased" })).toBe(false);
    expect(canRecordDeath({ status: "sold" })).toBe(false);
    expect(canRecordDeath({ status: "departed" })).toBe(false);
    expect(canRecordDeath({ status: "active", deletedAt: new Date() })).toBe(false);
  });
});

describe("canTestFertility", () => {
  const bull = {
    species: "cattle",
    sex: "male",
    status: "active",
  } as Pick<Animal, "species" | "sex" | "status" | "deletedAt">;

  it("tests a bull that is on the place", () => {
    expect(canTestFertility(bull)).toBe(true);
  });

  it("does not test a cow, a steer or a bull that has left", () => {
    expect(canTestFertility({ ...bull, sex: "female" })).toBe(false);
    expect(canTestFertility({ ...bull, sex: "steer" })).toBe(false);
    expect(canTestFertility({ ...bull, status: "sold" })).toBe(false);
  });

  it("does not test a chicken, even a rooster", () => {
    expect(canTestFertility({ ...bull, species: "chicken" as Animal["species"] })).toBe(false);
  });
});

describe("defaultRetestDate", () => {
  it("is a year on, from the day of the exam", () => {
    const tested = new Date("2026-12-05T12:00:00Z");
    const due = defaultRetestDate(tested);
    expect(due.toISOString()).toBe("2027-12-05T12:00:00.000Z");
  });
});
