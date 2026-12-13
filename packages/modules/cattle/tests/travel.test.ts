import { describe, expect, it } from "vitest";

import type { Animal, AnimalPaper, Ulid } from "@galaxy-farm/core";

import { tripGapLine, tripGaps, type Trip } from "../src/domain/travel.js";

/**
 * What an animal is short of for a trip across a state line (CATTLE-R9,
 * CATTLE-R31, SHOW-R23, AI-R23): the official eartag where the federal rule
 * asks for one, and whatever is on the farm's vet's list.
 */

const at = (month: number, day: number) => new Date(2026, month - 1, day, 12);
const SHOW_DAY = at(12, 20);

function paper(over: Partial<AnimalPaper> = {}): AnimalPaper {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid,
    kind: "cvi",
    number: "TX-48211",
    issuedOn: at(12, 1),
    expiresOn: at(12, 31),
    ...over,
  };
}

/** A show heifer of ten months, tagged, with her papers as given. */
function heifer(over: Partial<Animal> = {}): Animal {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid,
    species: "cattle",
    name: "Clover",
    sex: "female",
    dob: at(2, 1),
    status: "active",
    ownership: "own",
    identifiers: [{ kind: "official_eartag", value: "840003123456789" }],
    ...over,
  } as Animal;
}

function trip(over: Partial<Trip> = {}): Trip {
  return {
    animal: heifer(),
    on: SHOW_DAY,
    toState: "OK",
    homeState: "TX",
    required: ["cvi"],
    shown: true,
    ...over,
  };
}

describe("a trip that stays home", () => {
  it("needs nothing in the farm's own state", () => {
    expect(tripGaps(trip({ toState: "TX" }))).toEqual([]);
  });

  it("is not judged while the farm's state or the destination is not known", () => {
    expect(tripGaps(trip({ homeState: undefined }))).toEqual([]);
    expect(tripGaps(trip({ toState: undefined }))).toEqual([]);
  });
});

describe("a trip across a state line", () => {
  it("names the health paper when there is none", () => {
    const gaps = tripGaps(trip());
    expect(gaps).toEqual([{ what: "cvi", why: "missing" }]);
    expect(tripGapLine(gaps[0]!)).toBe("No health paper (CVI) on file");
  });

  it("is covered by a health paper good on the day", () => {
    expect(tripGaps(trip({ animal: heifer({ papers: [paper()] }) }))).toEqual([]);
  });

  it("is covered by a paper written for that state, and not by one for another", () => {
    expect(tripGaps(trip({ animal: heifer({ papers: [paper({ toState: "OK" })] }) }))).toEqual([]);
    expect(tripGaps(trip({ animal: heifer({ papers: [paper({ toState: "KS" })] }) }))).toEqual([
      { what: "cvi", why: "missing" },
    ]);
  });

  it("says which paper ran out, and when", () => {
    const old = paper({ issuedOn: at(11, 1), expiresOn: at(12, 1) });
    const gaps = tripGaps(trip({ animal: heifer({ papers: [old] }) }));
    expect(gaps).toEqual([{ what: "cvi", why: "expired", paper: old }]);
    expect(tripGapLine(gaps[0]!)).toBe("Health paper (CVI) TX-48211 ran out Dec 1, 2026");
  });

  it("gives a health paper saved with no last day thirty days and no more", () => {
    const blank = paper({ issuedOn: at(11, 1), expiresOn: undefined });
    const gaps = tripGaps(trip({ animal: heifer({ papers: [blank] }) }));
    expect(gaps[0]?.why).toBe("expired");
    expect(tripGapLine(gaps[0]!)).toBe("Health paper (CVI) TX-48211 ran out Dec 1, 2026");
  });

  it("says a paper dated after the trip does not cover it", () => {
    const late = paper({ issuedOn: at(12, 22), expiresOn: at(1, 21) });
    const gaps = tripGaps(trip({ animal: heifer({ papers: [late] }) }));
    expect(gaps[0]?.why).toBe("early");
    expect(tripGapLine(gaps[0]!)).toBe("Health paper (CVI) TX-48211 is dated after the trip");
  });

  it("takes the one good paper among old ones", () => {
    const old = paper({
      id: "01ARZ3NDEKTSV4RRFFQ69G5P02" as Ulid,
      issuedOn: at(6, 1),
      expiresOn: at(7, 1),
    });
    expect(tripGaps(trip({ animal: heifer({ papers: [old, paper()] }) }))).toEqual([]);
  });

  it("checks everything on the vet's list, in its order", () => {
    const gaps = tripGaps(
      trip({ animal: heifer({ papers: [paper()] }), required: ["cvi", "tb_test", "permit"] }),
    );
    expect(gaps.map((gap) => gap.what)).toEqual(["tb_test", "permit"]);
    expect(gaps.map(tripGapLine)).toEqual(["No TB test on file", "No entry permit on file"]);
  });

  it("asks for nothing more when the vet's list is empty", () => {
    expect(tripGaps(trip({ required: [] }))).toEqual([]);
  });

  it("asks a shown calf of any age for an official eartag", () => {
    const gaps = tripGaps(trip({ animal: heifer({ identifiers: [], papers: [paper()] }) }));
    expect(gaps).toEqual([{ what: "official_eartag", why: "missing" }]);
    expect(tripGapLine(gaps[0]!)).toBe("No official eartag on file");
  });

  it("does not ask a young steer that is sold, not shown, for an eartag", () => {
    const steer = heifer({ sex: "steer", identifiers: [], papers: [paper()] });
    expect(tripGaps(trip({ animal: steer, shown: false }))).toEqual([]);
  });

  it("asks an intact cow of 18 months or more for one when she is sold", () => {
    const cow = heifer({ dob: new Date(2023, 0, 1, 12), identifiers: [], papers: [paper()] });
    expect(tripGaps(trip({ animal: cow, shown: false })).map((gap) => gap.what)).toEqual([
      "official_eartag",
    ]);
  });
});
