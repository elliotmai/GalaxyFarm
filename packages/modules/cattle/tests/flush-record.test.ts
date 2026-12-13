import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import type { BreedingRecord } from "../src/domain/breeding-record.js";
import {
  MAX_FLUSH_EMBRYOS,
  embryoLabel,
  embryoStandings,
  embryosInStore,
  flushCounts,
  flushLine,
  flushOfEmbryo,
  flushRecordSchema,
  flushesFor,
  nextEmbryoNumber,
  numberedEmbryos,
  sharedEmbryoLabel,
  type FlushEmbryo,
  type FlushRecord,
} from "../src/domain/flush-record.js";

/**
 * Flush records (build step 2a).
 *
 * Two rules carry the weight. Where an embryo went is typed on the flush,
 * except into a cow on file: that is an ET breeding, and the breeding wins
 * over whatever was typed. And only a frozen embryo in no cow is in store.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const DONOR = id(2);
const FLUSHED = new Date("2026-03-04T12:00:00Z");

const embryo = (key: string, over: Partial<FlushEmbryo> = {}): FlushEmbryo => ({
  id: key,
  fate: "frozen",
  ...over,
});

const flush = (over: Partial<FlushRecord> = {}): FlushRecord => ({
  id: id(30),
  propertyId: id(0),
  createdAt: FLUSHED,
  updatedAt: FLUSHED,
  donorId: DONOR,
  date: FLUSHED,
  embryos: [embryo("e1", { code: "A1" }), embryo("e2"), embryo("e3", { fate: "sold" })],
  ...over,
});

const transfer = (embryoId: string, over: Partial<BreedingRecord> = {}): BreedingRecord => ({
  id: id(40),
  propertyId: id(0),
  createdAt: FLUSHED,
  updatedAt: FLUSHED,
  damId: id(8),
  method: "ET",
  date: new Date("2026-05-10T12:00:00Z"),
  embryoDonorId: DONOR,
  embryoId,
  ...over,
});

describe("a flush record", () => {
  it("is accepted with a donor, a day and its embryos", () => {
    expect(
      flushRecordSchema.safeParse(flush({ sireName: "Made-Up Bull", unusable: 3 })).success,
    ).toBe(true);
  });

  it("is accepted with no good embryos at all", () => {
    // A flush that made nothing is still her history, and still cost money.
    expect(flushRecordSchema.safeParse(flush({ embryos: [], unusable: 6 })).success).toBe(true);
  });

  it("refuses two embryos with one id", () => {
    const parsed = flushRecordSchema.safeParse(flush({ embryos: [embryo("e1"), embryo("e1")] }));
    expect(parsed.success).toBe(false);
  });

  it("refuses more embryos than a flush makes", () => {
    const many = Array.from({ length: MAX_FLUSH_EMBRYOS + 1 }, (_, n) => embryo(`e${n}`));
    expect(flushRecordSchema.safeParse(flush({ embryos: many })).success).toBe(false);
  });

  it("refuses a count of unusable that is negative or a fraction", () => {
    expect(flushRecordSchema.safeParse(flush({ unusable: -1 })).success).toBe(false);
    expect(flushRecordSchema.safeParse(flush({ unusable: 2.5 })).success).toBe(false);
  });
});

describe("naming an embryo", () => {
  it("uses the label on the straw", () => {
    expect(embryoLabel({ code: "A3" }, 4)).toBe("A3");
  });

  it("falls back to its place on the sheet", () => {
    expect(embryoLabel({}, 0)).toBe("Embryo 1");
    expect(embryoLabel({ code: "  " }, 2)).toBe("Embryo 3");
  });

  it("reads a bare number as the embryo's number, wherever it sits on the sheet", () => {
    // Embryo 1 was taken off: number 3 is now second, and is still Embryo 3.
    expect(embryoLabel({ code: "3" }, 1)).toBe("Embryo 3");
  });
});

describe("labelling every embryo as a flush is saved", () => {
  it("gives one with no label its place on the sheet", () => {
    expect(numberedEmbryos([{}, { code: "A2" }, { code: " " }]).map((e) => e.code)).toEqual([
      "1",
      "A2",
      "3",
    ]);
  });

  it("takes the next number free when its place is already another's number", () => {
    expect(numberedEmbryos([{ code: "2" }, {}]).map((e) => e.code)).toEqual(["2", "3"]);
  });

  it("leaves a label that was typed as it is", () => {
    const typed = [{ code: "A1" }, { code: "7" }];
    expect(numberedEmbryos(typed)).toEqual(typed);
  });
});

describe("two embryos under one label", () => {
  it("is found whatever the case or the spaces around it", () => {
    expect(sharedEmbryoLabel([{ code: "A1" }, { code: " a1 " }])).toBe("a1");
  });

  it("is not found among labels that differ, or among blanks", () => {
    expect(sharedEmbryoLabel([{ code: "1" }, { code: "2" }, {}, { code: "" }])).toBeUndefined();
  });
});

describe("numbering the next embryo", () => {
  it("starts at one", () => {
    expect(nextEmbryoNumber([])).toBe(1);
  });

  it("goes one past the highest number in use, not into a gap", () => {
    expect(nextEmbryoNumber([{ code: "2" }, { code: "3" }])).toBe(4);
  });

  it("counts embryos with a straw label or none, so two never share a number", () => {
    expect(nextEmbryoNumber([{ code: "A1" }, {}, { code: "2" }])).toBe(4);
  });
});

describe("where each embryo stands", () => {
  it("reads the typed fate when no service names the embryo", () => {
    const standings = embryoStandings(flush(), []);
    expect(standings.map((standing) => standing.fate)).toEqual(["frozen", "frozen", "sold"]);
    expect(standings.every((standing) => standing.service === undefined)).toBe(true);
  });

  it("puts an embryo in the cow whose ET service names it, whatever was typed", () => {
    const service = transfer("e2");
    const standings = embryoStandings(flush(), [service]);

    expect(standings[1]?.fate).toBe("transferred");
    expect(standings[1]?.service).toBe(service);
    // The others are untouched.
    expect(standings[0]?.fate).toBe("frozen");
  });

  it("carries the calving that service came to", () => {
    const service = transfer("e1");
    const calving = {
      damId: id(8),
      breedingRecordId: service.id,
      date: new Date("2027-02-15T12:00:00Z"),
    };

    expect(embryoStandings(flush(), [service], [calving])[0]?.calving).toBe(calving);
  });

  it("frees the embryo again when the service is gone", () => {
    // The link lives on the breeding, so deleting it is all it takes.
    expect(embryoStandings(flush(), [])[1]?.fate).toBe("frozen");
  });
});

describe("a flush in a line", () => {
  it("counts each way an embryo went", () => {
    expect(flushCounts(flush(), [transfer("e1")])).toEqual({
      frozen: 1,
      transferred: 1,
      sold: 1,
      discarded: 0,
    });
    expect(flushLine(flush(), [transfer("e1")])).toBe("3 embryos: 1 frozen, 1 put in, 1 sold");
  });

  it("says one embryo as one", () => {
    expect(flushLine(flush({ embryos: [embryo("e1")] }), [])).toBe("1 embryo: 1 frozen");
  });

  it("says so when the flush made none", () => {
    expect(flushLine(flush({ embryos: [] }), [])).toBe("No good embryos");
  });
});

describe("a donor's embryos in store", () => {
  const older = flush({
    id: id(31),
    date: new Date("2025-10-01T12:00:00Z"),
    embryos: [embryo("old1"), embryo("old2", { fate: "discarded" })],
  });
  const other = flush({ id: id(32), donorId: id(9), embryos: [embryo("theirs")] });

  it("holds only frozen embryos that are in no cow", () => {
    const store = embryosInStore([flush(), older, other], [transfer("e1")], DONOR);
    expect(store.map((entry) => entry.embryo.id)).toEqual(["old1", "e2"]);
  });

  it("offers the oldest flush first", () => {
    const store = embryosInStore([flush(), older], [], DONOR);
    expect(store[0]?.flush.id).toBe(older.id);
  });

  it("keeps each embryo's place on its own sheet", () => {
    const store = embryosInStore([flush()], [], DONOR);
    expect(store.map((entry) => entry.index)).toEqual([0, 1]);
  });

  it("is empty for a cow never flushed", () => {
    expect(embryosInStore([flush()], [], id(9))).toEqual([]);
  });
});

describe("finding flushes", () => {
  it("lists one donor's flushes, the latest first", () => {
    const earlier = flush({ id: id(33), date: new Date("2025-01-01T12:00:00Z") });
    const found = flushesFor([earlier, flush(), flush({ id: id(34), donorId: id(9) })], DONOR);
    expect(found.map((entry) => entry.id)).toEqual([id(30), id(33)]);
  });

  it("finds the flush an embryo came out of", () => {
    expect(flushOfEmbryo([flush()], "e3")?.id).toBe(id(30));
    expect(flushOfEmbryo([flush()], "nope")).toBeUndefined();
  });
});
