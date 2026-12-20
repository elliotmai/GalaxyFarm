import { z } from "zod";

import {
  baseRecordSchema,
  moneySchema,
  ulidSchema,
  type BaseRecord,
  type Money,
  type Ulid,
} from "@galaxy-farm/core";

/**
 * A sale we are going to, and the lots in it (Eli, 2026-12-20).
 *
 * The catalog PDF is read once into a sale and its lots. Eli then goes through
 * the lots three times (catalog, pens, ring), marks the ones he likes, keeps
 * notes on each, and on the day writes down what every lot sold for so the
 * price history keeps growing.
 *
 * A lot is not a `PurchaseCandidate`. A sale has hundreds of lots and Eli
 * wants two dozen of them on the To buy list; a lot is the catalog entry, a
 * candidate is the animal he has decided to chase. Promotion is a later step.
 *
 * Everything he writes is kept apart from what the catalog says, so a
 * re-import of a corrected catalog can refresh the catalog half without
 * touching a rating or a note.
 */

export const SALE_STATUSES = ["planning", "sale_day", "done"] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

export interface CattleSale extends BaseRecord {
  readonly name: string;
  readonly saleDate?: Date | undefined;
  readonly venue?: string | undefined;
  /** The consignor or the auction company. */
  readonly seller?: string | undefined;
  readonly status: SaleStatus;
  /** Where the catalog came from: the PDF's address, or a page. */
  readonly sourceUrl?: string | undefined;
  readonly notes?: string | undefined;
}

export const cattleSaleSchema = baseRecordSchema.extend({
  name: z.string().trim().min(1, "A sale needs a name").max(160),
  saleDate: z.coerce.date().optional(),
  venue: z.string().max(160).optional(),
  seller: z.string().max(160).optional(),
  status: z.enum(SALE_STATUSES),
  sourceUrl: z.string().url("That does not look like a link").optional(),
  notes: z.string().max(5000).optional(),
}) as unknown as z.ZodType<CattleSale>;

export const LOT_SEXES = ["heifer", "cow", "bull", "steer", "other"] as const;
export type LotSex = (typeof LOT_SEXES)[number];

/** How Eli feels about a lot. "unseen" is the starting point, not a verdict. */
export const LOT_VERDICTS = ["unseen", "like", "maybe", "pass"] as const;
export type LotVerdict = (typeof LOT_VERDICTS)[number];

export const LOT_RESULTS = ["sold", "private", "no_sale"] as const;
export type LotResult = (typeof LOT_RESULTS)[number];

