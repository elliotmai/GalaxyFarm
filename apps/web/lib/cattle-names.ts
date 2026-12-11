import {
  displayNameOr,
  ownedName,
  ownerNamesById,
  type Animal,
  type Contact,
} from "@galaxy-farm/core";

/**
 * Cattle called the way the farm says them. Ours by name and tag,
 * "Andromeda 6001A"; a customer's by her owner's last name, "Waller 52" or
 * "Waller Green 75", unless other pieces were picked for her (decision 71).
 * The labeler itself lives in core, so every surface names a cow the same way.
 */

export { labelerFor, ownerNamesById, ownerNamesOf, type AnimalLabel } from "@galaxy-farm/core";

/**
 * Every way somebody might say her, for finding her by what they typed: the
 * name she goes by, what we call her, her owner's name for her, and the older
 * "owner's last name and tag" ("Waller 52") people still say out loud.
 */
export function namesFor(
  contacts: readonly Pick<Contact, "id" | "name" | "lastName">[],
): (animal: Animal) => string[] {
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
