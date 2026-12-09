import { describe, expect, it } from "vitest";
import type { Ulid } from "@galaxy-farm/core";

import {
  buildGroupInvoiceLines,
  lastStoragePeriod,
  draftAsText,
  draftTotalCents,
  shippingShares,
  unbilledStraws,
  yardageDays,
  type SemenOrder,
} from "../src/index.js";

const at = (iso: string) => new Date(`${iso}T06:00:00Z`);

function order(overrides: Partial<SemenOrder> = {}): SemenOrder {
  return {
    id: "01ORDER0000000000000000001",
    propertyId: "01PROP00000000000000000001",
    createdAt: at("2026-12-02"),
    updatedAt: at("2026-12-02"),
    orderedOn: at("2026-12-02"),
    vendor: "Genesource",
    shippingCents: 13200,
    lines: [
      {
        ownerContactId: "01MORRISON000000000000000A",
        sireName: "BAR JZ On Demand",
        straws: 2,
        pricePerStrawCents: 10000,
      },
      {
        ownerContactId: "01SUTTEE00000000000000000A",
        sireName: "GCC JBCC Harvest Moon",
        straws: 1,
        pricePerStrawCents: 3000,
      },
      {
        ownerContactId: "01SUTTEE00000000000000000A",
        sireName: "NIO Progressive 1179",
        straws: 1,
        pricePerStrawCents: 7500,
      },
      {
        ownerContactId: "01JACKSON00000000000000000A",
        sireName: "Trust and Obey",
        straws: 1,
        pricePerStrawCents: 5000,
      },
      {
        ownerContactId: "01JACKSON00000000000000000A",
        sireName: "In God We Trust",
        straws: 1,
        pricePerStrawCents: 10000,
      },
    ],
    ...overrides,
  } as SemenOrder;
}

describe("shipping is split by straw", () => {
  it("matches the Dec 2 invoices: six straws, $22 each", () => {
    expect(shippingShares(order())).toEqual([4400, 2200, 2200, 2200, 2200]);
  });

  it("always adds back up to what the vendor charged", () => {
    const odd = order({ shippingCents: 1000 });
    const shares = shippingShares(odd);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(167);
  });

  it("carries a share for the farm's own straws too", () => {
    const withOwn = order({
      shippingCents: 2000,
      lines: [
        { sireName: "Ours", straws: 3, pricePerStrawCents: 2000 },
        { ownerContactId: "01A" as never, sireName: "Theirs", straws: 1, pricePerStrawCents: 2000 },
      ],
    });
    expect(shippingShares(withOwn)).toEqual([1500, 500]);
  });
});

describe("unbilled straws", () => {
  it("lists an owner's straws once, and not after they are billed", () => {
    const o = order();
    expect(
      unbilledStraws([o], "01SUTTEE00000000000000000A" as never).map((s) => s.sireName),
    ).toEqual(["GCC JBCC Harvest Moon", "NIO Progressive 1179"]);
    const billed = order({
      lines: o.lines.map((line) => ({ ...line, billedOn: "109" })),
    });
    expect(unbilledStraws([billed], "01SUTTEE00000000000000000A" as never)).toEqual([]);
  });
});

describe("yardage days", () => {
  it("counts the day she came and the day she left", () => {
    expect(yardageDays(at("2026-12-03"), at("2026-12-07"))).toBe(5);
    expect(yardageDays(at("2026-06-03"), at("2026-06-06"))).toBe(4);
  });
});

