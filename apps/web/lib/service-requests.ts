import type { Ulid } from "@galaxy-farm/core";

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

export const REQUEST_STATUSES = ["requested", "approved", "declined", "withdrawn"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const STATUS_LABELS: Readonly<Record<RequestStatus, string>> = {
  requested: "Waiting for the farm",
  approved: "Approved",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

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
  readonly createdAt: Date;
}

export type RequestInput = {
  readonly kind: ServiceKind;
  readonly headCount: number;
  readonly preferredOn?: Date | undefined;
  readonly notes?: string | undefined;
};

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
  return undefined;
}
