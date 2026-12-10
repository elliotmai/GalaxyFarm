import type { TagColor } from "@galaxy-farm/core";

import { herdMatchesSearch, herdQueryWords, type HerdSearchable } from "@/lib/herd-search";
import { matchesEveryWord, normalizeSearchText } from "@/lib/search-text";

/**
 * Ranking for the Search box. Pure: the screen reads the records and hands
 * them in, so every row of the audit's table can be checked without rendering.
 *
 * The order is the order a person looks for things: a tag they typed first,
 * then people, pages, the farm's own groups, pens and sires, then the rest.
 * Animals no longer on the place are folded into one row, so a search for a
 * common word does not open with twenty-five cows that have gone.
 */

/** One row of a result list, already worded and linked by the screen that built it. */
export interface SearchRow {
  readonly key: string;
  readonly href: string;
  readonly title: string;
  readonly line: string;
  /** An animal's row shows her face, with her tag. */
  readonly face?:
    | {
        readonly name: string;
        readonly coat?: string | undefined;
        readonly tag?:
          { readonly number: string; readonly color?: TagColor | undefined } | undefined;
      }
    | undefined;
}

/** A record that is found when every word of the query appears in one of its fields. */
export interface Candidate {
  readonly row: SearchRow;
  readonly fields: readonly (string | undefined)[];
}

/** An animal, searched the way the herd list searches her (name, tag, color, notes, owner). */
export interface AnimalCandidate extends HerdSearchable {
  readonly row: SearchRow;
  readonly status: string;
  readonly ownerName?: string | undefined;
}

export interface SearchSources {
  readonly animals: readonly AnimalCandidate[];
  readonly people: readonly Candidate[];
  readonly pages: readonly Candidate[];
  readonly breedingGroups: readonly Candidate[];
  /** Pens and pastures: the zones of the farm. */
  readonly places: readonly Candidate[];
  /** Straws on hand, by the sire they came from. */
  readonly sires: readonly Candidate[];
  readonly flocks: readonly Candidate[];
  readonly equipment: readonly Candidate[];
  readonly supplies: readonly Candidate[];
  readonly ancestors: readonly Candidate[];
}

export interface SearchSection {
  readonly label: string;
  readonly rows: readonly SearchRow[];
}

export interface SearchResults {
  readonly sections: readonly SearchSection[];
  /** Animals no longer on the place. The screen folds them into one row. */
  readonly departed: readonly SearchRow[];
  /**
   * Whether to offer the association catalog for these words. It is offered
   * for a number (a registration number, or a tag) and for words that found
   * nothing here, which may be an animal's name in the catalog. It is not
   * offered for a word a page or a record already answers, like "eggs".
   */
  readonly catalog: boolean;
}

/**
 * Statuses that mean she is no longer on the place. "Expected" is not one of
 * them: she is a customer's cow on her way, and folding her would hide her.
 */
const GONE: ReadonlySet<string> = new Set(["departed", "sold", "deceased", "processed"]);

/** How many rows a list of one kind shows. */
const LIMIT = 5;

/**
 * How well an animal answers the words, lower is better: her exact tag, a tag
 * that starts with the words, her name, her owner's name, then anything else
 * the herd search reads (notes, color, breed).
 */
function animalRank(animal: AnimalCandidate, words: string): number {
  const tag = normalizeSearchText(animal.tagNumber ?? "");
  if (tag !== "" && tag === words) return 0;
  if (tag !== "" && tag.startsWith(words)) return 1;
  if (matchesEveryWord(words, [animal.name, animal.callName])) return 2;
  if (matchesEveryWord(words, [animal.ownerName])) return 3;
  return 4;
}

function rowsOf(candidates: readonly Candidate[], words: string): SearchRow[] {
  return candidates
    .filter((candidate) => matchesEveryWord(words, candidate.fields))
    .slice(0, LIMIT)
    .map((candidate) => candidate.row);
}

export function rankSearch(query: string, sources: SearchSources): SearchResults {
  const words = herdQueryWords(query);
  if (words === "") return { sections: [], departed: [], catalog: false };

  // Ranked before anything is cut off, so the best of a long herd is the one kept.
  const animals = sources.animals
    .filter((animal) => herdMatchesSearch(animal, words, animal.ownerName))
    .map((animal) => ({ animal, rank: animalRank(animal, words) }))
    .sort((a, b) => a.rank - b.rank);
  const onFarm = animals.filter((hit) => !GONE.has(hit.animal.status));
  const departed = animals
    .filter((hit) => GONE.has(hit.animal.status))
    .map((hit) => hit.animal.row);

  const sections: SearchSection[] = [
    { label: "Animals", rows: onFarm.filter((hit) => hit.rank === 0).map((hit) => hit.animal.row) },
    { label: "People", rows: rowsOf(sources.people, words) },
    { label: "Pages", rows: rowsOf(sources.pages, words) },
    { label: "Breeding groups", rows: rowsOf(sources.breedingGroups, words) },
    { label: "Pens and pastures", rows: rowsOf(sources.places, words) },
    { label: "Sires in the tank", rows: rowsOf(sources.sires, words) },
    {
      label: "Other animals",
      rows: onFarm
        .filter((hit) => hit.rank > 0)
        .slice(0, LIMIT)
        .map((hit) => hit.animal.row),
    },
    { label: "Flocks", rows: rowsOf(sources.flocks, words) },
    { label: "Equipment", rows: rowsOf(sources.equipment, words) },
    { label: "Supplies", rows: rowsOf(sources.supplies, words) },
    { label: "Ancestors", rows: rowsOf(sources.ancestors, words) },
  ].filter((section) => section.rows.length > 0);

  const found = sections.length > 0 || departed.length > 0;
  return {
    sections,
    departed,
    catalog: /\d/.test(words) || !found,
  };
}

/** A search the person opened, kept on this device for the empty box. */
export interface RecentHit {
  readonly href: string;
  readonly label: string;
}

export type RecentStore = Pick<Storage, "getItem" | "setItem">;

const RECENT_KEY = "gf-search-recent";
const RECENT_LIMIT = 5;

function isRecentHit(value: unknown): value is RecentHit {
  if (typeof value !== "object" || value === null) return false;
  const hit = value as Partial<RecentHit>;
  return typeof hit.href === "string" && typeof hit.label === "string";
}

/** The last few things opened from Search, newest first. Anything unreadable is dropped. */
export function readRecent(store: RecentStore | undefined): readonly RecentHit[] {
  try {
    const stored = store?.getItem(RECENT_KEY);
    if (stored === null || stored === undefined) return [];
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isRecentHit).slice(0, RECENT_LIMIT);
  } catch {
    return [];
  }
}

/** Puts a chosen result at the top of the list, without repeating it. */
export function rememberRecent(
  store: RecentStore | undefined,
  hit: RecentHit,
): readonly RecentHit[] {
  const next = [hit, ...readRecent(store).filter((kept) => kept.href !== hit.href)].slice(
    0,
    RECENT_LIMIT,
  );
  try {
    store?.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Blocked storage: the list lasts for this visit only.
  }
  return next;
}

/** This device's storage, or nothing when the browser will not give it out. */
export function deviceStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
