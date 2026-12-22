import { describe, expect, it } from "vitest";

import { eggCustomers, eggWeeks, weekStart } from "../lib/egg-business.js";
import type { EggOrder } from "../lib/egg-orders.js";

const order = (over: Partial<EggOrder>): EggOrder => ({
  id: "1",
  name: "Katy R.",
  city: "Hico",
  halfDozens: 2,
  source: "web",
  status: "filled",
  priceCents: 300,
  createdAt: new Date(2026, 11, 20),
  ...over,
});

describe("egg customers", () => {
  it("adds filled orders per person and skips cancelled ones", () => {
    const rows = eggCustomers([
      order({ id: "1" }),
      order({ id: "2", name: "katy r.", halfDozens: 4, createdAt: new Date(2026, 11, 21) }),
      order({ id: "3", status: "cancelled", halfDozens: 10 }),
      order({ id: "4", name: "Mike W.", status: "new" }),
    ]);
    expect(rows).toHaveLength(2);
    const katy = rows.find((row) => row.name === "Katy R.");
    expect(katy).toMatchObject({ halfDozens: 6, cents: 1800, orders: 2 });
    expect(rows.find((row) => row.name === "Mike W.")?.halfDozens).toBe(0);
  });
});

describe("egg weeks", () => {
  it("splits sold eggs and money from eggs given away, by Monday", () => {
    const weeks = eggWeeks([
      { disposedOn: new Date(2026, 11, 22), quantity: 12, kind: "sold", price: { cents: 600 } },
      { disposedOn: new Date(2026, 11, 20), quantity: 6, kind: "given" },
      { disposedOn: new Date(2026, 11, 14), quantity: 24, kind: "sold", price: { cents: 1200 } },
    ]);
    expect(weekStart(new Date(2026, 11, 22)).getDay()).toBe(1);
    expect(weeks.map((week) => [week.sold, week.cents, week.gone])).toEqual([
      [12, 600, 0],
      [24, 1200, 6],
    ]);
  });
});
