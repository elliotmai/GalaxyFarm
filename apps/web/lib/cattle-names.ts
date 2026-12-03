import {
  displayNameOr,
  ownedName,
  splitFullName,
  surnameOf,
  type Animal,
  type Contact,
  type NamedAnimal,
  type OwnerNames,
  type Ulid,
} from "@galaxy-farm/core";

/**
 * Cattle called the way the farm says them. Ours by name and tag,
 * "Andromeda 6001A"; a customer's by her tag color and number, "Green 75",
 * unless other pieces were picked for her (Eli, 2026-12-03): "Philly",
 * "Butch's Longhorn", "Edwin's Green 75", "Horned Brahman".
 */

export type AnimalLabel = (animal: NamedAnimal & Pick<Animal, "ownerId">) => string;

type OwnerContact = Pick<Contact, "id" | "name" | "lastName"> & Partial<Pick<Contact, "firstName">>;

/** A contact's first and last name, as far as they are on file. */
export function ownerNamesOf(contact: OwnerContact): OwnerNames {
  const first = contact.firstName?.trim();
  const lastName = contact.lastName?.trim();
  return {
    first:
      first !== undefined && first !== ""
        ? first
        : // A contact entered as one line: everything before the last word.
          lastName === undefined || lastName === ""
          ? splitFullName(contact.name).firstName
          : undefined,
    last: surnameOf(contact),
  };
}

/** Each owner's names, by their contact id. */
export function ownerNamesById(contacts: readonly OwnerContact[]): Map<Ulid, OwnerNames> {
  return new Map(contacts.map((contact) => [contact.id, ownerNamesOf(contact)]));
}

export function labelerFor(contacts: readonly OwnerContact[]): AnimalLabel {
  const owners = ownerNamesById(contacts);
  return (animal) =>
    ownedName(animal, animal.ownerId === undefined ? undefined : owners.get(animal.ownerId));
}

/**
 * Every way somebody might say her, for finding her by what they typed: the
 * name she goes by, what we call her, her owner's name for her, and the older
 * "owner's last name and tag" ("Waller 52") people still say out loud.
 */
export function namesFor(contacts: readonly OwnerContact[]): (animal: Animal) => string[] {
  const owners = ownerNamesById(contacts);
  return (animal) => {
    const owner = animal.ownerId === undefined ? undefined : owners.get(animal.ownerId);
    const names = [
      ownedName(animal, owner),
      ownedName({ ...animal, nameParts: undefined }, owner),
      animal.callName,
      animal.name,
      animal.tagNumber,
    ];
    if (animal.ownership === "client" && owner?.last !== undefined) {
      for (const own of [displayNameOr(animal, ""), animal.tagNumber, animal.callName]) {
        if (own !== undefined && own !== "") names.push(`${owner.last} ${own}`);
      }
    }
    return [...new Set(names.filter((name): name is string => (name ?? "").trim() !== ""))];
  };
}
