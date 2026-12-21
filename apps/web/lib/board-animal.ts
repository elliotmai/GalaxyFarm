import type { Animal, Contact, Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type { CattleProfile, ExternalAnimal, ParentRef } from "@galaxy-farm/module-cattle";

import type { ApiToken } from "@/lib/api-token-store";
import { labelerFor, namesFor } from "@/lib/cattle-names";
import { database } from "@/lib/credential-store";
import { findCow } from "@/lib/board-sires";

/**
 * One animal, through the board API, so a Claude chat can answer "who is
 * Andromeda's sire?" the way the farm would: her record, her parents and
 * grandparents, her calves. Read-only; any animal on file (cattle, cats, dogs, horses, chickens), any sex or status.
 */

export interface BoardParent {
  readonly name: string;
  readonly regNumber?: string | undefined;
  readonly onFarm: boolean;
}

export interface BoardAnimal {
  readonly id: string;
  readonly name: string;
  readonly species: string;
  readonly sex: string;
  readonly status: string;
  readonly owner?: string | undefined;
  readonly born?: string | undefined;
  readonly bornIsEstimate?: boolean | undefined;
  readonly breed?: string | undefined;
  readonly color?: string | undefined;
  readonly tags: readonly string[];
  readonly registrations: readonly string[];
  readonly sire?: BoardParent | undefined;
  readonly dam?: BoardParent | undefined;
  readonly sireOfSire?: BoardParent | undefined;
  readonly damOfSire?: BoardParent | undefined;
  readonly sireOfDam?: BoardParent | undefined;
  readonly damOfDam?: BoardParent | undefined;
  readonly calves: readonly string[];
  readonly notes?: string | undefined;
}

export type BoardAnimalResult =
  | { readonly ok: true; readonly animal: BoardAnimal }
  | {
      readonly ok: false;
      readonly error: "no_animal" | "ambiguous";
      readonly detail: string;
      readonly matches?: readonly { readonly id: string; readonly name: string }[];
    };

const live = <T extends { readonly deletedAt?: Date | undefined }>(record: T) =>
  record.deletedAt === undefined;

export async function boardAnimal(
  token: ApiToken,
  input: { readonly animal: string },
  db: Database = database(),
): Promise<BoardAnimalResult> {
  const propertyId = token.propertyId;
  const [animals, profiles, outsiders, contacts] = await Promise.all([
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    repositoryFor<CattleProfile>(db, "cattleProfiles").list({ propertyId }),
    repositoryFor<ExternalAnimal>(db, "externalAnimals").list({ propertyId }),
    repositoryFor<Contact>(db, "contacts").list({ propertyId }),
  ]);
  const liveContacts = contacts.filter(live);
  const label = labelerFor(liveContacts);
  const names = namesFor(liveContacts);
  const cattle = animals.filter(live);
  const liveProfiles = profiles.filter(live);
  const profileOf = new Map(liveProfiles.map((p) => [p.animalId, p]));
  const outsiderById = new Map(outsiders.filter(live).map((o) => [o.id, o]));
  const animalById = new Map(cattle.map((a) => [a.id, a]));

  const found = findCow(
    cattle,
    (a) => [...names(a), ...(a.registeredName ? [a.registeredName] : [])],
    input.animal,
  );
  if ("matches" in found) {
    return found.matches.length === 0
      ? { ok: false, error: "no_animal", detail: `No animal on file matches "${input.animal}".` }
      : {
          ok: false,
          error: "ambiguous",
          detail: `More than one animal matches "${input.animal}". Name one.`,
          matches: found.matches.slice(0, 10).map((a) => ({ id: a.id, name: label(a) })),
        };
  }
  const cow = found.cow;
  const profile = profileOf.get(cow.id);

  const describe = (ref: ParentRef | undefined): BoardParent | undefined => {
    if (ref === undefined) return undefined;
    if (ref.kind === "animal") {
      const a = animalById.get(ref.id);
      if (a === undefined) return undefined;
      const reg = profileOf.get(ref.id)?.registrations[0]?.regNumber;
      return { name: label(a), regNumber: reg, onFarm: true };
    }
    const o = outsiderById.get(ref.id);
    return o === undefined ? undefined : { name: o.name, regNumber: o.regNumber, onFarm: false };
  };
  const parentsOf = (ref: ParentRef | undefined) => {
    if (ref === undefined) return undefined;
    return ref.kind === "animal" ? profileOf.get(ref.id) : outsiderById.get(ref.id);
  };
  const sireRec = parentsOf(profile?.sire);
  const damRec = parentsOf(profile?.dam);

  const calves = liveProfiles
    .filter(
      (p) =>
        (p.dam?.kind === "animal" && p.dam.id === cow.id) ||
        (p.sire?.kind === "animal" && p.sire.id === cow.id),
    )
    .map((p) => animalById.get(p.animalId))
    .filter((a): a is Animal => a !== undefined)
    .sort((a, b) => (b.dob?.getTime() ?? 0) - (a.dob?.getTime() ?? 0))
    .map((a) => `${label(a)}${a.dob ? ` (${a.dob.toISOString().slice(0, 10)})` : ""}`);

  const ownerId: Ulid | undefined = cow.ownership === "client" ? cow.ownerId : undefined;
  const owner =
    ownerId === undefined ? undefined : liveContacts.find((c) => c.id === ownerId)?.name;
  const tags = [
    cow.tagNumber ? `${cow.tagColor ?? ""} ${cow.tagNumber}`.trim() : undefined,
    cow.secondTag ? `${cow.secondTagColor ?? ""} ${cow.secondTag}`.trim() : undefined,
  ].filter((t): t is string => t !== undefined);

  return {
    ok: true,
    animal: {
      id: cow.id,
      name: label(cow),
      species: cow.species,
      sex: cow.sex,
      status: cow.status,
      owner,
      born: cow.dob?.toISOString().slice(0, 10),
      bornIsEstimate: cow.dob ? cow.dobIsEstimate : undefined,
      breed: profile?.breed?.join("/") || cow.breed,
      color: profile?.color ?? cow.color,
      tags,
      registrations: (profile?.registrations ?? []).map(
        (r) => `${r.association} ${r.regNumber}${r.registeredName ? ` (${r.registeredName})` : ""}`,
      ),
      sire: describe(profile?.sire),
      dam: describe(profile?.dam),
      sireOfSire: describe(sireRec?.sire),
      damOfSire: describe(sireRec?.dam),
      sireOfDam: describe(damRec?.sire),
      damOfDam: describe(damRec?.dam),
      calves,
      notes: cow.notes,
    },
  };
}
