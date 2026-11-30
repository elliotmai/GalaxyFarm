import { describe, expect, it } from "vitest";

import type { Animal, FeedingPlan, FeedingPlanLine, Ulid, Zone } from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

import { feedingChoreText, feedingChoresFor } from "../lib/feeding-chores.js";
import {
  cachedZntHerd,
  herdFromDocs,
  isLinkedTripKey,
  parseLink,
  rememberZntHerd,
  tripPounds,
  zntFeedingId,
  zntHerdPlan,
  type ZntHerd,
} from "../lib/znt-herd.js";
import { zntConfig } from "../lib/znt-store.js";

/**
 * ZNT's breeding herd as a feeding on this farm.
 *
 * The rule from the farm: every adult head in the pasture gets 5 lb of cubes;
 * the breeding cattle get a feed chore, and the farm's own cattle share it
 * when they are fed at the same time, or have their own when they are not.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const PASTURE = "01ARZ3NDEKTSV4RRFFQ69G5FZ1" as Ulid;
const CUBES = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const COW_A = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const COW_B = "01ARZ3NDEKTSV4RRFFQ69G5FA2" as Ulid;
const DATE = new Date("2026-12-11T12:00:00");

const ZONES = [{ id: PASTURE, name: "Big pasture" }] as unknown as Zone[];
const FEEDS = [
  { id: CUBES, name: "Range cubes", unit: "bag", estWeightLbPerUnit: 50 },
] as unknown as FeedType[];
const ANIMALS = [
  { id: COW_A, status: "active" },
  { id: COW_B, status: "active" },
] as unknown as Animal[];
const TEXT = feedingChoreText({ zones: ZONES, feeds: FEEDS });

const docs = [
  { collection: "groups", id: "znt", data: { isZNTGroup: true } },
  { collection: "groups", id: "butch", data: { ownerName: "Butch" } },
  { collection: "cattle", id: "1", data: { groupId: "butch" } },
  { collection: "cattle", id: "2", data: { groupId: "butch" } },
  { collection: "cattle", id: "3", data: { groupId: "butch", pickedUp: true } },
  { collection: "cattle", id: "4", data: { groupId: "znt" } },
  { collection: "purchases", id: "p", data: { type: "cubes", quantity: 10 } },
  { collection: "purchases", id: "h", data: { type: "hay", quantity: 4 } },
  { collection: "cubesRecords", id: "c", data: { amount: 50, unit: "lbs" } },
  {
    collection: "settings",
    id: "galaxyfarm",
    data: { zoneId: PASTURE, feedTypeId: CUBES, timeOfDay: "evening" },
  },
];

const herd: ZntHerd = herdFromDocs(docs, DATE);

function residents(timeOfDay: FeedingPlanLine["timeOfDay"]): FeedingPlan {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5FQ1" as Ulid,
    propertyId: PROPERTY,
    createdAt: DATE,
    updatedAt: DATE,
    name: "Our cows",
    species: "cattle",
    animalIds: [COW_A, COW_B],
    flockIds: [],
    portion: "each",
    placeZoneId: PASTURE,
    lines: [
      { feedTypeId: CUBES, amount: { amount: 5, unit: "lb" }, frequency: "once_daily", timeOfDay },
    ],
    active: true,
  };
}

describe("the herd as ZNT records it", () => {
  it("counts client cattle on the place, not ZNT's own or those picked up", () => {
    expect(herd.breedingHead).toBe(2);
  });

  it("works out bags of cubes on hand from bought minus fed", () => {
    expect(herd.onHandBags).toBe(9);
  });

  it("reads the link, and refuses a half-filled one", () => {
    expect(herd.link).toEqual({ zoneId: PASTURE, feedTypeId: CUBES, timeOfDay: "evening" });
    expect(parseLink({ zoneId: PASTURE, timeOfDay: "evening" })).toBeUndefined();
    expect(parseLink({ zoneId: PASTURE, feedTypeId: CUBES, timeOfDay: "dusk" })).toBeUndefined();
  });
});

describe("the feed chore", () => {
  it("is 5 lb a head as one total in the pasture", () => {
    const plan = zntHerdPlan(herd, PROPERTY);
    expect(plan?.lines[0]?.amount).toEqual({ amount: 10, unit: "lb" });
    expect(plan?.placeZoneId).toBe(PASTURE);
    expect(zntHerdPlan({ ...herd, breedingHead: 0 }, PROPERTY)).toBeUndefined();
    expect(zntHerdPlan({ ...herd, link: undefined }, PROPERTY)).toBeUndefined();
  });

  it("shares one chore with the farm's own cattle fed there at the same time", () => {
    const entries = feedingChoresFor([residents("evening")], TEXT, DATE, DATE, herd);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toContain("Our cows");
    expect(entries[0]?.title).toContain("Breeding cattle (2 head, from ZNT)");
    expect(isLinkedTripKey(entries[0]?.id, herd.link!)).toBe(true);
  });

  it("is its own chore when the farm's cattle are fed at another time", () => {
    const entries = feedingChoresFor([residents("morning")], TEXT, DATE, DATE, herd);
    expect(entries).toHaveLength(2);
  });

  it("adds nothing when the farm is not linked, or the browser's copy is for another property", () => {
    rememberZntHerd(PROPERTY, herd);
    expect(cachedZntHerd(PROPERTY)).toBe(herd);
    expect(cachedZntHerd("01ARZ3NDEKTSV4RRFFQ69G5FP2")).toBeUndefined();
    expect(feedingChoresFor([residents("evening")], TEXT, DATE, DATE)).toHaveLength(1);
    expect(feedingChoresFor([residents("evening")], TEXT, DATE, DATE, undefined)).toHaveLength(1);
  });
});

describe("what a tick records in ZNT", () => {
  it("is every pound of the cubes that went out on that trip, and every head fed", () => {
    expect(
      tripPounds({
        plans: [residents("evening")],
        herd,
        feeds: FEEDS,
        animals: ANIMALS,
        date: DATE,
      }),
    ).toEqual({
      lbs: 20,
      head: 4,
    });
  });

  it("is only the breeding herd when the farm's cattle are fed at another time", () => {
    expect(
      tripPounds({
        plans: [residents("morning")],
        herd,
        feeds: FEEDS,
        animals: ANIMALS,
        date: DATE,
      }),
    ).toEqual({
      lbs: 10,
      head: 2,
    });
  });

  it("is keyed by the chore, so a retry never doubles it", () => {
    expect(zntFeedingId("feeding:zone:x:evening:2026-12-11")).toBe(
      "gf-feeding:zone:x:evening:2026-12-11",
    );
  });
});

describe("the connection setting", () => {
  it("is off unless it is a Postgres URL", () => {
    expect(zntConfig({})).toBeUndefined();
    expect(zntConfig({ HIVE_ZNT_DATABASE_URL: "nope" })).toBeUndefined();
    expect(zntConfig({ HIVE_ZNT_DATABASE_URL: "postgres://u:p@h/db" })?.propertyId).toBeUndefined();
  });
});
