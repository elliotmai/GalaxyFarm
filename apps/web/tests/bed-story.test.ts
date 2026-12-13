import { describe, expect, it } from "vitest";

import { bedHref, bedNews, bedStory } from "@/lib/bed-story";

const NOW = new Date("2026-12-11T09:00:00");
const RAISED = { type: "raised_bed", lengthFt: 8, widthFt: 4 } as const;

describe("a garden bed in sentences", () => {
  it("says what it is, how big, what is in it and when it last had water", () => {
    expect(
      bedStory({
        bed: RAISED,
        growing: ["Tomato", "Basil"],
        fill: "about 60% full",
        lastWatered: new Date("2026-12-09T08:00:00"),
        now: NOW,
      }),
    ).toEqual([
      "Raised bed, 8 by 4 feet, 32 square feet.",
      "Tomato and basil are growing here, about 60% full.",
      "Last watered December 9.",
    ]);
  });

  it("says one crop in the singular, and an empty bed plainly", () => {
    expect(bedStory({ bed: RAISED, growing: ["Garlic"], now: NOW })[1]).toBe(
      "Garlic is growing here.",
    );
    expect(bedStory({ bed: RAISED, growing: [], now: NOW })[1]).toBe(
      "Nothing is in the ground here.",
    );
  });

  it("leaves the size out when it was never measured", () => {
    expect(bedStory({ bed: { type: "row", lengthFt: 20 }, growing: [], now: NOW })[0]).toBe("Row.");
  });
});

describe("the news on a garden bed", () => {
  const bed = { active: true };

  it("leads with a bed that is out of use, then what is ready to pick", () => {
    expect(
      bedNews({ bed: { active: false }, picking: ["Tomato"], clashes: [], growing: 1 }).text,
    ).toBe("Switched off");
    expect(
      bedNews({
        bed,
        picking: ["Tomato", "Basil"],
        clashes: [{ a: "Tomato", b: "Potato" }],
        growing: 3,
      }),
    ).toEqual({ text: "Ready to pick", detail: "tomato and basil", tone: "plain" });
  });

  it("says to wait on a ripe crop a spray is holding back, before anything is ready", () => {
    expect(bedNews({ bed, picking: ["Basil"], held: ["Tomato"], clashes: [], growing: 2 })).toEqual(
      { text: "Wait to pick", detail: "tomato; basil ready", tone: "danger" },
    );
    expect(bedNews({ bed, picking: [], held: ["Tomato"], clashes: [], growing: 1 }).detail).toBe(
      "tomato",
    );
    // One crop with a planting held and another free is said once, as a wait.
    expect(
      bedNews({ bed, picking: ["Tomato", "Basil"], held: ["Tomato"], clashes: [], growing: 3 })
        .detail,
    ).toBe("tomato; basil ready");
    expect(
      bedNews({ bed, picking: ["Tomato"], held: ["Tomato"], clashes: [], growing: 2 }).detail,
    ).toBe("tomato");
    expect(bedNews({ bed, picking: ["Basil"], held: [], clashes: [], growing: 2 }).text).toBe(
      "Ready to pick",
    );
  });

  it("names two crops that should not share a bed", () => {
    expect(
      bedNews({ bed, picking: [], clashes: [{ a: "Tomato", b: "Potato" }], growing: 2 }),
    ).toEqual({ text: "Bad neighbors", detail: "tomato and potato", tone: "plain" });
  });

  it("says Empty, or how many are growing and how full it is", () => {
    expect(bedNews({ bed, picking: [], clashes: [], growing: 0 }).text).toBe("Empty");
    expect(bedNews({ bed, picking: [], clashes: [], growing: 2, fill: "full" })).toEqual({
      text: "2 growing",
      detail: "full",
      tone: "plain",
    });
  });
});

describe("a bed's address", () => {
  it("is built from its id", () => {
    expect(bedHref("01ARZ3NDEKTSV4RRFFQ69G5B01")).toBe(
      "/admin/garden/bed/01ARZ3NDEKTSV4RRFFQ69G5B01",
    );
  });
});
