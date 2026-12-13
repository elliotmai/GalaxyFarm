import { describe, expect, it } from "vitest";

import type { Animal, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";

import { LEFT_THE_FARM, NO_PLACE, groupByPlace, placeTitle } from "../lib/herd-places.js";
import { OWNER_SWATCHES, ownerSwatches } from "../lib/owner-color.js";

/**
 * The herd by where it stands, and the color on a customer's tag (look K3).
 * Made-up places, animals and owners only.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5${String(n).padStart(3, "0")}` as Ulid;

function zone(n: number, name: string, fields: Partial<Zone> = {}): Zone {
  return {
    id: id(n),
    propertyId: id(1),
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    name,
    type: "pasture",
    indoor: false,
    baselineSafetyLevel: 1,
    waterSourceIds: [],
    resting: false,
    active: true,
    ...fields,
  } as Zone;
}

function placed(n: number, animalId: Ulid, zoneId: Ulid, fields: Partial<ZoneAssignment> = {}) {
  return {
    id: id(n),
    propertyId: id(1),
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    animalId,
    zoneId,
    slot: "outside",
    periodFrom: new Date("2026-01-02"),
    ...fields,
  } as ZoneAssignment;
}

const cow = (n: number, status: Animal["status"] = "active") => ({ id: id(n), status });

const NORTH = zone(10, "North pasture");
const BARN = zone(11, "Barn", { type: "barn", indoor: true });
const STALL = zone(12, "Stall 3", { type: "stall", indoor: true, parentZoneId: BARN.id });
const LEASE = zone(13, "Aldo lease", { type: "off_site" });
const ZONES = [STALL, LEASE, NORTH, BARN];

describe("the herd by place", () => {
  it("puts a cow under her pasture, not the stall she is shut in tonight", () => {
    const groups = groupByPlace([cow(20)], ZONES, [
      placed(30, id(20), STALL.id, { slot: "inside" }),
      placed(31, id(20), NORTH.id),
    ]);
    expect(groups.map((group) => [group.title, group.animals.length])).toEqual([
      ["North pasture", 1],
    ]);
  });

  it("uses the stall when she has no pen or pasture, and says which barn", () => {
    const groups = groupByPlace([cow(20)], ZONES, [
      placed(30, id(20), STALL.id, { slot: "inside" }),
    ]);
    expect(groups.map((group) => group.title)).toEqual(["Barn, Stall 3"]);
    expect(placeTitle(zone(14, "Barn stall 4", { parentZoneId: BARN.id }), ZONES)).toBe(
      "Barn stall 4",
    );
  });

  it("orders places on the property, then off it, then no place, then gone", () => {
    const groups = groupByPlace([cow(20), cow(21), cow(22), cow(23, "sold"), cow(24)], ZONES, [
      placed(30, id(20), LEASE.id),
      placed(31, id(21), NORTH.id),
      // A move that has ended, and a place that no longer exists, place nobody.
      placed(32, id(22), NORTH.id, { periodTo: new Date("2026-02-01") }),
      placed(33, id(24), id(99)),
      // One who has left is under "Left the farm" whatever is still open for her.
      placed(34, id(23), NORTH.id),
    ]);
    expect(groups.map((group) => [group.title, group.animals.map((animal) => animal.id)])).toEqual([
      ["North pasture", [id(21)]],
      ["Aldo lease", [id(20)]],
      [NO_PLACE, [id(22), id(24)]],
      [LEFT_THE_FARM, [id(23)]],
    ]);
  });

  it("keeps the order the animals came in", () => {
    const groups = groupByPlace(
      [cow(22), cow(20), cow(21)],
      ZONES,
      [20, 21, 22].map((n) => placed(30 + n, id(n), NORTH.id)),
    );
    expect(groups[0]?.animals.map((animal) => animal.id)).toEqual([id(22), id(20), id(21)]);
  });
});

/** WCAG relative luminance of a #RRGGBB color. */
function luminance(hex: string): number {
  const channel = (at: number) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

describe("an owner's color", () => {
  it("is the same for the same owner, and different for owners here together", () => {
    const owners = Array.from({ length: OWNER_SWATCHES.length }, (_, n) => id(40 + n));
    const colors = ownerSwatches(owners);
    expect(new Set([...colors.values()].map((swatch) => swatch.bg)).size).toBe(owners.length);
    expect(ownerSwatches([...owners].reverse()).get(owners[3] as Ulid)).toEqual(
      colors.get(owners[3] as Ulid),
    );
    expect(ownerSwatches([owners[0] as Ulid]).get(owners[0] as Ulid)).toEqual(
      colors.get(owners[0] as Ulid),
    );
  });

  it("repeats colors past eight owners and still gives everyone one", () => {
    const owners = Array.from({ length: 11 }, (_, n) => id(40 + n));
    expect(ownerSwatches(owners).size).toBe(11);
  });

  it("reads in white on every color", () => {
    for (const swatch of OWNER_SWATCHES) {
      const ratio = (luminance(swatch.ink) + 0.05) / (luminance(swatch.bg) + 0.05);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });
});
