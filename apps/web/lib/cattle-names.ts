import { ownedName, surnameOf, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";

/**
 * Cattle called the way the farm says them (Eli, 2026-12-01): ours by name
 * and tag, a customer's by the owner's last name first. "Andromeda 6001A",
 * "Waller 52", "Haney blue tag".
 */

export type AnimalLabel = (
  animal: Pick<Animal, "name" | "tagNumber" | "tagColor" | "ownership" | "ownerId">,
) => string;

/** Each owner's last name, by their contact id. */
export function ownerSurnames(
  contacts: readonly Pick<Contact, "id" | "name" | "lastName">[],
): Map<Ulid, string> {
  return new Map(contacts.map((contact) => [contact.id, surnameOf(contact)]));
}

export function labelerFor(
  contacts: readonly Pick<Contact, "id" | "name" | "lastName">[],
): AnimalLabel {
  const surnames = ownerSurnames(contacts);
  return (animal) =>
    ownedName(animal, animal.ownerId === undefined ? undefined : surnames.get(animal.ownerId));
}
