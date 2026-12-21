import { fromDollars, type Money, type Ulid } from "@galaxy-farm/core";
import {
  linksFromText,
  type LotLink,
  type LotResult,
  type LotSex,
  type LotVerdict,
  type PedigreeEntry,
  type SaleLot,
} from "@galaxy-farm/module-cattle";

import { csvCell } from "@/lib/csv";

/**
 * Reading a sale in, and writing it out (Eli, 2026-12-20).
 *
 * The catalog PDF is read into three CSVs (lots, pedigree, notes) by whoever
 * does the reading; this turns them into lot records. Headers are matched
 * loosely so another sale's file with `Lot #` or `reg number` still loads.
 *
 * Pure: nothing here touches the device store. The screen creates the records.
 */

/** RFC 4180 reading: quoted cells, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index] as string;
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      cell = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

/** Rows keyed by a header folded to lowercase letters and digits: "Lot #" is "lot". */
export function recordsOf(text: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(text);
  if (header === undefined) return [];
  const keys = header.map((name) => fold(name));
  return rows.map((row) => {
    const record: Record<string, string> = {};
    keys.forEach((key, index) => {
      record[key] = (row[index] ?? "").trim();
    });
    return record;
  });
}

function fold(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pick(row: Record<string, string>, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = row[fold(name)];
    if (value !== undefined && value !== "") return value;
  }
  return undefined;
}

