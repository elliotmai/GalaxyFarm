import { describe, expect, it } from "vitest";

import { dayKey, type Ulid } from "@galaxy-farm/core";

import {
  bedAreaSqFt,
  bedSchema,
  cropSchema,
  isStaleSeed,
  seedInventorySchema,
  varietySchema,
} from "../src/domain/beds.js";
import {
  DEFAULT_ROTATION_YEARS,
  LOW_ACID_SOURCES,
  expectedHarvestDate,
  gardenCareLogSchema,
  harvestAllowedFrom,
  harvestHold,
  harvestLogSchema,
  heldOn,
  type GardenCareLog,
  plantingSchema,
  preservationLogSchema,
  rotationWarning,
  totalHarvest,
} from "../src/domain/planting.js";
import {
  frostDatesFor,
  isInGrowingSeason,
  plannedPlantingSchema,
  plantingToActual,
  plantingWindows,
  seasonPlanSchema,
  type PlannedPlanting,
} from "../src/domain/season-plan.js";

/** The garden (spec §5.5, Phase 3). */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const AT = new Date("2027-03-01T12:00:00Z");
const base = { propertyId: id(0), createdAt: AT, updatedAt: AT };

describe("beds and crops", () => {
  const bed = {
    id: id(1),
    ...base,
    zoneId: id(90),
    name: "Bed 1",
    type: "raised_bed" as const,
    lengthFt: 8,
    widthFt: 4,
    active: true,
  };

  it("accepts a bed and computes its area", () => {
    expect(bedSchema.safeParse(bed).success).toBe(true);
    expect(bedAreaSqFt(bed)).toBe(32);
  });

  it("says nothing about the area of a bed with no dimensions", () => {
    expect(bedAreaSqFt({ lengthFt: 8 })).toBeUndefined();
  });

  it("does not demand a botanical family on a crop — it is inferred from the name", () => {
    // The family is still what rotation runs on (tomatoes and peppers are both
    // nightshades), but nobody is asked to know it: `cropFamily` works it out.
    const crop = { id: id(2), ...base, name: "Tomato" };
    expect(cropSchema.safeParse(crop).success).toBe(true);
    expect(cropSchema.safeParse({ ...crop, family: "Solanaceae" }).success).toBe(true);
    expect(cropSchema.safeParse({ ...crop, name: "" }).success).toBe(false);
  });

  it("accepts a variety with nothing but a name", () => {
    const variety = { id: id(3), ...base, cropId: id(2), name: "Cherokee Purple" };
    expect(varietySchema.safeParse(variety).success).toBe(true);
  });
});

describe("isStaleSeed", () => {
  it("flags seed more than two seasons past its year", () => {
    // Not an expiry — most seed keeps far longer than the packet says. Worth
    // testing germination before committing a bed to it.
    expect(isStaleSeed({ packedForYear: 2024 }, AT)).toBe(true);
    expect(isStaleSeed({ packedForYear: 2025 }, AT)).toBe(false);
  });

  it("says nothing about seed with no year on it", () => {
    expect(isStaleSeed({}, AT)).toBe(false);
  });

  it("accepts an empty packet, since zero is a real count", () => {
    const seed = { id: id(4), ...base, varietyId: id(3), quantity: 0, unit: "packet" as const };
    expect(seedInventorySchema.safeParse(seed).success).toBe(true);
  });

  it("accepts a packet nobody has counted", () => {
    const seed = { id: id(4), ...base, varietyId: id(3), unit: "packet" as const };
    expect(seedInventorySchema.safeParse(seed).success).toBe(true);
    expect(seedInventorySchema.safeParse({ ...seed, quantity: -1 }).success).toBe(false);
  });
});

describe("expectedHarvestDate", () => {
  it("counts from the day it went in the ground", () => {
    // Days to maturity on a packet is measured from transplant for a
    // transplanted crop; counting from the seed tray puts tomatoes six weeks
    // early.
    const planting = {
      method: "transplant" as const,
      indoorStartedOn: new Date("2027-02-01"),
      plantedOn: new Date("2027-04-15"),
    };

    expect(expectedHarvestDate(planting, { daysToMaturity: 80 })).toEqual(
      new Date("2027-07-04T00:00:00Z"),
    );
  });

  it("says nothing without a maturity figure", () => {
    expect(expectedHarvestDate({ method: "direct_sow", plantedOn: AT }, {})).toBeUndefined();
  });

  it("says nothing for a transplant still in the tray", () => {
    const planting = { method: "transplant" as const, indoorStartedOn: new Date("2027-02-01") };
    expect(expectedHarvestDate(planting, { daysToMaturity: 80 })).toBeUndefined();
  });
});

