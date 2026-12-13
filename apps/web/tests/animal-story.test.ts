import { describe, expect, it } from "vitest";

import {
  animalNews,
  animalStory,
  careNews,
  daysAway,
  dueNews,
  pronounOf,
  storyDay,
  withdrawalNews,
} from "@/lib/animal-story";

const NOW = new Date("2026-12-11T10:00:00");
const cow = { sex: "female", dob: new Date("2020-06-01"), dobIsEstimate: false } as const;

describe("an animal's story in sentences", () => {
  it("tells a bred cow the way it would be said", () => {
    expect(
      animalStory({
        animal: cow,
        kind: "cow",
        now: NOW,
        bred: { date: new Date("2026-03-07T12:00:00"), method: "AI", sire: "Ridgeline" },
        lastCalf: { name: "Fern", sex: "female", bornOn: new Date("2025-12-20T12:00:00") },
      }),
    ).toEqual([
      "Six-year-old cow.",
      "Bred March 7 by AI to Ridgeline.",
      "Her last calf was Fern, a heifer, born December 20, 2025.",
    ]);
  });

  it("says a guessed birthday as a guess", () => {
    expect(animalStory({ animal: { ...cow, dobIsEstimate: true }, kind: "cow", now: NOW })[0]).toBe(
      "Cow, about six years old.",
    );
  });

  it("counts a young calf in months, weeks or days", () => {
    const calf = (dob: string) =>
      animalStory({
        animal: { sex: "male", dob: new Date(dob), dobIsEstimate: false },
        kind: "calf",
        now: NOW,
      })[0];
    expect(calf("2026-05-01T12:00:00")).toBe("Seven-month-old calf.");
    expect(calf("2026-11-10T12:00:00")).toBe("Four-week-old calf.");
    expect(calf("2026-12-09T08:00:00")).toBe("Two-day-old calf.");
  });

  it("says only what she is when no birthday is on file", () => {
    expect(
      animalStory({ animal: { sex: "female", dobIsEstimate: false }, kind: "heifer", now: NOW }),
    ).toEqual(["Heifer."]);
  });

  it("says her breed, and that it came from her parents when it did", () => {
    const story = animalStory({
      animal: cow,
      kind: "cow",
      now: NOW,
      breed: ["½ Maine-Anjou", "¼ Chi", "¼ Shorthorn"],
      breedFromParents: true,
    });
    expect(story[1]).toBe("She is ½ Maine-Anjou, ¼ Chi and ¼ Shorthorn, going by her parents.");
  });

  it("says the three biggest parts of a long makeup and leaves the rest to her details", () => {
    const story = animalStory({
      animal: cow,
      kind: "cow",
      now: NOW,
      breed: ["23.4% SS", "12% AN", "11.2% MA", "2.5% CA", "0.9% XX"],
      breedFromParents: true,
    });
    expect(story[1]).toBe(
      "She is 23.4% SS, 12% AN and 11.2% MA, among others, going by her parents.",
    );
  });

  it("says her dam and sire, and what she last weighed", () => {
    const story = animalStory({
      animal: { sex: "male", dob: new Date("2025-03-01"), dobIsEstimate: false },
      kind: "bull",
      now: NOW,
      dam: "Clover 12",
      sire: "Ridgeline",
      lastWeight: { lb: 1084.4, on: new Date("2026-10-02T12:00:00") },
    });
    expect(story).toEqual([
      // Past twenty the count stays a numeral.
      "21-month-old bull.",
      "Out of Clover 12, by Ridgeline.",
      "Weighed 1,084 lb on October 2.",
    ]);
  });

  it("names one parent when only one is on file", () => {
    const base = { animal: cow, now: NOW } as const;
    expect(animalStory({ ...base, dam: "Clover 12" })).toContain("Out of Clover 12.");
    expect(animalStory({ ...base, sire: "Ridgeline" })).toContain("Sired by Ridgeline.");
  });

  it("says the last heat only when she is not bred", () => {
    const heat = new Date("2026-11-20T12:00:00");
    expect(animalStory({ animal: cow, kind: "cow", now: NOW, lastHeat: heat })).toContain(
      "Last seen in heat November 20.",
    );
    expect(
      animalStory({
        animal: cow,
        kind: "cow",
        now: NOW,
        lastHeat: heat,
        bred: { date: new Date("2026-11-21T12:00:00"), method: "natural" },
      }),
    ).toEqual(["Six-year-old cow.", "Bred November 21."]);
  });

  it("words a last calf with whatever is known of it", () => {
    const born = new Date("2026-05-02T12:00:00");
    const last = (calf: { name?: string; sex?: "male" | "female" }) =>
      animalStory({ animal: cow, now: NOW, lastCalf: { ...calf, bornOn: born } }).at(-1);
    expect(last({ sex: "male" })).toBe("Her last calf was a bull, born May 2.");
    expect(last({ name: "Fern" })).toBe("Her last calf was Fern, born May 2.");
    expect(last({})).toBe("Her last calf was born May 2.");
  });

  it("says a stillborn calf as a loss, not as a calf born", () => {
    const story = animalStory({
      animal: cow,
      now: NOW,
      lastCalf: { sex: "female", bornOn: new Date("2026-05-02T12:00:00"), lost: true },
    });
    expect(story.at(-1)).toBe("She lost her last calf May 2.");
  });

  it("leaves out a parent on file with no name", () => {
    const story = animalStory({ animal: cow, now: NOW, dam: "", sire: "Ridgeline" });
    expect(story).toContain("Sired by Ridgeline.");
    expect(story.join(" ")).not.toContain("Out of");
  });

  it("picks the pronoun from the sex on file", () => {
    expect(pronounOf({ sex: "female" }).object).toBe("her");
    expect(pronounOf({ sex: "steer" }).object).toBe("him");
    expect(pronounOf({ sex: "unknown" }).object).toBe("it");
  });
});

