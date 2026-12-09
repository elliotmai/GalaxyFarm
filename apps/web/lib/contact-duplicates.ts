import { digitsOf, normalizeSearchText, searchWords } from "@/lib/search-text";

/**
 * Who on the People list might already be the person being added (Eli, 2026-12-05).
 *
 * The same name, read the same whichever way round it is typed ("Pat Test"
 * and "Test, Pat"), or a phone number that is already on someone's card. A
 * phone counts only when it has seven digits or more, so a short extension
 * does not match everybody.
 */

/** What the check reads from a person on the list: their name and phone numbers as typed. */
export interface DuplicateView {
  readonly name: string;
  readonly phones: readonly string[];
}

/** The name as a key: its words, lower case, without accents, in sorted order. */
export function nameKey(name: string): string {
  return searchWords(normalizeSearchText(name)).sort().join(" ");
}

/** A phone number as a key: its digits, when there are enough of them to be one. */
function phoneKey(phone: string): string | undefined {
  const digits = digitsOf(phone);
  return digits.length >= 7 ? digits.slice(-10) : undefined;
}

/** The people on the list who look like the candidate, in the list's own order. */
export function findDuplicateContacts<T>(
  candidate: DuplicateView,
  existing: readonly T[],
  viewOf: (contact: T) => DuplicateView,
): T[] {
  const name = nameKey(candidate.name);
  const phones = new Set(candidate.phones.map(phoneKey).filter((p) => p !== undefined));
  return existing.filter((entry) => {
    const contact = viewOf(entry);
    if (name !== "" && nameKey(contact.name) === name) return true;
    return contact.phones.some((phone) => {
      const key = phoneKey(phone);
      return key !== undefined && phones.has(key);
    });
  });
}

/**
 * What a picker shows for each person. Two people on the list with one name
 * are told apart by a second detail (their first email, else phone, else the
 * first line of their address), so both stay pickable and neither reads as
 * the other. A name that is on file once is shown as it is.
 */
export function contactPickerLabels(
  contacts: readonly {
    readonly id: string;
    readonly name: string;
    readonly emails: readonly { readonly address: string }[];
    readonly phones: readonly { readonly number: string }[];
    readonly address?: string | undefined;
  }[],
): ReadonlyMap<string, string> {
  const counts = new Map<string, number>();
  for (const contact of contacts) {
    const key = nameKey(contact.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const labels = new Map<string, string>();
  for (const contact of contacts) {
    const shared = (counts.get(nameKey(contact.name)) ?? 0) > 1;
    const detail =
      contact.emails[0]?.address ?? contact.phones[0]?.number ?? contact.address?.split(/[\n,]/)[0];
    const second = detail?.trim() ?? "";
    labels.set(contact.id, shared && second !== "" ? `${contact.name} (${second})` : contact.name);
  }
  return labels;
}