describe("plantingSchema", () => {
  it("refuses a transplant dated before it was started", () => {
    const planting = {
      id: id(10),
      ...base,
      bedId: id(1),
      varietyId: id(3),
      method: "transplant" as const,
      indoorStartedOn: new Date("2027-04-01"),
      plantedOn: new Date("2027-02-01"),
      status: "growing" as const,
    };

    expect(plantingSchema.safeParse(planting).success).toBe(false);
  });
});

describe("rotationWarning", () => {
  const history = [
    { bedId: id(1), family: "Solanaceae", plantedOn: new Date("2026-04-20") },
    { bedId: id(2), family: "Brassicaceae", plantedOn: new Date("2026-04-20") },
  ];

  it("warns when the same family returns too soon", () => {
    const warning = rotationWarning(id(1), "Solanaceae", history, AT);
    expect(warning?.yearsSince).toBeLessThan(DEFAULT_ROTATION_YEARS);
  });

  it("catches peppers following tomatoes, which share a family and not a name", () => {
    // The exact mistake rotation exists to prevent.
    expect(rotationWarning(id(1), "Solanaceae", history, AT)).toBeDefined();
  });

  it("stays quiet once the window has passed", () => {
    expect(rotationWarning(id(1), "Solanaceae", history, new Date("2030-03-01"))).toBeUndefined();
  });

  it("stays quiet about a different bed", () => {
    expect(rotationWarning(id(9), "Solanaceae", history, AT)).toBeUndefined();
  });

  it("stays quiet about a family never planted there", () => {
    expect(rotationWarning(id(1), "Cucurbitaceae", history, AT)).toBeUndefined();
  });
});

describe("harvest and preservation", () => {
  const harvest = {
    id: id(20),
    ...base,
    plantingId: id(10),
    harvestedOn: new Date("2027-07-10"),
    quantity: 6.5,
    unit: "lb" as const,
  };

  it("totals a planting's yield by unit", () => {
    const second = { ...harvest, id: id(21), quantity: 3.5 };
    expect(totalHarvest([harvest, second], id(10)).get("lb")).toBe(10);
  });

  it("keeps units apart rather than adding pounds to bunches", () => {
    const bunches = { ...harvest, id: id(22), quantity: 4, unit: "bunch" as const };
    const totals = totalHarvest([harvest, bunches], id(10));

    expect(totals.get("lb")).toBe(6.5);
    expect(totals.get("bunch")).toBe(4);
  });

  it("accepts a harvest and a jar", () => {
    expect(harvestLogSchema.safeParse(harvest).success).toBe(true);

    const jars = {
      id: id(30),
      ...base,
      label: "Tomato sauce",
      method: "canned" as const,
      quantity: 7,
      unit: "quart" as const,
      preservedOn: new Date("2027-07-12"),
    };
    expect(preservationLogSchema.safeParse(jars).success).toBe(true);
  });

  it("takes amounts as optional: a picking nobody weighed, a batch eaten to nothing", () => {
    const { quantity: _weight, ...unweighed } = harvest;
    expect(harvestLogSchema.safeParse(unweighed).success).toBe(true);
    expect(harvestLogSchema.safeParse({ ...harvest, quantity: 0 }).success).toBe(false);

    const batch = {
      id: id(31),
      ...base,
      label: "Salsa",
      method: "canned" as const,
      unit: "jar" as const,
      preservedOn: new Date("2027-07-12"),
    };
    expect(preservationLogSchema.safeParse(batch).success).toBe(true);
    expect(preservationLogSchema.safeParse({ ...batch, quantity: 0 }).success).toBe(true);
    expect(preservationLogSchema.safeParse({ ...batch, quantity: -2 }).success).toBe(false);
  });

  it("counts an unweighed picking towards no total", () => {
    const { quantity: _weight, ...unweighed } = harvest;
    const totals = totalHarvest([harvest, { ...unweighed, id: id(23) }], id(10));
    expect(totals.get("lb")).toBe(harvest.quantity);
  });

  it("refuses a care log attached to neither a bed nor a planting", () => {
    const log = {
      id: id(40),
      ...base,
      action: "weed" as const,
      performedOn: AT,
    };
    expect(gardenCareLogSchema.safeParse(log).success).toBe(false);
  });
});

