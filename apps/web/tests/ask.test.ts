import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import {
  ASK_QUESTIONS,
  countLine,
  draftFrom,
  draftHref,
  draftLines,
  draftSeeds,
  eggsLately,
  namedAnimals,
  questionIn,
  whereAsked,
} from "@/app/(admin)/_components/ask";

/**
 * Ask (look K6): which question a line asks, who it names, and the entry a
 * line that says what happened would make. Made-up animals and places only.
 */

const DAISY = "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid;
const ROSE = "01ARZ3NDEKTSV4RRFFQ69G5A02" as Ulid;
const STAR = "01ARZ3NDEKTSV4RRFFQ69G5A03" as Ulid;
const MORNING = "01ARZ3NDEKTSV4RRFFQ69G5A04" as Ulid;
const DUKE = "01ARZ3NDEKTSV4RRFFQ69G5A05" as Ulid;
const NORTH = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;
const BARN = "01ARZ3NDEKTSV4RRFFQ69G5Z02" as Ulid;
const NOW = new Date(2026, 11, 11, 9);

function animal(over: Partial<Animal>): Animal {
  return {
    id: DAISY,
    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FP1",
    species: "cattle",
    sex: "female",
    status: "active",
    ownership: "own",
    dobIsEstimate: false,
    safetyLevel: 1,
    photoKeys: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...over,
  } as Animal;
}

const daisy = animal({ name: "Daisy", tagNumber: "12" });
const rose = animal({ id: ROSE, name: "Rose", tagNumber: "40" });
const star = animal({ id: STAR, name: "Star" });
const morning = animal({ id: MORNING, name: "Morning Star" });
const duke = animal({ id: DUKE, name: "Duke", sex: "steer" as Animal["sex"], tagNumber: "7" });
const herd = [daisy, rose, star, morning, duke];
const places = [
  { id: NORTH, name: "North pasture" },
  { id: BARN, name: "Barn" },
];

describe("Ask: which question a line asks", () => {
  it("answers every question it offers to tap", () => {
    for (const question of ASK_QUESTIONS) {
      expect(questionIn(question.label)).toBe(question.id);
    }
  });

  it("takes a single word, and a longer line only when it asks", () => {
    expect(questionIn("withdrawal")).toBe("withdrawal");
    expect(questionIn("is anything overdue?")).toBe("late");
    expect(questionIn("how many eggs did we get")).toBe("eggs");
    expect(questionIn("Daisy calved late")).toBeUndefined();
    expect(questionIn("12 eggs")).toBeUndefined();
    expect(questionIn("")).toBeUndefined();
  });

  it("finds who a where question is about", () => {
    expect(whereAsked("Where is Daisy?")).toBe("daisy");
    expect(whereAsked("where's morning star")).toBe("morning star");
    expect(whereAsked("Daisy")).toBeUndefined();
  });
});

describe("Ask: who a line names", () => {
  it("finds names in the order said, the longer name first", () => {
    expect(namedAnimals("moved Rose and Daisy", herd).map((one) => one.id)).toEqual([ROSE, DAISY]);
    expect(namedAnimals("Morning Star is limping", herd).map((one) => one.id)).toEqual([MORNING]);
    expect(namedAnimals("star is limping", herd).map((one) => one.id)).toEqual([STAR]);
  });

  it("finds a tag, written bare, with a hash or after the word tag", () => {
    expect(namedAnimals("#12 limping", herd).map((one) => one.id)).toEqual([DAISY]);
    expect(namedAnimals("tag 40 limping", herd).map((one) => one.id)).toEqual([ROSE]);
    // 12 is the weight here, not the cow.
    expect(namedAnimals("40 weighed 12", herd, new Set(["12"])).map((one) => one.id)).toEqual([
      ROSE,
    ]);
  });

  it("finds an animal whose tag is a word, said like a name", () => {
    const bluebell = animal({ id: STAR, tagNumber: "Bluebell" });
    expect(namedAnimals("bluebell", [daisy, bluebell])).toEqual([bluebell]);
    expect(draftFrom("Bluebell weighed 1234", [daisy, bluebell], places, NOW)).toMatchObject({
      kind: "weight",
      weight: "1234",
      animals: [bluebell],
    });
  });

  it("finds her through a possessive", () => {
    expect(namedAnimals("Daisy's foot is sore", herd)).toEqual([daisy]);
    // Her calf has a record of its own, and is not her.
    expect(namedAnimals("Daisy's calf is limping", herd)).toEqual([]);
    expect(draftFrom("Daisy's calf weighed 80 lb", herd, places, NOW)).toMatchObject({
      kind: "weight",
      animals: [],
    });
    expect(draftFrom("Daisy's weight is 1240", herd, places, NOW)).toMatchObject({
      kind: "weight",
      weight: "1240",
      animals: [daisy],
    });
  });

  it("does not take a dose, a count of days or a decimal for a tag", () => {
    const ten = animal({ id: STAR, name: "Clover", tagNumber: "10" });
    const all = [...herd, ten];
    // Duke wears 7 and Clover wears 10.
    expect(namedAnimals("Gave Daisy 10 cc penicillin", all)).toEqual([daisy]);
    expect(namedAnimals("Treated Daisy for 7 days", all)).toEqual([daisy]);
    expect(namedAnimals("Daisy 7.5 on the tape", all)).toEqual([daisy]);
    // Twelve cows, not the cow wearing 12.
    expect(draftFrom("moved 12 cows to the north pasture", all, places, NOW)).toMatchObject({
      kind: "move",
      animals: [],
      place: { id: NORTH },
    });
    // Said as a tag, it is one, whatever follows.
    expect(namedAnimals("#7 days from weaning", all)).toEqual([duke]);
    expect(namedAnimals("tag 10 limping", all)).toEqual([ten]);
  });

  it("does not take a tag that is a color for somebody's name", () => {
    const red = animal({ id: STAR, tagNumber: "Red" });
    expect(draftFrom("moved the red heifer to the barn", [daisy, red], places, NOW)).toMatchObject({
      kind: "move",
      animals: [],
    });
  });

  it("finds both when two share a name", () => {
    const twin = animal({ id: ROSE, name: "Daisy" });
    expect(namedAnimals("Daisy limping", [daisy, twin])).toHaveLength(2);
  });
});

