import type { Ulid } from "@galaxy-farm/core";

import { breedName, breedsOf } from "./breeds.js";
import type { BreedShare, ParentRef } from "./cattle-profile.js";
import {
  carriedDefects,
  HOUSE_RULE_DEFECTS,
  isKnownFree,
  statusOf,
  type GeneticDefect,
  type GeneticTest,
} from "./genetics.js";
import { relatedness, relatednessVerdict, RELATEDNESS_GENERATIONS } from "./mating-analysis.js";
import type { PedigreeSource } from "./pedigree.js";

/**
 * Which bull for this cow (Eli, 2026-12-02).
 *
 * "Pick a cow, filter by breed, prioritize what we have in the tanks, prevent
 * too close of inbreeding, absolutely no defects." The pairing analysis
 * already answers all of that for one bull at a time; this answers it for
 * every bull at once, so the list itself does the screening and the person
 * picking only ever sees bulls that are allowed, in the order worth trying.
 *
 * Three standings, never more:
 *
 * - **pick** — tested free of the house-rule defects, not close kin.
 * - **unproven** — nothing wrong on file, but no clean defect test either:
 *   untested or "possible carrier" (Eli, 2026-12-02: shown, flagged, under
 *   the picks rather than blocked). Missing kinship data is a caution on the
 *   row, not a demotion.
 * - **blocked** — a known carrier or affected bull, a pairing that could
 *   throw an affected calf, or half-sibling kinship or closer. Never plannable.
 *
 * Inside that, straws in our tanks always come before bulls we would have to
 * buy semen from — that is the "prioritize the tanks" half of the ask — and a
 * customer's own straws come first for that customer's cows, and are never
 * offered for anybody else's.
 */

/* ------------------------------------------------------------------ breeds */

/**
 * How people actually write breeds on a tank sheet, read into one spelling.
 *
 * The semen sheet's breed column landed in the straw notes as "Maine",
 * "Chi / Maine", "Waygu" and "Wuygu". A filter that treats "Maine" and
 * "Maine-Anjou" as two breeds shows half the Maine bulls, which is worse than
 * no filter.
 */
const BREED_ALIASES: Record<string, string> = {
  maine: "Maine-Anjou",
  "maine anjou": "Maine-Anjou",
  "maine-anjou": "Maine-Anjou",
  mainetainer: "Maine-Anjou",
  ma: "Maine-Anjou",
  chi: "Chianina",
  chianina: "Chianina",
  chiangus: "Chianina",
  ca: "Chianina",
  ch: "Chianina",
  shorthorn: "Shorthorn",
  "shorthorn plus": "Shorthorn",
  sh: "Shorthorn",
  angus: "Angus",
  "black angus": "Angus",
  an: "Angus",
  "red angus": "Red Angus",
  ra: "Red Angus",
  hereford: "Hereford",
  "polled hereford": "Hereford",
  hh: "Hereford",
  ph: "Hereford",
  simmental: "Simmental",
  sim: "Simmental",
  sm: "Simmental",
  simbrah: "Simbrah",
  brahman: "Brahman",
  bm: "Brahman",
  wagyu: "Wagyu",
  waygu: "Wagyu",
  wuygu: "Wagyu",
  lowline: "Lowline",
  jersey: "Jersey",
  limousin: "Limousin",
  lm: "Limousin",
  charolais: "Charolais",
  cs: "Charolais",
  gelbvieh: "Gelbvieh",
  gv: "Gelbvieh",
  "club calf": "Club calf",
};

/** One breed, in the farm's spelling, or undefined when it is not a breed. */
export function normalizeBreed(text: string): string | undefined {
  const key = text.trim().toLowerCase().replace(/[._]/g, " ").replace(/\s+/g, " ");
  if (key === "") return undefined;
  const aliased = BREED_ALIASES[key];
  if (aliased !== undefined) return aliased;
  // An association code that is not in the alias list: `breedName` spells it
  // out when it knows it and hands it back untouched when it does not.
  const named = breedName(key.toUpperCase());
  return named === key.toUpperCase() || named === "Unrecorded" ? undefined : named;
}

/**
 * The breeds a free-text note names, when the whole note is breeds.
 *
 * "Chi / Maine" is two breeds. "Maine, from the Willis sale" is a note that
 * happens to start with one, and guessing from it would file a bull under a
 * breed nobody said — so a note counts only when every part of it is a breed.
 */
