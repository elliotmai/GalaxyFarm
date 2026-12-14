import { z } from "zod";

import { usStateSchema, type UsState } from "../value-objects/us-state.js";
import { baseRecordSchema, type BaseRecord } from "./record.js";

/**
 * One CRM for everyone the farm touches (spec §5.1).
 *
 * Deliberately a single entity with tags rather than separate Vet, Buyer, and
 * Vendor tables — the hauler is often also the neighbor who buys a steer, and
 * splitting that person into three records loses the connection.
 */

export const CONTACT_TAGS = [
  "vet",
  "ai_tech",
  "customer",
  "buyer",
  "seller",
  "feed_vendor",
  "supply_vendor",
  "processor",
  "hauler",
  "emergency",
  "friend_family",
  // Who sold a machine and who fixes it (EQUIP-R17).
  "dealer",
  "mechanic",
] as const;
export type ContactTag = (typeof CONTACT_TAGS)[number];

export interface PhoneNumber {
  readonly label: string;
  readonly number: string;
}

export interface EmailAddress {
  readonly label: string;
  readonly address: string;
}

export interface Contact extends BaseRecord {
  /** The whole name as it is said: "Bob Waller", or "Waller Farms". */
  readonly name: string;
  readonly firstName?: string | undefined;
  /**
   * What a customer's cattle are called by: "the Waller 52 cow" (Eli,
   * 2026-12-01). See `surnameOf` for a contact who has none yet.
   */
  readonly lastName?: string | undefined;
  readonly company?: string | undefined;
  readonly tags: readonly ContactTag[];
  readonly phones: readonly PhoneNumber[];
  readonly emails: readonly EmailAddress[];
  readonly address?: string | undefined;
  /**
   * The state their cattle come from (AI-R23, Q7: customers' cows do cross
   * state lines). A drop-off from another state is told what the trip needs.
   */
  readonly state?: UsState | undefined;
  /** The farm's own notes on them. Never shown to them. */
  readonly notes?: string | undefined;
  /**
   * Not taking their cattle (Eli, 2026-12-01: it has happened once). Said
   * wherever they could be picked as an owner, so nobody books them by habit.
   */
  readonly doNotBook?: boolean | undefined;
}

export const contactSchema = baseRecordSchema.extend({
  name: z.string().min(1, "A contact needs a name").max(120),
  firstName: z.string().max(60).optional(),
  lastName: z.string().max(60).optional(),
  company: z.string().max(120).optional(),
  tags: z.array(z.enum(CONTACT_TAGS)),
  phones: z.array(z.object({ label: z.string().max(40), number: z.string().min(3).max(40) })),
  emails: z.array(z.object({ label: z.string().max(40), address: z.string().email() })),
  address: z.string().max(300).optional(),
  state: usStateSchema.optional(),
  notes: z.string().max(5000).optional(),
  doNotBook: z.boolean().optional(),
}) as unknown as z.ZodType<Contact>;

/**
 * The emergency-tagged subset auto-populates the housesitter guide (§5.1), so
 * nobody retypes the vet's number into a document that then goes stale.
 */
export function emergencyContacts(contacts: readonly Contact[]): Contact[] {
  return contacts.filter((contact) => contact.tags.includes("emergency"));
}

export function hasTag(contact: Pick<Contact, "tags">, tag: ContactTag): boolean {
  return contact.tags.includes(tag);
}

/** "Bob Waller" from a first and a last name, either alone when that is all. */
export function fullName(first: string | undefined, last: string | undefined): string {
  return [first?.trim(), last?.trim()]
    .filter((part) => part !== undefined && part !== "")
    .join(" ");
}

/**
 * "Bob Waller" as first and last name, for a person typed in one box: the
 * last word is the last name, and one word is a last name alone.
 */
export function splitFullName(name: string): {
  readonly firstName?: string;
  readonly lastName?: string;
} {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word !== "");
  if (words.length === 0) return {};
  const lastName = words[words.length - 1] as string;
  return words.length === 1 ? { lastName } : { firstName: words.slice(0, -1).join(" "), lastName };
}

/** A business is saved with its company as its name and no person's name. */
export function isBusiness(
  contact: Pick<Contact, "name" | "lastName"> & Partial<Pick<Contact, "company">>,
): boolean {
  const company = contact.company?.trim();
  return (
    company !== undefined &&
    company !== "" &&
    company === contact.name.trim() &&
    (contact.lastName?.trim() ?? "") === ""
  );
}

/**
 * The name a customer's cattle go by: their last name, or the last word of
 * their name for anyone entered before first and last names were asked for.
 */
