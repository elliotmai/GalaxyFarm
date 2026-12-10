import { afterEach, describe, expect, it } from "vitest";

import { ageInDays } from "../src/entities/animal.js";

/**
 * A date-only birth date is stored at midday local (apps/web/lib/date-input.ts),
 * so age must count calendar days, whatever the hour and the zone.
 */
const ZONES = ["America/Chicago", "Pacific/Auckland", "Pacific/Honolulu", "UTC", "Europe/Berlin"];

describe("ageInDays across time zones", () => {
  const original = process.env["TZ"];

  afterEach(() => {
    if (original === undefined) delete process.env["TZ"];
    else process.env["TZ"] = original;
  });

  for (const zone of ZONES) {
    it(`counts calendar days in ${zone}, not elapsed hours`, () => {
      process.env["TZ"] = zone;
      // Born the 5th at midday local, as the calf form stores a date-only birth.
      const dob = new Date(2026, 11, 5, 12, 0, 0);
      const morningOfSeventh = new Date(2026, 11, 7, 9, 0, 0);
      const lateOnSeventh = new Date(2026, 11, 7, 23, 30, 0);
      const earlyOnThird = new Date(2026, 11, 3, 0, 5, 0);

      expect(ageInDays({ dob }, morningOfSeventh)).toBe(2);
      expect(ageInDays({ dob }, lateOnSeventh)).toBe(2);
      expect(ageInDays({ dob: new Date(2026, 11, 3, 12, 0, 0) }, earlyOnThird)).toBe(0);
      expect(
        ageInDays({ dob: new Date(2026, 11, 3, 12, 0, 0) }, new Date(2026, 11, 7, 15, 0, 0)),
      ).toBe(4);
    });

    it(`is zero on the day of birth in ${zone}`, () => {
      process.env["TZ"] = zone;
      const dob = new Date(2026, 11, 5, 12, 0, 0);
      expect(ageInDays({ dob }, new Date(2026, 11, 5, 0, 1, 0))).toBe(0);
      expect(ageInDays({ dob }, new Date(2026, 11, 5, 23, 59, 0))).toBe(0);
    });

    it(`counts across a daylight-saving change in ${zone}`, () => {
      process.env["TZ"] = zone;
      const dob = new Date(2026, 2, 7, 12, 0, 0);
      expect(ageInDays({ dob }, new Date(2026, 2, 9, 8, 0, 0))).toBe(2);
    });
  }

  it("leaves an unknown birth date undefined", () => {
    expect(ageInDays({ dob: undefined }, new Date())).toBeUndefined();
  });
});
