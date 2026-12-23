import { describe, expect, it } from "vitest";

import cci from "./fixtures/cci-lots.json";
import sco from "./fixtures/sco-lots.json";
import { bredToOf, cciLot, parseScoLots, scoLot, scoTitle, siteOf, usDate } from "../lib/sale-page";

describe("which sale link is this", () => {
  it("knows both sites and nothing else", () => {
    expect(siteOf("https://cci.auction/auctions/6214/lots")?.site).toBe("cci");
    expect(siteOf("https://www.sconlinesales.com/Bids/AuctionsListing/49074")?.id).toBe("49074");
    expect(siteOf("http://cci.auction/auctions/6214/lots")).toBeUndefined();
    expect(siteOf("https://evil.example/auctions/6214/lots")).toBeUndefined();
    expect(siteOf("not a link")).toBeUndefined();
  });
});

describe("dates and breeding text", () => {
  it("reads US dates", () => {
    expect(usDate("9/6/19")).toBe("2019-09-06");
    expect(usDate("DOB: 4/2/2020")).toBe("2020-04-02");
    expect(usDate("soon")).toBeUndefined();
  });
  it("finds who she is bred to", () => {
    expect(bredToOf("AI BRED 4/24/26 TO GCC GAUCHO 3521 (AAA: 20905389). LIKELY SAFE")).toBe(
      "GCC GAUCHO 3521",
    );
  });
});

describe("a CCI lot", () => {
  it("keeps the registration, pedigree and video", () => {
    const lot = cciLot(cci[2] as never);
    expect(lot?.lotNumber).toBeDefined();
    expect(lot?.registration).toMatch(/\d/);
    expect(lot?.sire).toBeDefined();
    expect(lot?.dam).toBeDefined();
  });
  it("skips a lot with no name", () => {
    expect(cciLot({ lot_number: "1" } as never)).toBeUndefined();
  });
});

describe("an SC Online Sales lot", () => {
  it("reads sire, dam, registration and the video", () => {
    const lot = scoLot(sco[2] as never, new Date("2026-12-21T00:00:00Z"));
    expect(lot).toMatchObject({
      lotNumber: "3",
      sire: "PVF Insight",
      dam: "CJ Rowena 219D",
      birthDate: "2020-04-02",
      registration: "AAA 19770249",
    });
    expect(lot?.links[0]).toEqual({
      url: "https://vimeo.com/1252509946",
      kind: "video",
      label: "Lot video",
    });
    expect(lot?.result).toBeUndefined();
  });
  it("takes a closed sale's final bid as the price", () => {
    const row = {
      ...(sco[0] as object),
      CurrentBid: 4250,
      TotalBids: 6,
      SaleEndsAt: "2026-12-22 02:00:00",
    };
    const lot = scoLot(row as never, new Date("2026-12-23T00:00:00Z"));
    expect(lot).toMatchObject({ result: "sold", soldPrice: 425000 });
  });
  it("builds the sale from the title", () => {
    expect(scoTitle("<title>SCO - Lampe &amp; Frost Online Female Sale  - IL</title>")).toBe(
      "Lampe & Frost Online Female Sale - IL",
    );
    const sale = parseScoLots(sco, "X", "https://www.sconlinesales.com/Bids/AuctionsListing/1");
    expect(sale?.lots).toHaveLength(3);
  });
});

import { planPageLots } from "../lib/sale-page-client";
import type { SaleLot } from "@galaxy-farm/module-cattle";

describe("bringing a page's lots in", () => {
  const page = [
    scoLot(sco[0] as never, new Date("2026-12-21T00:00:00Z"))!,
    scoLot(sco[2] as never, new Date("2026-12-21T00:00:00Z"))!,
  ];
  it("adds new lots and fills only what an existing lot lacks", () => {
    const mine = {
      id: "01J0000000000000000000000A",
      lotNumber: "1",
      name: "One",
      sex: "heifer",
      pedigree: [],
      links: [],
      verdict: "like",
      rating: 5,
      notes: "keep",
      bought: false,
    } as unknown as SaleLot;
    const plan = planPageLots([mine], page);
    expect(plan.fresh.map((l) => l.lotNumber)).toEqual(["3"]);
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]!.patch).not.toHaveProperty("notes");
    expect(plan.updates[0]!.patch.sire).toBe("PVF Blacklist");
  });
});

import { saleLotSchema } from "@galaxy-farm/module-cattle";
import { lotFromPage } from "../lib/sale-page-client";

describe("every lot read from a page is one the app accepts", () => {
  it("fits a long breeding note into the lot's limits (CCI sale 6214 lost 67 of 69)", () => {
    const long =
      "BRED TO MR CHIPS 0123 AI DUE 03/2027, PREGNANCY CHECKED SAFE, THIS COW HAS RAISED A CALF EVERY YEAR AND WEANED OVER 600 LBS";
    const page = cciLot({
      full_lot_number: "12",
      name: "Cow 12",
      footnote_two: long,
      footnote_one: "x".repeat(300),
      details: [{ title: "Reg. No.", text: "AAA 1234" }],
    });
    expect(page).toBeDefined();
    const lot = lotFromPage(page!);
    const stamp = new Date();
    const parsed = saleLotSchema.safeParse({
      id: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
      propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
      createdAt: stamp,
      updatedAt: stamp,
      saleId: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
      ...lot,
    });
    expect(parsed.error?.issues ?? []).toEqual([]);
  });
});

describe("inferSex", () => {
  it("reads the words, then breeding language and age", async () => {
    const { inferSex } = await import("@/lib/sale-page");
    const now = new Date("2026-12-22T12:00:00Z");
    expect(inferSex("Bred Heifer", undefined, now)).toBe("heifer");
    expect(inferSex("OPEN AND READY TO FLUSH.", "2019-09-06", now)).toBe("cow");
    expect(inferSex("AI BRED 4/24/26 TO WHF POINT PROVEN", "2024-09-02", now)).toBe("heifer");
    expect(inferSex("Herdsire prospect, BSE passed", "2025-02-02", now)).toBe("bull");
    expect(inferSex("Fancy 540N", "2025-02-02", now)).toBeUndefined();
  });
});
