import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import {
  heatReport,
  type HeatReportFacts,
} from "@/app/(admin)/admin/cattle/group/_components/heat-report";

/**
 * Copy heats: the text Eli pastes to Dad. The December group, CIDRs in on
 * Wednesday the 2nd, so the 11th is a breeding day.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const GROUP = id(1);
const WALLER = id(90);
const now = new Date(2026, 11, 11, 8, 0);
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

const cow = (n: number, tag: string, extra: Record<string, unknown> = {}) => ({
  id: id(n),
  tagNumber: tag,
  name: undefined,
  status: "boarding" as const,
  ownership: "client" as const,
  ownerId: WALLER,
  ...extra,
});

const facts = (over: Partial<HeatReportFacts> = {}): HeatReportFacts => ({
  group: { id: GROUP, startsOn: new Date(2026, 11, 2, 12), animalIds: [id(40)] },
  dropOffs: [
    {
      id: id(2),
      groupId: GROUP,
      ownerId: WALLER,
      animalIds: [id(10), id(11), id(12)],
      pickUpOn: new Date(2026, 11, 20),
      pickedUpOn: undefined,
    },
  ],
  animals: [
    cow(10, "52", { tagColor: "yellow", color: "red baldie" }),
    cow(11, "7"),
    cow(12, "9"),
    {
      id: id(40),
      tagNumber: undefined,
      name: "Andromeda",
      status: "active" as const,
      ownership: "own" as const,
      ownerId: undefined,
    },
  ],
  steps: [],
  heats: [],
  breedings: [],
  calvings: [],
  ...over,
});

const contacts = [{ id: WALLER, name: "Bob Waller", lastName: "Waller" }];

describe("heat report", () => {
  it("is nothing to send when nobody is in heat", () => {
    expect(heatReport(facts(), contacts, now)).toBeUndefined();
  });

  it("lists each cow in heat with tag, owner, hours, breed time and sightings", () => {
    const text = heatReport(
      facts({
        heats: [
          {
            id: id(70),
            animalId: id(10),
            observedAt: hoursAgo(6),
            intensity: "strong",
            observedBy: "Heat patch rubbed",
          },
          {
            id: id(71),
            animalId: id(10),
            observedAt: hoursAgo(2),
            intensity: "standing",
            notes: "Riding the 7",
          },
          // Last week's heat is over and not reported.
          { id: id(72), animalId: id(11), observedAt: hoursAgo(24 * 7), intensity: "standing" },
          { id: id(73), animalId: id(40), observedAt: hoursAgo(3), intensity: "strong" },
        ],
      }),
      contacts,
      now,
    );
    expect(text).toBeDefined();
    const lines = text!.split("\n");
    expect(lines[0]).toMatch(/^CATTLE IN HEAT - /);
    expect(text).toContain(
      "TAG: Yellow 52\nOWNER: Bob Waller\nDESCRIPTION: red baldie\nHOURS IN HEAT: 6\n",
    );
    expect(text).toContain("TAG: Andromeda\nOWNER: ZNT\nHOURS IN HEAT: 3\n");
    // Standing heat first.
    expect(text!.indexOf("Yellow 52")).toBeLessThan(text!.indexOf("Andromeda"));
    expect(text).toMatch(/BREED: at .+/);
    expect(text).toContain("     Method: Heat patch\n");
    expect(text).toContain("     Method: Standing heat\n     Comments: Riding the 7\n");
    expect(text).not.toContain("TAG: 7");
    expect(text).not.toContain("TAG: 9");
  });

  it("adds the name the farm picked for her under her tag (Eli, 2026-12-03)", () => {
    const base = facts();
    const text = heatReport(
      facts({
        animals: base.animals.map((animal) =>
          animal.id === id(10)
            ? {
                ...animal,
                name: "Paisley",
                callName: "Philly",
                nameParts: ["callName" as const],
              }
            : animal.id === id(11)
              ? {
                  ...animal,
                  tagColor: "green" as const,
                  nameParts: ["tagColor" as const, "tagNumber" as const],
                }
              : animal,
        ),
        heats: [
          { id: id(70), animalId: id(10), observedAt: hoursAgo(2), intensity: "standing" },
          { id: id(71), animalId: id(11), observedAt: hoursAgo(2), intensity: "standing" },
        ],
      }),
      contacts,
      now,
    );
    expect(text).toContain("TAG: Yellow Paisley 52\nCALLED: Philly\nOWNER: Bob Waller\n");
    // A picked name that is just her tag says nothing new, and no color twice.
    expect(text).toContain("TAG: Green 7\nOWNER: Bob Waller\n");
    expect(text).not.toContain("Green Green");
  });

  it("leaves out a cow already bred in the group", () => {
    const text = heatReport(
      facts({
        heats: [
          { id: id(70), animalId: id(10), observedAt: hoursAgo(14), intensity: "standing" },
          { id: id(71), animalId: id(12), observedAt: hoursAgo(1), intensity: "strong" },
        ],
        breedings: [
          { id: id(80), damId: id(10), date: hoursAgo(1), groupId: GROUP, pregCheck: undefined },
        ],
      }),
      contacts,
      now,
    );
    expect(text).not.toContain("52");
    expect(text).toContain("TAG: 9\n");
  });
});
