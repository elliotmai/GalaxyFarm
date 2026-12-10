import { describe, expect, it } from "vitest";

import type { Animal, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";

import type { FeedRoomTime } from "../lib/feed-room.js";
import { feedStatus, penStatus } from "../lib/kiosk-board-status.js";

/**
 * The one line each kiosk board tile shows on the picker (Pens, Feed).
 */

const NOW = new Date("2026-12-07T09:00:00");
const EARLIER = new Date("2026-12-01T00:00:00");
const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${n}` as Ulid;

const ZONES = [
  { id: id(1), name: "North", active: true },
  { id: id(2), name: "South", active: true },
  { id: id(3), name: "Old lot", active: false },
] as unknown as Zone[];

const ANIMALS = [
  { id: id(10), status: "active", species: "cattle" },
  { id: id(11), status: "active", species: "cattle" },
  { id: id(12), status: "sold", species: "cattle" },
] as unknown as Animal[];

const at = (animalId: Ulid, zoneId: Ulid) =>
  ({
    id: `${animalId}-${zoneId}`,
    animalId,
    zoneId,
    periodFrom: EARLIER,
  }) as unknown as ZoneAssignment;

describe("the Pen Board's tile line", () => {
  it("counts the active pens that hold an animal on the farm today", () => {
    const status = penStatus({
      zones: ZONES,
      assignments: [at(id(10), id(1)), at(id(11), id(1))],
      animals: ANIMALS,
      now: NOW,
    });
    expect(status).toEqual({ kind: "info", text: "1 of 2 pens in use" });
  });

  it("does not count an animal that has left the farm, nor an inactive pen", () => {
    const status = penStatus({
      zones: ZONES,
      assignments: [at(id(12), id(1)), at(id(11), id(3))],
      animals: ANIMALS,
      now: NOW,
    });
    expect(status).toEqual({ kind: "info", text: "0 of 2 pens in use" });
  });

  it("counts a pen only while its placement is open today", () => {
    const ended = {
      ...at(id(10), id(2)),
      periodTo: new Date("2026-12-05T00:00:00"),
    } as unknown as ZoneAssignment;
    expect(penStatus({ zones: ZONES, assignments: [ended], animals: ANIMALS, now: NOW })).toEqual({
      kind: "info",
      text: "0 of 2 pens in use",
    });
  });

  it("shows nothing when there are no pens to count", () => {
    expect(penStatus({ zones: [], assignments: [], animals: ANIMALS, now: NOW })).toBeUndefined();
  });
});

describe("the Feed Room's tile line", () => {
  const stop = (done: boolean) =>
    ({ id: `s${done}`, done }) as unknown as FeedRoomTime["stops"][number];
  const times = (...stops: boolean[]): FeedRoomTime[] => [
    {
      timeOfDay: "morning",
      label: "Morning",
      totals: [],
      stops: stops.map(stop),
    } as unknown as FeedRoomTime,
  ];

  it("counts the stops still to feed, out of the day's total", () => {
    expect(feedStatus(times(true, false, false))).toEqual({
      kind: "due",
      text: "2 of 3 to feed",
    });
  });

  it("says so once everyone is fed", () => {
    expect(feedStatus(times(true, true))).toEqual({ kind: "done", text: "Everyone is fed" });
  });

  it("shows nothing when no plan feeds today", () => {
    expect(feedStatus(times())).toBeUndefined();
  });
});