export const LINK_KINDS = ["video", "photo", "page"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

/** A video, picture or page about a lot, and whether we hold our own copy. */
export interface LotLink {
  readonly url: string;
  readonly kind: LinkKind;
  readonly label?: string | undefined;
  /**
   * Set once the file is in our own storage, so it survives the sale page
   * coming down. Until then the link is all there is.
   */
  readonly savedKey?: string | undefined;
}

export interface PedigreeEntry {
  /** "sire", "dam_sire", "sire_sire_dam"… as the catalog printed it. */
  readonly relation: string;
  readonly ancestor: string;
  readonly generation: number;
}

export interface SaleLot extends BaseRecord {
  readonly saleId: Ulid;
  /** Text, because a catalog has "12A" and "100-1". Sorted by `lotOrder`. */
  readonly lotNumber: string;
  readonly name: string;
  readonly section?: string | undefined;
  readonly breed?: string | undefined;
  /** Share of the breed, 0 to 1, when the catalog prints one. */
  readonly breedShare?: number | undefined;
  readonly sex: LotSex;
  readonly color?: string | undefined;
  readonly birthDate?: Date | undefined;
  readonly registration?: string | undefined;
  readonly tattoo?: string | undefined;
  readonly sire?: string | undefined;
  readonly dam?: string | undefined;
  /** "AI bred", "Open", "Clean-up bull": as read, not interpreted. */
  readonly bredStatus?: string | undefined;
  readonly bredTo?: string | undefined;
  readonly aiDate?: Date | undefined;
  readonly monthsAlong?: number | undefined;
  /** The catalog's own words about her. */
  readonly description?: string | undefined;
  readonly catalogNotes?: string | undefined;
  readonly pedigree: readonly PedigreeEntry[];
  readonly links: readonly LotLink[];

  /* Eli's half. Never overwritten by a catalog refresh. */
  readonly verdict: LotVerdict;
  /** Overall, 1 to 5. */
  readonly rating?: number | undefined;
  readonly ratingCatalog?: number | undefined;
  readonly ratingPens?: number | undefined;
  readonly ratingRing?: number | undefined;
  /** The most he will pay for her. */
  readonly maxBid?: Money | undefined;
  readonly notes?: string | undefined;

  /* The day. */
  readonly result?: LotResult | undefined;
  readonly soldPrice?: Money | undefined;
  readonly buyer?: string | undefined;
  /** True when Eli bought her. */
  readonly bought: boolean;
}

const ratingField = z.number().int().min(1).max(5).optional();

const linkSchema = z.object({
  url: z.string().url("That does not look like a link").max(1000),
  kind: z.enum(LINK_KINDS),
  label: z.string().max(120).optional(),
  savedKey: z.string().max(300).optional(),
});

const pedigreeEntrySchema = z.object({
  relation: z.string().max(40),
  ancestor: z.string().max(160),
  generation: z.number().int().min(1).max(6),
});

export const saleLotSchema = baseRecordSchema
  .extend({
    saleId: ulidSchema,
    lotNumber: z.string().trim().min(1, "A lot needs a number").max(20),
    name: z.string().trim().min(1, "A lot needs a name").max(160),
    section: z.string().max(200).optional(),
    breed: z.string().max(60).optional(),
    breedShare: z.number().min(0).max(1).optional(),
    sex: z.enum(LOT_SEXES),
    color: z.string().max(40).optional(),
    birthDate: z.coerce.date().optional(),
    registration: z.string().max(60).optional(),
    tattoo: z.string().max(30).optional(),
    sire: z.string().max(160).optional(),
    dam: z.string().max(160).optional(),
    bredStatus: z.string().max(60).optional(),
    bredTo: z.string().max(160).optional(),
    aiDate: z.coerce.date().optional(),
    monthsAlong: z.number().min(0).max(12).optional(),
    description: z.string().max(6000).optional(),
    catalogNotes: z.string().max(2000).optional(),
    pedigree: z.array(pedigreeEntrySchema).max(64),
    links: z.array(linkSchema).max(30),
    verdict: z.enum(LOT_VERDICTS),
    rating: ratingField,
    ratingCatalog: ratingField,
    ratingPens: ratingField,
    ratingRing: ratingField,
    maxBid: moneySchema.optional(),
    notes: z.string().max(5000).optional(),
    result: z.enum(LOT_RESULTS).optional(),
    soldPrice: moneySchema.optional(),
    buyer: z.string().max(160).optional(),
    bought: z.boolean(),
  })
  .refine((lot) => lot.result !== "no_sale" || lot.soldPrice === undefined, {
    message: "A lot that did not sell has no sale price",
    path: ["soldPrice"],
  })
  .refine((lot) => !lot.bought || lot.result === "sold" || lot.result === "private", {
    message: "Mark the lot sold before marking it bought",
    path: ["bought"],
  }) as unknown as z.ZodType<SaleLot>;

/* ------------------------------------------------------------------------
 * Reading a list of lots
 * ---------------------------------------------------------------------- */

/** "12A" sorts after "12" and before "13"; a catalog is read in this order. */
export function lotOrder(
  left: Pick<SaleLot, "lotNumber">,
  right: Pick<SaleLot, "lotNumber">,
): number {
  const number = (lot: Pick<SaleLot, "lotNumber">) => Number.parseInt(lot.lotNumber, 10);
  const a = number(left);
  const b = number(right);
  if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return a - b;
  return left.lotNumber.localeCompare(right.lotNumber, "en", { numeric: true });
}

/** The lots the day is about: the ones Eli wants, then the maybes. */
export function isShortlisted(lot: Pick<SaleLot, "verdict">): boolean {
  return lot.verdict === "like" || lot.verdict === "maybe";
}

export type LotFilter = "all" | "like" | "maybe" | "shortlist" | "unseen" | "pass" | "unpriced";

export function matchesFilter(
  lot: Pick<SaleLot, "verdict" | "soldPrice" | "result">,
  filter: LotFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "shortlist":
      return isShortlisted(lot);
    case "unpriced":
      // Still waiting on a result: the "enter what it sold for" list.
      return lot.result === undefined;
    default:
      return lot.verdict === filter;
  }
}

