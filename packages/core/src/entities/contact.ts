import { z } from "zod";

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

export function primaryPhone(contact: Pick<Contact, "phones">): string | undefined {
  return contact.phones[0]?.number;
}
