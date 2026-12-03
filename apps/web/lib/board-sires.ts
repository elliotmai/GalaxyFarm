import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  matchesBreed,
  pedigreeGaps,
  rankSires,
  type BreedingGroup,
  type CattleProfile,
  type ExternalAnimal,
  type GroupDropOff,
  type ParentRef,
  type PedigreeSource,
  type RankedSire,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";

import type { ApiToken } from "@/lib/api-token-store";
import { labelerFor, namesFor } from "@/lib/cattle-names";
import { database } from "@/lib/credential-store";
import { notHerself, sireCandidates } from "@/lib/sire-candidates";

/**
 * Which bulls for this cow, through the board API (Eli, 2026-12-02), so a
 * Claude chat can answer "what should we breed Waller 52 to?" with the same
 * screening the breeding desk does: carriers and close kin blocked with the
 * reason, untested bulls flagged, the tanks first.
 *
 * Read-only. Planning stays on the desk, where the person sees the pairing.
 */

export interface BoardSire {
  readonly name: string;
  readonly standing: RankedSire["standing"];
  readonly breeds: readonly string[];
  readonly straws: number;
  /** "Willis tank, canister 1", one per line holding straws. */
  readonly where: readonly string[];
  readonly theirOwnSemen: boolean;
  readonly inbreedingPercent?: number | undefined;
  readonly problems: readonly string[];
  readonly cautions: readonly string[];
}

export type BoardSiresResult =
  | {
      readonly ok: true;
      readonly cow: { readonly id: string; readonly name: string; readonly owner?: string };
      readonly pedigreeGaps: readonly string[];
      readonly breed?: string | undefined;
      /** Not blocked, best first: tank first, tested clean before untested. */
      readonly sires: readonly BoardSire[];
      readonly blocked: readonly BoardSire[];
      readonly moreOnFile: number;
    }
  | {
      readonly ok: false;
      readonly error: "no_cow" | "ambiguous";
      readonly detail: string;
      readonly matches?: readonly { readonly id: string; readonly name: string }[];
    };

const live = <T extends { readonly deletedAt?: Date | undefined }>(record: T) =>
  record.deletedAt === undefined;

/** How many bulls not in the tank to list before saying how many more. */
const ON_FILE_LIMIT = 8;

function toBoard(sire: RankedSire): BoardSire {
  return {
    name: sire.candidate.name,
    standing: sire.standing,
    breeds: sire.candidate.breeds,
    straws: sire.strawsOnHand,
    where: sire.candidate.straws
      .filter((line) => line.strawsOnHand > 0)
      .map((line) => line.location)
      .filter((where): where is string => where !== undefined),
    theirOwnSemen: sire.ownersOwn,
    ...(sire.coefficient === undefined
      ? {}
      : { inbreedingPercent: Math.round(sire.coefficient * 1000) / 10 }),
    problems: sire.problems,
    cautions: sire.cautions,
  };
}

/**
 * Find the cow by id, or by anything the farm calls her: the name she goes by
 * ("Philly", "Green 52"), her tag, or the owner and tag ("Waller 52").
 */
export function findCow(
  cows: readonly Animal[],
  names: (animal: Animal) => readonly string[],
  query: string,
): { readonly cow: Animal } | { readonly matches: readonly Animal[] } {
  const text = query.trim().toLowerCase();
  const byId = cows.find((cow) => cow.id.toLowerCase() === text);
  if (byId !== undefined) return { cow: byId };
  const exact = cows.filter((cow) => names(cow).some((name) => name.toLowerCase() === text));
  if (exact.length === 1) return { cow: exact[0] as Animal };
  if (exact.length > 1) return { matches: exact };
  const partial = cows.filter((cow) =>
    names(cow).some((name) => name.toLowerCase().includes(text)),
  );
  return partial.length === 1 ? { cow: partial[0] as Animal } : { matches: partial };
}

