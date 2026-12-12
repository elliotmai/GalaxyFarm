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
  // Ticked in December 2026, before GnRH had a tick of its own: the CIDR-in
  // tick stands for the shot given with it, as these invoices were billed.
  const steps = ids.flatMap((animalId) => [
    { groupId: "01GROUP", animalId, step: "cidr_in" as const, doneAt: at("2026-12-02") },
    { groupId: "01GROUP", animalId, step: "lutalyse" as const, doneAt: at("2026-12-09") },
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

/**
 * Build step 3 (AI-R8, AI-R20): every line comes from something logged. GnRH
 * is billed from its own tick, and what the health log says the cows were
 * given while they were here is on the bill too.
 */
describe("a bill built from the log", () => {
  const A = "01ARZ3NDEKTSV4RRFFQ69G5BA1" as Ulid;
  const B = "01ARZ3NDEKTSV4RRFFQ69G5BA2" as Ulid;
  const C = "01ARZ3NDEKTSV4RRFFQ69G5BA3" as Ulid;
  const G = "01ARZ3NDEKTSV4RRFFQ69G5BG1" as Ulid;
  const dropOff = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5BD1" as Ulid,
    groupId: G,
    droppedOffOn: at("2027-03-03"),
    pickedUpOn: at("2027-03-20"),
    animalIds: [A, B],
    service: "full" as const,
  };
  const cows = [
    { id: A, label: "Green 75" },
    { id: B, label: "Blue 12" },
  ];
  const tick = (animalId: Ulid, step: "cidr_in" | "gnrh" | "cidr_out" | "lutalyse") => ({
    groupId: G,
    animalId,
    step,
    doneAt: at("2027-03-03"),
  });
  const ai = (damId: Ulid, extra: Record<string, unknown> = {}) => ({
    damId,
    date: at("2027-03-13"),
    groupId: G,
    method: "AI" as const,
    sireName: "Night Shift",
    ...extra,
  });
  const build = (over: Record<string, unknown> = {}) =>
    buildGroupInvoiceLines({
      dropOff,
      cows,
      steps: [],
      breedings: [],
      semen: [],
      asOf: at("2027-03-21"),
      ...over,
    } as never);
  const item = (lines: ReturnType<typeof build>, name: string) =>
    lines.filter((line) => line.item === name);

  it("bills a Cystorelin for each GnRH ticked and each A.I.", () => {
    const lines = build({
      steps: [tick(A, "cidr_in"), tick(A, "gnrh"), tick(B, "cidr_in"), tick(B, "gnrh")],
      breedings: [ai(A)],
    });
    expect(item(lines, "Cystorelin")[0]).toMatchObject({
      quantity: 3,
      unitCents: 700,
      description: "Given when CIDRs inserted, and at time of A.I.",
    });
    expect(item(lines, "Cystorelin")[0]?.check).toBeUndefined();
  });

  it("does not bill a shot nobody ticked, and says so on the line", () => {
    const lines = build({
      steps: [tick(A, "cidr_in"), tick(A, "gnrh"), tick(B, "cidr_in")],
      breedings: [ai(A)],
    });
    const line = item(lines, "Cystorelin")[0];
    expect(line?.quantity).toBe(2);
    expect(line?.check).toBe(
      "1 CIDR went in with no GnRH marked, so that shot is not counted. Mark GnRH on the group, or change the quantity.",
    );
    expect(item(lines, "CIDR")[0]?.quantity).toBe(2);
  });

  it("keeps the line, at nothing, when CIDRs went in and no shot at all is ticked", () => {
    const line = item(build({ steps: [tick(A, "cidr_in"), tick(B, "cidr_in")] }), "Cystorelin")[0];
    expect(line?.quantity).toBe(0);
    expect(line?.check).toContain("2 CIDRs went in with no GnRH marked, so those shots are");
  });

  it("counts one shot for a cow whose GnRH was ticked twice", () => {
    const lines = build({ steps: [tick(A, "cidr_in"), tick(A, "gnrh"), tick(A, "gnrh")] });
    expect(item(lines, "Cystorelin")[0]?.quantity).toBe(1);
  });

  it("leaves the day-0 shot off when the owner puts the CIDRs in at home", () => {
    const lines = buildGroupInvoiceLines({
      dropOff: { ...dropOff, service: "own_cidr" },
      cows,
      // Ticks that should not be there: the owner did these.
      steps: [tick(A, "cidr_in"), tick(A, "gnrh")],
      breedings: [ai(A)],
      semen: [],
      asOf: at("2027-03-21"),
    } as never);
    expect(item(lines, "CIDR")).toEqual([]);
    expect(item(lines, "Cystorelin")[0]).toMatchObject({
      quantity: 1,
      description: "Given at time of A.I.",
    });
  });

  it("adds what the health log says they were given here, a line for each product and day", () => {
    const health = [
      { animalId: A, type: "deworming", date: at("2027-03-05"), product: "Ivermectin pour-on" },
      { animalId: B, type: "deworming", date: at("2027-03-05"), product: "Ivermectin pour-on" },
      { animalId: A, type: "vaccination", date: at("2027-03-06"), product: "Vision 7-way" },
      { animalId: B, type: "treatment", date: at("2027-03-08"), product: "Draxxin" },
    ];
    const lines = build({ health });
    expect(item(lines, "Wormer")[0]).toMatchObject({
      quantity: 2,
      unitCents: 400,
      description: "Ivermectin pour-on on 3/5/27: Green 75, Blue 12",
      check: "From the health log. Check the price.",
    });
    expect(item(lines, "7-Way Vaccination")[0]).toMatchObject({
      quantity: 1,
      unitCents: 500,
      description: "Vision 7-way on 3/6/27: Green 75",
    });
    expect(item(lines, "Other Services")[0]).toMatchObject({
      quantity: 1,
      unitCents: 0,
      description: "Draxxin on 3/8/27: Blue 12",
      check: "From the health log, with no price. Price it, or delete the line.",
    });
  });

  it("leaves out an exam, a deleted entry, another owner's cow and anything outside the stay", () => {
    const health = [
      { animalId: A, type: "exam", date: at("2027-03-05"), product: "Looked at her foot" },
      {
        animalId: A,
        type: "deworming",
        date: at("2027-03-05"),
        product: "Ivermectin",
        deletedAt: at("2027-03-06"),
      },
      { animalId: C, type: "deworming", date: at("2027-03-05"), product: "Ivermectin" },
      { animalId: A, type: "deworming", date: at("2027-03-02"), product: "Before she came" },
      { animalId: A, type: "deworming", date: at("2027-03-21"), product: "After she left" },
    ];
    const lines = build({ health });
    expect(lines.map((line) => line.item)).toEqual(["Yardage-Cow", "Loyal Customer Discount"]);
  });

  it("counts the day she came and the day she left as days she was here", () => {
    const health = [
      { animalId: A, type: "deworming", date: at("2027-03-03"), product: "On the way in" },
      { animalId: B, type: "deworming", date: at("2027-03-20"), product: "On the way out" },
    ];
    expect(item(build({ health }), "Wormer").map((line) => line.description)).toEqual([
      "On the way in on 3/3/27: Green 75",
      "On the way out on 3/20/27: Blue 12",
    ]);
  });

  it("does not bill a synch drug twice when it is also in the health log", () => {
    const health = [
      { animalId: A, type: "treatment", date: at("2027-03-10"), product: "Lutalyse" },
      { animalId: A, type: "treatment", date: at("2027-03-03"), product: "Cystorelin (GnRH)" },
      { animalId: A, type: "treatment", date: at("2027-03-03"), product: "Eazi-Breed CIDR" },
    ];
    expect(item(build({ health }), "Other Services")).toEqual([]);
  });

  it("names a treatment with no product by its kind", () => {
    const health = [{ animalId: A, type: "vaccination", date: at("2027-03-05") }];
    expect(item(build({ health }), "Other Services")[0]?.description).toBe(
      "Vaccination on 3/5/27: Green 75",
    );
  });

  it("bills a blood sample for each pregnancy test by blood", () => {
    const lines = build({
      breedings: [
        ai(A, { pregCheck: { date: at("2027-04-12"), method: "blood", result: "pregnant" } }),
        ai(B, { pregCheck: { date: at("2027-04-12"), method: "ultrasound", result: "open" } }),
      ],
    });
    expect(item(lines, "Blood sample")[0]).toMatchObject({
      quantity: 1,
      unitCents: 550,
      description: "Pregnancy test by blood: Green 75",
      check: "Add a Blood shipping line if the samples were mailed.",
    });
  });

  it("puts the lines in the order the farm reads them", () => {
    const lines = build({
      steps: [tick(A, "cidr_in"), tick(A, "gnrh"), tick(A, "cidr_out"), tick(A, "lutalyse")],
      breedings: [
        ai(A, { pregCheck: { date: at("2027-04-12"), method: "blood", result: "pregnant" } }),
      ],
      health: [{ animalId: A, type: "deworming", date: at("2027-03-05"), product: "Ivermectin" }],
    });
    expect(lines.map((line) => line.item)).toEqual([
      "Yardage-Cow",
      "CIDR",
      "Cystorelin",
      "Lutalyse",
      "A.I Service",
      "Wormer",
      "Blood sample",
      "Loyal Customer Discount",
    ]);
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
