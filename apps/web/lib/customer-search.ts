import { matchesEveryWord } from "@/lib/search-text";

/**
 * Does a customer match the Customers search box (Eli, 2026-12-05)?
 *
 * Their name, company and tags, in any order, with "Last, First" the same as
 * "First Last"; and their phone numbers by digits, so "5550199" finds
 * "555-0199".
 */
export function customerMatchesSearch(
  customer: {
    readonly name: string;
    readonly company?: string | undefined;
    readonly phones: readonly string[];
    readonly tagTexts?: readonly (string | undefined)[];
  },
  query: string,
): boolean {
  return matchesEveryWord(
    query,
    [customer.name, customer.company, ...(customer.tagTexts ?? [])],
    customer.phones,
  );
}
