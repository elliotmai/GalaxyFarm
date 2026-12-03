import { registryCode } from "@galaxy-farm/module-cattle";

/** Graph code → the breed this app files that registry's numbers under. */
export const TO_OURS: Record<string, string> = {
  MAINE: "Maine-Anjou",
  CHIA: "Chianina",
  SHORT: "Shorthorn",
  ANGUS: "Angus",
  SIMM: "Simmental",
  LIMI: "Limousin",
  BRAUN: "Braunvieh",
  RED: "Red Angus",
  HERF: "Hereford",
  GELB: "Gelbvieh",
};

/**
 * The breeds a list of catalog codes covers, named, in alphabetical order.
 *
 * The crawler adds associations as it reaches them, so the breed filter is
 * built from what the catalog actually holds rather than a list written here.
 * A code with no name yet shows as itself rather than being left out.
 */
export function breedsFrom(codes: readonly string[]): string[] {
  return [...new Set(codes.filter((code) => code.trim() !== "").map(ourAssociation))].sort((a, b) =>
    a.localeCompare(b),
  );
}

const TO_GRAPH: Record<string, string> = Object.fromEntries(
  Object.entries(TO_OURS).map(([graph, ours]) => [ours, graph]),
);

/**
 * Ours → the graph's. Anything unrecognized is passed through untranslated.
 *
 * Through `registryCode` first, so a filter carrying a registration's stored
 * spelling still translates when that record predates the rename.
 */
export const graphAssociation = (code: string): string => TO_GRAPH[registryCode(code)] ?? code;
export const ourAssociation = (code: string): string => TO_OURS[code] ?? code;

/**
 * How many animals each way of matching may hand over before the search stops
 * looking.
 *
 * The crawl holds about 1.4 million animals. A word like "red" or a herd prefix
 * like "ZNT" matches tens of thousands of them, and reading every one to count
 * and sort them is a scan of the whole crawl. Past this the total is reported
 * as a floor ("1,000+") and somebody narrows the search, which they would have
 * to do anyway to find one animal in a thousand.
 */
export const SCAN_CEILING = 1_000;

/** What a search box's text means to the catalog, worked out once. */
export interface CatalogTerms {
  /** The crawler's `name_norm` spelling: uppercase letters, digits, single spaces. */
  readonly norm: string;
  /** Each word of it. Every one has to appear in a name for the name to match. */
  readonly words: readonly string[];
  /**
   * The word that goes to the name index. The longest, since it is the rarest:
   * "ZNT MONTEGO" looks up MONTEGO and checks ZNT on the few hundred it finds,
   * instead of checking MONTEGO on every ZNT animal.
   */
  readonly seed: string;
  /**
   * Registration numbers to look up by their start.
   *
   * The Chianina herdbook files Maine-Anjou bulls as `MA402303` while the
   * Maine-Anjou herdbook calls the same animal `402303`, and people type
   * either. So a number with two letters in front is also tried without them,
   * and a bare number is also tried with `MA` in front. The number as typed
   * comes first and ranks above the variants.
   */
  readonly numbers: readonly string[];
  /** A tattoo, looked up by its start. Tattoos have no spaces. */
  readonly tattoo: string;
}

/** Shorter than this and a word matches too much of the crawl to be worth asking. */
export const MIN_SEED = 2;

export function catalogTerms(text: string): CatalogTerms {
  // Same rules as the crawler's norm_name, a leading "[ZNT707T]" prefix aside.
  const norm = text
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = norm === "" ? [] : norm.split(" ");
  const longest = words.reduce((best, word) => (word.length > best.length ? word : best), "");
  const compact = norm.replace(/ /g, "");

  const numbers = new Set<string>();
  if (/[0-9]/.test(compact)) {
    numbers.add(compact);
    const lettered = /^[A-Z]{2}([0-9]+)$/.exec(compact);
    if (lettered?.[1] !== undefined) numbers.add(lettered[1]);
    if (/^[0-9]+$/.test(compact)) numbers.add(`MA${compact}`);
  }

  return {
    norm,
    words,
    seed: longest.length >= MIN_SEED ? longest : "",
    numbers: [...numbers],
    tattoo: compact.length >= MIN_SEED ? compact : "",
  };
}
