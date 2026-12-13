import { describe, expect, it } from "vitest";

import type {
  ChoreEntry,
  PastureCareLog,
  Task,
  Ulid,
  Zone,
  ZoneAssignment,
} from "@galaxy-farm/core";

import {
  emptySince,
  headLine,
  headOf,
  hereSince,
  planNumber,
  jobsHere,
  placeHistory,
  placeSections,
  planCounts,
  residentsByPlace,
  withInside,
  type Resident,
} from "../lib/places.js";
import { jobsByPlace, type PlaceContext } from "../lib/today-jobs.js";

/**
 * The Places tab and one place's page (look K4). Made-up places and animals only.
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

const OUTLINE = [
  { lat: 39.1, lng: -84.5 },
  { lat: 39.1, lng: -84.499 },
  { lat: 39.101, lng: -84.499 },
];

const NORTH = zone(10, "North", { type: "area" });
const EAST = zone(11, "East pasture", { parentZoneId: NORTH.id, boundary: OUTLINE });
const BARN = zone(12, "Barn", { type: "barn", indoor: true, boundary: OUTLINE });
const STALL_2 = zone(13, "Stall 2", { type: "stall", indoor: true, parentZoneId: BARN.id });
const STALL_10 = zone(14, "Stall 10", { type: "stall", indoor: true, parentZoneId: BARN.id });
const COOP = zone(15, "Coop", { type: "coop" });
const LEASE = zone(16, "Aldo lease", { type: "off_site" });
const OLD = zone(17, "Old lot", { active: false });
const ZONES = [LEASE, STALL_10, COOP, OLD, STALL_2, BARN, EAST, NORTH];

function resident(n: number, fields: Partial<Resident> = {}): Resident {
  return {
    id: id(n),
    group: "cattle",
    selectable: true,
    badge: undefined,
    onFarm: true,
    outside: undefined,
    inside: undefined,
    ...fields,
  };
}

function placed(n: number, animal: number, zoneId: Ulid, fields: Partial<ZoneAssignment> = {}) {
  return {
    id: id(n),
    propertyId: id(1),
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    animalId: id(animal),
    zoneId,
    slot: "outside",
    periodFrom: new Date("2026-11-29T09:00:00"),
    ...fields,
  } as ZoneAssignment;
}

describe("who is where", () => {
  const residents = [
    resident(20, { outside: { id: EAST.id }, inside: { id: STALL_2.id } }),
    resident(21, { inside: { id: STALL_2.id } }),
    resident(22, { group: "horses", inside: { id: STALL_10.id } }),
    resident(23, { group: "chickens", selectable: false, badge: "18", outside: { id: COOP.id } }),
    resident(24, { group: "dogs", outside: { id: EAST.id } }),
    resident(25, { onFarm: false, outside: { id: EAST.id } }),
    resident(26),
  ];
  const byPlace = residentsByPlace(residents);

  it("counts a cow once, in her pasture and not the stall she is shut in tonight", () => {
    expect(byPlace.get(EAST.id)?.map((held) => held.id)).toEqual([id(20), id(24)]);
    expect(byPlace.get(STALL_2.id)?.map((held) => held.id)).toEqual([id(21)]);
  });

  it("leaves out an animal that has left the farm or has no place", () => {
    expect([...byPlace.values()].flat().map((held) => held.id)).not.toContain(id(25));
    expect([...byPlace.values()].flat().map((held) => held.id)).not.toContain(id(26));
  });

  it("counts stock by the head and poultry by the bird, and a dog as neither", () => {
    expect(headOf(byPlace.get(EAST.id) ?? [])).toEqual({ head: 1, birds: 0 });
    expect(headOf(byPlace.get(COOP.id) ?? [])).toEqual({ head: 0, birds: 18 });
    expect(headLine({ head: 2, birds: 18 })).toBe("2 head, 18 birds");
    expect(headLine({ head: 0, birds: 1 })).toBe("1 bird");
    expect(headLine({ head: 0, birds: 0 })).toBe("");
    // The plan has room for one number: the stock, or the birds where there is no stock.
    expect(planNumber({ head: 2, birds: 18 })).toBe(2);
    expect(planNumber({ head: 0, birds: 18 })).toBe(18);
    expect(planNumber(undefined)).toBe(0);
  });

  it("writes a stall's head on its barn, the nearest place the plan draws", () => {
    const counts = planCounts(byPlace, ZONES);
    expect(counts.get(BARN.id)).toEqual({ head: 2, birds: 0 });
    expect(counts.get(EAST.id)).toEqual({ head: 1, birds: 0 });
    // The coop has no outline and nothing above it that has one.
    expect(counts.has(COOP.id)).toBe(false);
  });
});

describe("the places as a list", () => {
  const sections = placeSections(ZONES);

  it("lists places in no area first, then each area, then places off the property", () => {
    expect(sections.map((section) => section.title)).toEqual([undefined, "North", "Away"]);
  });

  it("sets a barn's stalls in under it, in number order", () => {
    expect(sections[0]?.rows.map((row) => [row.zone.name, row.depth])).toEqual([
      ["Barn", 0],
      ["Stall 2", 1],
      ["Stall 10", 1],
      ["Coop", 0],
    ]);
  });

  it("leaves out a place that is no longer in use", () => {
    expect(sections.flatMap((section) => section.rows).map((row) => row.zone.name)).not.toContain(
      "Old lot",
    );
  });

  it("keeps an area that holds nothing yet", () => {
    const empty = placeSections([NORTH]);
    expect(empty.map((section) => [section.title, section.rows.length])).toEqual([["North", 0]]);
  });

  it("stands a stall on its own when its barn is gone", () => {
    const orphan = placeSections([STALL_2]);
    expect(orphan[0]?.rows.map((row) => [row.zone.name, row.depth])).toEqual([["Stall 2", 0]]);
  });

  it("names a place and everything inside it", () => {
    expect([...withInside(ZONES, BARN.id)].sort()).toEqual(
      [BARN.id, STALL_2.id, STALL_10.id].sort(),
    );
  });
});

function job(key: string, fields: Partial<ChoreEntry> = {}): ChoreEntry {
  return {
    id: key,
    title: key,
    dueAt: new Date("2026-06-10T18:00:00"),
    carriedOver: false,
    overdue: false,
    ...fields,
  } as ChoreEntry;
}

describe("the jobs at a place", () => {
  const context: PlaceContext = { zones: ZONES, animals: [], assignments: [], rounds: new Map() };
  const sheet = [
    job("water", { zoneId: STALL_2.id, carriedOver: true }),
    job("muck", { zoneId: BARN.id, overdue: true }),
    job("sweep", { zoneId: STALL_10.id, completedAt: new Date("2026-06-10T08:00:00") }),
    job("eggs", { zoneId: COOP.id }),
  ];
  const jobs = jobsByPlace(sheet, context);

  it("gathers a barn's jobs with its stalls', the leftover ones apart", () => {
    const here = jobsHere(jobs, withInside(ZONES, BARN.id), context);
    expect(here.leftover.map((entry) => entry.id)).toEqual(["water"]);
    expect(here.open.map((entry) => entry.id)).toEqual(["muck"]);
    expect(here.done.map((entry) => entry.id)).toEqual(["sweep"]);
    expect(here.late).toBe(2);
  });

  it("gives a stall only its own", () => {
    const here = jobsHere(jobs, withInside(ZONES, STALL_10.id), context);
    expect([here.leftover.length, here.open.length, here.done.length, here.late]).toEqual([
      0, 0, 1, 0,
    ]);
  });
});

describe("how long they have been here", () => {
  const east = new Set([EAST.id]);

  it("says the day when everybody here came in together", () => {
    const assignments = [placed(30, 20, EAST.id), placed(31, 21, EAST.id)];
    expect(hereSince(east, [id(20), id(21)], assignments)).toEqual(new Date("2026-11-29T09:00:00"));
  });

  it("says nothing when they came on different days", () => {
    const assignments = [
      placed(30, 20, EAST.id),
      placed(31, 21, EAST.id, { periodFrom: new Date("2026-12-02T09:00:00") }),
    ];
    expect(hereSince(east, [id(20), id(21)], assignments)).toBeUndefined();
  });

  it("says nothing when one of them has no arrival on file", () => {
    // A flock shares the pasture: it was never moved in.
    expect(hereSince(east, [id(20), id(300)], [placed(30, 20, EAST.id)])).toBeUndefined();
  });

  it("says when an empty place was last left, and nothing while somebody is there", () => {
    const left = placed(30, 20, EAST.id, { periodTo: new Date("2026-12-01T10:00:00") });
    expect(emptySince(east, [left])).toEqual(new Date("2026-12-01T10:00:00"));
    expect(emptySince(east, [left, placed(31, 21, EAST.id)])).toBeUndefined();
    expect(emptySince(east, [])).toBeUndefined();
  });
});

describe("what happened here lately", () => {
  const names: Readonly<Record<string, string>> = { [id(20)]: "Maple", [id(21)]: "Hazel" };
  const base = {
    ids: withInside(ZONES, BARN.id),
    nameOf: (animalId: Ulid) => names[animalId],
    care: [] as PastureCareLog[],
    tasks: [] as Task[],
    eggs: [],
    flockPlace: new Map<Ulid, Ulid>(),
  };
  const record = { propertyId: id(1), createdAt: new Date(), updatedAt: new Date() };

  it("puts everybody who came in on one day on one line", () => {
    const lines = placeHistory({
      ...base,
      assignments: [placed(30, 20, STALL_2.id), placed(31, 21, STALL_10.id)],
    });
    expect(lines.map((line) => line.text)).toEqual(["Maple and Hazel moved in"]);
  });

  it("does not call a move between two stalls of the barn a move", () => {
    const lines = placeHistory({
      ...base,
      assignments: [
        placed(30, 20, STALL_2.id, {
          periodFrom: new Date("2026-11-01T09:00:00"),
          periodTo: new Date("2026-11-29T09:00:00"),
        }),
        placed(31, 20, STALL_10.id),
      ],
    });
    expect(lines.map((line) => line.text)).toEqual(["Maple moved in"]);
    expect(lines[0]?.at).toEqual(new Date("2026-11-01T09:00:00"));
  });

  it("leaves out an animal it cannot name, and a deleted placement", () => {
    const lines = placeHistory({
      ...base,
      assignments: [
        placed(30, 99, STALL_2.id),
        placed(31, 20, STALL_2.id, { deletedAt: new Date("2026-11-30") }),
      ],
    });
    expect(lines).toEqual([]);
  });

  it("shows a job once, the last time it was done, and what was put on the ground", () => {
    const task = (n: number, title: string, completedAt: string | undefined, zoneId = BARN.id) =>
      ({
        ...record,
        id: id(n),
        title,
        dueAt: new Date("2026-12-01"),
        zoneId,
        completedAt: completedAt === undefined ? undefined : new Date(completedAt),
      }) as Task;
    const lines = placeHistory({
      ...base,
      assignments: [],
      tasks: [
        task(40, "Check water", "2026-12-01T08:00:00"),
        task(41, "Check water", "2026-12-03T08:00:00"),
        task(42, "Fix the gate", undefined),
        task(43, "Mow the verge", "2026-12-02T08:00:00", EAST.id),
      ],
      care: [
        {
          ...record,
          id: id(50),
          zoneId: BARN.id,
          action: "fertilize",
          performedOn: new Date("2026-12-02T12:00:00"),
          product: "13-13-13",
        } as PastureCareLog,
      ],
    });
    expect(lines.map((line) => line.text)).toEqual(["Done: Check water", "Fertilized: 13-13-13"]);
  });

  it("shows the last egg count for a coop, by the place or by the flock", () => {
    const lines = placeHistory({
      ...base,
      ids: new Set([COOP.id]),
      assignments: [],
      eggs: [
        { id: "a", zoneId: COOP.id, collectedOn: new Date("2026-12-01"), total: 9 },
        { id: "b", flockId: id(60), collectedOn: new Date("2026-12-03"), total: 14 },
        { id: "c", flockId: id(61), collectedOn: new Date("2026-12-04"), total: 30 },
        {
          id: "d",
          zoneId: COOP.id,
          collectedOn: new Date("2026-12-05"),
          total: 2,
          deletedAt: new Date("2026-12-05"),
        },
      ],
      flockPlace: new Map([[id(60), COOP.id]]),
    });
    expect(lines.map((line) => line.text)).toEqual(["14 eggs collected"]);
  });

  it("keeps the newest lines when there are more than fit", () => {
    const assignments = Array.from({ length: 5 }, (_, index) =>
      placed(70 + index, 20, STALL_2.id, {
        periodFrom: new Date(`2026-10-0${index + 1}T09:00:00`),
        periodTo: new Date(`2026-10-0${index + 1}T17:00:00`),
      }),
    );
    // In and out on one day cancels, so use days apart instead.
    const apart = assignments.map((assignment, index) => ({
      ...assignment,
      periodTo: new Date(`2026-10-1${index}T17:00:00`),
    }));
    const lines = placeHistory({ ...base, assignments: apart, limit: 3 });
    expect(lines).toHaveLength(3);
    expect(lines[0]?.at).toEqual(new Date("2026-10-14T17:00:00"));
  });
});
