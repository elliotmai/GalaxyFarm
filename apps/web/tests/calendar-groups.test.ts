import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { groupEntries } from "../lib/calendar.js";

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;

describe("breeding groups on the calendar", () => {
  const group = { id: id(1), name: "December Group", startsOn: new Date(2026, 11, 2, 12) };
  const entries = groupEntries(
    {
      groups: [group as never],
      dropOffs: [
        {
          id: id(2),
          groupId: id(1),
          ownerId: id(3),
          animalIds: [],
          droppedOffOn: new Date(2026, 11, 1, 12),
          pickUpOn: new Date(2026, 11, 20, 12),
        } as never,
      ],
      contacts: [{ id: id(3), name: "Edwin Waller" } as never],
    },
    new Date(2026, 11, 5, 12),
  );

  it("works out the protocol dates from the CIDR-in day", () => {
    const titles = entries.map((entry) => `${entry.title} ${entry.at.getDate()}`);
    expect(titles).toContain("December Group: CIDR in and GnRH 2");
    expect(titles).toContain("December Group: CIDR out and Lutalyse 9");
    expect(titles).toContain("December Group: breeding days 11");
  });

  it("names the owner on drop-offs and pick-ups", () => {
    expect(entries.map((entry) => entry.title)).toEqual(
      expect.arrayContaining(["Edwin Waller drops off", "Edwin Waller picks up"]),
    );
  });

  it("drops a finished group's dates (day 12 on, every cow home)", () => {
    const done = groupEntries(
      { groups: [group as never], dropOffs: [], contacts: [] },
      new Date(2026, 11, 20, 12),
    );
    expect(done).toEqual([]);
  });
});
