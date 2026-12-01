import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { ProgramEnrollment, TrainingLog } from "@galaxy-farm/module-business";

import { daysWorked, progressNotes, showCalves } from "../lib/glxy.js";

/**
 * GLXY's show string as the screens say it (Eli, 2026-12-01): whose she is,
 * her day on the programme, today's ticks, and the notes an owner may read,
 * kept apart from the barn day's own ticks.
 */

const P = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const CALF = "01ARZ3NDEKTSV4RRFFQ69G5CA1" as Ulid;
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5OW1" as Ulid;
const E1 = "01ARZ3NDEKTSV4RRFFQ69G5EN1" as Ulid;
const E2 = "01ARZ3NDEKTSV4RRFFQ69G5EN2" as Ulid;
const TODAY = new Date("2026-12-01T15:00:00");

const base = { propertyId: P, createdAt: TODAY, updatedAt: TODAY };

const enrollment = (id: Ulid, extra: Partial<ProgramEnrollment> = {}): ProgramEnrollment => ({
  ...base,
  id,
  animalId: CALF,
  halterColor: "#C62828",
  startDate: new Date("2026-11-29T09:00:00"),
  packages: ["halter_breaking", "hair_growing"],
  active: true,
  ...extra,
});

let n = 0;
const log = (extra: Partial<TrainingLog>): TrainingLog => ({
  ...base,
  id: `01ARZ3NDEKTSV4RRFFQ69G5L${String(++n).padStart(2, "0")}` as Ulid,
  enrollmentId: E1,
  loggedOn: new Date("2026-12-01T12:00:00"),
  activity: "Tick",
  milestonesAchieved: [],
  visibleToOwner: false,
  ...extra,
});

const calf = {
  ...base,
  id: CALF,
  species: "cattle",
  name: "Andromeda",
  tagNumber: "6001A",
} as unknown as Animal;

describe("showCalves", () => {
  it("calls a customer's calf by the owner's last name, says whose and what day", () => {
    const [one] = showCalves({
      enrollments: [enrollment(E1, { customerId: OWNER })],
      animals: [calf],
      contacts: [{ id: OWNER, name: "The Smiths" }],
      logs: [],
      date: TODAY,
    });
    expect(one).toMatchObject({
      label: "Smiths Andromeda 6001A",
      owner: "The Smiths",
      ours: false,
      day: 3,
      packages: "Halter breaking, Hair growing",
    });
  });

  it("counts today's ticks and leaves out unticked and other days", () => {
    const [one] = showCalves({
      enrollments: [enrollment(E1)],
      animals: [calf],
      contacts: [],
      logs: [
        log({ routineStep: "in" }),
        log({ routineStep: "breakfast", deletedAt: TODAY }),
        log({ routineStep: "fans", loggedOn: new Date("2026-11-30T12:00:00") }),
      ],
      date: TODAY,
    });
    expect([...(one?.ticked.keys() ?? [])]).toEqual(["in"]);
    expect(one?.owner).toBe("Ours");
  });

  it("drops calves gone home unless asked for them", () => {
    const input = {
      enrollments: [enrollment(E1), enrollment(E2, { active: false, endedOn: TODAY })],
      animals: [calf],
      contacts: [],
      logs: [],
      date: TODAY,
    };
    expect(showCalves(input)).toHaveLength(1);
    expect(showCalves({ ...input, includeEnded: true })).toHaveLength(2);
  });
});

describe("progressNotes and daysWorked", () => {
  const logs = [
    log({ routineStep: "in" }),
    log({ routineStep: "rinse" }),
    log({ routineStep: "in", loggedOn: new Date("2026-11-30T12:00:00") }),
    log({ activity: "Leading", visibleToOwner: true, milestonesAchieved: ["leads"] }),
    log({ activity: "Kicked the stick", visibleToOwner: false }),
  ];

  it("gives the owner only the notes marked for them, never the ticks", () => {
    expect(progressNotes(logs, E1, { ownerView: true }).map((l) => l.activity)).toEqual([
      "Leading",
    ]);
    expect(progressNotes(logs, E1)).toHaveLength(2);
  });

  it("counts a day worked once however many steps were ticked", () => {
    expect(daysWorked(logs, E1)).toBe(2);
  });
});