describe("the news in the navy block", () => {
  it("says a calving by the weekday and how far off it is", () => {
    expect(dueNews(new Date("2026-12-14T08:00:00"), NOW)).toEqual({
      text: "Due Monday, Dec 14",
      detail: "in 3 days",
      tone: "plain",
    });
  });

  it("says a calving that is past its day as past", () => {
    expect(dueNews(new Date("2026-12-07T08:00:00"), NOW)).toEqual({
      text: "Was due Monday, Dec 7",
      detail: "4 days ago",
      tone: "plain",
    });
  });

  it("counts calendar days, not hours", () => {
    expect(daysAway(new Date("2026-12-11T23:00:00"), NOW)).toBe("today");
    expect(daysAway(new Date("2026-12-12T01:00:00"), NOW)).toBe("tomorrow");
    expect(daysAway(new Date("2026-12-10T23:00:00"), NOW)).toBe("yesterday");
    expect(daysAway(new Date("2026-12-08T12:00:00"), NOW)).toBe("3 days ago");
  });

  it("marks a withdrawal as the dangerous kind of news", () => {
    expect(withdrawalNews(new Date("2026-12-20T12:00:00"), "LA-200")).toEqual({
      text: "Under withdrawal",
      detail: "clears Sunday, Dec 20, LA-200",
      tone: "danger",
    });
  });

  it("adds the year to a day that is not this year", () => {
    expect(storyDay(new Date("2025-12-20T12:00:00"), NOW)).toBe("December 20, 2025");
    expect(storyDay(new Date("2026-03-07T12:00:00"), NOW)).toBe("March 7");
  });
});

describe("the news that leads an animal's page", () => {
  const HERE = { status: "active", diedOn: undefined } as const;

  it("says nothing when nothing is up", () => {
    expect(animalNews({ animal: HERE, now: NOW })).toBeUndefined();
  });

  it("puts having gone ahead of everything else", () => {
    const withdrawal = { clearsOn: new Date("2026-12-20T12:00:00"), product: "LA-200" };
    expect(
      animalNews({
        animal: { status: "deceased", diedOn: new Date("2026-11-30T12:00:00") },
        withdrawal,
        now: NOW,
      }),
    ).toEqual({ text: "Died November 30", tone: "plain" });
    expect(animalNews({ animal: { status: "deceased", diedOn: undefined }, now: NOW })?.text).toBe(
      "Died",
    );
    expect(
      animalNews({ animal: { status: "sold", diedOn: undefined }, withdrawal, now: NOW }),
    ).toEqual({
      text: "Sold",
      tone: "plain",
    });
    expect(animalNews({ animal: { status: "departed", diedOn: undefined }, now: NOW })?.text).toBe(
      "Left the farm",
    );
  });

  it("puts a withdrawal ahead of a calving, and a calving ahead of care", () => {
    const due = new Date("2026-12-14T12:00:00");
    const care = { label: "Farrier", dueOn: new Date("2026-12-12T12:00:00"), overdue: false };
    expect(
      animalNews({
        animal: HERE,
        withdrawal: { clearsOn: new Date("2026-12-20T12:00:00"), product: "LA-200" },
        due,
        care,
        now: NOW,
      }),
    ).toEqual({
      text: "Under withdrawal",
      detail: "clears Sunday, Dec 20, LA-200",
      tone: "danger",
    });
    expect(animalNews({ animal: HERE, due, care, now: NOW })).toEqual({
      text: "Due Monday, Dec 14",
      detail: "in 3 days",
      tone: "plain",
    });
    expect(animalNews({ animal: HERE, care, now: NOW })).toEqual({
      text: "Farrier due Saturday, Dec 12",
      detail: "tomorrow",
      tone: "plain",
    });
  });

  it("says care that is late in the danger tone, with the day it was due", () => {
    expect(
      careNews({ label: "Rabies", dueOn: new Date("2026-12-07T12:00:00"), overdue: true }, NOW),
    ).toEqual({ text: "Rabies overdue", detail: "was due Monday, Dec 7", tone: "danger" });
  });

  it("does not call boarding news: whose she is sits under her name", () => {
    expect(
      animalNews({ animal: { status: "boarding", diedOn: undefined }, now: NOW }),
    ).toBeUndefined();
  });
});
