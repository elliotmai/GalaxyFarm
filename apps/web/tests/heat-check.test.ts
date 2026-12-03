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
  it("run 7 AM, noon and 6 PM from 30 to 108 hours after the shot", () => {
    const slots = heatCheckSlots(new Date(2026, 11, 9, 8, 30)).map(
      (slot) => `${slot.getDate()} ${slot.getHours()}`,
    );
    expect(slots).toEqual([
      "10 18",
      "11 7",
      "11 12",
      "11 18",
      "12 7",
      "12 12",
      "12 18",
      "13 7",
      "13 12",
      "13 18",
    ]);
  });

  it("count from the logged shot, or noon on day 7 when none was logged", () => {
    expect(lutalyseGiven(facts())).toEqual(new Date(2026, 11, 9, 8, 30));
    expect(lutalyseGiven(facts({ steps: [] }))).toEqual(new Date(2026, 11, 9, 12));
  });
});

describe("heat-check reminder", () => {
  it("is due at a slot and for two hours after", () => {
    const due = heatCheckDue(group, facts(), new Date(2026, 11, 11, 12, 20));
    expect(due?.key).toBe(`heatcheck-${GROUP}-2026-12-11T12`);
    expect(due?.title).toBe("Time to heat check");
    expect(due?.body).toBe(
      "December Group: 2 cows still to breed. Day 2 after Lutalyse. Log what you see on the Heats tab.",
    );
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 11, 14, 30))).toBeUndefined();
  });

  it("is quiet before the watch opens and after it closes", () => {
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 10, 12, 5))).toBeUndefined();
    expect(heatCheckDue(group, facts(), new Date(2026, 11, 14, 7, 5))).toBeUndefined();
  });

  it("says how many are in heat, and stops once every cow is bred", () => {
    const at = new Date(2026, 11, 11, 18, 0);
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
