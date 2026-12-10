import { describe, expect, it } from "vitest";

import type { Animal, FeedingPlan, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";
import type { CattleClass } from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";

import { cattlePens } from "../lib/cattle-pens.js";

/**
 * The herd by pen (Eli, 2026-12-01).
 *
 * Show calves share a pen with the other heifers but eat their own mix, so a
 * pen must list both rations; a cow who has left the pen, or the place, is
 * not in it; and nobody on the place goes unlisted.
 */

const P = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const HEIFER_PEN = "01ARZ3NDEKTSV4RRFFQ69G5HZ1" as Ulid;
const COW_LOT = "01ARZ3NDEKTSV4RRFFQ69G5HZ2" as Ulid;
const HAY = "01ARZ3NDEKTSV4RRFFQ69G5HF1" as Ulid;
const MIX = "01ARZ3NDEKTSV4RRFFQ69G5HF2" as Ulid;
const D = new Date("2026-12-01T08:00:00");

const cow = (id: string, name: string | undefined, tag: string | undefined, status = "active") =>
  ({
    id: id as Ulid,
    propertyId: P,
    species: "cattle",
    status,
    ...(name === undefined ? {} : { name }),
    ...(tag === undefined ? {} : { tagNumber: tag }),
  }) as unknown as Animal;

const ANDROMEDA = cow("01ARZ3NDEKTSV4RRFFQ69G5HA1", "Andromeda", "6001A");
const VEGA = cow("01ARZ3NDEKTSV4RRFFQ69G5HA2", "Vega", "6010A");
const NOTAG = cow("01ARZ3NDEKTSV4RRFFQ69G5HA3", undefined, "512");
const OLD = cow("01ARZ3NDEKTSV4RRFFQ69G5HA4", "Gone", "1", "sold");
const LOOSE = cow("01ARZ3NDEKTSV4RRFFQ69G5HA5", "Wanderer", undefined);

const ZONES = [
  { id: HEIFER_PEN, name: "Heifer pen" },
  { id: COW_LOT, name: "Cow lot" },
] as unknown as Zone[];

const at = (animal: Animal, zoneId: Ulid, ended = false) =>
  ({
    id: `${animal.id}Z` as Ulid,
    animalId: animal.id,
    zoneId,
    periodFrom: D,
    ...(ended ? { periodTo: D } : {}),
  }) as unknown as ZoneAssignment;

const plan = (name: string, animalIds: Ulid[], feed: Ulid, zone?: Ulid) =>
  ({
    id: `01ARZ3NDEKTSV4RRFFQ69G5HQ${name.length}` as Ulid,
    name,
    species: "cattle",
    animalIds,
    flockIds: [],
    portion: "each",
    active: true,
    ...(zone === undefined ? {} : { placeZoneId: zone }),
    lines: [
      {
        feedTypeId: feed,
        amount: { amount: 8, unit: "lb" },
        frequency: "twice_daily",
        timeOfDay: "morning",
      },
    ],
  }) as unknown as FeedingPlan;

const FEEDS = [
  { id: HAY, name: "Coastal hay" },
  { id: MIX, name: "Show mix" },
] as unknown as FeedType[];

const pens = () =>
  cattlePens({
    animals: [ANDROMEDA, VEGA, NOTAG, OLD, LOOSE],
    zones: ZONES,
    assignments: [
      at(ANDROMEDA, HEIFER_PEN),
      at(VEGA, HEIFER_PEN),
      at(NOTAG, COW_LOT),
      at(NOTAG, HEIFER_PEN, true),
      at(OLD, COW_LOT),
    ],
    plans: [plan("Heifers", [VEGA.id], HAY, HEIFER_PEN), plan("Show heifers", [ANDROMEDA.id], MIX)],
    feeds: FEEDS,
    classOf: (animal) => (animal.id === NOTAG.id ? "cow" : "heifer") as CattleClass,
  });

describe("cattlePens", () => {
  it("lists each pen with whoever is in it now, by Name Tag", () => {
    const result = pens();
    expect(result.map((pen) => pen.name)).toEqual(["Cow lot", "Heifer pen", "Not in a pen"]);
    expect(result[1]?.animals.map((animal) => animal.label)).toEqual([
      "Andromeda 6001A",
      "Vega 6010A",
    ]);
    expect(result[0]?.animals.map((animal) => animal.label)).toEqual(["512"]);
  });

  it("counts the pen by class", () => {
    expect(pens()[1]?.makeup).toBe("2 heifers");
    expect(pens()[0]?.makeup).toBe("1 cow");
  });

  it("shows both rations in a pen the show calves share", () => {
    const heifers = pens()[1];
    expect(heifers?.feeding.map((feeding) => feeding.name)).toEqual(["Heifers", "Show heifers"]);
    expect(heifers?.feeding[1]?.lines[0]).toContain("Show mix");
  });

  it("gives each pen its own head from a plan that feeds cattle in two pens", () => {
    const result = cattlePens({
      animals: [ANDROMEDA, VEGA, NOTAG],
      zones: ZONES,
      assignments: [at(ANDROMEDA, HEIFER_PEN), at(VEGA, HEIFER_PEN), at(NOTAG, COW_LOT)],
      plans: [plan("Three head", [ANDROMEDA.id, VEGA.id, NOTAG.id], HAY)],
      feeds: FEEDS,
      classOf: (animal) => (animal.id === NOTAG.id ? "cow" : "heifer") as CattleClass,
    });
    expect(result[0]?.feeding[0]?.head).toBe(1);
    expect(result[1]?.feeding[0]?.head).toBe(2);
  });

  it("leaves nobody out: cattle in no pen get a card of their own", () => {
    const loose = pens().at(-1);
    expect(loose?.zone).toBeUndefined();
    expect(loose?.animals.map((animal) => animal.label)).toEqual(["Wanderer"]);
  });
});