export function breedsFromNote(note: string | undefined): string[] {
  const text = (note ?? "").trim();
  if (text === "" || text.length > 60) return [];
  const parts = text
    .split(/\s*(?:\/|,|&|\+|\bx\b|\band\b)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const breeds = parts.map(normalizeBreed);
  if (breeds.length === 0 || breeds.some((breed) => breed === undefined)) return [];
  return [...new Set(breeds as string[])];
}

/** An animal's breeds in the farm's spelling, papers first, then a note. */
export function sireBreedsOf(input: {
  readonly breed?: readonly string[] | undefined;
  readonly breedComposition?: readonly BreedShare[] | undefined;
  readonly note?: string | undefined;
}): string[] {
  const fromRecord = breedsOf(input)
    .map((breed) => normalizeBreed(breed) ?? breed.trim())
    .filter((breed) => breed !== "");
  if (fromRecord.length > 0) return [...new Set(fromRecord)];
  return breedsFromNote(input.note);
}

/* -------------------------------------------------------------- candidates */

/** One line in the tank, as the planner needs it. */
export interface CandidateStraw {
  readonly id: Ulid;
  readonly strawsOnHand: number;
  readonly location?: string | undefined;
}

/**
 * One bull the planner could offer.
 *
 * A bull whose straws sit in three canisters is still one bull, so the tank
 * lines are gathered under him before anything is ranked: "Moves Like Jagger,
 * 49 straws, Willis 1 · Willis 3 · Gold 2" is one decision, not three rows.
 */
export interface SireCandidate {
  /** The shared sire-picker encoding: `straw:…`, `bull:…` or `external:…`. */
  readonly key: string;
  readonly name: string;
  /** Where his pedigree is on file. Undefined for a straw known only by name. */
  readonly ref?: ParentRef | undefined;
  readonly breeds: readonly string[];
  /** Undefined when there is no record to read results off at all. */
  readonly tests?: readonly GeneticTest[] | undefined;
  /** His lines in the tank, most stocked first. Empty when he is not in it. */
  readonly straws: readonly CandidateStraw[];
  /** Whose straws these are. Undefined is the farm's own. */
  readonly ownerContactId?: Ulid | undefined;
  /** "Bull here" or "On the papers", for a bull with no straws. */
  readonly origin: "tank" | "bull" | "papers";
}

/** The cow the bull is being picked for. */
export interface PlannerCow {
  readonly ref: ParentRef;
  readonly name: string;
  readonly tests?: readonly GeneticTest[] | undefined;
  /** Her owner. Undefined is one of ours. */
  readonly ownerContactId?: Ulid | undefined;
}

export type SireStanding = "pick" | "unproven" | "blocked";

export interface RankedSire {
  readonly candidate: SireCandidate;
  readonly standing: SireStanding;
  /** Why he is blocked, or what is wrong. Shown in red. */
  readonly problems: readonly string[];
  /** What is missing or worth knowing. Shown muted. */
  readonly cautions: readonly string[];
  /** The calf's inbreeding coefficient, when the pedigree could be walked. */
  readonly coefficient?: number | undefined;
  readonly strawsOnHand: number;
  /** In the tank with at least one straw left. */
  readonly inTank: boolean;
  /** The cow's own owner's straws. */
  readonly ownersOwn: boolean;
}

export interface RankOptions {
  /**
   * Block a bull with no clean result on file, rather than flag him.
   * Off by default: most straws on a working tank have no hair card on file.
   */
  readonly blockUnproven?: boolean | undefined;
  readonly generations?: number | undefined;
}

const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;

/**
 * Whether this bull is offered for this cow at all.
 *
 * A customer's straws are drawn only for their own cows (spec §5.2); offering
 * them for anybody else's — ours included — is how a customer finds their
 * semen used on the wrong cow.
 */
export function offeredFor(candidate: SireCandidate, cow: PlannerCow): boolean {
  if (candidate.ownerContactId === undefined) return true;
  return candidate.ownerContactId === cow.ownerContactId;
}

/** Screen one bull against one cow. */
export function rankSire(
  candidate: SireCandidate,
  cow: PlannerCow,
  source: PedigreeSource,
  options: RankOptions = {},
): RankedSire {
  const problems: string[] = [];
  const cautions: string[] = [];
  let unproven = false;

  /* Defects. Any known carrier or affected bull is out, whatever the code. */
  const sireTests = candidate.tests;
  if (sireTests === undefined) {
    unproven = true;
    cautions.push("No defect results on file");
  } else {
    const carried = carriedDefects(sireTests);
    if (carried.length > 0) {
      problems.push(`Carries ${carried.join(", ")}`);
    }
    const notFree = HOUSE_RULE_DEFECTS.filter(
      (defect) => !isKnownFree(statusOf(sireTests, defect)) && !carried.includes(defect),
    );
    if (notFree.length > 0) {
      unproven = true;
      cautions.push(`Not tested free of ${notFree.join(", ")}`);
    }
  }

  /*
   * Her side. A carrier cow can still be bred, but only to a bull proven free
   * of what she carries — anything less risks an affected calf.
   */
  const hers: GeneticDefect[] = cow.tests === undefined ? [] : carriedDefects(cow.tests);
  for (const defect of hers) {
    const his = sireTests === undefined ? "untested" : statusOf(sireTests, defect);
    if (!isKnownFree(his)) {
      problems.push(`${cow.name} carries ${defect}; he is not tested free of it`);
    }
  }

  /*
   * Kinship. Not knowing is a caution, never a demotion: a customer's cow
   * has no pedigree here at all, and flagging every bull for that would hide
   * which ones are tested clean. The cow's own gap is said once, above the
   * list (`pedigreeGaps`), so it is not repeated on every row.
   */
  let coefficient: number | undefined;
  const herParents = source.parentsOf(cow.ref);
  const herPedigreeBare = herParents?.sire === undefined && herParents?.dam === undefined;
  if (candidate.ref === undefined) {
    cautions.push("Not linked to a bull on file, so kinship can't be checked");
  } else {
    const kin = relatedness(
      candidate.ref,
      cow.ref,
      source,
      options.generations ?? RELATEDNESS_GENERATIONS,
    );
    coefficient = kin.inbreedingCoefficient;
    const verdict = relatednessVerdict(coefficient);
    const shared = kin.common
      .slice(0, 2)
      .map((ancestor) => ancestor.name)
      .join(", ");
    if (verdict.level === "refuse") {
      problems.push(`Too close: ${pct(coefficient)}, parent-offspring or full sibs`);
    } else if (verdict.level === "caution") {
      problems.push(`Too close: ${pct(coefficient)}, half-sibs or closer (${shared})`);
    } else if (verdict.level === "note") {
      cautions.push(`${pct(coefficient)} related, about first cousins (${shared})`);
    } else if (kin.pedigreeIncomplete && kin.common.length === 0 && !herPedigreeBare) {
      cautions.push("His pedigree is too thin to check kinship");
    }
  }

  const strawsOnHand = candidate.straws.reduce((sum, straw) => sum + straw.strawsOnHand, 0);
  const blocked = problems.length > 0 || (unproven && options.blockUnproven === true);
  if (problems.length === 0 && blocked) problems.push("No clean defect test on file");

  return {
    candidate,
    standing: blocked ? "blocked" : unproven ? "unproven" : "pick",
    problems,
    cautions,
    coefficient,
    strawsOnHand,
    inTank: strawsOnHand > 0,
    ownersOwn:
      candidate.ownerContactId !== undefined && candidate.ownerContactId === cow.ownerContactId,
  };
}

const STANDING_ORDER: Record<SireStanding, number> = { pick: 0, unproven: 1, blocked: 2 };

/**
 * Every bull, screened and in the order worth trying.
 *
 * Blocked bulls go last. Above them: the owner's own straws, then whatever is
 * in our tanks, then bulls we would have to buy semen from. Within each, a
 * proven-clean bull before an unproven one, then the least related, then the
 * most straws, then by name.
 */
export function rankSires(
  candidates: readonly SireCandidate[],
  cow: PlannerCow,
  source: PedigreeSource,
  options: RankOptions = {},
): RankedSire[] {
  const blockedLast = (sire: RankedSire) => (sire.standing === "blocked" ? 1 : 0);
  return candidates
    .filter((candidate) => offeredFor(candidate, cow))
    .map((candidate) => rankSire(candidate, cow, source, options))
    .sort(
      (left, right) =>
        blockedLast(left) - blockedLast(right) ||
        Number(right.ownersOwn) - Number(left.ownersOwn) ||
        Number(right.inTank) - Number(left.inTank) ||
        STANDING_ORDER[left.standing] - STANDING_ORDER[right.standing] ||
        (left.coefficient ?? 0) - (right.coefficient ?? 0) ||
        right.strawsOnHand - left.strawsOnHand ||
        left.candidate.name.localeCompare(right.candidate.name),
    );
}

/** The breed filter's choices: breeds among the offered bulls, most common first. */
export function breedChoices(ranked: readonly RankedSire[]): string[] {
  const counts = new Map<string, number>();
  for (const sire of ranked) {
    for (const breed of sire.candidate.breeds) counts.set(breed, (counts.get(breed) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a, left], [b, right]) => right - left || a.localeCompare(b))
    .map(([breed]) => breed);
}

/** The value the filter uses for bulls with no breed on file. */
export const UNKNOWN_BREED = "Breed unknown";

export function matchesBreed(sire: RankedSire, breed: string | undefined): boolean {
  if (breed === undefined) return true;
  if (breed === UNKNOWN_BREED) return sire.candidate.breeds.length === 0;
  return sire.candidate.breeds.includes(breed);
}

/* ------------------------------------------------------- what is missing */

/**
 * What the cow's own pedigree lacks, said plainly.
 *
 * "No common ancestors" off a cow with no parents on file is silence, not a
 * clean result, so the planner says what it could not see before anybody
 * reads the list as checked.
 */
export function pedigreeGaps(cow: PlannerCow, source: PedigreeSource): string[] {
  const parents = source.parentsOf(cow.ref);
  const gaps: string[] = [];
  if (parents?.sire === undefined && parents?.dam === undefined) {
    return [`No sire or dam on file for ${cow.name}, so kinship can't be checked for her.`];
  }
  if (parents.sire === undefined) gaps.push(`No sire on file for ${cow.name}.`);
  if (parents.dam === undefined) gaps.push(`No dam on file for ${cow.name}.`);

  const grand = [parents.sire, parents.dam]
    .filter((ref): ref is ParentRef => ref !== undefined)
    .every((ref) => {
      const up = source.parentsOf(ref);
      return up?.sire === undefined && up?.dam === undefined;
    });
  if (gaps.length === 0 && grand) {
    gaps.push(`Only one generation on file for ${cow.name}; cousins won't show.`);
  }
  return gaps;
}

/* ---------------------------------------------------------- gathering */

export interface TankLine {
  readonly id: Ulid;
  readonly sireName: string;
  readonly strawsOnHand: number;
  readonly sireAnimalId?: Ulid | undefined;
  readonly sireExternalId?: Ulid | undefined;
  readonly ownerContactId?: Ulid | undefined;
  readonly notes?: string | undefined;
  readonly location?: string | undefined;
}

export interface SireRecordInfo {
  readonly name: string;
  readonly breeds: readonly string[];
  readonly tests?: readonly GeneticTest[] | undefined;
}

/**
 * The tank's lines, one candidate per bull per owner.
 *
 * Lines are the same bull when they point at the same record, or, unlinked,
 * carry the same name once case and spacing are ignored. `info` resolves a
 * linked bull's name, breeds and tests off his record.
 */
export function gatherTank(
  lines: readonly TankLine[],
  info: (ref: ParentRef) => SireRecordInfo | undefined,
): SireCandidate[] {
  const groups = new Map<string, TankLine[]>();
  for (const line of lines) {
    const ref = lineRef(line);
    const identity =
      ref === undefined
        ? `name:${line.sireName.trim().toLowerCase().replace(/\s+/g, " ")}`
        : `${ref.kind}:${ref.id}`;
    const key = `${line.ownerContactId ?? "ours"}|${identity}`;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }

  return [...groups.values()].map((group) => {
    const sorted = [...group].sort((a, b) => b.strawsOnHand - a.strawsOnHand);
    const lead = sorted[0] as TankLine;
    const ref = lineRef(lead) ?? sorted.map(lineRef).find((r) => r !== undefined);
    const record = ref === undefined ? undefined : info(ref);
    const noteBreeds = sorted.flatMap((line) => breedsFromNote(line.notes));
    const breeds =
      record !== undefined && record.breeds.length > 0 ? record.breeds : [...new Set(noteBreeds)];
    return {
      key: `straw:${lead.id}`,
      name: lead.sireName.trim() || record?.name || "Unnamed bull",
      ref,
      breeds,
      tests: record?.tests,
      straws: sorted.map((line) => ({
        id: line.id,
        strawsOnHand: line.strawsOnHand,
        location: line.location,
      })),
      ownerContactId: lead.ownerContactId,
      origin: "tank" as const,
    };
  });
}

function lineRef(line: TankLine): ParentRef | undefined {
  if (line.sireAnimalId !== undefined) return { kind: "animal", id: line.sireAnimalId };
  if (line.sireExternalId !== undefined) return { kind: "external", id: line.sireExternalId };
  return undefined;
}

/**
 * Drop bulls already offered from the tank.
 *
 * A bull with straws in the tank is offered once, as the tank line — picking
 * him off the papers instead would plan a mating that never draws the straw.
 */
export function withoutTankBulls(
  onFile: readonly SireCandidate[],
  tank: readonly SireCandidate[],
): SireCandidate[] {
  const inTank = new Set(
    tank
      .filter((candidate) => candidate.ownerContactId === undefined && candidate.ref !== undefined)
      .map((candidate) => `${candidate.ref?.kind}:${candidate.ref?.id}`),
  );
  return onFile.filter(
    (candidate) =>
      candidate.ref === undefined || !inTank.has(`${candidate.ref.kind}:${candidate.ref.id}`),
  );
}