describe("a group invoice", () => {
  const ids = ["01COW1", "01COW2", "01COW3"];
  const dropOff = {
    id: "01DROP",
    groupId: "01GROUP",
    droppedOffOn: at("2026-12-02"),
    pickedUpOn: at("2026-12-06"),
    animalIds: ids,
    service: "full" as const,
    cows: [{ animalId: "01COW3", calfId: "01CALF" }],
  };
  const cows = [
    { id: "01COW1", label: "Haney 23" },
    { id: "01COW2", label: "Haney 75" },
    { id: "01COW3", label: "Haney 72" },
  ];
  const steps = ids.flatMap((animalId) => [
    { groupId: "01GROUP", animalId, step: "cidr_in" as const },
    { groupId: "01GROUP", animalId, step: "lutalyse" as const },
  ]);
  const breedings = [
    {
      damId: "01COW1",
      date: at("2026-12-10"),
      groupId: "01GROUP",
      method: "AI" as const,
      sireName: "Harvest Moon",
    },
    {
      damId: "01COW2",
      date: at("2026-12-11"),
      groupId: "01GROUP",
      method: "AI" as const,
      sireName: "Exponential",
    },
  ];
  const semen = unbilledStraws([order()], "01SUTTEE00000000000000000A" as never);

  const lines = buildGroupInvoiceLines({
    dropOff: dropOff as never,
    cows: cows as never,
    steps: steps as never,
    breedings: breedings as never,
    semen,
    asOf: at("2026-12-12"),
  });
  const get = (item: string) => lines.filter((line) => line.item === item);

  it("prices yardage per head per day, pairs at the pair rate", () => {
    expect(get("Yardage-Cow")[0]).toMatchObject({ quantity: 10, unitCents: 800 });
    expect(get("Yardage-Cow w/Calf")[0]).toMatchObject({ quantity: 5, unitCents: 900 });
    expect(get("Yardage-Cow")[0]?.description).toContain(
      "arrived on 12/2/26, and picked up on 12/6/26",
    );
  });

  it("bills the farm's CIDRs, shots and A.I.s", () => {
    expect(get("CIDR")[0]).toMatchObject({ quantity: 3, unitCents: 1500 });
    expect(get("Cystorelin")[0]).toMatchObject({ quantity: 5, unitCents: 700 });
    expect(get("Lutalyse")[0]).toMatchObject({ quantity: 3, unitCents: 750 });
    expect(get("A.I Service")[0]).toMatchObject({ quantity: 2, unitCents: 3500 });
    expect(get("A.I Service")[0]?.description).toBe(
      "A.I.'d Haney 23 to Harvest Moon on 12/10/26\nA.I.'d Haney 75 to Exponential on 12/11/26",
    );
  });

  it("bills each bull at its price and one shipping line", () => {
    const sale = get("Semen Sale");
    expect(sale.map((line) => line.description)).toEqual([
      "1 unit GCC JBCC Harvest Moon",
      "1 unit NIO Progressive 1179",
      "Prorated shipping on 2 units from Genesource",
    ]);
    expect(sale[2]).toMatchObject({ quantity: 2, unitCents: 2200 });
  });

  it("leaves the discount blank for a person, and totals the rest", () => {
    const discount = get("Loyal Customer Discount")[0];
    expect(discount).toMatchObject({ quantity: 1, unitCents: 0 });
    expect(discount?.check).toBeDefined();
    expect(draftTotalCents({ lines })).toBe(
      10 * 800 + 5 * 900 + 3 * 1500 + 5 * 700 + 3 * 750 + 2 * 3500 + 3000 + 7500 + 4400,
    );
  });

  it("does not bill what the owner does at home", () => {
    const own = buildGroupInvoiceLines({
      dropOff: { ...dropOff, service: "own_cidr_lutalyse" } as never,
      cows: cows as never,
      steps: steps as never,
      breedings: [],
      semen: [],
      asOf: at("2026-12-12"),
    });
    expect(own.map((line) => line.item)).toEqual([
      "Yardage-Cow",
      "Yardage-Cow w/Calf",
      "Loyal Customer Discount",
    ]);
  });

  it("warns when the stay is not over", () => {
    const open = buildGroupInvoiceLines({
      dropOff: { ...dropOff, pickedUpOn: undefined } as never,
      cows: cows as never,
      steps: [],
      breedings: [],
      semen: [],
      asOf: at("2026-12-05"),
    });
    expect(open[0]?.check).toContain("Not picked up yet");
    expect(open[0]?.quantity).toBe(2 * 4);
  });

  it("reads as plain text", () => {
    const text = draftAsText({ lines, invoiceDate: at("2026-12-12") }, "Butch Suttee");
    expect(text).toContain("Invoice for Butch Suttee");
    expect(text).toContain("Yardage-Cow | qty 10 x $8.00 = $80.00");
  });
});

describe("storage periods", () => {
  it("is the last half-year that is over", () => {
    const iso = (range: { from: Date; to: Date }) => [
      range.from.toISOString().slice(0, 10),
      range.to.toISOString().slice(0, 10),
    ];
    expect(iso(lastStoragePeriod(at("2026-12-05")))).toEqual(["2026-04-16", "2026-10-15"]);
    expect(iso(lastStoragePeriod(at("2026-06-01")))).toEqual(["2025-10-16", "2026-04-15"]);
    expect(iso(lastStoragePeriod(at("2027-02-01")))).toEqual(["2026-04-16", "2026-10-15"]);
  });
});

describe("yardage follows each cow's own pick-up day", () => {
  const A = "01ARZ3NDEKTSV4RRFFQ69G5AA1" as Ulid;
  const B = "01ARZ3NDEKTSV4RRFFQ69G5AA2" as Ulid;
  const G = "01ARZ3NDEKTSV4RRFFQ69G5AG1" as Ulid;
  const D = "01ARZ3NDEKTSV4RRFFQ69G5AD1" as Ulid;

  it("bills the cow who went home early to her day, and the other to the end", () => {
    const lines = buildGroupInvoiceLines({
      dropOff: {
        id: D,
        groupId: G,
        droppedOffOn: new Date("2026-12-01T12:00:00Z"),
        pickedUpOn: undefined,
        pickUpOn: new Date("2026-12-10T12:00:00Z"),
        animalIds: [A, B],
        cows: [{ animalId: A, pickedUpOn: new Date("2026-12-05T12:00:00Z") }],
      },
      cows: [
        { id: A, label: "Green 75" },
        { id: B, label: "Blue 12" },
      ],
      steps: [],
      breedings: [],
      semen: [],
      asOf: new Date("2026-12-20T12:00:00Z"),
    });
    const yardage = lines.filter((line) => line.item === "Yardage-Cow");
    expect(yardage.map((line) => line.description)).toEqual([
      expect.stringContaining("Green 75"),
      expect.stringContaining("Blue 12"),
    ]);
    // Dec 1 to Dec 5 is five days for her; Dec 1 to Dec 10 is ten for the other.
    expect(yardage.map((line) => line.quantity)).toEqual([5, 10]);
  });
});