/** Typed into a search box: lot number, name, tag, registration, sire or dam. */
export function matchesSearch(lot: SaleLot, text: string): boolean {
  const needle = text.trim().toLowerCase();
  if (needle === "") return true;
  return [lot.lotNumber, lot.name, lot.tattoo, lot.registration, lot.sire, lot.dam, lot.breed]
    .filter((part): part is string => part !== undefined)
    .some((part) => part.toLowerCase().includes(needle));
}

/** The lot after this one in catalog order, for the next-lot button. */
export function neighbor(
  lots: readonly Pick<SaleLot, "id">[],
  id: Ulid,
  step: 1 | -1,
): Ulid | undefined {
  const index = lots.findIndex((lot) => lot.id === id);
  if (index < 0) return undefined;
  return lots[index + step]?.id;
}

export interface SaleTotals {
  readonly lots: number;
  readonly resulted: number;
  readonly sold: number;
  readonly averageCents?: number | undefined;
  readonly medianCents?: number | undefined;
  readonly highCents?: number | undefined;
  readonly lowCents?: number | undefined;
  readonly liked: number;
  readonly bought: number;
  readonly spentCents: number;
}

/** What a sale came to. Lots with no price are left out of the average, not counted as zero. */
export function saleTotals(lots: readonly SaleLot[]): SaleTotals {
  const prices = lots
    .filter((lot) => lot.result !== "no_sale" && lot.soldPrice !== undefined)
    .map((lot) => (lot.soldPrice as Money).cents)
    .sort((a, b) => a - b);
  const middle = Math.floor(prices.length / 2);
  const median =
    prices.length === 0
      ? undefined
      : prices.length % 2 === 1
        ? prices[middle]
        : Math.round(((prices[middle - 1] as number) + (prices[middle] as number)) / 2);
  const bought = lots.filter((lot) => lot.bought);
  return {
    lots: lots.length,
    resulted: lots.filter((lot) => lot.result !== undefined).length,
    sold: prices.length,
    averageCents:
      prices.length === 0
        ? undefined
        : Math.round(prices.reduce((sum, cents) => sum + cents, 0) / prices.length),
    medianCents: median,
    highCents: prices[prices.length - 1],
    lowCents: prices[0],
    liked: lots.filter((lot) => lot.verdict === "like").length,
    bought: bought.length,
    spentCents: bought.reduce((sum, lot) => sum + (lot.soldPrice?.cents ?? 0), 0),
  };
}

/**
 * How the price tracked Eli's rating: the average for each star, so a year of
 * sales shows what a 4 costs. Lots with no rating or no price are skipped.
 */
export function priceByRating(
  lots: readonly SaleLot[],
): { readonly rating: number; readonly count: number; readonly averageCents: number }[] {
  const groups = new Map<number, number[]>();
  for (const lot of lots) {
    if (lot.rating === undefined || lot.soldPrice === undefined || lot.result === "no_sale") {
      continue;
    }
    groups.set(lot.rating, [...(groups.get(lot.rating) ?? []), lot.soldPrice.cents]);
  }
  return [...groups]
    .map(([rating, cents]) => ({
      rating,
      count: cents.length,
      averageCents: Math.round(cents.reduce((sum, value) => sum + value, 0) / cents.length),
    }))
    .sort((a, b) => a.rating - b.rating);
}

/** A starter list of links from pasted text: one per line, kind guessed from the host. */
export function linksFromText(text: string): LotLink[] {
  const seen = new Set<string>();
  const links: LotLink[] = [];
  for (const raw of text.split(/\s+/)) {
    const url = raw.trim().replace(/[),.;]+$/, "");
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    try {
      new URL(url);
    } catch {
      continue;
    }
    seen.add(url);
    links.push({ url, kind: guessKind(url) });
  }
  return links;
}

function guessKind(url: string): LinkKind {
  if (/youtu\.?be|vimeo|\.mp4|\.mov|\.m3u8|video|facebook\.com\/.*videos|wistia/i.test(url)) {
    return "video";
  }
  if (/\.(jpe?g|png|webp|heic)(\?|$)/i.test(url)) return "photo";
  return "page";
}
