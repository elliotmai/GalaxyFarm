import type { LotLink, LotSex } from "@galaxy-farm/module-cattle";

/**
 * Reading a sale from its own web page (Eli, 2026-12-21: "this is two common
 * sites"). CCI Auction Services and SC Online Sales both publish every lot's
 * registration number, sire, dam, video and picture; reading them beats
 * retyping a catalog.
 *
 * Pure: the route fetches, these functions read. Each takes what the site
 * sent and returns what it understood, never throwing for one odd lot.
 */

export type SaleSite = "cci" | "sco";

export interface PageLot {
  readonly lotNumber: string;
  readonly name: string;
  readonly breed?: string;
  readonly sex?: LotSex;
  readonly birthDate?: string;
  readonly registration?: string;
  readonly sire?: string;
  readonly dam?: string;
  readonly bredStatus?: string;
  readonly bredTo?: string;
  readonly description?: string;
  readonly catalogNotes?: string;
  readonly links: LotLink[];
  /** Set only when the page already shows a final price. */
  readonly result?: "sold";
  /** Cents. */
  readonly soldPrice?: number;
}

export interface PageSale {
  readonly site: SaleSite;
  readonly name: string;
  readonly saleDate?: string;
  readonly venue?: string;
  readonly sourceUrl: string;
  readonly lots: PageLot[];
}

/** Which site a link belongs to, and its sale id. Anything else is refused. */
export function siteOf(raw: string): { site: SaleSite; id: string; url: string } | undefined {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:") return undefined;
  const host = url.hostname.toLowerCase();
  if (host === "cci.auction" || host === "www.cci.auction") {
    const m = /^\/auctions\/(\d+)/.exec(url.pathname);
    return m
      ? { site: "cci", id: m[1]!, url: `https://cci.auction/auctions/${m[1]}/lots` }
      : undefined;
  }
  if (host === "www.sconlinesales.com" || host === "sconlinesales.com") {
    const m = /^\/Bids\/AuctionsListing\/(\d+)/i.exec(url.pathname);
    return m
      ? {
          site: "sco",
          id: m[1]!,
          url: `https://www.sconlinesales.com/Bids/AuctionsListing/${m[1]}`,
        }
      : undefined;
  }
  return undefined;
}

const str = (v: unknown): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/\s+/g, " ").trim();
  return t === "" ? undefined : t;
};

