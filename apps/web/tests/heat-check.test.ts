import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { cronAuthorized, cronKey } from "@/lib/cron-auth";
import { heatCheckDue, heatCheckSlots, lutalyseGiven } from "@/lib/heat-check";

/**
 * Heat-check reminders: the December group, CIDRs in Wednesday 2 December,
 * Lutalyse on the 9th. Every time is on the farm's wall clock.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const GROUP = id(1);
const group = {
  id: GROUP,
  name: "December Group",
  startsOn: new Date(2026, 11, 2, 12),
  animalIds: [] as Ulid[],
  closedOn: undefined,
};
const cow = (n: number) => ({
  id: id(n),
  tagNumber: String(n),
  name: undefined,
  status: "boarding" as const,
  ownership: "client" as const,
  ownerId: id(90),
});

const facts = (over: Record<string, unknown> = {}) => ({
  group,
  dropOffs: [
    {
      id: id(2),
      groupId: GROUP,
      ownerId: id(90),
      animalIds: [id(10), id(11)],
      pickUpOn: new Date(2026, 11, 20),
      pickedUpOn: undefined,
    },
  ],
  animals: [cow(10), cow(11)],
  steps: [
    {
      id: id(50),
      groupId: GROUP,
      animalId: id(10),
      step: "lutalyse" as const,
      doneAt: new Date(2026, 11, 9, 8, 30),
    },
  ],
  heats: [],
  breedings: [],
  calvings: [],
  ...over,
});

describe("heat-check slots", () => {
  it("run every 3 hours, 7 AM to 10 PM, from the morning two days after the shot", () => {
    const slots = heatCheckSlots(new Date(2026, 11, 9, 16, 30)).map(
      (slot) => `${slot.getDate()} ${slot.getHours()}`,
    );
    // Shot Wednesday afternoon, first check Friday 7 AM.
    expect(slots.slice(0, 8)).toEqual([
      "11 7",
      "11 10",
      "11 13",
      "11 16",
      "11 19",
      "11 22",
      "12 7",
      "12 10",
    ]);
    // The backstop: two weeks after the shot.
    expect(slots.at(-1)).toBe("23 22");
  });

  it("count from the logged shot only, never from the protocol's day", () => {
    expect(lutalyseGiven(facts())).toEqual(new Date(2026, 11, 9, 8, 30));
    expect(lutalyseGiven(facts({ steps: [] }))).toBeUndefined();
  });
});

describe("heat-check reminder", () => {
  it("is due at a slot and for two hours after", () => {
    const due = heatCheckDue(group, facts(), new Date(2026, 11, 11, 13, 20));
    expect(due?.key).toBe(`heatcheck-${GROUP}-2026-12-11T13`);
    expect(due?.title).toBe("Time to heat check");
    expect(due?.body).toBe(
      "December Group: 2 cows still to breed. Day 2 after Lutalyse. Log what you see on the Heats tab.",
    );
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 11, 15, 30))).toBeUndefined();
  });

  it("waits for the shot to be marked given, then starts Friday morning, quiet overnight", () => {
    expect(
      heatCheckDue(group, facts({ steps: [] }), new Date(2026, 11, 11, 10, 5)),
    ).toBeUndefined();
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 9, 10, 5))).toBeUndefined();
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 10, 10, 5))).toBeUndefined();
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 11, 7, 5))).toBeDefined();
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 12, 2, 0))).toBeUndefined();
  });

  it("starts for an owner's own-shot cows the Friday they arrive, with no shot marked", () => {
    const own = facts({
      steps: [],
      dropOffs: facts().dropOffs.map((drop) => ({
        ...drop,
        service: "own_cidr_lutalyse" as const,
        droppedOffOn: new Date(2026, 11, 11, 14),
      })),
    });
    expect(heatCheckDue(group, own, new Date(2026, 11, 10, 10, 5))).toBeUndefined();
    expect(heatCheckDue(group, own, new Date(2026, 11, 11, 7, 5))).toBeDefined();
  });

  it("keeps going past the old four days while a cow is left, until the backstop", () => {
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 16, 19, 1))).toBeDefined();
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 24, 10, 1))).toBeUndefined();
  });

  it("stops when the cows left are picked up", () => {
    const base = facts();
    const gone = facts({
      dropOffs: base.dropOffs.map((drop) => ({ ...drop, pickedUpOn: new Date(2026, 11, 12) })),
    });
    expect(heatCheckDue(group, gone, new Date(2026, 11, 12, 16, 0))).toBeUndefined();
  });

  it("says how many are in heat, and stops once every cow is bred", () => {
    const at = new Date(2026, 11, 11, 19, 0);
    const hot = heatCheckDue(
      group,
      facts({
        heats: [
          {
            id: id(70),
            animalId: id(10),
            observedAt: new Date(2026, 11, 11, 7),
            intensity: "standing",
          },
        ],
      }),
      at,
    );
    expect(hot?.body).toContain("2 cows still to breed, 1 in heat now.");

    const bred = (n: number) => ({
      id: id(80 + n),
      damId: id(n),
      date: new Date(2026, 11, 11, 17),
      groupId: GROUP,
      pregCheck: undefined,
    });
    expect(heatCheckDue(group, facts({ breedings: [bred(10)] }), at)?.body).toContain(
      "1 cow still to breed.",
    );
    expect(heatCheckDue(group, facts({ breedings: [bred(10), bred(11)] }), at)).toBeUndefined();
  });

  it("is quiet for a closed group", () => {
    expect(
      heatCheckDue(
        { ...group, closedOn: new Date(2026, 11, 10) },
        facts(),
        new Date(2026, 11, 11, 12),
      ),
    ).toBeUndefined();
  });
});

describe("cron key", () => {
  it("is CRON_SECRET when set, else derived from AUTH_SECRET, else nothing", () => {
    expect(cronKey({ CRON_SECRET: "set-one" })).toBe("set-one");
    const derived = cronKey({ AUTH_SECRET: "x".repeat(32) });
    expect(derived).toMatch(/^[\w-]{40,}$/);
    expect(cronKey({})).toBeUndefined();
  });

  it("lets in only the right bearer", () => {
    const env = { AUTH_SECRET: "y".repeat(32) };
    const key = cronKey(env)!;
    const call = (header?: string) =>
      new Request("https://farm.test/api/cron/heat-check", {
        headers: header === undefined ? {} : { authorization: header },
      });
    expect(cronAuthorized(call(`Bearer ${key}`), env)).toBe(true);
    expect(cronAuthorized(call("Bearer nope"), env)).toBe(false);
    expect(cronAuthorized(call(), env)).toBe(false);
    expect(cronAuthorized(call(`Bearer ${key}`), {})).toBe(false);
  });
});
