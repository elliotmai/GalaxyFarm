import type { Animal } from "@galaxy-farm/core";
import { hornsOf, type CattleProfile } from "@galaxy-farm/module-cattle";

/**
 * The animals as the app reads them, with their horns taken from the cattle
 * profile (`hornsOf`: the profile's `hornStatus`, else the old `Animal.horns`).
 *
 * The naming helpers (customer names such as "Horned Brahman") and the herd
 * lists read `animal.horns`, so the value is put there on the way in. The stored
 * row is not changed, and nothing writes `Animal.horns` any more. Animals with
 * no profile, or whose profile is silent, keep the old field as it is.
 */
export function withEffectiveHorns<T extends Animal>(
  animals: readonly T[],
  profiles: readonly CattleProfile[],
): T[] {
  const byAnimal = new Map(profiles.map((profile) => [profile.animalId, profile]));
  return animals.map((animal) => {
    const horns = hornsOf(byAnimal.get(animal.id), animal);
    return horns === animal.horns ? animal : { ...animal, horns };
  });
}