/** "9/6/19" or "4/2/2020" to an ISO date; two-digit years are this century. */
export function usDate(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(text);
  if (m === null) return undefined;
  let year = Number(m[3]);
  if (year < 100) year += year > 40 ? 1900 : 2000;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Sex from the words a catalog uses ("Bred Heifer", "Open Heifer", "Cow/Calf"). */
export function sexFromText(text: string | undefined): LotSex | undefined {
  if (text === undefined) return undefined;
  const t = text.toLowerCase();
  if (/\bsteer\b/.test(t)) return "steer";
  if (/\bbull\b/.test(t)) return "bull";
  if (/\bheifer\b/.test(t)) return "heifer";
  if (/\bcow\b/.test(t)) return "cow";
  return undefined;
}

/**
 * Sex when the catalog never says it outright (most names are just "HNRX Fancy
 * 9103G"). Words win; then breeding language ("bred to", "open", "flush",
 * "pair") means female, and her age says heifer or cow; "herdsire" or
 * "breeding soundness" means bull. Undefined when nothing points either way.
 */
export function inferSex(
  text: string | undefined,
  birthDate: string | undefined,
  now: Date = new Date(),
): LotSex | undefined {
  const direct = sexFromText(text);
  if (direct !== undefined) return direct;
  if (text === undefined) return undefined;
  const t = text.toLowerCase();
  if (/\b(herd ?sire|breeding soundness|bse|semen test|sire prospect|stud)\b/.test(t))
    return "bull";
  if (/\b(pair|calf at side|cow\/calf|3 ?in ?1|three in one)\b/.test(t)) return "cow";
  const female =
    /\b(bred to|ai bred|bred\b|pe\b|pasture expos|exposed|open|safe|due|flush|embryo|preg|donor|calving|heat|clone)\b/.test(
      t,
    ) || /\b(daughter|mama|mother)\b/.test(t);
  if (!female) return undefined;
  if (birthDate === undefined) return "heifer";
  const years = (now.getTime() - new Date(birthDate).getTime()) / (365.25 * 24 * 3600 * 1000);
  return years >= 3.5 ? "cow" : "heifer";
}

/** "AI BRED 4/24/26 TO GCC GAUCHO 3521 (AAA: 20905389)" to its sire. */
export function bredToOf(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const m = /\bTO\s+([^.(]+?)(?:\s*\(|\.|,|$)/i.exec(text);
  return str(m?.[1]);
}

/* ---------------------------------------------------------------- CCI */

interface CciDetail {
  title?: string;
  text?: string;
}
interface CciMedia {
  url?: string;
  thumbnail_url?: string;
}
interface CciLot {
  lot_number?: string;
  full_lot_number?: string;
  name?: string;
  footnote_one?: string;
  footnote_two?: string;
  details?: CciDetail[];
  image?: CciMedia | null;
  video?: CciMedia | null;
}

/** The `data-page` JSON that CCI's pages carry, as parsed. */
export function cciPageData(html: string): Record<string, unknown> | undefined {
  const m = /data-page="([^"]+)"/.exec(html);
  if (m === null) return undefined;
  const text = m[1]!
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

export function cciLot(lot: CciLot): PageLot | undefined {
  const number = str(lot.full_lot_number) ?? str(lot.lot_number);
  const name = str(lot.name);
  if (number === undefined || name === undefined) return undefined;
  const detail = (...titles: string[]): string | undefined => {
    for (const d of lot.details ?? []) {
      const t = (d.title ?? "").toLowerCase();
      if (titles.some((x) => t.startsWith(x))) return str(d.text);
    }
    return undefined;
  };
  const links: LotLink[] = [];
  if (lot.video?.url) links.push({ url: lot.video.url, kind: "video", label: "Lot video" });
  const picture = lot.image?.thumbnail_url ?? lot.image?.url;
  if (picture) links.push({ url: picture, kind: "photo", label: "Lot photo" });
  const notes = [str(lot.footnote_two), str(lot.footnote_one)].filter((x) => x !== undefined);
  const breedText = detail("breed");
  return {
    lotNumber: number.slice(0, 20),
    name: name.slice(0, 160),
    breed: breedText?.slice(0, 60),
    sex: inferSex(
      `${name} ${str(lot.footnote_two) ?? ""} ${str(lot.footnote_one) ?? ""}`,
      usDate(detail("age", "dob", "born")),
    ),
    birthDate: usDate(detail("age", "dob", "born")),
    registration: detail("reg")?.slice(0, 60),
    sire: detail("sire")?.slice(0, 160),
    dam: detail("dam")?.slice(0, 160),
    bredStatus: str(lot.footnote_two)?.slice(0, 60),
    bredTo: bredToOf(lot.footnote_two)?.slice(0, 160),
    description: str(lot.footnote_one)?.slice(0, 6000),
    catalogNotes: notes.length === 0 ? undefined : notes.join(" ").slice(0, 2000),
    links,
  };
}

export function parseCciPage(html: string, sourceUrl: string): PageSale | undefined {
  const data = cciPageData(html);
  const props = (data?.props ?? {}) as Record<string, unknown>;
  const auction = (props.auction ?? {}) as Record<string, unknown>;
  const lotsRaw = Array.isArray(props.lots) ? (props.lots as CciLot[]) : [];
  const lots = lotsRaw.map(cciLot).filter((l): l is PageLot => l !== undefined);
  const name = str(auction.name);
  if (name === undefined && lots.length === 0) return undefined;
  const starts = str(auction.starts_at);
  return {
    site: "cci",
    name: name ?? "CCI sale",
    saleDate: starts?.slice(0, 10),
    venue: str(auction.location),
    sourceUrl,
    lots,
  };
}

/* ---------------------------------------------------------------- SCO */

interface ScoLot {
  LotNumber?: string;
  LotName?: string;
  Comments?: string;
  ItemDetails?: string[];
  LotLogo?: string;
  LotVideoLink?: string;
  FootnoteVideoLink?: string;
  CurrentBid?: number;
  TotalBids?: number;
  SaleEndsAt?: string;
}

/** Strip Vimeo's "?share=copy" and the like, which only identify the sharer. */
export function cleanVideoUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith("vimeo.com")) return `${u.origin}${u.pathname}`;
  } catch {
    // keep as given
  }
  return url;
}