function numberOf(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value.replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function dateOf(value: string | undefined): Date | undefined {
  if (value === undefined) return undefined;
  const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function sexOf(value: string | undefined): LotSex {
  const text = (value ?? "").toLowerCase();
  if (text.startsWith("heif")) return "heifer";
  if (text.startsWith("cow")) return "cow";
  if (text.startsWith("bull")) return "bull";
  if (text.startsWith("steer")) return "steer";
  return "other";
}

function resultOf(value: string | undefined, price: Money | undefined): LotResult | undefined {
  const text = (value ?? "").toLowerCase();
  if (text.includes("private")) return "private";
  if (text.includes("no sale") || text.includes("passed in") || text.includes("rolled")) {
    return "no_sale";
  }
  if (text.includes("sold") || (text === "" && price !== undefined)) return "sold";
  return undefined;
}

/** A 1 to 5 rating from a cell that may hold a 6 or nothing. */
function ratingOf(value: string | undefined): number | undefined {
  const parsed = numberOf(value);
  if (parsed === undefined || parsed < 1) return undefined;
  return Math.min(5, Math.round(parsed));
}

/** What Eli's final star rating says about how he feels, until he marks it himself. */
export function verdictFromRating(rating: number | undefined): LotVerdict {
  if (rating === undefined) return "unseen";
  if (rating >= 4) return "like";
  if (rating === 3) return "maybe";
  return "pass";
}

export type LotInput = Omit<SaleLot, "id" | "propertyId" | "createdAt" | "updatedAt">;

export interface ParsedSale {
  readonly lots: LotInput[];
  /** Rows skipped, and why, for the screen to say. */
  readonly skipped: string[];
}

/**
 * The lots file, with the pedigree and notes files when there are any.
 * `lots` is required; the other two are matched by lot number.
 */
export function parseSaleFiles(
  saleId: Ulid,
  files: { readonly lots: string; readonly pedigree?: string; readonly notes?: string },
): ParsedSale {
  const skipped: string[] = [];

  const pedigree = new Map<string, PedigreeEntry[]>();
  for (const row of files.pedigree === undefined ? [] : recordsOf(files.pedigree)) {
    const lot = pick(row, "lot", "lot number");
    const ancestor = pick(row, "ancestor", "name");
    if (lot === undefined || ancestor === undefined) continue;
    const entry: PedigreeEntry = {
      relation: (pick(row, "relation") ?? "ancestor").slice(0, 40),
      ancestor: ancestor.slice(0, 160),
      generation: Math.min(6, Math.max(1, Math.round(numberOf(pick(row, "generation")) ?? 1))),
    };
    pedigree.set(lot, [...(pedigree.get(lot) ?? []), entry]);
  }

  const notes = new Map<string, string[]>();
  for (const row of files.notes === undefined ? [] : recordsOf(files.notes)) {
    const lot = pick(row, "lot", "lot number");
    const text = pick(row, "text", "note");
    if (lot === undefined || text === undefined) continue;
    const pass = pick(row, "pass name", "pass");
    notes.set(lot, [...(notes.get(lot) ?? []), pass === undefined ? text : `${pass}: ${text}`]);
  }

  const lots: LotInput[] = [];
  const seen = new Set<string>();
  for (const row of recordsOf(files.lots)) {
    const lotNumber = pick(row, "lot", "lot number", "lot no");
    if (lotNumber === undefined) {
      skipped.push("A row with no lot number");
      continue;
    }
    // Cow tables in a catalog give a tag and no name: "Cow 110" is how she is
    // found in the pens, and better than dropping her.
    const tag = pick(row, "tattoo", "tag");
    const name =
      pick(row, "name", "animal", "description name") ??
      (tag === undefined ? `Lot ${lotNumber}` : `Cow ${tag}`);
    if (seen.has(lotNumber)) {
      skipped.push(`Lot ${lotNumber} appears twice; kept the first`);
      continue;
    }
    seen.add(lotNumber);

    const priceDollars = numberOf(pick(row, "price", "sold price", "hammer"));
    const soldPrice = priceDollars === undefined ? undefined : fromDollars(priceDollars);
    const result = resultOf(pick(row, "sale result", "result"), soldPrice);
    const finalRating = ratingOf(pick(row, "my rating final", "rating"));
    const mine = [
      ...(notes.get(lotNumber) ?? []),
      ...[pick(row, "my notes raw", "my notes", "notes")].filter((text) => text !== undefined),
    ] as string[];

    const sire = pick(row, "sire");
    const dam = pick(row, "dam");
    const description = pick(row, "description");
    const pedigreeEntries = pedigree.get(lotNumber) ?? [];

    lots.push({
      saleId,
      lotNumber: lotNumber.slice(0, 20),
      name: name.slice(0, 160),
      section: pick(row, "section")?.slice(0, 200),
      breed: pick(row, "breed")?.slice(0, 60),
      breedShare: numberOf(pick(row, "pct breed", "breed share")),
      sex: sexOf(pick(row, "sex")),
      color: pick(row, "color")?.slice(0, 40),
      birthDate: dateOf(pick(row, "birth date", "dob", "born")),
      registration: pick(row, "registration", "reg", "reg number")?.slice(0, 60),
      tattoo: pick(row, "tattoo", "tag")?.slice(0, 30),
      sire: sire?.slice(0, 160),
      dam: dam?.slice(0, 160),
      bredStatus: pick(row, "status", "bred status")?.slice(0, 60),
      bredTo: pick(row, "bred to")?.slice(0, 160),
      aiDate: dateOf(pick(row, "ai date")),
      monthsAlong: numberOf(pick(row, "months along")),
      description: description?.slice(0, 6000),
      catalogNotes: pick(row, "catalog notes", "retained interest")?.slice(0, 2000),
      pedigree: pedigreeEntries.slice(0, 64),
      links: linksFromText(pick(row, "links", "video", "videos", "video links") ?? ""),
      verdict: verdictFromRating(finalRating),
      rating: finalRating,
      ratingCatalog: ratingOf(pick(row, "my rating p1", "rating catalog")),
      ratingPens: ratingOf(pick(row, "my rating p2", "rating pens")),
      ratingRing: ratingOf(pick(row, "my rating p3", "rating ring")),
      maxBid: undefined,
      notes: mine.length === 0 ? undefined : mine.join("\n").slice(0, 5000),
      result,
      soldPrice: result === "no_sale" ? undefined : soldPrice,
      buyer: pick(row, "buyer")?.slice(0, 160),
      bought: false,
    });
  }
  return { lots, skipped };
}

/* ------------------------------------------------------------------------
 * Pasting video links
 * ---------------------------------------------------------------------- */

export interface LinkAssignment {
  readonly lotNumber: string;
  readonly links: LotLink[];
}

/**
 * Lines like "Lot 12 https://youtu.be/…" or "12: https://…", or a lot line
 * followed by bare links on the lines below it. Anything that is not a link or
 * a lot number is ignored, so a pasted email works.
 */
export function assignLinks(text: string): LinkAssignment[] {
  const byLot = new Map<string, LotLink[]>();
  let current: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const lotMatch = /^\s*(?:lot\s*#?\s*)?(\d{1,4}[A-Za-z]?)\b(?=[\s:.\-–—)]|$)/i.exec(line);
    if (lotMatch !== null) current = (lotMatch[1] as string).toUpperCase();
    const links = linksFromText(line);
    if (current === undefined || links.length === 0) continue;
    byLot.set(current, [...(byLot.get(current) ?? []), ...links]);
  }
  return [...byLot].map(([lotNumber, links]) => ({ lotNumber, links }));
}

/** Adds links to a lot's list without duplicating a link it already has. */
export function mergeLinks(existing: readonly LotLink[], added: readonly LotLink[]): LotLink[] {
  const have = new Set(existing.map((link) => link.url));
  return [...existing, ...added.filter((link) => !have.has(link.url))].slice(0, 30);
}

/* ------------------------------------------------------------------------
 * Writing it out
 * ---------------------------------------------------------------------- */

const day = (date: Date | undefined) => (date === undefined ? "" : date.toISOString().slice(0, 10));
const dollars = (money: Money | undefined) => (money === undefined ? "" : money.cents / 100);

/**
 * One flat row per lot, every column a plain value, so Tableau, Excel or a
 * script reads it with no cleanup: dates are ISO, money is dollars, blanks are
 * blank. `sale` is the sale's name, so several sales stacked in one file still
 * tell their lots apart.
 */
export function lotsToCsv(
  sale: string,
  saleDate: Date | undefined,
  lots: readonly SaleLot[],
): string {
  const columns: readonly [string, (lot: SaleLot) => string | number][] = [
    ["sale", () => sale],
    ["sale_date", () => day(saleDate)],
    ["lot", (lot) => lot.lotNumber],
    ["name", (lot) => lot.name],
    ["section", (lot) => lot.section ?? ""],
    ["breed", (lot) => lot.breed ?? ""],
    ["breed_share", (lot) => lot.breedShare ?? ""],
    ["sex", (lot) => lot.sex],
    ["color", (lot) => lot.color ?? ""],
    ["birth_date", (lot) => day(lot.birthDate)],
    ["registration", (lot) => lot.registration ?? ""],
    ["tattoo", (lot) => lot.tattoo ?? ""],
    ["sire", (lot) => lot.sire ?? ""],
    ["dam", (lot) => lot.dam ?? ""],
    ["bred_status", (lot) => lot.bredStatus ?? ""],
    ["bred_to", (lot) => lot.bredTo ?? ""],
    ["months_along", (lot) => lot.monthsAlong ?? ""],
    ["verdict", (lot) => lot.verdict],
    ["rating", (lot) => lot.rating ?? ""],
    ["rating_catalog", (lot) => lot.ratingCatalog ?? ""],
    ["rating_pens", (lot) => lot.ratingPens ?? ""],
    ["rating_ring", (lot) => lot.ratingRing ?? ""],
    ["max_bid", (lot) => dollars(lot.maxBid)],
    ["result", (lot) => lot.result ?? ""],
    ["sold_price", (lot) => dollars(lot.soldPrice)],
    ["bought", (lot) => (lot.bought ? 1 : 0)],
    ["buyer", (lot) => lot.buyer ?? ""],
    ["videos", (lot) => lot.links.filter((link) => link.kind === "video").length],
    ["notes", (lot) => lot.notes ?? ""],
  ];
  const lines = [
    columns.map(([name]) => name).join(","),
    ...lots.map((lot) => columns.map(([, read]) => csvCell(read(lot))).join(",")),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

/* ------------------------------------------------------------------------
 * Pasting what lots made
 * ---------------------------------------------------------------------- */

export interface ResultLine {
  readonly lotNumber: string;
  readonly result: LotResult;
  /** Dollars, for a sold or private lot. */
  readonly price?: number;
}

/**
 * Lines like "212 8250", "213 no sale", "214 $9,500 private". Anything else
 * (a header, a total) is ignored, so a copy from the sale barn's sheet works.
 */
export function parseResultLines(text: string): ResultLine[] {
  const out = new Map<string, ResultLine>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:lot\s*#?\s*)?(\d{1,4}[A-Za-z]?)\s*[,:\t -]+\s*(.+?)\s*$/i.exec(line);
    if (m === null) continue;
    const rest = m[2] as string;
    const lotNumber = (m[1] as string).toUpperCase();
    if (/\b(no\s*sale|passed|ns|out|rin)\b/i.test(rest) && !/\d{3}/.test(rest)) {
      out.set(lotNumber, { lotNumber, result: "no_sale" });
      continue;
    }
    const price = /\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?/.exec(rest);
    if (price === null) continue;
    const dollars = Number(price[0].replace(/[$,\s]/g, ""));
    if (!Number.isFinite(dollars) || dollars <= 0) continue;
    out.set(lotNumber, {
      lotNumber,
      result: /private/i.test(rest) ? "private" : "sold",
      price: dollars,
    });
  }
  return [...out.values()];
}