// ---------------------------------------------------------------- season plan

const planned = (over: Partial<PlannedPlanting> = {}): PlannedPlanting => ({
  id: id(50),
  ...base,
  seasonPlanId: id(51),
  varietyId: id(3),
  method: "indoor_start",
  bedId: id(1),
  windowFrom: new Date("2027-03-05"),
  windowTo: new Date("2027-03-20"),
  planStatus: "open",
  ...over,
});

describe("plantingWindows", () => {
  it("raises a window opening inside the lead time", () => {
    expect(plantingWindows([planned()], AT, 7)).toHaveLength(1);
  });

  it("says whether it is open yet or still ahead", () => {
    expect(plantingWindows([planned()], AT, 7)[0]?.open).toBe(false);
    expect(plantingWindows([planned()], new Date("2027-03-10"), 7)[0]?.open).toBe(true);
  });

  it("flags one about to close", () => {
    expect(plantingWindows([planned()], new Date("2027-03-15"), 7)[0]?.closingSoon).toBe(true);
  });

  it("raises nothing for a plan already realized", () => {
    // §5.5: notifications fire for what is in the plan, not the seed catalog,
    // and a plan already acted on is no longer in it.
    expect(plantingWindows([planned({ planStatus: "realized" })], AT, 7)).toEqual([]);
  });

  it("raises nothing for a window that has already closed", () => {
    expect(plantingWindows([planned()], new Date("2027-04-01"), 7)).toEqual([]);
  });

  it("refuses a window that closes before it opens", () => {
    const backwards = { ...planned(), windowTo: new Date("2027-03-01") };
    expect(plannedPlantingSchema.safeParse(backwards).success).toBe(false);
  });
});

describe("plantingToActual", () => {
  it("turns the plan into a planting in one step", () => {
    const result = plantingToActual(planned({ method: "direct_sow" }), new Date("2027-03-08"));

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.draft.bedId).toBe(id(1));
      expect(result.draft.plantedOn).toEqual(new Date("2027-03-08"));
      expect(result.draft.status).toBe("growing");
    }
  });

  it("takes the bed supplied at planting time", () => {
    const result = plantingToActual(planned({ bedId: undefined }), AT, id(7));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.draft.bedId).toBe(id(7));
  });

  it("refuses a plan with no bed decided, for something going in the ground", () => {
    expect(plantingToActual(planned({ bedId: undefined, method: "transplant" }), AT).ok).toBe(
      false,
    );
  });

  it("starts a tray indoors without a bed, as a seedling rather than a planting", () => {
    const result = plantingToActual(
      planned({ bedId: undefined, method: "indoor_start" }),
      new Date("2027-01-21"),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.draft.status).toBe("started");
      expect(result.draft.indoorStartedOn).toEqual(new Date("2027-01-21"));
      expect(result.draft.plantedOn).toBeUndefined();
      expect(result.draft.bedId).toBeUndefined();
    }
  });

  it("refuses to realize a plan twice", () => {
    expect(plantingToActual(planned({ planStatus: "realized" }), AT).ok).toBe(false);
  });
});