export function scoLot(lot: ScoLot, now: Date): PageLot | undefined {
  const number = str(lot.LotNumber);
  const name = str(lot.LotName);
  if (number === undefined || name === undefined) return undefined;
  const fields = new Map<string, string>();
  let registration: string | undefined;
  let breeding: string | undefined;
  for (const item of lot.ItemDetails ?? []) {
    const text = stripTags(item);
    const label = /^([A-Za-z #]+?):\s*(.*)$/.exec(text);
    if (label !== null && !/Registration/i.test(text) && !/Breeding Info/i.test(text)) {
      fields.set(label[1]!.toLowerCase(), label[2]!.trim());
    }
    const reg = /Registration\s*#?:\s*(.+?)(?:\s+Breeding Info:|$)/i.exec(text);
    if (reg !== null) registration = str(reg[1]);
    const bi = /Breeding Info:\s*(.+?)(?:\s+Registration\s*#?:|$)/i.exec(text);
    if (bi !== null) breeding = str(bi[1]);
  }
  const links: LotLink[] = [];
  const video = str(lot.LotVideoLink) ?? str(lot.FootnoteVideoLink);
  if (video) links.push({ url: cleanVideoUrl(video), kind: "video", label: "Lot video" });
  if (lot.LotLogo) links.push({ url: lot.LotLogo, kind: "photo", label: "Lot photo" });
  const ended =
    lot.SaleEndsAt !== undefined && new Date(lot.SaleEndsAt.replace(" ", "T") + "Z") < now;
  const price = lot.CurrentBid ?? 0;
  const sold = ended && (lot.TotalBids ?? 0) > 0 && price > 0;
  const sex =
    sexFromText(fields.get("sex")) ??
    inferSex(
      `${name} ${fields.get("sex") ?? ""} ${stripTags(lot.Comments ?? "")}`,
      usDate(fields.get("dob")),
    );
  return {
    lotNumber: number.replace(/^0+(?=\d)/, "").slice(0, 20),
    name: name.slice(0, 160),
    breed: fields.get("breed")?.slice(0, 60),
    sex,
    birthDate: usDate(fields.get("dob")),
    registration: registration?.slice(0, 60),
    sire: fields.get("sire")?.slice(0, 160),
    dam: fields.get("dam")?.slice(0, 160),
    bredStatus: fields.get("sex")?.slice(0, 60),
    bredTo: breeding?.slice(0, 160),
    description: stripTags(lot.Comments ?? "").slice(0, 6000) || undefined,
    links,
    result: sold ? "sold" : undefined,
    soldPrice: sold ? Math.round(price * 100) : undefined,
  };
}

export function parseScoLots(
  json: unknown,
  title: string | undefined,
  sourceUrl: string,
  now: Date = new Date(),
): PageSale | undefined {
  if (!Array.isArray(json)) return undefined;
  const rows = json as ScoLot[];
  const lots = rows.map((l) => scoLot(l, now)).filter((l): l is PageLot => l !== undefined);
  if (lots.length === 0 && title === undefined) return undefined;
  const ends = rows.find((r) => r.SaleEndsAt)?.SaleEndsAt;
  return {
    site: "sco",
    name: title ?? "SC Online Sales sale",
    saleDate: ends?.slice(0, 10),
    venue: "SC Online Sales",
    sourceUrl,
    lots,
  };
}

/** "SCO - Lampe &amp; Frost Online Female Sale  - IL" to "Lampe & Frost Online Female Sale - IL". */
export function scoTitle(html: string): string | undefined {
  const m = /<title>([^<]*)<\/title>/i.exec(html);
  if (m === null) return undefined;
  return str(stripTags(m[1]!).replace(/^SCO\s*-\s*/i, ""));
}
