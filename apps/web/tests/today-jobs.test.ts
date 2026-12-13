import { describe, expect, it } from "vitest";

import type {
  Animal,
  CalendarEntry,
  ChoreEntry,
  Ulid,
  Zone,
  ZoneAssignment,
} from "@galaxy-farm/core";

import {
  ELSEWHERE,
  jobsByPlace,
  latePlaces,
  placeOf,
  weekAhead,
  type PlaceContext,
} from "../lib/today-jobs.js";

/**
 * Today's jobs cut by the place they happen (look stage K2), and the week
 * under them. Made-up places and animals only.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5${String(n).padStart(3, "0")}` as Ulid;

function zone(n: number, name: string, fields: Partial<Zone> = {}): Zone {
  return {
    id: id(n),
    propertyId: id(1),
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    name,
    type: "pen",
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

const BARN = zone(100, "Red Barn", { type: "barn", boundary: OUTLINE });
const STALL_A = zone(101, "Stall A", { type: "stall", parentZoneId: BARN.id });
const STALL_B = zone(102, "Stall B", { type: "stall", parentZoneId: BARN.id });
const COOP = zone(103, "Coop", { type: "coop", boundary: OUTLINE });
const TRAP = zone(104, "North Trap", { type: "pasture" });
const ZONES = [BARN, STALL_A, STALL_B, COOP, TRAP];

const ROSIE = { id: id(200), name: "Rosie" } as Animal;
const ROSIE_IN_A = {
  id: id(300),
  animalId: ROSIE.id,
  zoneId: STALL_A.id,
  periodFrom: new Date("2026-01-01"),
} as ZoneAssignment;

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

const context = (rounds: PlaceContext["rounds"] = new Map()): PlaceContext => ({
  zones: ZONES,
  animals: [ROSIE],
  assignments: [ROSIE_IN_A],
  rounds,
});

describe("where a job happens", () => {
  it("is its own zone, else where its animal is standing", () => {
    expect(placeOf(job("eggs", { zoneId: COOP.id }), context())).toBe(COOP.id);
    expect(placeOf(job("check", { animalId: ROSIE.id }), context())).toBe(STALL_A.id);
    expect(placeOf(job("hedge"), context())).toBeUndefined();
  });

  it("has no place when its zone is not one the farm has any more", () => {
    expect(placeOf(job("gone", { zoneId: id(999) }), context())).toBeUndefined();
  });

  it("goes to the animal when the job's own zone is gone", () => {
    const entry = job("gone", { zoneId: id(999), animalId: ROSIE.id });
    expect(placeOf(entry, context())).toBe(STALL_A.id);
  });

  it("picks her pasture over her stall, the way the map does", () => {
    const stall = { ...STALL_A, indoor: true };
    const out = { ...ROSIE_IN_A, id: id(301), zoneId: TRAP.id };
    const both: PlaceContext = {
      ...context(),
      zones: [BARN, stall, STALL_B, COOP, TRAP],
      assignments: [ROSIE_IN_A, out],
    };
    expect(placeOf(job("check", { animalId: ROSIE.id }), both)).toBe(TRAP.id);
  });

  it("puts a feeding round at the barn that holds all its pens", () => {
    const stops = [job("a", { zoneId: STALL_A.id }), job("b", { zoneId: STALL_B.id })];
    const round = job("round");
    const rounds = new Map([["round", { entry: round, timeOfDay: "morning", stops }]]) as never;
    expect(placeOf(round, context(rounds))).toBe(BARN.id);
  });

  it("gives a round no one place when its pens share nothing", () => {
    const stops = [job("a", { zoneId: STALL_A.id }), job("b", { zoneId: TRAP.id })];
    const round = job("round");
    const rounds = new Map([["round", { entry: round, timeOfDay: "morning", stops }]]) as never;
    expect(placeOf(round, context(rounds))).toBeUndefined();
  });
});

describe("jobs by place", () => {
  const sheet = [
    job("owed", { zoneId: COOP.id, carriedOver: true, overdue: true }),
    job("fed", { zoneId: TRAP.id, completedAt: new Date() }),
    job("eggs", { zoneId: COOP.id }),
    job("hedge", { overdue: true }),
    job("water", { zoneId: COOP.id, completedAt: new Date() }),
  ];

  it("pulls what was left from an earlier day out to lead, and keeps it out of its place", () => {
    const cut = jobsByPlace(sheet, context());
    expect(cut.leftover.map((entry) => entry.id)).toEqual(["owed"]);
    const coop = cut.places.find((place) => place.key === COOP.id);
    expect(coop?.open.map((entry) => entry.id)).toEqual(["eggs"]);
    expect(coop?.done.map((entry) => entry.id)).toEqual(["water"]);
  });

  it("lists places with work left first, in the sheet's order, then the finished ones", () => {
    const cut = jobsByPlace(sheet, context());
    expect(cut.places.map((place) => place.name)).toEqual([
      "Coop",
      "Around the farm",
      "North Trap",
    ]);
    expect(cut.places.find((place) => place.key === ELSEWHERE)?.late).toBe(1);
  });

  it("files a leftover job under its place once it is ticked", () => {
    const ticked = sheet.map((entry) =>
      entry.id === "owed" ? { ...entry, completedAt: new Date() } : entry,
    );
    const cut = jobsByPlace(ticked, context());
    expect(cut.leftover).toEqual([]);
    expect(
      cut.places.find((place) => place.key === COOP.id)?.done.map((entry) => entry.id),
    ).toEqual(["owed", "water"]);
  });
});

describe("the marks on the plan", () => {
  it("counts late and leftover jobs at the zone that is drawn", () => {
    const sheet = [
      job("owed", { zoneId: COOP.id, carriedOver: true, overdue: true }),
      job("late", { zoneId: COOP.id, overdue: true }),
      job("fine", { zoneId: COOP.id }),
      // A stall has no outline, so its late job is marked on the barn.
      job("check", { animalId: ROSIE.id, overdue: true }),
      // No outline anywhere above it: nothing to mark.
      job("trap", { zoneId: TRAP.id, overdue: true }),
    ];
    const marks = latePlaces(jobsByPlace(sheet, context()), context());
    expect([...marks.entries()]).toEqual([
      [COOP.id, 2],
      [BARN.id, 1],
    ]);
  });
});

describe("a place the plan does not draw", () => {
  it("gets no mark: a barn that is out of use is not on the plan", () => {
    const closed = { ...BARN, active: false };
    const zones = [closed, STALL_A, STALL_B, COOP, TRAP];
    const there: PlaceContext = { ...context(), zones };
    const sheet = [job("check", { animalId: ROSIE.id, overdue: true })];
    expect(latePlaces(jobsByPlace(sheet, there), there).size).toBe(0);
  });
});

describe("the week ahead", () => {
  const from = new Date(2026, 5, 10);
  const on = (offset: number, hour = 12) => new Date(2026, 5, 10 + offset, hour);
  const row = (key: string, at: Date, fields: Partial<CalendarEntry> = {}): CalendarEntry => ({
    id: key,
    kind: "manual",
    module: "chores",
    title: key,
    at,
    allDay: true,
    ...fields,
  });
  const chore = (templateId: Ulid, offset: number) =>
    row(`${templateId}:${offset}`, on(offset), {
      kind: "chore",
      source: { entity: "choreTemplates", id: templateId },
    });

  it("is seven days, today first, each with what starts on it", () => {
    const week = weekAhead([row("farrier", on(2)), row("sale", on(6))], from);
    expect(week).toHaveLength(7);
    expect(week.map((day) => day.entries.map((entry) => entry.id))).toEqual([
      [],
      [],
      ["farrier"],
      [],
      [],
      [],
      ["sale"],
    ]);
  });

  it("leaves out a chore that comes round every day, and keeps one that does not", () => {
    const daily = Array.from({ length: 7 }, (_, offset) => chore(id(500), offset));
    const weekly = chore(id(501), 3);
    const week = weekAhead([...daily, weekly], from);
    expect(week.flatMap((day) => day.entries.map((entry) => entry.id))).toEqual([weekly.id]);
  });

  it("still leaves a daily chore out once today's has been ticked into a stored task", () => {
    // Ticked today, so today's row reads as a task and only the six coming days name the template.
    const ticked = row("ticked", on(0), {
      kind: "chore",
      source: { entity: "tasks", id: id(600) },
    });
    const coming = Array.from({ length: 6 }, (_, index) => chore(id(500), index + 1));
    const week = weekAhead([ticked, ...coming], from);
    expect(week.flatMap((day) => day.entries)).toEqual([]);
  });

  it("keeps only hand-written events on today: its chores are the jobs, its due dates are in Needs you", () => {
    const due = row("tank", on(0), { kind: "tank_check" });
    const week = weekAhead([chore(id(501), 0), due, row("farrier", on(0))], from);
    expect(week[0]?.entries.map((entry) => entry.id)).toEqual(["farrier"]);
  });

  it("keeps a batch of meat birds' day on today, which is on no due list", () => {
    const processing = row("processing", on(0), { kind: "batch_day", module: "poultry" });
    const arriving = row("arriving", on(3), { kind: "batch_day", module: "poultry" });
    const week = weekAhead([processing, arriving], from);
    expect(week.map((day) => day.entries.map((entry) => entry.id))).toEqual([
      ["processing"],
      [],
      [],
      ["arriving"],
      [],
      [],
      [],
    ]);
  });

  it("lists a window on the day it starts only", () => {
    const window = row("calving", on(1), { endAt: on(5) });
    const week = weekAhead([window], from);
    expect(week.map((day) => day.entries.length)).toEqual([0, 1, 0, 0, 0, 0, 0]);
  });
});
