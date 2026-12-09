import { describe, expect, it } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

import {
  breedingHistoryByYear,
  comparePapers,
  compareHerdIds,
  csvCell,
  hornLabel,
  hornsOf,
  papersCsv,
  papersHorns,
  papersRecord,
  registrationNumberFor,
  structureLines,
  type PapersRecord,
} from "../src/domain/herd-papers.js";
import type { BreedingRecord, CalvingLike } from "../src/domain/breeding-record.js";
import type { CattleProfile } from "../src/domain/cattle-profile.js";

const u = (value: string): Ulid => value as Ulid;
const ID = u("01HZ00000000000000000000A0");
const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function profile(overrides: Partial<CattleProfile> = {}): CattleProfile {
  return {
    id: u("01HZ00000000000000000000P1"),
    animalId: ID,
    breedComposition: [{ breed: "Maine-Anjou", percent: 50 }],
    geneticTests: [],
    registrations: [],
    ...overrides,
  } as unknown as CattleProfile;
}

const animal = {
  id: ID,
  name: "Aurora",
  tagNumber: "703E",
  color: "Red",
  dob: utc("2018-05-08"),
  notes: 'Says "quiet", never kicks\nsecond line',
  ownership: "own" as const,
  horns: undefined,
} as unknown as Animal;

describe("untagged cows on the papers", () => {
  it("show the name in the Herd ID column and keep the notes in Comments", () => {
    const row = papersRecord({
      animal: { ...animal, tagNumber: undefined, name: "Butch" } as Animal,
      profile: undefined,
      classLabel: "Heifer",
      sire: undefined,
      dam: undefined,
      owner: undefined,
    });
    expect(row.herdId).toBe("Butch");
    expect(row.comments).toBe(animal.notes);
    expect(papersCsv([row]).split("\r\n")[1]?.startsWith("Butch,")).toBe(true);
  });

  it("leaves the Herd ID blank when the cow has neither a tag nor a name", () => {
    const row = papersRecord({
      animal: { ...animal, tagNumber: undefined, name: undefined } as Animal,
      profile: undefined,
      classLabel: "Heifer",
      sire: undefined,
      dam: undefined,
      owner: undefined,
    });
    expect(row.herdId).toBe("");
  });
});

describe("horn labels", () => {
  it("spells out H/S/P in full", () => {
    expect(hornLabel("horned")).toBe("Horned");
    expect(hornLabel("scurred")).toBe("Scurred");
    expect(hornLabel("polled")).toBe("Polled");
    expect(hornLabel(undefined)).toBeUndefined();
  });

  it("prefers the profile and falls back to the kernel field", () => {
    expect(papersHorns(profile({ hornStatus: "scurred" }), { horns: "polled" })).toBe("Scurred");
    expect(papersHorns(undefined, { horns: "polled" })).toBe("Polled");
    expect(papersHorns(undefined, { horns: undefined })).toBeUndefined();
  });
});

describe("hornsOf", () => {
  it("is the profile's hornStatus when there is one, whatever the old field says", () => {
    expect(hornsOf(profile({ hornStatus: "scurred" }), { horns: "polled" })).toBe("scurred");
    expect(hornsOf(profile({ hornStatus: "horned" }), { horns: undefined })).toBe("horned");
  });

  it("reads the old kernel field for a row whose profile is silent", () => {
    expect(hornsOf(profile({ hornStatus: undefined }), { horns: "polled" })).toBe("polled");
    expect(hornsOf(undefined, { horns: "dehorned" })).toBe("dehorned");
  });

  it("is undefined when neither says", () => {
    expect(hornsOf(undefined, { horns: undefined })).toBeUndefined();
  });
});

describe("registrations", () => {
  it("finds the first matching association in the order asked", () => {
    const p = profile({
      registrations: [
        { association: "Angus", regNumber: "777" },
        { association: "Chianina", regNumber: "888" },
      ],
    });
    expect(registrationNumberFor(p, ["Chianina", "Angus"])).toBe("888");
    expect(registrationNumberFor(p, ["Maine-Anjou"])).toBeUndefined();
  });
});

describe("papersRecord", () => {
  it("builds one row with names resolved by the caller", () => {
    const row = papersRecord({
      animal,
      profile: profile({
        registrations: [
          { association: "Maine-Anjou", regNumber: "491927", registeredName: "GLXY Aurora" },
        ],
        hornStatus: "polled",
        embryo: false,
        birthWeightLb: 60,
      }),
      classLabel: "Cow",
      sire: "ZNT Ember",
      dam: "BK Xylose",
      owner: undefined,
    });
    expect(row.herdId).toBe("703E");
    expect(row.registeredName).toBe("GLXY Aurora");
    expect(row.amaa).toBe("491927");
    expect(row.aca).toBe("");
    expect(row.embryo).toBe("No");
    expect(row.dob).toBe("2018-05-08");
    expect(row.birthWeightLb).toBe(60);
    expect(row.horns).toBe("Polled");
    expect(row.breed).toBe("½ Maine-Anjou");
  });

  it("prefers the calving birth weight over the profile fallback", () => {
    const row = papersRecord({
      animal,
      profile: profile({ birthWeightLb: 70 }),
      classLabel: "Calf",
      sire: "",
      dam: "",
      owner: "Haney",
      calvingBirthWeightLb: 82,
    });
    expect(row.birthWeightLb).toBe(82);
    expect(row.owner).toBe("Haney");
  });

  it("reads an embryo transfer as a yes with its date", () => {
    const row = papersRecord({
      animal,
      profile: undefined,
      classLabel: "Calf",
      sire: "",
      dam: "",
      owner: undefined,
      embryoTransferOn: utc("2018-04-18"),
    });
    expect(row.embryo).toBe("Yes");
    expect(row.embryoTransferOn).toBe("2018-04-18");
  });
});

