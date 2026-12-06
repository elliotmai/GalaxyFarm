/**
 * Search that forgives how a person types a name (Eli, 2026-12-05).
 *
 * Case and accents do not count ("Andromeda" finds "ANDRÓMEDA"). Words may come
 * in any order and commas are just spaces, so QuickBooks' "Waller, Mike" finds
 * "Mike Waller". A phone number matches on its digits alone, so "5550199" finds
 * "555-0199" and "555 0199" finds it too.
 *
 * Pure: no store, no React. The screens feed it the fields they search.
 */

/** Lower case, accents removed: "ANDRÓMEDA" becomes "andromeda". */
export function normalizeSearchText(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

/** The words of a query, normalized, in the order typed. Commas and extra spaces are dropped. */
export function searchWords(query: string): string[] {
  return normalizeSearchText(query)
    .split(/[\s,]+/u)
    .filter((word) => word !== "");
}

/** Only the digits of a phone-like string, or "" when it has none. */
export function digitsOf(text: string): string {
  return text.replace(/\D/gu, "");
}

/**
 * Does every word of the query appear somewhere in the record?
 *
 * `fields` are the words the record is searched by. `phones` are phone numbers
 * as typed; a word made only of digits (and punctuation) matches them on
 * digits alone, so the dash and the brackets do not have to be typed.
 */
export function matchesEveryWord(
  query: string,
  fields: readonly (string | undefined)[],
  phones: readonly string[] = [],
): boolean {
  const words = searchWords(query);
  if (words.length === 0) return true;

  const haystack = fields
    .filter((field): field is string => field !== undefined && field !== "")
    .map(normalizeSearchText)
    .join(" ");
  const phoneDigits = phones.map(digitsOf).filter((digits) => digits !== "");

  return words.every((word) => {
    if (haystack.includes(word)) return true;
    const digits = digitsOf(word);
    // A word that is only digits and punctuation is a phone number being typed.
    const onlyNumber = digits !== "" && /^[\d\s\-().+]+$/u.test(word);
    return onlyNumber && phoneDigits.some((stored) => stored.includes(digits));
  });
}
