import { describe, expect, it } from "vitest";

import type { ChoreEntry, FeedingPlan, Ulid } from "@galaxy-farm/core";

import {
  cattleFeedingKeys,
  collapseFeedingRounds,
  feedingRoundId,
  roundTargets,
  stopName,
} from "@/lib/feeding-rounds";

/**
 * Feeding folded to one chore per part of the day (Eli, 2026-12-02): the
 * lists say "Morning cattle feeding", and the pens behind it stay ticked under
 * their own ids.
 */

const DAY = "2026-12-02";
const due = (hour: number) => new Date(2026, 11, 2, hour, 0);

function trip(
  ref: string,
  time: string,
  title: string,
  fields: Partial<ChoreEntry> = {},
): ChoreEntry {
  return {
    id: `feeding:zone:${ref}:${time}:${DAY}`,
    title,
    dueAt: due(time === "morning" ? 11 : 20),
    carriedOver: false,
    overdue: false,
    ...fields,
  };
}

const CHECK_WATER: ChoreEntry = {
  id: "occurrence:01ARZ3NDEKTSV4RRFFQ69G5T01:2026-12-02",
  title: "Check water",
  dueAt: due(11),
  carriedOver: false,
  overdue: false,
};

/** Every trip foldable, for the tests about folding itself. */
function fold(entries: readonly ChoreEntry[]) {
  return collapseFeedingRounds(
    entries,
    new Set(entries.map((entry) => entry.sourceKey ?? entry.id)),
  );
}

describe("collapseFeedingRounds", () => {
  it("folds each part of the day's trips into one round, in the first trip's place", () => {
    const { entries, rounds } = fold([
      trip("A", "morning", "Morning feed · Cows"),
      CHECK_WATER,
      trip("B", "morning", "Morning feed · Show heifers"),
      trip("A", "evening", "Evening feed · Cows"),
    ]);

    expect(entries.map((entry) => entry.title)).toEqual([
      "Morning cattle feeding",
      "Check water",
      "Evening cattle feeding",
    ]);
    expect(entries[0]?.id).toBe(feedingRoundId("morning", DAY));
    expect(entries[0]?.detail).toBe("Cows, Show heifers");
    expect(rounds.get(feedingRoundId("morning", DAY))?.stops).toHaveLength(2);
  });

  it("finds a ticked trip by the key its row kept", () => {
    const ticked: ChoreEntry = {
      id: "01ARZ3NDEKTSV4RRFFQ69G5K01",
      taskId: "01ARZ3NDEKTSV4RRFFQ69G5K01" as Ulid,
      sourceKey: `feeding:zone:A:morning:${DAY}`,
      title: "Morning feed · Cows",
      dueAt: due(11),
      completedAt: due(7),
      carriedOver: false,
      overdue: false,
    };
    const { entries } = fold([
      ticked,
      trip("B", "morning", "Morning feed · Show heifers", { overdue: true }),
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0]?.completedAt).toBeUndefined();
    expect(entries[0]?.overdue).toBe(true);
    expect(entries[0]?.detail).toBe("1 of 2 fed · Show heifers left");
  });

  it("is done once every pen is, credited to the last tick", () => {
    const { entries } = fold([
      trip("A", "morning", "Morning feed · Cows", {
        completedAt: due(6),
        completedBy: "x" as Ulid,
      }),
      trip("B", "morning", "Morning feed · Heifers", {
        completedAt: due(8),
        completedBy: "y" as Ulid,
      }),
    ]);

    expect(entries[0]?.completedAt).toEqual(due(8));
    expect(entries[0]?.completedBy).toBe("y");
  });

  it("leaves a trip owed from an earlier day as it is", () => {
    const owed = trip("A", "morning", "Morning feed · Cows", { carriedOver: true });
    expect(fold([owed]).entries).toEqual([owed]);
  });
});

describe("roundTargets", () => {
  it("ticks only the pens still open, and un-ticks them all once done", () => {
    const open = fold([
      trip("A", "morning", "Morning feed · Cows", { completedAt: due(6) }),
      trip("B", "morning", "Morning feed · Heifers"),
    ]).rounds.get(feedingRoundId("morning", DAY))!;
    expect(roundTargets(open).done).toBe(true);
    expect(roundTargets(open).stops.map(stopName)).toEqual(["Heifers"]);

    const done = fold([
      trip("A", "morning", "Morning feed · Cows", { completedAt: due(6) }),
      trip("B", "morning", "Morning feed · Heifers", { completedAt: due(7) }),
    ]).rounds.get(feedingRoundId("morning", DAY))!;
    expect(roundTargets(done).done).toBe(false);
    expect(roundTargets(done).stops).toHaveLength(2);
  });
});

describe("only the cattle fold", () => {
  const plan = (n: number, name: string, species: string, place: string) =>
    ({
      id: `01ARZ3NDEKTSV4RRFFQ69G5PL${n}` as Ulid,
      propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid,
      createdAt: new Date(2026, 0, 1),
      updatedAt: new Date(2026, 0, 1),
      name,
      species,
      animalIds: [],
      flockIds: [],
      portion: "each",
      placeLabel: place,
      lines: [
        {
          feedTypeId: "01ARZ3NDEKTSV4RRFFQ69G5FD1",
          amount: { amount: 1, unit: "scoop" },
          frequency: "once_daily",
          timeOfDay: "morning",
        },
      ],
      active: true,
    }) as unknown as FeedingPlan;
  const date = new Date(2026, 11, 2, 12);

  it("leaves the dog, the cats and a pen shared with them as chores of their own", () => {
    const keys = cattleFeedingKeys(
      [
        plan(1, "Cows", "cattle", "North trap"),
        plan(2, "Show heifers", "cattle", "Barn"),
        plan(3, "Halsey", "dog", "Back porch"),
        plan(4, "Barn cats", "cat", "Barn"),
      ],
      date,
    );
    // The barn feeds heifers and cats together, so it is not cattle-only.
    expect([...keys]).toEqual([`feeding:place:north-trap:morning:${DAY}`]);

    const entries = [
      trip("x", "morning", "Morning feed · Cows", {
        id: `feeding:place:north-trap:morning:${DAY}`,
      }),
      trip("x", "morning", "Morning feed · Halsey", {
        id: `feeding:place:back-porch:morning:${DAY}`,
      }),
      trip("x", "morning", "Morning feed · Show heifers · Barn cats", {
        id: `feeding:place:barn:morning:${DAY}`,
      }),
    ];
    expect(collapseFeedingRounds(entries, keys).entries.map((entry) => entry.title)).toEqual([
      "Morning cattle feeding",
      "Morning feed · Halsey",
      "Morning feed · Show heifers · Barn cats",
    ]);
  });
});