export function surnameOf(
  contact: Pick<Contact, "name" | "lastName"> & Partial<Pick<Contact, "company">>,
): string {
  const last = contact.lastName?.trim();
  if (last !== undefined && last !== "") return last;
  // A business has no person's name, so its company is said whole ("Waller Farms 52").
  if (isBusiness(contact)) return contact.name.trim();
  const words = contact.name.trim().split(/\s+/);
  return words[words.length - 1] ?? contact.name;
}

/**
 * What a phone box holds, read the way a person dialing it would.
 *
 * The box is free text, and people type what they would tell somebody:
 * "940-555-0100 ext. 4", "555-0100 or 555-0199", "Room 12, 940-555-0100
 * (after 5pm)". Running every digit together rings somebody else's house, and
 * so does taking "PO Box 4501" for a number. So only three things are dialed:
 * the first thing in the box shaped like a US number (seven digits, or ten
 * with or without a leading 1); a number abroad, written with its plus; and
 * three digits typed alone, which is 911. Anything else is shown as it was
 * typed and is no link, and a guess is never made: seven digits with more
 * digits hard against them could be a piece of anything.
 */
export interface PhoneParts {
  /** What to dial: the number, never its extension. Empty when there is none. */
  readonly dial: string;
  /** "4" of "ext. 4", when it is typed straight after the number. */
  readonly extension?: string;
  /** Nothing typed but a number and its extension, so it can be shown in one shape. */
  readonly plain: boolean;
}

const GAP = String.raw`[\s./-]{0,3}`;
// The first group is what stands before the number: never a digit, so the
// tail of a longer run of digits is not read as a number. No lookbehind: an
// old tablet's browser refuses the whole script over one.
const US_NUMBER = new RegExp(
  String.raw`(^|\D)((?:\+?1${GAP})?(?:\(\d{3}\)|\d{3})${GAP}\d{3}${GAP}\d{4}|\d{3}${GAP}\d{4})(?!\d)`,
);
const EXTENSION = /^\s*[,;]?\s*(?:extension|ext|x|#)\.?\s*(\d+)/i;
const NONE: PhoneParts = { dial: "", plain: false };

export function phoneParts(typed: string): PhoneParts {
  const text = typed.trim();

  // A number abroad: its plus and every digit up to the first word. It keeps
  // its own grouping, which no US shape should be read out of.
  if (/^\+\s*[02-9]/.test(text)) {
    const run = /^\+[\d\s()./-]+/.exec(text)?.[0] ?? "";
    // "+44 (0)20 ..." is how a British number is written for both readers:
    // the bracketed 0 is for a caller inside the country, and is not dialed.
    const digits = run.replace(/\(0\)/, "").replace(/\D/g, "");
    // No number in the world is longer than fifteen digits, so more than
    // that is two numbers run together ("... 0958 / 0959"), and no link.
    if (digits.length < 7 || digits.length > 15) return NONE;
    return { dial: `+${digits}`, plain: run.trim() === text };
  }

  const found = US_NUMBER.exec(text);
  if (found !== null) {
    const start = found.index + (found[1] ?? "").length;
    const number = found[2] ?? "";
    const digits = number.replace(/\D/g, "");
    const rest = text.slice(start + number.length);
    // Seven digits with more digits hard against them are a piece of some
    // longer number ("0800 123 4567"), and nobody's whole one.
    const crowded = /\d[\s./-]?$/.test(text.slice(0, start)) || /^[\s./-]?\d/.test(rest);
    if (digits.length === 7 && crowded) return NONE;
    const extension = EXTENSION.exec(rest);
    const after = extension === null ? rest : rest.slice(extension[0].length);
    return {
      dial: digits,
      ...(extension?.[1] === undefined ? {} : { extension: extension[1] }),
      plain: start === 0 && after.trim() === "",
    };
  }

  // 911 and its kind, typed alone. A date, a zip code or a number with a
  // digit too many is nothing to ring.
  const digits = text.replace(/\D/g, "");
  return /^[\d\s()./-]+$/.test(text) && digits.length === 3 ? { dial: digits, plain: true } : NONE;
}

/** What a phone dials for a box as it was typed; empty when it holds no number. */
export function dialDigits(number: string): string {
  return phoneParts(number).dial;
}

/** Whether there is a number in the box to ring: "n/a" and "ext. 204" hold none. */
export function isDialable(number: string): boolean {
  return dialDigits(number) !== "";
}

/**
 * The first number that can be dialed. "n/a" or "ext. 204" in the phone box
 * is not one, and a Call button built on it dials nothing, or the wrong thing.
 */
export function primaryPhone(contact: Pick<Contact, "phones">): string | undefined {
  return contact.phones.find((phone) => isDialable(phone.number))?.number;
}