describe("Ask: a line that says what happened", () => {
  it("reads a weight, with or without a unit or a comma", () => {
    expect(draftFrom("Daisy weighed 1240", herd, places, NOW)).toMatchObject({
      kind: "weight",
      weight: "1240",
      animals: [daisy],
    });
    expect(draftFrom("Daisy 1,240 lbs", herd, places, NOW)).toMatchObject({
      kind: "weight",
      weight: "1240",
    });
    expect(draftFrom("weighed 12 at 1180.5", herd, places, NOW)).toMatchObject({
      weight: "1180.5",
      animals: [daisy],
    });
  });

  it("reads the weight after her name, and the last number when a tag is said too", () => {
    expect(draftFrom("Weighed Daisy 1240", herd, places, NOW)).toMatchObject({
      weight: "1240",
      animals: [daisy],
    });
    expect(draftFrom("12 weighed 1240", herd, places, NOW)).toMatchObject({
      weight: "1240",
      animals: [daisy],
    });
  });

  it("reads what she weighs, not what she gained or the time of day", () => {
    const weight = (line: string) => draftFrom(line, herd, places, NOW)?.weight;
    expect(weight("Daisy weighed 1240, up 50 lb")).toBe("1240");
    expect(weight("Daisy weighed 1240 and gained 30 lb")).toBe("1240");
    expect(weight("Daisy weighed 1240 at 9 am")).toBe("1240");
    expect(weight("Daisy weighed 1240 today, 50 more than last time")).toBe("1240");
  });

  it("keeps an entry to the clause its verb is in", () => {
    const died = draftFrom("Rose limping, Duke died", herd, places, NOW)!;
    expect(died.kind).toBe("death");
    expect([...died.animals, ...died.leftOut]).toEqual([duke]);
    expect(draftFrom("Daisy in heat, Rose weighed 1240", herd, places, NOW)).toMatchObject({
      kind: "weight",
      weight: "1240",
      animals: [rose],
    });
    // A clause of names only belongs with the verb.
    const moved = draftFrom("Moved Daisy, Rose and Star to the barn", herd, places, NOW)!;
    expect(moved.animals).toEqual([daisy, rose, star]);
    expect(moved.place?.id).toBe(BARN);
    // A note is about everyone in it.
    expect(draftFrom("note: Rose limping, Daisy fine", herd, places, NOW)?.animals).toEqual([
      rose,
      daisy,
    ]);
  });

  it("leaves out who she is put in with, and who she is bred to", () => {
    expect(draftFrom("put Daisy in with Rose", herd, places, NOW)).toMatchObject({
      kind: "move",
      animals: [daisy],
      leftOut: [],
    });
    expect(draftFrom("Daisy bred to Duke", herd, places, NOW)).toMatchObject({
      kind: "breeding",
      animals: [daisy],
      leftOut: [],
    });
  });

  it("does not hear an entry in words that only look like one", () => {
    const kind = (line: string) => draftFrom(line, herd, places, NOW)?.kind;
    expect(kind("Rose covered in mud")).toBe("note");
    expect(kind("Rose showing heat stress")).toBe("note");
    expect(kind("Rose limping, dead grass by the gate")).toBe("note");
    expect(kind("Gave Daisy first aid")).toBe("treatment");
    // Said of feed as often as of a cow: nothing, when nobody is named.
    expect(kind("put 2 bags of feed in the barn")).toBeUndefined();
    expect(kind("gave the hens 5 lb of scratch")).toBeUndefined();
    expect(kind("50 lb of feed")).toBeUndefined();
  });

  it("reads feed bought as feed or supplies in", () => {
    const bought = draftFrom("Bought 50 lb of feed", herd, places, NOW)!;
    expect(bought).toMatchObject({ kind: "supplies", animals: [], leftOut: [] });
    expect(draftLines(bought, () => "").lines).toEqual([
      "Say what came in on the next step",
      "Today",
    ]);
    expect(draftHref(bought, null)).toBe("/admin/log?kind=supplies&step=3");
  });

  it("reads feed as a feeding for nobody, not as somebody weighed", () => {
    expect(draftFrom("Fed 20 lb of grain to the hens", herd, places, NOW)).toEqual({
      kind: "feeding",
      animals: [],
      leftOut: [],
      implied: false,
      said: "Fed 20 lb of grain to the hens",
    });
    const fed = draftFrom("Fed Daisy 20 lb grain", herd, places, NOW)!;
    expect(fed).toMatchObject({ kind: "feeding", animals: [], leftOut: [] });
    expect(draftLines(fed, () => "").lines).toEqual([
      "Tick the round or log the amount on the next step",
      "Today",
    ]);
  });

  it("reads what happened to her before what she weighed when it did", () => {
    expect(draftFrom("Daisy calved, calf weighed 80 lb", herd, places, NOW)).toMatchObject({
      kind: "calving",
    });
    expect(draftFrom("sold Daisy at 1240 lb", herd, places, NOW)).toMatchObject({ kind: "sale" });
  });

  it("moves to the place after to or in, never the one it is from", () => {
    const to = (line: string) => draftFrom(line, herd, places, NOW)?.place?.id;
    expect(to("Moved Rose from the north pasture to the barn")).toBe(BARN);
    expect(to("Moved Rose to the barn from the north pasture")).toBe(BARN);
    expect(to("put Daisy in the barn")).toBe(BARN);
    expect(to("moved Rose out of the barn")).toBeUndefined();
    expect(to("moved Rose off the north pasture")).toBeUndefined();
    expect(to("moved Rose north pasture")).toBe(NORTH);
  });

  it("reads a move and where to, without finding a cow inside the place's name", () => {
    const north = animal({ id: STAR, name: "North" });
    const draft = draftFrom(
      "Moved Daisy and Rose to the north pasture",
      [...herd, north],
      places,
      NOW,
    );
    expect(draft).toMatchObject({ kind: "move", place: { id: NORTH } });
    expect(draft?.animals.map((one) => one.id)).toEqual([DAISY, ROSE]);
  });

  it("reads eggs, heat, a treatment and a note", () => {
    expect(draftFrom("12 eggs", herd, places, NOW)).toMatchObject({ kind: "eggs", eggs: 12 });
    expect(draftFrom("Daisy in heat", herd, places, NOW)).toMatchObject({ kind: "heat" });
    expect(draftFrom("Gave Rose 5cc of penicillin", herd, places, NOW)).toMatchObject({
      kind: "treatment",
      animals: [rose],
    });
    expect(draftFrom("Rose limping on the back left", herd, places, NOW)).toMatchObject({
      kind: "note",
      animals: [rose],
    });
  });

  it("counts eggs in dozens, and only a whole basket that was collected", () => {
    const eggs = (line: string) => draftFrom(line, herd, places, NOW)?.eggs;
    expect(eggs("2 dozen eggs")).toBe(24);
    expect(eggs("a dozen eggs")).toBe(12);
    expect(eggs("half dozen eggs")).toBe(6);
    expect(eggs("12 brown eggs")).toBe(12);
    expect(eggs("eggs: 14")).toBe(14);
    expect(draftFrom("2.5 eggs", herd, places, NOW)).toBeUndefined();
    expect(draftFrom("99999 eggs", herd, places, NOW)).toBeUndefined();
    expect(draftFrom("9999 dozen eggs", herd, places, NOW)).toBeUndefined();
    expect(draftFrom("0 eggs today", herd, places, NOW)).toBeUndefined();
    // Not a basket, and not a sale of the cow called Rose either.
    expect(draftFrom("Sold 12 eggs to Rose", herd, places, NOW)).toBeUndefined();
  });

  it("says when nothing in the line said what was done", () => {
    expect(draftFrom("Rose limping on the back left", herd, places, NOW)?.implied).toBe(true);
    expect(draftFrom("note: Rose limping", herd, places, NOW)?.implied).toBe(false);
    expect(draftFrom("Daisy weighed 1240", herd, places, NOW)?.implied).toBe(false);
  });

  it("leaves out an animal the entry is not written for, and says so", () => {
    const draft = draftFrom("Daisy and Duke in heat", herd, places, NOW);
    expect(draft?.animals).toEqual([daisy]);
    expect(draft?.leftOut).toEqual([duke]);
    expect(draftLines(draft!, (one) => one.name ?? "").leftOut).toBe(
      "Left out: Duke. Heat is not logged for that one here.",
    );
  });

  it("says a calving is one animal at a time, not that it is not logged for her", () => {
    const draft = draftFrom("Daisy and Rose calved", herd, places, NOW)!;
    expect(draft.animals).toEqual([daisy]);
    expect(draftLines(draft, (one) => one.name ?? "").leftOut).toBe(
      "Left out: Rose. Calving is logged one animal at a time.",
    );
  });

  it("is not a draft for a question, one word, or a name alone", () => {
    expect(draftFrom("Who weighed the most?", herd, places, NOW)).toBeUndefined();
    expect(draftFrom("Daisy", herd, places, NOW)).toBeUndefined();
    expect(draftFrom("Morning Star", herd, places, NOW)).toBeUndefined();
    expect(draftFrom("north pasture", herd, places, NOW)).toBeUndefined();
  });

  it("keeps the kind when nobody is named, to choose on the next step", () => {
    const draft = draftFrom("weighed the calves", herd, places, NOW);
    expect(draft).toMatchObject({ kind: "weight", animals: [] });
    expect(draftLines(draft!, () => "").lines).toEqual(["Choose who on the next step", "Today"]);
  });

  it("words the entry and opens the Log on its last step with it", () => {
    const draft = draftFrom("Daisy weighed 1240", herd, places, NOW)!;
    expect(draftLines(draft, (one) => one.name ?? "")).toEqual({
      title: "Weight",
      lines: ["Daisy", "1240 lb", "Today"],
    });
    expect(draftHref(draft, "/admin/cattle")).toBe(
      `/admin/log?kind=weight&animals=${DAISY}&from=%2Fadmin%2Fcattle&step=3`,
    );
    expect(draftSeeds(draft)).toEqual({ "weight.values": JSON.stringify({ [DAISY]: "1240" }) });
  });

  it("carries a move's place and an egg count in the address, and a note's words in its field", () => {
    const move = draftFrom("moved Daisy to the barn", herd, places, NOW)!;
    expect(draftHref(move, null)).toBe(`/admin/log?kind=move&animals=${DAISY}&to=${BARN}&step=3`);
    const eggs = draftFrom("collected 9 eggs", herd, places, NOW)!;
    expect(draftHref(eggs, null)).toBe("/admin/log?kind=eggs&step=3&count=9");
    const note = draftFrom("note: Rose limping", herd, places, NOW)!;
    expect(draftSeeds(note)).toEqual({ "note.text": "Rose limping" });
    for (const line of ["Notes: Rose limping", "Note. Rose limping"]) {
      const said = draftFrom(line, herd, places, NOW)!;
      expect(said).toMatchObject({ kind: "note", animals: [rose] });
      expect(draftSeeds(said)).toEqual({ "note.text": "Rose limping" });
    }
  });
});

describe("Ask: counting", () => {
  it("says none, one and many", () => {
    expect(countLine(0, "one", "many", "none")).toBe("none");
    expect(countLine(1, "one", "many", "none")).toBe("one");
    expect(countLine(4, "one", "many", "none")).toBe("many");
  });

  it("adds up the last seven days of eggs, today included", () => {
    const flock = "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid;
    const day = (back: number) => new Date(2026, 11, 11 - back, 12);
    const { total, byFlock } = eggsLately(
      [
        { flockId: flock, collectedOn: day(0), total: 10 },
        { flockId: flock, collectedOn: day(6), total: 8 },
        { flockId: undefined, collectedOn: day(3), total: 2 },
        { flockId: flock, collectedOn: day(7), total: 99 },
        // Dated tomorrow by mistake: not the last seven days.
        { flockId: flock, collectedOn: day(-1), total: 50 },
      ],
      NOW,
    );
    expect(total).toBe(20);
    expect(byFlock.get(flock)).toBe(18);
    expect(byFlock.get(undefined)).toBe(2);
  });
});
