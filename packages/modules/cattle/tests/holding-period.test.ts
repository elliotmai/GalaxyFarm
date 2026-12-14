import { describe, expect, it } from "vitest";

import { holdingLabel, holdingPeriod } from "../src/domain/transactions.js";

/**
 * The holding period (Q10, the owner, 2026-12-10: "yes"): how long an animal
 * was held before a sale, from purchase or from birth. The span only; the tax
 * preparer names the rule.
 */

const local = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);

describe("the holding period", () => {
  it("counts from the purchase when she was bought, even with a birth date on file", () => {
    const period = holdingPeriod({
      animal: { dob: new Date(Date.UTC(2022, 0, 5)), dobIsEstimate: false },
      acquiredOn: local(2024, 3, 4),
      soldOn: local(2026, 6, 10),
    });
    expect(period).toMatchObject({ since: "bought", months: 27, estimated: false });
    expect(holdingLabel(period!)).toBe("held 2 years 3 months from purchase");
  });

  it("counts from birth for one raised here, and says about for a guessed birthday", () => {
    // A cattle birth date is saved at UTC midnight and read as that day everywhere.
    const raised = holdingPeriod({
      animal: { dob: new Date(Date.UTC(2025, 9, 1)), dobIsEstimate: true },
      soldOn: local(2026, 12, 1),
    });
    expect(raised).toMatchObject({ since: "born", months: 14, estimated: true });
    expect(holdingLabel(raised!)).toBe("held about 1 year 2 months from birth");
  });

  it("counts a month only once it has run, and days under a month", () => {
    const short = holdingPeriod({
      animal: { dobIsEstimate: false },
      acquiredOn: local(2026, 11, 20),
      soldOn: local(2026, 12, 2),
    });
    expect(short).toMatchObject({ months: 0, days: 12 });
    expect(holdingLabel(short!)).toBe("held 12 days from purchase");

    const almost = holdingPeriod({
      animal: { dobIsEstimate: false },
      acquiredOn: local(2025, 12, 15),
      soldOn: local(2026, 12, 14),
    });
    expect(almost?.months).toBe(11);
    expect(holdingLabel(almost!)).toBe("held 11 months from purchase");
  });

  it("has nothing to say with no start date, or a sale dated before it", () => {
    expect(holdingPeriod({ animal: { dobIsEstimate: false }, soldOn: local(2026, 1, 1) })).toBe(
      undefined,
    );
    expect(
      holdingPeriod({
        animal: { dobIsEstimate: false },
        acquiredOn: local(2026, 2, 1),
        soldOn: local(2026, 1, 1),
      }),
    ).toBe(undefined);
  });
});
