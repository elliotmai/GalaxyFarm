import { ourAssociation } from "@galaxy-farm/infra-registry-graph/terms";

/**
 * Which registry a sale lot's registration number belongs to (Eli,
 * 2026-12-21: "grabbing those, cross referencing with our crawled catalog and
 * herd pedigree, and adding anything new to the crawlers queue").
 *
 * Sale pages print the number two ways: with the association in front
 * ("AAA 19770249", "AHA P44817063") or bare ("3713345") with the breed beside
 * it ("1/2 SM 1/2 AN"). The prefix decides when there is one; otherwise the
 * breed's biggest share does. Nothing is guessed past that: no answer is
 * better than a number filed under the wrong breed.
 */

/** Association prefix as printed to the crawl's code. Same table the crawler uses. */
const PREFIX: Readonly<Record<string, string>> = {
  AAA: "ANGUS",
  RAAA: "RED",
  AMAA: "MAINE",
  ACA: "CHIA",
  ASA: "SIMM",
  AHA: "HERF",
  AGA: "GELB",
  NALF: "LIMI",
};

const BREED_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bred\s*angus\b|\bRA\b/i, "RED"],
  [/\bmaine/i, "MAINE"],
  [/\bchianina\b|\bCH\b/i, "CHIA"],
  [/\bsimmental\b|\bSM\b|\bSIM\b/i, "SIMM"],
  [/\bangus\b|\bAN\b/i, "ANGUS"],
  [/\bhereford\b|\bPH\b|\bHH\b/i, "HERF"],
  [/\bshorthorn\b/i, "SHORT"],
  [/\blimousin\b/i, "LIMI"],
  [/\bgelbvieh\b/i, "GELB"],
  [/\bbraunvieh\b/i, "BRAUN"],
];

export interface LotRegistration {
  /** The crawl's code: SIMM, ANGUS, HERF... */
  readonly code: string;
  /** This app's name for it: Simmental, Angus... */
  readonly association: string;
  readonly regNumber: string;
}

function breedCode(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  // "MaineAngus" is a Maine-Anjou cross; the first word that names a breed wins.
  let best: { code: string; at: number } | undefined;
  for (const [pattern, code] of BREED_WORDS) {
    const hit = pattern.exec(text);
    if (hit !== null && (best === undefined || hit.index < best.at)) {
      best = { code, at: hit.index };
    }
  }
  return best?.code;
}

export function lotRegistration(
  registration: string | undefined,
  breed: string | undefined,
): LotRegistration | undefined {
  const text = registration?.replace(/\s+/g, " ").trim();
  if (text === undefined || text === "") return undefined;
  const prefixed = /^([A-Z]{2,4})\s*#?\s*([A-Z]?\d[\dA-Z-]*)$/i.exec(text);
  let code: string | undefined;
  let number: string | undefined;
  if (prefixed !== null && PREFIX[prefixed[1]!.toUpperCase()] !== undefined) {
    code = PREFIX[prefixed[1]!.toUpperCase()];
    number = prefixed[2];
  } else {
    const bare = /^[A-Z]?\d[\dA-Z-]*$/i.exec(text);
    if (bare === null) return undefined;
    code = breedCode(breed);
    number = text;
  }
  if (code === undefined || number === undefined) return undefined;
  const association = ourAssociation(code);
  return { code, association, regNumber: number.toUpperCase() };
}

/** The same animal's number as the catalog may hold it: with and without a leading letter. */
export function numberForms(regNumber: string): string[] {
  const bare = regNumber.replace(/^[A-Z]+(?=\d)/, "");
  return bare === regNumber ? [regNumber] : [regNumber, bare];
}