describe("sorting", () => {
  it("sorts herd IDs the way they are read", () => {
    expect(compareHerdIds("2N", "10N")).toBeLessThan(0);
    expect(compareHerdIds("603D", "603E")).toBeLessThan(0);
    expect(compareHerdIds("", "1")).toBeGreaterThan(0);
  });

  it("keeps blanks last in both directions", () => {
    const base = papersRecord({
      animal,
      profile: undefined,
      classLabel: "Cow",
      sire: "",
      dam: "",
      owner: undefined,
    });
    const dated = { ...base, dob: "2019-01-01" };
    const blank = { ...base, dob: "" };
    expect(comparePapers(dated, blank, "dob", "asc")).toBeLessThan(0);
    expect(comparePapers(dated, blank, "dob", "desc")).toBeLessThan(0);
  });

  it("sorts birth weight numerically and reverses on desc", () => {
    const base = papersRecord({
      animal,
      profile: undefined,
      classLabel: "Cow",
      sire: "",
      dam: "",
      owner: undefined,
    });
    const light = { ...base, birthWeightLb: 9 } as PapersRecord;
    const heavy = { ...base, birthWeightLb: 80 } as PapersRecord;
    expect(comparePapers(light, heavy, "birthWeightLb", "asc")).toBeLessThan(0);
    expect(comparePapers(light, heavy, "birthWeightLb", "desc")).toBeGreaterThan(0);
  });
});

describe("CSV", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell('a "quoted", word')).toBe('"a ""quoted"", word"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(60)).toBe("60");
  });

  it("writes a header and one line per record", () => {
    const row = papersRecord({
      animal,
      profile: undefined,
      classLabel: "Cow",
      sire: "",
      dam: "",
      owner: undefined,
    });
    const csv = papersCsv([row]);
    const [header, line] = csv.split("\r\n");
    expect(header?.startsWith("Herd ID,Registered Name,AMAA Reg #")).toBe(true);
    expect(line?.startsWith("703E,")).toBe(true);
    expect(line).toContain('"Says ""quiet"", never kicks\nsecond line"');
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});

describe("breeding history by year", () => {
  const damId = u("01HZ00000000000000000000D1");
  const calvings: CalvingLike[] = [];
  const service = (
    id: string,
    date: string,
    method: BreedingRecord["method"],
    extra: Partial<BreedingRecord> = {},
  ): BreedingRecord =>
    ({
      id,
      damId,
      method,
      date: utc(date),
      ...extra,
    }) as unknown as BreedingRecord;

  it("reads an AI, a rebreed and a clean-up bull as one attempt", () => {
    const rows = breedingHistoryByYear({
      damId,
      calvings,
      gestationDays: 283,
      breedings: [
        service("a", "2017-01-05", "AI", { sireName: "All That Matters", notes: "heat" }),
        service("b", "2017-01-26", "natural", { bullId: u("bull"), notes: "clean up" }),
      ],
      sireOf: (record) => record.sireName ?? (record.bullId === "bull" ? "Clean Bull" : ""),
    });
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.year).toBe(2017);
    expect(row?.attempt).toBe(1);
    expect(row?.aiSire).toBe("All That Matters");
    expect(row?.cleanUpSire).toBe("Clean Bull");
    expect(row?.rebreedSire).toBe("Clean Bull");
    // The due date runs from the service that still stands: the clean-up, 26 Jan.
    expect(row?.dueDate?.toISOString().slice(0, 10)).toBe("2017-11-05");
    expect(row?.comments).toBe("heat · clean up");
  });

  it("numbers attempts within a year and drops the due date once she has calved", () => {
    const rows = breedingHistoryByYear({
      damId,
      calvings: [{ damId, breedingRecordId: u("x"), date: utc("2018-01-01") }],
      gestationDays: 283,
      breedings: [
        service("x", "2017-01-05", "AI"),
        service("y", "2017-06-01", "AI"),
        service("z", "2017-06-02", "AI"),
      ],
      sireOf: () => "Sire",
    });
    expect(rows.map((row) => row.attempt)).toEqual([1, 2]);
    expect(rows[0]?.dueDate).toBeUndefined();
    expect(rows[1]?.dueDate).toBeDefined();
  });
});

describe("structure", () => {
  it("lists only the notes that were written", () => {
    expect(structureLines(undefined)).toEqual([]);
    expect(structureLines({ highTailHead: true, depth: "Tight" })).toEqual([
      { label: "High tail head", value: "Yes" },
      { label: "Depth", value: "Tight" },
    ]);
  });
});