describe("frostDatesFor", () => {
  it("knows Wise County's 8a", () => {
    // docs/property-layout.md flags 8a for confirmation against Fort Worth's
    // 8a/8b — this is the value it records.
    const dates = frostDatesFor("8a", 2027);

    expect(dates?.lastSpringFrost).toEqual(new Date("2027-03-25T12:00:00"));
    expect(dates?.firstFallFrost).toEqual(new Date("2027-11-10T12:00:00"));
    expect(dates?.growingDays).toBe(230);
  });

  it("carries every zone from 3a to 11b, and says nothing for one it does not", () => {
    expect(frostDatesFor("3b", 2027)?.lastSpringFrost).toEqual(new Date("2027-05-22T12:00:00"));
    expect(frostDatesFor("10b", 2027)).toBeDefined();
    expect(frostDatesFor("13a", 2027)).toBeUndefined();
    expect(frostDatesFor(undefined, 2027)).toBeUndefined();
  });

  it("takes the farm's own frost dates over the zone's", () => {
    const dates = frostDatesFor("8a", 2027, { lastFrost: "04-02", firstFrost: "11-01" });
    expect(dates?.lastSpringFrost).toEqual(new Date("2027-04-02T12:00:00"));
    expect(dates?.firstFallFrost).toEqual(new Date("2027-11-01T12:00:00"));
    // Own dates work without a zone, and a malformed one falls back.
    expect(
      frostDatesFor(undefined, 2027, { lastFrost: "04-02", firstFrost: "11-01" }),
    ).toBeDefined();
    expect(frostDatesFor("8a", 2027, { lastFrost: "April" })?.lastSpringFrost).toEqual(
      new Date("2027-03-25T12:00:00"),
    );
  });

  it("gates frost warnings to the growing season, per §6", () => {
    const dates = frostDatesFor("8a", 2027);

    expect(isInGrowingSeason(dates, new Date("2027-06-01"))).toBe(true);
    expect(isInGrowingSeason(dates, new Date("2027-01-15"))).toBe(false);
  });

  it("assumes the season is open when the zone is unknown", () => {
    // Warning about frost out of season is noise; missing a frost because the
    // zone was never set is a dead garden.
    expect(isInGrowingSeason(undefined, new Date("2027-01-15"))).toBe(true);
  });

  it("accepts a season plan", () => {
    const plan = { id: id(51), ...base, name: "2027", year: 2027, active: true };
    expect(seasonPlanSchema.safeParse(plan).success).toBe(true);
  });
});

