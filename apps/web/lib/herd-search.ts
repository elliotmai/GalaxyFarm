import { matchesEveryWord, searchWords } from "@/lib/search-text";

/**
 * What the herd search box looks at (Eli, 2026-12-05): name, call name, tag
 * numbers and colors, marks, breed, notes, and the owner's name for a
 * customer's cow. Accents do not count, and the word "tag" is ignored, so
 * "tag 75" finds tag 75.
 */

/** Words people type in front of a tag number, which the tag itself makes redundant. */
const IGNORED = new Set(["tag", "tags"]);

export interface HerdSearchable {
  readonly name?: string | undefined;
  readonly callName?: string | undefined;
  readonly tagNumber?: string | undefined;
  readonly secondTag?: string | undefined;
  readonly tagColor?: string | undefined;
  readonly color?: string | undefined;
  readonly marks?: string | undefined;
  readonly breed?: string | undefined;
  readonly notes?: string | undefined;
}

/** The query with the filler words taken out. Empty when nothing is left to search for. */
export function herdQueryWords(query: string): string {
  return searchWords(query)
    .filter((word) => !IGNORED.has(word))
    .join(" ");
}

export function herdMatchesSearch(
  animal: HerdSearchable,
  query: string,
  ownerName?: string | undefined,
): boolean {
  const words = herdQueryWords(query);
  if (words === "") return true;
  return matchesEveryWord(words, [
    animal.name,
    animal.callName,
    animal.tagNumber,
    animal.secondTag,
    animal.tagColor,
    animal.color,
    animal.marks,
    animal.breed,
    animal.notes,
    ownerName,
  ]);
}