export async function boardSires(
  token: ApiToken,
  input: { readonly cow: string; readonly breed?: string | undefined },
  db: Database = database(),
): Promise<BoardSiresResult> {
  const propertyId = token.propertyId;
  const [animals, profiles, outsiders, straws, contacts, groups, drops] = await Promise.all([
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    repositoryFor<CattleProfile>(db, "cattleProfiles").list({ propertyId }),
    repositoryFor<ExternalAnimal>(db, "externalAnimals").list({ propertyId }),
    repositoryFor<SemenInventory>(db, "semenInventory").list({ propertyId }),
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
  ]);
  const herd = animals.filter(live);
  const label = labelerFor(contacts.filter(live));
  const names = namesFor(contacts.filter(live));
  const cows = herd.filter(
    (animal) =>
      animal.species === "cattle" && animal.sex === "female" && animal.status !== "departed",
  );

  const found = findCow(cows, names, input.cow);
  if ("matches" in found) {
    return found.matches.length === 0
      ? { ok: false, error: "no_cow", detail: `No cow matches "${input.cow}".` }
      : {
          ok: false,
          error: "ambiguous",
          detail: `More than one cow matches "${input.cow}". Name one.`,
          matches: found.matches.slice(0, 10).map((cow) => ({ id: cow.id, name: label(cow) })),
        };
  }
  const cow = found.cow;

  // Her owner: the drop-off she came on in an open group, else her record.
  const openGroups = new Set(
    groups.filter((g) => live(g) && g.closedOn === undefined).map((g) => g.id),
  );
  const drop = drops.find(
    (d) => live(d) && openGroups.has(d.groupId) && d.animalIds.includes(cow.id),
  );
  const ownerId: Ulid | undefined =
    cow.ownership === "client" ? (drop?.ownerId ?? cow.ownerId) : undefined;

  const liveProfiles = profiles.filter(live);
  const liveOutsiders = outsiders.filter(live);
  const source = pedigreeSource(herd, liveProfiles, liveOutsiders, label);
  const profile = liveProfiles.find((p) => p.animalId === cow.id);
  const plannerCow = {
    ref: { kind: "animal" as const, id: cow.id },
    name: label(cow),
    tests: profile?.geneticTests,
    ownerContactId: ownerId,
  };

  const ranked = rankSires(
    notHerself(
      sireCandidates({
        animals: herd,
        profiles: liveProfiles,
        outsiders: liveOutsiders,
        straws: straws.filter(live),
      }),
      cow.id,
    ),
    plannerCow,
    source,
  ).filter((sire) => matchesBreed(sire, input.breed));

  const open = ranked.filter((sire) => sire.standing !== "blocked");
  const tank = open.filter((sire) => sire.inTank);
  const elsewhere = open.filter((sire) => !sire.inTank);
  const owner =
    ownerId === undefined ? undefined : contacts.find((contact) => contact.id === ownerId)?.name;

  return {
    ok: true,
    cow: { id: cow.id, name: label(cow), ...(owner === undefined ? {} : { owner }) },
    pedigreeGaps: pedigreeGaps(plannerCow, source),
    ...(input.breed === undefined ? {} : { breed: input.breed }),
    sires: [...tank, ...elsewhere.slice(0, ON_FILE_LIMIT)].map(toBoard),
    blocked: ranked.filter((sire) => sire.standing === "blocked").map(toBoard),
    moreOnFile: Math.max(0, elsewhere.length - ON_FILE_LIMIT),
  };
}

/** The same resolution the desk's `usePedigreeSource` does, off server records. */
function pedigreeSource(
  animals: readonly Animal[],
  profiles: readonly CattleProfile[],
  outsiders: readonly ExternalAnimal[],
  label: (animal: Animal) => string,
): PedigreeSource {
  const animalById = new Map(animals.map((animal) => [animal.id, animal]));
  const profileByAnimal = new Map(profiles.map((profile) => [profile.animalId, profile]));
  const outsiderById = new Map(outsiders.map((outsider) => [outsider.id, outsider]));
  return {
    parentsOf(ref: ParentRef) {
      const record = ref.kind === "animal" ? profileByAnimal.get(ref.id) : outsiderById.get(ref.id);
      if (record === undefined) return undefined;
      return {
        ...(record.sire === undefined ? {} : { sire: record.sire }),
        ...(record.dam === undefined ? {} : { dam: record.dam }),
      };
    },
    describe(ref: ParentRef) {
      if (ref.kind === "animal") {
        const animal = animalById.get(ref.id);
        return animal === undefined ? undefined : { name: label(animal) };
      }
      const outsider = outsiderById.get(ref.id);
      return outsider === undefined
        ? undefined
        : {
            name: outsider.name,
            ...(outsider.regNumber === undefined ? {} : { regNumber: outsider.regNumber }),
          };
    },
  };
}
