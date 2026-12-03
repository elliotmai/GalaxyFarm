import { describe, expect, it, vi } from "vitest";

import {
  choreDaySheet,
  type ChoreEntry,
  type FeedingPlan,
  type FeedingPlanLine,
  type Task,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";

import { toggleChore } from "../lib/chores.js";
import { feedingChoreText, feedingChoresFor } from "../lib/feeding-chores.js";
import type { Mutations } from "../lib/local/mutations.js";

/**
 * Feeding chores, end to end (spec §2, §5.1).
 *
 * The kernel decides which trips a day has; this is the app's half — the
 * sentence somebody reads, and what happens when they tick it. The assertion
 * that matters is the last one: ticking a derived chore has to write a real
 * row carrying `sourceKey`, or the occurrence comes straight back on the next
 * render and the tick reads as having done nothing.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const NORTH = "01ARZ3NDEKTSV4RRFFQ69G5FZ1" as Ulid;
const COMET = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const HAY = "01ARZ3NDEKTSV4RRFFQ69G5FF1" as Ulid;
const PELLETS = "01ARZ3NDEKTSV4RRFFQ69G5FF2" as Ulid;

const DATE = new Date("2026-09-02T09:00:00");
const NOW = new Date("2026-09-02T09:00:00");

const ZONES = [{ id: NORTH, name: "North Trap" }] as unknown as Zone[];
const FEEDS = [
  { id: HAY, name: "Coastal hay" },
  { id: PELLETS, name: "Senior pellets" },
] as unknown as FeedType[];

const TEXT = feedingChoreText({
  zones: ZONES,
  feeds: FEEDS,
  animals: [{ id: COMET, name: "Comet" }],
});

let counter = 0;
function plan(fields: Partial<FeedingPlan> & { lines: readonly FeedingPlanLine[] }): FeedingPlan {
  counter += 1;
  return {
    id: `01ARZ3NDEKTSV4RRFFQ69G5FQ${counter}` as Ulid,
    propertyId: PROPERTY,
    createdAt: DATE,
    updatedAt: DATE,
    name: `Plan ${counter}`,
    species: "cattle",
    animalIds: [],
    flockIds: [],
    placeZoneId: NORTH,
    portion: "each",
    active: true,
    ...fields,
  } as FeedingPlan;
}

const line = (fields: Partial<FeedingPlanLine> = {}): FeedingPlanLine => ({
  feedTypeId: HAY,
  amount: { amount: 40, unit: "lb" },
  frequency: "once_daily",
  timeOfDay: "morning",
  ...fields,
});

describe("wording a trip", () => {
  it("names the ration, and everything that goes to the pen", () => {
    const [entry] = feedingChoresFor(
      [
        plan({
          name: "Herd ration",
          lines: [line(), line({ feedTypeId: PELLETS, amount: { amount: 3, unit: "scoop" } })],
        }),
      ],
      TEXT,
      DATE,
      NOW,
    );

    expect(entry?.title).toBe("Morning feed · Herd ration");
    expect(entry?.zoneId).toBe(NORTH);
    expect(entry?.detail).toBe("40 lb Coastal hay · 3 scoops Senior pellets");
  });

  it("names a trip with no place by its plan, whatever species eats it", () => {
    // Not the animal's name: one plan can feed several animals, and "Morning
    // feed · Comet" would read as feeding only Comet. The plan's name covers
    // everybody on it.
    const [entry] = feedingChoresFor(
      [
        plan({
          species: "horse",
          placeZoneId: undefined,
          animalIds: [COMET],
          name: "Senior horse ration",
          lines: [line()],
        }),
      ],
      TEXT,
      DATE,
      NOW,
    );

    expect(entry?.title).toBe("Morning feed · Senior horse ration");
  });

  it("says so when an amount is for all of them together rather than each", () => {
    // One tub in the pen, not one each. Reading it per-head is what puts four
    // tubs out and empties the shed in a quarter of the time.
    const herd = Array.from({ length: 5 }, (_, n) => `01ARZ3NDEKTSV4RRFFQ69G5FC${n}` as Ulid);
    const [together] = feedingChoresFor(
      [
        plan({
          portion: "total",
          animalIds: herd,
          lines: [line({ amount: { amount: 1, unit: "block" } })],
        }),
      ],
      TEXT,
      DATE,
      NOW,
    );
    const [each] = feedingChoresFor([plan({ animalIds: herd, lines: [line()] })], TEXT, DATE, NOW);

    expect(together?.detail).toBe("1 block Coastal hay, together");
    expect(each?.detail).toBe("40 lb Coastal hay each");
  });

  it("names who a short list is for, and what it goes in", () => {
    const [entry] = feedingChoresFor(
      [
        plan({
          species: "horse",
          animalIds: [COMET],
          lines: [line({ receptacle: "hay_net" })],
        }),
      ],
      TEXT,
      DATE,
      NOW,
    );

    expect(entry?.detail).toBe("40 lb Coastal hay for Comet, in the hay net");
  });

  it("spells out a frequency that is not simply once", () => {
    const [entry] = feedingChoresFor(
      [plan({ lines: [line({ frequency: "twice_daily" })] })],
      TEXT,
      DATE,
      NOW,
    );

    expect(entry?.detail).toBe("40 lb Coastal hay (twice a day)");
  });

  it("leads the detail with a place in words, since it has no pen to show", () => {
    const [entry] = feedingChoresFor(
      [
        plan({
          name: "Dog food",
          placeZoneId: undefined,
          placeLabel: "Back porch",
          lines: [line()],
        }),
      ],
      TEXT,
      DATE,
      NOW,
    );

    expect(entry?.title).toBe("Morning feed · Dog food");
    expect(entry?.detail).toMatch(/^Back porch · /);
  });

  it("says something rather than crashing on a feed nobody named", () => {
    const gone = "01ARZ3NDEKTSV4RRFFQ69G5FF9" as Ulid;
    const [entry] = feedingChoresFor(
      [plan({ lines: [line({ feedTypeId: gone })] })],
      TEXT,
      DATE,
      NOW,
    );

    expect(entry?.detail).toBe("40 lb feed");
  });
});

describe("ticking one", () => {
  function recorder() {
    const created: Record<string, unknown>[] = [];
    const api = {
      create: vi.fn(async (input: Record<string, unknown>) => {
        created.push(input);
        return { ok: true as const, value: input as unknown as Task };
      }),
      update: vi.fn(async () => ({ ok: true as const, value: {} as Task })),
      remove: vi.fn(),
      restoreRecord: vi.fn(),
    } as unknown as Mutations<Task>;
    return { api, created };
  }

  const occurrence = (): ChoreEntry =>
    feedingChoresFor(
      [plan({ name: "Herd ration", lines: [line()] })],
      TEXT,
      DATE,
      NOW,
    )[0] as ChoreEntry;

  it("writes a real row, already complete", () => {
    // One patch rather than two: an empty row followed by an update leaves a
    // window in which a crash records a chore that exists and was never done.
    const { api, created } = recorder();
    const entry = occurrence();

    return toggleChore(api, { entry, date: DATE, at: NOW, actorId: ACTOR }).then((result) => {
      expect(result.ok).toBe(true);
      expect(created).toHaveLength(1);
      expect(created[0]).toMatchObject({
        sourceKey: entry.id,
        title: "Morning feed · Herd ration",
        detail: "40 lb Coastal hay",
        zoneId: NORTH,
        completedAt: NOW,
        completedBy: ACTOR,
      });
    });
  });

  it("keeps the chore ticked on the next render", async () => {
    // The regression this exists for. Without `sourceKey` the sheet shows the
    // stored row *and* the occurrence, and the tick reads as having bounced.
    const { api, created } = recorder();
    const derived = feedingChoresFor([plan({ lines: [line()] })], TEXT, DATE, NOW);

    await toggleChore(api, {
      entry: derived[0] as ChoreEntry,
      date: DATE,
      at: NOW,
      actorId: ACTOR,
    });

    const stored = {
      ...(created[0] as object),
      id: "01ARZ3NDEKTSV4RRFFQ69G5FT1" as Ulid,
      propertyId: PROPERTY,
      createdAt: NOW,
      updatedAt: NOW,
    } as Task;

    const sheet = choreDaySheet({ tasks: [stored], templates: [], derived }, DATE, NOW);
    const feeding = sheet.filter((entry) => entry.title.startsWith("Morning feed"));

    expect(feeding).toHaveLength(1);
    expect(feeding[0]?.completedAt).toEqual(NOW);
  });

  it("refuses a template occurrence whose template it was not given", () => {
    // Unchanged behavior, asserted so the new branch cannot swallow it: a
    // template occurrence with no template is a bug, not a feeding chore.
    const { api } = recorder();
    const orphan = {
      ...occurrence(),
      templateId: "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid,
    };

    return toggleChore(api, { entry: orphan, date: DATE, at: NOW, actorId: ACTOR }).then(
      (result) => {
        expect(result.ok).toBe(false);
      },
    );
  });
});

describe("what the sheet does not do", () => {
  it("adds no feeding chore when every plan is switched off", () => {
    const derived = feedingChoresFor([plan({ active: false, lines: [line()] })], TEXT, DATE, NOW);

    expect(choreDaySheet({ tasks: [], templates: [], derived }, DATE, NOW)).toEqual([]);
  });

  it("sends one trip to a pen fed by two plans", () => {
    const derived = feedingChoresFor(
      [plan({ lines: [line()] }), plan({ lines: [line({ feedTypeId: PELLETS })] })],
      TEXT,
      DATE,
      NOW,
    );

    expect(derived).toHaveLength(1);
    expect(derived[0]?.detail).toBe("40 lb Coastal hay · 40 lb Senior pellets");
  });
});

describe("customer cattle in a feeding line", () => {
  it("names a customer's animal by the label it is given", () => {
    const text = feedingChoreText({
      zones: ZONES,
      feeds: FEEDS,
      animals: [{ id: COMET, name: "Paisley", tagNumber: "75" }],
      labelOf: () => "Green 75",
    });
    const sentence = text.line(line(), plan({ animalIds: [COMET], lines: [line()] }));
    expect(sentence).toContain("for Green 75");
  });
});
