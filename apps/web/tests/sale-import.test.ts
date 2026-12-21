import { describe, expect, it } from "vitest";

import { encodeUlid } from "@galaxy-farm/core";
import { saleLotSchema, saleTotals, priceByRating, lotOrder } from "@galaxy-farm/module-cattle";

import {
  assignLinks,
  lotsToCsv,
  parseCsv,
  parseSaleFiles,
  verdictFromRating,
} from "../lib/sale-import.js";

const saleId = encodeUlid(1_700_000_000_000);

const LOTS = `\uFEFFlot,price,name,breed,pct_breed,sex,birth_date,registration,sire,dam,status,description,my_rating_p1,my_rating_final,my_notes_raw,sale_result
1,45000,GCC Lucky Prada 6442P,Maine-Anjou,0.25,heifer,2026-04-03,AMAA 580141,NMR MATERNAL MADE,"NMR GCC KELLI CLONE 850K ET",Open,"She said ""wow"",
and then more",3,4,"likes her, clean",Sold in the ring
2,,Second Lot,Angus,,cow,,,,,AI bred,,,6,,
12A,900,Odd Lot,Angus,,steer,,,,,,,,,,Private sale (did not go through the ring)
`;

describe("reading a sale in", () => {
  it("handles quotes, doubled quotes and newlines inside a cell", () => {
    const rows = parseCsv(LOTS);
    expect(rows).toHaveLength(4);
    expect(rows[1]?.[11]).toBe('She said "wow",\nand then more');
  });

  it("builds lots that pass the lot schema", () => {
    const { lots, skipped } = parseSaleFiles(saleId, {
      lots: LOTS,
      pedigree:
        "lot,relation,ancestor,generation\n1,sire,NMR MATERNAL MADE,1\n1,sire_sire,BPF X,2\n",
      notes: "lot,pass_no,pass_name,rating,sentiment,text\n2,,overall,,,looks good\n",
    });
    expect(skipped).toEqual([]);
    expect(lots).toHaveLength(3);
    const first = lots[0]!;
    expect(first.soldPrice).toEqual({ cents: 4_500_000 });
    expect(first.result).toBe("sold");
    expect(first.rating).toBe(4);
    expect(first.verdict).toBe("like");
    expect(first.pedigree).toHaveLength(2);
    expect(lots[1]?.rating).toBe(5); // a 6 is clamped
    expect(lots[1]?.notes).toBe("overall: looks good");
    expect(lots[2]?.result).toBe("private");
    expect(lots[2]?.sex).toBe("steer");

    const now = new Date();
    for (const lot of lots) {
      const parsed = saleLotSchema.safeParse({
        ...lot,
        id: encodeUlid(now.getTime()),
        propertyId: encodeUlid(now.getTime()),
        createdAt: now,
        updatedAt: now,
      });
      expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues)).toBe(true);
    }
  });

  it("skips a second copy of a lot number and says so", () => {
    const { lots, skipped } = parseSaleFiles(saleId, { lots: "lot,name\n5,A\n5,B\n" });
    expect(lots.map((lot) => lot.name)).toEqual(["A"]);
    expect(skipped[0]).toContain("Lot 5");
    expect(parseSaleFiles(saleId, { lots: "lot,tattoo\n7,110\n" }).lots[0]?.name).toBe("Cow 110");
  });

  it("maps a rating to a verdict", () => {
    expect([5, 4, 3, 2, 1, undefined].map(verdictFromRating)).toEqual([
      "like",
      "like",
      "maybe",
      "pass",
      "pass",
      "unseen",
    ]);
  });
});

describe("pasted video links", () => {
  it("attaches links to the lot named on their line or above them", () => {
    const text = `Lot 12 https://youtu.be/abc
13: https://vimeo.com/55
https://example.com/more-13
nothing here`;
    const out = assignLinks(text);
    expect(out.map((entry) => [entry.lotNumber, entry.links.length])).toEqual([
      ["12", 1],
      ["13", 2],
    ]);
    expect(out[0]?.links[0]?.kind).toBe("video");
    expect(out[1]?.links[1]?.kind).toBe("page");
  });
});

describe("totals and export", () => {
  it("averages only priced lots and exports flat rows", () => {
    const { lots } = parseSaleFiles(saleId, { lots: LOTS });
    const now = new Date();
    const full = lots.map((lot, index) => ({
      ...lot,
      id: encodeUlid(now.getTime() + index),
      propertyId: encodeUlid(now.getTime()),
      createdAt: now,
      updatedAt: now,
    }));
    const totals = saleTotals(full);
    expect(totals.sold).toBe(2);
    expect(totals.medianCents).toBe(Math.round((4_500_000 + 90_000) / 2));
    expect(priceByRating(full)).toEqual([{ rating: 4, count: 1, averageCents: 4_500_000 }]);
    expect([...full].sort(lotOrder).map((lot) => lot.lotNumber)).toEqual(["1", "2", "12A"]);
    const csv = lotsToCsv("Test sale", undefined, full);
    expect(csv.split("\r\n")[0]).toContain("sold_price");
    expect(csv).toContain("45000");
  });
});

import { parseResultLines } from "../lib/sale-import";

describe("pasted results", () => {
  it("reads prices, no sales and private treaty", () => {
    expect(
      parseResultLines(
        "Lot results\n212 8250\n213 no sale\n214: $9,500 private\n215, 4,000\ntotal 21750",
      ),
    ).toEqual([
      { lotNumber: "212", result: "sold", price: 8250 },
      { lotNumber: "213", result: "no_sale" },
      { lotNumber: "214", result: "private", price: 9500 },
      { lotNumber: "215", result: "sold", price: 4000 },
    ]);
  });
});
