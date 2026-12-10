import type { Ulid } from "@galaxy-farm/core";
import {
  GROUP_SERVICES,
  GROUP_SERVICE_LABELS,
  type GroupService,
} from "@galaxy-farm/module-cattle";

/**
 * What a customer can ask the farm for, shared by the portal's form, the
 * farm's Customers page and `request-store.ts`. No database here, so a
 * browser bundle can import it.
 */

export const SERVICE_KINDS = ["breeding", "boarding", "other"] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];

export const SERVICE_LABELS: Readonly<Record<ServiceKind, string>> = {
  breeding: "Breeding",
  boarding: "Boarding",
  other: "Something else",
};

/**
 * Where an ask stands. Every group entry needs the farm to get in touch
 * first, returning customers too (Eli), so an ask goes requested, then
 * contacted, then approved (added to a group) or declined (turned away).
 * "approved" keeps its stored name from before contact was a step.
 */
export const REQUEST_STATUSES = [
  "requested",
  "contacted",
  "approved",
  "declined",
  "withdrawn",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const STATUS_LABELS: Readonly<Record<RequestStatus, string>> = {
  requested: "Waiting for the farm to get in touch",
  contacted: "The farm got in touch",
  approved: "Added to a group",
  declined: "Not this time",
  withdrawn: "Withdrawn",
};

/** Asks the farm still has to do something about. */
export const OPEN_STATUSES: readonly RequestStatus[] = ["requested", "contacted"];

export const CONTACT_METHODS = ["call", "text", "email", "in_person"] as const;
export type ContactMethod = (typeof CONTACT_METHODS)[number];

export const CONTACT_METHOD_LABELS: Readonly<Record<ContactMethod, string>> = {
  call: "Phone call",
  text: "Text",
  email: "Email",
  in_person: "In person",
};

/** One time the farm got in touch, or tried to. The note is the farm's alone. */
export interface CustomerContactLog {
  readonly id: Ulid;
  readonly contactId: Ulid;
  readonly requestId?: Ulid | undefined;
  readonly byUserId: Ulid;
  readonly byName?: string | undefined;
  readonly method: ContactMethod;
  readonly reached: boolean;
  readonly at: Date;
  readonly note?: string | undefined;
}

export const MAX_HEAD = 200;

export interface ServiceRequest {
  readonly id: Ulid;
  readonly userId: Ulid;
  readonly contactId: Ulid;
  readonly kind: ServiceKind;
  readonly headCount: number;
  readonly preferredOn?: Date | undefined;
  readonly notes?: string | undefined;
  readonly status: RequestStatus;
  readonly decidedOn?: Date | undefined;
  readonly reply?: string | undefined;
  /** When the farm marked that it got in touch about this ask. */
  readonly contactedAt?: Date | undefined;
  /** The group this ask was added to. */
  readonly groupId?: Ulid | undefined;
  /** What the customer asked the farm to do: breeding asks only (decision 60). */
  readonly service?: GroupService | undefined;
  readonly createdAt: Date;
}

export type RequestInput = {
  readonly kind: ServiceKind;
  readonly headCount: number;
  readonly preferredOn?: Date | undefined;
  readonly notes?: string | undefined;
  /** Breeding asks only: one of the drop-off services. */
  readonly service?: GroupService | undefined;
};

/** The customer's choice in the form, with a hint each, in the order they are offered. */
export const REQUEST_SERVICE_HINTS: Readonly<Record<GroupService, string>> = {
  full: "The farm does everything here.",
  own_cidr: "You do the CIDRs. Who pulls them is picked per drop-off.",
  own_cidr_lutalyse: "You do the CIDRs and the Lutalyse.",
  on_site: "You do all the setup, and the farm breeds at your place on one day.",
};

/**
 * The same services in the customer's own words, for what the customer reads.
 * `GROUP_SERVICE_LABELS` is the farm's side ("They do CIDRs") and stays on
 * the farm's screens.
 */
export const REQUEST_SERVICE_LABELS: Readonly<Record<GroupService, string>> = {
  full: "The farm does everything",
  own_cidr: "I put the CIDRs in myself",
  own_cidr_lutalyse: "I do CIDRs and Lutalyse myself",
  on_site: "Breed them at my place",
};

export { GROUP_SERVICES, GROUP_SERVICE_LABELS };
export type { GroupService };

/** A stored service read back as one the farm offers, or nothing. */
export function groupServiceOf(value: unknown): GroupService | undefined {
  return (GROUP_SERVICES as readonly unknown[]).includes(value)
    ? (value as GroupService)
    : undefined;
}

/** Checks a request the way the form does, whatever the browser sent. */
export function requestProblem(input: RequestInput): string | undefined {
  if (!(SERVICE_KINDS as readonly string[]).includes(input.kind)) return "Choose a service.";
  if (!Number.isInteger(input.headCount) || input.headCount < 1 || input.headCount > MAX_HEAD) {
    return `Say how many head, from 1 to ${MAX_HEAD}.`;
  }
  if (input.preferredOn !== undefined && Number.isNaN(input.preferredOn.getTime())) {
    return "That date did not read as a date.";
  }
  if ((input.notes?.length ?? 0) > 2000) return "Keep the note under 2,000 characters.";
  if (input.kind === "other" && (input.notes?.trim() ?? "") === "") {
    return "Say what you need in the note.";
  }
  if (input.kind === "breeding") {
    if (groupServiceOf(input.service) === undefined) return "Choose what the farm does for them.";
  } else if (input.service !== undefined) {
    return "Only breeding asks take a service.";
  }
  return undefined;
}
