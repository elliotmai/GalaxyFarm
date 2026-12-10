import { GROUP_SERVICE_LABELS, GROUP_SERVICES } from "@galaxy-farm/module-cattle";

import { humanizeValidationMessage } from "@/lib/validation-message";

/**
 * Says, in words, why a drop-off could not be saved (the pick-up sheet's
 * toast). A generic "could not record" hides the fix: a drop-off whose service
 * holds an old value, like "breeding", is refused until that field is changed.
 */

export interface DropIssue {
  readonly path: readonly PropertyKey[];
  readonly code?: string;
  readonly message: string;
  readonly received?: unknown;
}

const FIELD_LABELS: Readonly<Record<string, string>> = {
  service: "The service",
  cows: "The cows on this drop-off",
  animalIds: "The cows on this drop-off",
  pickedUpOn: "The pick-up day",
  pickUpOn: "The planned pick-up day",
  droppedOffOn: "The drop-off day",
  expectedHead: "The head they said they are bringing",
  breedingOn: "The breeding day",
};

export function dropOffProblem(issues: readonly DropIssue[]): string {
  const first = issues[0];
  if (first === undefined) return "The drop-off did not save. Reload the page and try again.";
  const field = String(first.path[0] ?? "");
  const label = FIELD_LABELS[field] ?? (field === "" ? "The drop-off" : `The ${field} field`);

  if (field === "service" && first.code === "invalid_enum_value") {
    const options = GROUP_SERVICES.map((service) => GROUP_SERVICE_LABELS[service]).join(", ");
    return `${label} is "${String(first.received)}", which is not a service the farm offers (${options}). Change it on the drop-off, then try again.`;
  }
  if (first.message === "Not a valid ULID") {
    return `${label} holds an id the app cannot read. Reload the page; if it still fails, the record needs repair.`;
  }
  return `${label}: ${humanizeValidationMessage(first.message)}`;
}
