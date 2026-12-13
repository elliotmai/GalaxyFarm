import { describe, expect, it } from "vitest";

import type { FeedingPlan, Ulid } from "@galaxy-farm/core";

import {
  eggClearEntries,
  eggHoldLine,
  eggHoldsJustEnded,
  eggHoldOn,
  eggHoldsOn,
  eggHoldUntil,
  holdsEggs,
  type MedicatedFeed,
} from "../src/domain/egg-hold.js";
import { eggDispositionSchema, type EggLog } from "../src/domain/eggs.js";
import {
  flockSchema,
  withMedicine,
  withoutMedicine,
  type Flock,
  type FlockMedicine,
} from "../src/domain/flock.js";

/**
 * When a flock's eggs are held (POULTRY-R12, POULTRY-R28): a medicine holds
 * them for the label's days, a medicated feed for as long as it is fed and
 * the tag's days after.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour);
const base = { propertyId: id(0), createdAt: at(1, 1), updatedAt: at(1, 1) };

function hens(over: Partial<Flock> = {}): Flock {
  return {
    ...base,
    id: id(1),
    name: "Hens",
    species: "chicken",
    openingCount: 12,
    active: true,
    ...over,
  };
}

function wormer(over: Partial<FlockMedicine> = {}): FlockMedicine {
  return {
    id: id(20),
    givenOn: at(12, 1),
    product: "Wormer",
    eggWithdrawalDays: 14,
    ...over,
  };
}

const STARTER: MedicatedFeed = {
  id: id(30),
  name: "Medicated starter",
  medicated: true,
  notForLayers: true,
};
const CRUMBLE: MedicatedFeed = {
  id: id(31),
  name: "Antibiotic crumble",
  medicated: true,
  eggWithdrawalDays: 7,
};
const LAYER: MedicatedFeed = { id: id(32), name: "Layer pellets" };

type Plan = Pick<FeedingPlan, "id" | "active" | "flockIds" | "lines" | "updatedAt">;
function plan(feed: MedicatedFeed, over: Partial<Plan> = {}): Plan {
  return {
    id: id(40),
    active: true,
    flockIds: [id(1)],
    lines: [
      {
        feedTypeId: feed.id,
        amount: { amount: 1, unit: "scoop" },
        frequency: "daily",
        timeOfDay: "am",
      },
    ] as unknown as FeedingPlan["lines"],
    updatedAt: at(11, 1),
    ...over,
  };
}

function log(flockId: Ulid | undefined, day: Date, total = 6): EggLog {
  return { ...base, id: id(50), flockId, collectedOn: day, total, breakdown: [] } as EggLog;
}

describe("a medicine given to the flock", () => {
  it("holds the eggs through the label's days and clears them on the day after", () => {
    const flock = hens({ medicines: [wormer()] });
    expect(eggHoldOn(flock, [], [], at(12, 1, 6))?.clearsOn).toEqual(new Date(2026, 11, 15));
    expect(eggHoldOn(flock, [], [], new Date(2026, 11, 14, 23, 30))).toBeDefined();
    expect(eggHoldOn(flock, [], [], new Date(2026, 11, 15, 0, 5))).toBeUndefined();
  });

  it("holds nothing before it was given, or when the label names no days", () => {
    expect(eggHoldOn(hens({ medicines: [wormer()] }), [], [], at(11, 30))).toBeUndefined();
    const none = hens({ medicines: [wormer({ eggWithdrawalDays: undefined })] });
    expect(eggHoldOn(none, [], [], at(12, 2))).toBeUndefined();
  });

  it("holds nothing for a label of zero days", () => {
    const zero = hens({ medicines: [wormer({ eggWithdrawalDays: 0 })] });
    expect(eggHoldOn(zero, [], [], at(12, 1))).toBeUndefined();
  });

  it("takes the later day of two medicines", () => {
    const flock = hens({
      medicines: [
        wormer(),
        wormer({ id: id(21), product: "Antibiotic", givenOn: at(12, 5), eggWithdrawalDays: 21 }),
      ],
    });
    const hold = eggHoldOn(flock, [], [], at(12, 6));
    expect(hold?.product).toBe("Antibiotic");
    expect(hold?.clearsOn).toEqual(new Date(2026, 11, 26));
  });
});

describe("a medicated feed", () => {
  it("counts only with days or the laying-hen warning on its tag", () => {
    expect(holdsEggs(STARTER)).toBe(true);
    expect(holdsEggs(CRUMBLE)).toBe(true);
    expect(holdsEggs(LAYER)).toBe(false);
    expect(holdsEggs({ id: id(33), name: "Plain", medicated: true })).toBe(false);
    expect(holdsEggs({ id: id(34), name: "Off", medicated: false, notForLayers: true })).toBe(
      false,
    );
  });

  it("holds the eggs with no end while a plan feeds it to the flock", () => {
    const hold = eggHoldOn(hens(), [STARTER, LAYER], [plan(STARTER)], at(12, 1));
    expect(hold).toMatchObject({
      source: "feed",
      product: "Medicated starter",
      notForLayers: true,
    });
    expect(hold?.clearsOn).toBeUndefined();
  });

  it("holds nothing for a plan that feeds another flock, a deleted plan, or a plain feed", () => {
    expect(
      eggHoldOn(hens(), [STARTER], [plan(STARTER, { flockIds: [id(2)] })], at(12, 1)),
    ).toBeUndefined();
    expect(
      eggHoldOn(hens(), [STARTER], [{ ...plan(STARTER), deletedAt: at(11, 20) }], at(12, 1)),
    ).toBeUndefined();
    expect(eggHoldOn(hens(), [LAYER], [plan(LAYER)], at(12, 1))).toBeUndefined();
  });

  it("holds for the tag's days after the plan is switched off, then clears", () => {
    const off = plan(CRUMBLE, { active: false, updatedAt: at(12, 1, 17) });
    expect(eggHoldOn(hens(), [CRUMBLE], [off], at(12, 5))?.clearsOn).toEqual(new Date(2026, 11, 8));
    expect(eggHoldOn(hens(), [CRUMBLE], [off], at(12, 8))).toBeUndefined();
  });

  it("ends with the plan when the tag names no days", () => {
    const off = plan(STARTER, { active: false, updatedAt: at(12, 1) });
    expect(eggHoldOn(hens(), [STARTER], [off], at(12, 2))).toBeUndefined();
  });

  it("outlasts a medicine while it is still being fed", () => {
    const flock = hens({ medicines: [wormer()] });
    expect(eggHoldOn(flock, [STARTER], [plan(STARTER)], at(12, 2))?.source).toBe("feed");
  });
});

describe("the holds put in front of eggs leaving the place", () => {
  const pullets = hens({ id: id(2), name: "Pullets" });
  const input = {
    flocks: [hens(), pullets],
    feeds: [STARTER],
    plans: [plan(STARTER, { flockIds: [id(2)] })],
    on: at(12, 10),
  };

  it("leaves out a held flock that the collections say is not laying", () => {
    const logs = [log(id(1), at(12, 9)), log(id(1), at(12, 2))];
    expect(eggHoldsOn({ ...input, logs })).toEqual([]);
  });

  it("never leaves out a flock held by a medicine, whatever the collections say", () => {
    // Every basket logged under the pullets: the hens' wormer still counts.
    const flocks = [hens({ medicines: [wormer()] }), pullets];
    const logs = [log(id(2), at(12, 9)), log(id(2), at(12, 2))];
    const holds = eggHoldsOn({ ...input, flocks, logs });
    expect(holds.map((hold) => [hold.flockName, hold.source])).toEqual([
      ["Pullets", "feed"],
      ["Hens", "medicine"],
    ]);
  });

  it("still counts a medicine on a flock whose longer feed hold is left out", () => {
    // Pullets on starter (no end) and wormed: the baskets all name the hens,
    // so the feed is left out, and the wormer underneath it is not.
    const flocks = [hens(), { ...pullets, medicines: [wormer()] }];
    const logs = [log(id(1), at(12, 9))];
    const holds = eggHoldsOn({ ...input, flocks, logs });
    expect(holds.map((hold) => [hold.flockName, hold.source, hold.product])).toEqual([
      ["Pullets", "medicine", "Wormer"],
    ]);
  });

  it("keeps it in when its own eggs were collected in the last thirty days", () => {
    const logs = [log(id(1), at(12, 9)), log(id(2), at(11, 15))];
    expect(eggHoldsOn({ ...input, logs }).map((hold) => hold.flockName)).toEqual(["Pullets"]);
  });

  it("keeps it in when a collection names no flock, or nothing was collected", () => {
    expect(eggHoldsOn({ ...input, logs: [log(undefined, at(12, 9))] })).toHaveLength(1);
    expect(eggHoldsOn({ ...input, logs: [] })).toHaveLength(1);
    expect(eggHoldsOn({ ...input, logs: [log(id(1), at(10, 1))] })).toHaveLength(1);
  });

  it("leaves out a flock that is switched off or deleted", () => {
    const off = { ...input, flocks: [hens(), { ...pullets, active: false }], logs: [] };
    expect(eggHoldsOn(off)).toEqual([]);
    const gone = { ...input, flocks: [hens(), { ...pullets, deletedAt: at(12, 1) }], logs: [] };
    expect(eggHoldsOn(gone)).toEqual([]);
  });

  it("puts the hold with no end first, then the longest", () => {
    const flocks = [
      hens({ medicines: [wormer()] }),
      pullets,
      hens({ id: id(3), name: "Quail", medicines: [wormer({ eggWithdrawalDays: 30 })] }),
    ];
    const holds = eggHoldsOn({ ...input, flocks, logs: [] });
    expect(holds.map((hold) => hold.flockName)).toEqual(["Pullets", "Quail", "Hens"]);
  });
});

describe("a hold that has just ended", () => {
  const input = { flocks: [hens({ medicines: [wormer()] })], feeds: [], plans: [], logs: [] };

  it("is named for a fortnight after its clear day, and not while it holds", () => {
    // Given Dec 1, fourteen days: held through Dec 14, clear on Dec 15.
    expect(eggHoldsJustEnded({ ...input, on: at(12, 14) })).toEqual([]);
    const ended = eggHoldsJustEnded({ ...input, on: at(12, 15) });
    expect(ended.map((hold) => [hold.flockName, hold.product])).toEqual([["Hens", "Wormer"]]);
    expect(ended[0]?.clearsOn).toEqual(at(12, 15, 0));
    expect(eggHoldsJustEnded({ ...input, on: at(12, 28) })).toHaveLength(1);
    expect(eggHoldsJustEnded({ ...input, on: at(12, 29) })).toEqual([]);
  });

  it("says nothing of an old hold while a newer one still holds the flock", () => {
    const flocks = [
      hens({
        medicines: [wormer(), wormer({ id: id(21), givenOn: at(12, 10), product: "Tonic" })],
      }),
    ];
    // Dec 16: the wormer cleared yesterday, the tonic holds until Dec 24.
    expect(eggHoldsOn({ ...input, flocks, on: at(12, 16) })).toHaveLength(1);
    expect(eggHoldsJustEnded({ ...input, flocks, on: at(12, 16) })).toEqual([]);
  });

  it("never calls a hold ended while its clear day is still ahead", () => {
    // The crumble stopped Dec 1 with seven days on its tag: clear Dec 8. The
    // hens' last basket was Nov 5 and the pullets' Dec 6, so on Dec 7 the
    // thirty-day window names only the pullets and the hold is left out;
    // looking back to Dec 2 it is still in. It has not ended.
    const feed = {
      flocks: [hens(), hens({ id: id(2), name: "Pullets" })],
      feeds: [CRUMBLE],
      plans: [plan(CRUMBLE, { active: false, updatedAt: at(12, 1) })],
      logs: [log(id(1), at(11, 5)), log(id(2), at(12, 6))],
    };
    expect(eggHoldsOn({ ...feed, on: at(12, 2) })).toHaveLength(1);
    expect(eggHoldsOn({ ...feed, on: at(12, 7) })).toEqual([]);
    expect(eggHoldsJustEnded({ ...feed, on: at(12, 7) })).toEqual([]);
  });

  it("names the one that ended last", () => {
    const flocks = [
      hens({
        medicines: [
          wormer({ eggWithdrawalDays: 5 }),
          wormer({ id: id(21), givenOn: at(12, 3), product: "Tonic", eggWithdrawalDays: 7 }),
        ],
      }),
    ];
    // Wormer clear Dec 6, tonic clear Dec 10.
    expect(eggHoldsJustEnded({ ...input, flocks, on: at(12, 12) })[0]?.product).toBe("Tonic");
  });
});

describe("a hold in words", () => {
  it("names the day, the flock and what was given", () => {
    const hold = eggHoldOn(hens({ medicines: [wormer()] }), [], [], at(12, 2));
    if (hold === undefined) throw new Error("no hold");
    expect(eggHoldUntil(hold)).toBe("held until Dec 15, 2026");
    expect(eggHoldLine(hold)).toBe("Hens: held until Dec 15, 2026. Wormer");
  });

  it("says a feed holds them while it is fed, and the laying-hen warning", () => {
    const hold = eggHoldOn(hens(), [STARTER], [plan(STARTER)], at(12, 2));
    if (hold === undefined) throw new Error("no hold");
    expect(eggHoldUntil(hold)).toBe("held while Medicated starter is fed");
    expect(eggHoldLine(hold)).toBe(
      "Hens: held while it is fed. Medicated starter, a medicated feed not for laying hens",
    );
  });
});

describe("the flock's medicine list", () => {
  it("keeps the newest first and changes an entry in place", () => {
    const older = wormer({ id: id(21), givenOn: at(6, 1) });
    const list = withMedicine([older], wormer());
    expect(list.map((entry) => entry.id)).toEqual([id(20), id(21)]);
    const changed = withMedicine(list, wormer({ product: "Wormer plus" }));
    expect(changed).toHaveLength(2);
    expect(changed[0]?.product).toBe("Wormer plus");
    expect(withoutMedicine(changed, id(20)).map((entry) => entry.id)).toEqual([id(21)]);
  });

  it("needs the name on the bottle, and whole days no less than zero", () => {
    const parse = (medicine: unknown) =>
      flockSchema.safeParse(hens({ medicines: [medicine] as never }));
    expect(parse(wormer()).success).toBe(true);
    expect(parse(wormer({ product: "  " })).error?.issues[0]?.message).toBe(
      "Say what was given, the name on the bottle",
    );
    expect(parse(wormer({ eggWithdrawalDays: -1 })).success).toBe(false);
    expect(parse(wormer({ eggWithdrawalDays: 2.5 })).success).toBe(false);
    expect(flockSchema.safeParse(hens({ medicines: [wormer(), wormer()] })).success).toBe(false);
  });
});

describe("eggs that went while they were held", () => {
  it("keep the reason, and it cannot be blank", () => {
    const entry = { ...base, id: id(60), disposedOn: at(12, 2), quantity: 12, kind: "sold" };
    expect(
      eggDispositionSchema.safeParse({ ...entry, holdReason: "From the hens, not the pullets" })
        .success,
    ).toBe(true);
    expect(eggDispositionSchema.safeParse({ ...entry, holdReason: "  " }).success).toBe(false);
    expect(eggDispositionSchema.safeParse(entry).success).toBe(true);
  });
});

describe("the day the eggs clear, on the calendar", () => {
  const rows = (flocks: Flock[], feeds: MedicatedFeed[] = [], plans: Plan[] = []) =>
    eggClearEntries({ flocks, feeds, plans, now: at(12, 5) });

  it("puts one row on the clear day for each medicine with days on its label", () => {
    const entries = rows([
      hens({
        medicines: [
          wormer(),
          wormer({ id: id(21), product: "Vitamins", eggWithdrawalDays: undefined }),
          wormer({ id: id(22), product: "Electrolytes", eggWithdrawalDays: 0 }),
        ],
      }),
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      kind: "withdrawal_end",
      module: "poultry",
      title: "Hens: eggs clear of Wormer",
      detail: "14 day egg withdrawal",
      allDay: true,
      source: { entity: "flocks", id: id(1) },
    });
    // Given Dec 1 at midday, fourteen days: Dec 15, still at midday.
    expect(entries[0]?.at).toEqual(at(12, 15));
    expect(entries[0]?.id.endsWith(`:${id(20)}`)).toBe(true);
  });

  it("gives two medicines on one flock two different rows", () => {
    const entries = rows([
      hens({ medicines: [wormer(), wormer({ id: id(21), givenOn: at(12, 3) })] }),
    ]);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(2);
  });

  it("adds a row for a medicated feed that has stopped, and none while it is fed", () => {
    expect(rows([hens()], [CRUMBLE], [plan(CRUMBLE)])).toEqual([]);

    const stopped = rows(
      [hens()],
      [CRUMBLE],
      [plan(CRUMBLE, { active: false, updatedAt: at(12, 2) })],
    );
    expect(stopped).toHaveLength(1);
    expect(stopped[0]?.title).toBe("Hens: eggs clear of Antibiotic crumble");
    expect(stopped[0]?.at).toEqual(at(12, 9));
  });

  it("keeps the stopped feed's row when a medicine ends later", () => {
    const entries = rows(
      [hens({ medicines: [wormer({ eggWithdrawalDays: 30 })] })],
      [CRUMBLE],
      [plan(CRUMBLE, { active: false, updatedAt: at(12, 2) })],
    );
    expect(entries.map((entry) => entry.title).sort()).toEqual([
      "Hens: eggs clear of Antibiotic crumble",
      "Hens: eggs clear of Wormer",
    ]);
  });

  it("has nothing for a flock that is switched off or deleted", () => {
    expect(rows([hens({ active: false, medicines: [wormer()] })])).toEqual([]);
    expect(rows([{ ...hens({ medicines: [wormer()] }), deletedAt: at(12, 2) }])).toEqual([]);
  });
});
