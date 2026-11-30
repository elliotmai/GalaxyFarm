import type { Actor, Animal, Contact, Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type {
  BreedingGroup,
  BreedingRecord,
  CalvingRecord,
  ProtocolStepKey,
  ProtocolStepLog,
} from "@galaxy-farm/module-cattle";

import { database } from "@/lib/credential-store";
import { findUser } from "@/lib/user-store";

/**
 * A customer's own animals, for `/account` (spec §4.3 `records.read.own`).
 *
 * A customer account is tied to a contact, and the animals they see are the
 * ones that contact owns. Read on the server, like the housesitter's view: a
 * sync pull is scoped to the property, and a customer's phone must never hold
 * anybody else's cattle.
 */

/** The contact's id, if it is one of this farm's and not deleted. */
export async function farmContact(
  propertyId: Ulid,
  id: Ulid,
  db: Database = database(),
): Promise<Ulid | undefined> {
  const contact = await repositoryFor<Contact>(db, "contacts").findById(id);
  return contact !== undefined &&
    contact.propertyId === propertyId &&
    contact.deletedAt === undefined
    ? contact.id
    : undefined;
}

export type HistoryEntry =
  | {
      readonly kind: "bred";
      readonly at: Date;
      readonly method: string;
      readonly group?: string | undefined;
      readonly checked?: "bred" | "open" | "recheck" | undefined;
    }
  | { readonly kind: "step"; readonly at: Date; readonly step: ProtocolStepKey }
  | { readonly kind: "calved"; readonly at: Date };

export interface CustomerAnimal {
  readonly id: Ulid;
  readonly tag: string;
  readonly here: boolean;
  readonly notes?: string | undefined;
  readonly history: readonly HistoryEntry[];
}

export interface CustomerView {
  readonly name?: string | undefined;
  readonly animals: readonly CustomerAnimal[];
}

export async function customerView(actor: Actor, db: Database = database()): Promise<CustomerView> {
  const found = await findUser(actor.id, new Date(), db);
  const contactId = found?.user.contactId;
  if (found === undefined || contactId === undefined) return { animals: [] };
  const { propertyId } = actor;

  const [contact, animals] = await Promise.all([
    repositoryFor<Contact>(db, "contacts").findById(contactId),
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
  ]);
  if (contact === undefined || contact.propertyId !== propertyId) return { animals: [] };

  const theirs = animals.filter(
    (animal) => animal.ownership === "client" && animal.ownerId === contactId,
  );
  if (theirs.length === 0) return { name: contact.name, animals: [] };

  const [breedings, steps, calvings, groups] = await Promise.all([
    repositoryFor<BreedingRecord>(db, "breedingRecords").list({ propertyId }),
    repositoryFor<ProtocolStepLog>(db, "protocolStepLogs").list({ propertyId }),
    repositoryFor<CalvingRecord>(db, "calvingRecords").list({ propertyId }),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
  ]);
  const groupName = new Map(groups.map((group) => [group.id, group.name]));

  return {
    name: contact.name,
    animals: theirs
      .map((animal): CustomerAnimal => {
        const history: HistoryEntry[] = [
          ...breedings
            .filter((record) => record.damId === animal.id)
            .map((record): HistoryEntry => ({
              kind: "bred",
              at: record.date,
              method: record.method,
              group: record.groupId === undefined ? undefined : groupName.get(record.groupId),
              checked: record.pregCheck?.result,
            })),
          // CIDRs and Lutalyse, which owners pay for; heats stay ours.
          ...steps
            .filter((log) => log.animalId === animal.id)
            .map((log): HistoryEntry => ({ kind: "step", at: log.doneAt, step: log.step })),
          ...calvings
            .filter((calving) => calving.damId === animal.id)
            .map((calving): HistoryEntry => ({ kind: "calved", at: calving.date })),
        ].sort((a, b) => b.at.getTime() - a.at.getTime());
        return {
          id: animal.id,
          tag: animal.tagNumber ?? animal.name ?? "No tag",
          here: animal.status === "boarding" || animal.status === "active",
          notes: animal.notes,
          history,
        };
      })
      .sort((a, b) => Number(b.here) - Number(a.here) || a.tag.localeCompare(b.tag)),
  };
}
