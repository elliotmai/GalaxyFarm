import { displayName, type Animal, type Ulid } from "@galaxy-farm/core";
import {
  canBe,
  gatherTank,
  inferAncestorSexes,
  sireBreedsOf,
  tankLocation,
  withoutTankBulls,
  type CattleProfile,
  type ExternalAnimal,
  type ParentRef,
  type SemenInventory,
  type SireCandidate,
} from "@galaxy-farm/module-cattle";

import { sireValue } from "@/lib/sires";

/**
 * Every bull the farm could use, before any cow is considered (Eli,
 * 2026-12-02): the tank gathered by bull, our bulls standing here, and the
 * males among the ancestors on file.
 *
 * Shared by the breeding desk and the board API, so a Claude chat asking
 * "which bulls for Waller 52?" is screened against the same list the desk
 * shows.
 */
export function sireCandidates({
  animals,
  profiles,
  outsiders,
  straws,
}: {
  readonly animals: readonly Animal[];
  readonly profiles: readonly CattleProfile[];
  readonly outsiders: readonly ExternalAnimal[];
  readonly straws: readonly SemenInventory[];
}): SireCandidate[] {
  const profileOf = new Map(profiles.map((profile) => [profile.animalId, profile]));
  const outsiderOf = new Map(outsiders.map((outsider) => [outsider.id, outsider]));
  const animalOf = new Map(animals.map((animal) => [animal.id, animal]));
  // Bulls only: a certificate has a sire column and no sex field, so an
  // ancestor's sex comes from where it sits in the pedigrees on file.
  const sexes = inferAncestorSexes(outsiders, [...profiles, ...outsiders]);

  const info = (ref: ParentRef) => {
    if (ref.kind === "animal") {
      const bull = animalOf.get(ref.id);
      const profile = profileOf.get(ref.id);
      return bull === undefined
        ? undefined
        : {
            name: displayName(bull),
            breeds: sireBreedsOf(profile ?? {}),
            tests: profile?.geneticTests,
          };
    }
    const outsider = outsiderOf.get(ref.id);
    return outsider === undefined
      ? undefined
      : {
          name: outsider.name,
          breeds: sireBreedsOf(outsider),
          tests: outsider.geneticTests ?? [],
        };
  };

  const tank = gatherTank(
    straws.map((straw) => ({
      id: straw.id,
      sireName: straw.sireName,
      strawsOnHand: straw.strawsOnHand,
      sireAnimalId: straw.sireAnimalId,
      sireExternalId: straw.sireExternalId,
      ownerContactId: straw.ownerContactId,
      notes: straw.notes,
      location: tankLocation(straw),
    })),
    info,
  );

  const bulls: SireCandidate[] = animals
    .filter((a) => a.species === "cattle" && a.sex === "male" && a.status === "active")
    .map((bull) => ({
      key: sireValue("bull", bull.id),
      name: displayName(bull),
      ref: { kind: "animal", id: bull.id },
      breeds: sireBreedsOf(profileOf.get(bull.id) ?? {}),
      tests: profileOf.get(bull.id)?.geneticTests,
      straws: [],
      origin: "bull",
    }));

  const papers: SireCandidate[] = outsiders
    .filter((entry) => canBe(sexes.get(entry.id), "male"))
    .map((entry) => ({
      key: sireValue("external", entry.id),
      name: entry.name,
      ref: { kind: "external", id: entry.id },
      breeds: sireBreedsOf(entry),
      tests: entry.geneticTests ?? [],
      straws: [],
      origin: "papers",
    }));

  return [...tank, ...withoutTankBulls([...bulls, ...papers], tank)];
}

/** A cow is never offered herself. */
export function notHerself(candidates: readonly SireCandidate[], cowId: Ulid): SireCandidate[] {
  return candidates.filter((c) => !(c.ref?.kind === "animal" && c.ref.id === cowId));
}