describe("pre-harvest intervals (GARDEN-R7)", () => {
  const BED = id(1);
  const TOMATOES = { id: id(10), bedId: BED };
  const LETTUCE = { id: id(11), bedId: BED };

  const spray = (over: Partial<GardenCareLog> = {}): GardenCareLog => ({
    id: id(50),
    ...base,
    bedId: BED,
    plantingId: TOMATOES.id,
    action: "pest_treatment",
    performedOn: new Date("2027-06-07T12:00:00Z"),
    product: "Spinosad",
    rate: "2 oz per gallon",
    preHarvestDays: 7,
    ...over,
  });

  it("accepts a spray with its product, rate and interval, and manure as its own action", () => {
    expect(gardenCareLogSchema.safeParse(spray()).success).toBe(true);
    const manure = spray({
      id: id(51),
      plantingId: undefined,
      action: "manure",
      preHarvestDays: 120,
    });
    expect(gardenCareLogSchema.safeParse(manure).success).toBe(true);
  });

  it("refuses an interval that is not a whole number of days, or is negative", () => {
    expect(gardenCareLogSchema.safeParse(spray({ preHarvestDays: 2.5 })).success).toBe(false);
    expect(gardenCareLogSchema.safeParse(spray({ preHarvestDays: -1 })).success).toBe(false);
  });

  it("allows harvest on the day the interval runs out, counted in calendar days", () => {
    expect(dayKey(harvestAllowedFrom(spray()) as Date)).toBe("2027-06-14");
    // No interval typed: nothing is held, and nothing is guessed.
    expect(harvestAllowedFrom(spray({ preHarvestDays: undefined }))).toBeUndefined();
  });

  it("allows it the same day when the label says zero days", () => {
    const hold = harvestHold(TOMATOES, [spray({ preHarvestDays: 0 })]);
    expect(hold).toBeDefined();
    expect(heldOn(hold!, new Date("2027-06-07T12:00:00Z"))).toBe(false);
  });

  it("holds the planting that was sprayed, and not its neighbor in the same bed", () => {
    const care = [spray()];
    expect(harvestHold(TOMATOES, care)?.entry.id).toBe(id(50));
    expect(harvestHold(LETTUCE, care)).toBeUndefined();
  });

  it("holds everything in a bed for something spread on the bed itself", () => {
    const manure = spray({
      id: id(52),
      plantingId: undefined,
      action: "manure",
      preHarvestDays: 120,
    });
    expect(harvestHold(TOMATOES, [manure])?.entry.id).toBe(id(52));
    expect(harvestHold(LETTUCE, [manure])?.entry.id).toBe(id(52));
    // And nothing in another bed.
    expect(harvestHold({ id: id(12), bedId: id(2) }, [manure])).toBeUndefined();
  });

  it("takes the hold that runs longest, not the one logged last", () => {
    const manure = spray({
      id: id(53),
      plantingId: undefined,
      action: "manure",
      performedOn: new Date("2027-04-01T12:00:00Z"),
      preHarvestDays: 120,
    });
    const hold = harvestHold(TOMATOES, [manure, spray()]);
    expect(hold?.entry.id).toBe(id(53));
    expect(dayKey(hold!.allowedFrom)).toBe("2027-07-30");
  });

  it("holds a picking the day before, and lets it go on the day", () => {
    const hold = harvestHold(TOMATOES, [spray()]);
    expect(heldOn(hold!, new Date("2027-06-13T12:00:00Z"))).toBe(true);
    expect(heldOn(hold!, new Date("2027-06-14T12:00:00Z"))).toBe(false);
  });

  it("holds nothing picked before the day it went on", () => {
    const hold = harvestHold(TOMATOES, [spray()]);
    expect(heldOn(hold!, new Date("2027-06-06T12:00:00Z"))).toBe(false);
    expect(heldOn(hold!, new Date("2027-06-07T12:00:00Z"))).toBe(true);
    // A zero-day label holds nothing on any day.
    const none = harvestHold(TOMATOES, [spray({ preHarvestDays: 0 })]);
    expect(heldOn(none!, new Date("2027-06-06T12:00:00Z"))).toBe(false);
  });

  it("asked of a day, finds what holds that day and not a later spray that runs longer", () => {
    const early = spray({
      id: id(60),
      performedOn: new Date("2027-05-20T12:00:00Z"),
      preHarvestDays: 7,
    });
    const late = spray({ id: id(61), preHarvestDays: 30 });
    const care = [early, late];
    const on = (day: string) => harvestHold(TOMATOES, care, new Date(`${day}T12:00:00Z`));

    expect(on("2027-05-19")).toBeUndefined();
    expect(on("2027-05-24")?.entry.id).toBe(id(60));
    // Between the two: the first has run out and the second is not on yet.
    expect(on("2027-05-28")).toBeUndefined();
    expect(on("2027-06-10")?.entry.id).toBe(id(61));
    expect(on("2027-07-07")).toBeUndefined();
  });

  it("ignores care with no interval: watering holds nothing", () => {
    const watered = spray({ id: id(54), action: "water", preHarvestDays: undefined });
    expect(harvestHold(TOMATOES, [watered])).toBeUndefined();
  });
});

describe("jar lots and low-acid canning (GARDEN-R8, R19)", () => {
  const jars = {
    id: id(60),
    ...base,
    label: "Green beans",
    method: "canned" as const,
    quantity: 7,
    unit: "quart" as const,
    preservedOn: new Date("2027-07-12"),
  };

  it("carries a lot and the low-acid mark, both optional", () => {
    const marked = preservationLogSchema.safeParse({ ...jars, lot: "0712-A", lowAcid: true });
    expect(marked.success).toBe(true);
    expect(marked.data?.lot).toBe("0712-A");
    expect(marked.data?.lowAcid).toBe(true);
    expect(preservationLogSchema.safeParse(jars).data?.lowAcid).toBeUndefined();
  });

  it("refuses a lot longer than a lid can hold", () => {
    expect(preservationLogSchema.safeParse({ ...jars, lot: "x".repeat(61) }).success).toBe(false);
  });

  it("links out for the process times and stores none of them", () => {
    expect(LOW_ACID_SOURCES.length).toBeGreaterThan(0);
    for (const source of LOW_ACID_SOURCES) {
      expect(source.href).toMatch(/^https:\/\/[a-z.]+\.(edu|gov)\//);
      // A link and a name for it: no minutes, pounds or feet to go stale.
      expect(Object.keys(source).sort()).toEqual(["from", "href", "label"]);
      expect(`${source.label} ${source.from}`).not.toMatch(/[0-9]/);
    }
  });
});
