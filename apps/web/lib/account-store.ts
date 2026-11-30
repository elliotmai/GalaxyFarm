import type { Actor, Animal, Contact, Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  BREEDING_DAYS,
  STEP_DAYS,
  currentBreeding,
  groupDay,
  type BreedingGroup,
  type BreedingRecord,
  type CalvingRecord,
  type GroupDropOff,
  type ProtocolStepKey,
  type ProtocolStepLog,
} from "@galaxy-farm/module-cattle";

import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { database } from "@/lib/credential-store";
import { requestsFor, type ServiceRequest } from "@/lib/request-store";
import { farmTimeZone } from "@/lib/sitter-store";
import { findUser } from "@/lib/user-store";

/**
 * A customer's own animals, for `/account` (spec §4.3 `records.read.own`).
 *
 * A customer account is tied to a contact, and the animals they see are the
 * ones that contact owns. Read on the server, like the housesitter's view: a
 * sync pull is scoped to the property, and a customer's phone must never hold
 * anybody else's cattle.
 *
 * What an owner sees is what they are paying for: the CIDRs and Lutalyse, the
 * breedings and how the preg check came out, and calvings. Heats stay the
 * farm's working notes.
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

export type PregResult = "bred" | "open" | "recheck";

export type HistoryEntry =
  | {
      readonly kind: "bred";
      readonly at: Date;
      readonly method: string;
      readonly group?: string | undefined;
      readonly checked?: PregResult | undefined;
      readonly checkedOn?: Date | undefined;
    }
  | {
      readonly kind: "step";
      readonly at: Date;
      readonly step: ProtocolStepKey;
      readonly group?: string | undefined;
    }
  | { readonly kind: "calved"; readonly at: Date };

export interface CustomerAnimal {
  readonly id: Ulid;
  readonly tag: string;
  readonly here: boolean;
  readonly notes?: string | undefined;
  /** The groups she has been in here, newest first. */
  readonly groups: readonly string[];
  /** Her latest breeding still standing: not calved, not checked open. */
  readonly bred?: { readonly at: Date; readonly checked?: PregResult | undefined } | undefined;
  readonly lastCalved?: Date | undefined;
  readonly history: readonly HistoryEntry[];
}

export interface UpcomingDate {
  readonly label: string;
  readonly from: Date;
  readonly to?: Date | undefined;
}

export interface CustomerGroup {
  readonly id: Ulid;
  readonly name: string;
  readonly startsOn: Date;
  readonly closed: boolean;
  /** Their cows in this group. */
  readonly tags: readonly string[];
  readonly droppedOffOn: Date;
  readonly pickedUpOn?: Date | undefined;
  readonly pickUpOn?: Date | undefined;
  readonly schedule: readonly UpcomingDate[];
}

export interface CustomerView {
  /** pending: signed up, not yet linked to an owner. none: not a customer. */
  readonly state: "linked" | "pending" | "none";
  readonly name?: string | undefined;
  readonly accountName?: string | undefined;
  readonly timeZone: string;
  readonly animals: readonly CustomerAnimal[];
  /** Groups their cows are in now or coming up, soonest first. */
  readonly groups: readonly CustomerGroup[];
  /** Past groups, newest first. */
  readonly pastGroups: readonly CustomerGroup[];
  readonly requests: readonly ServiceRequest[];
}

const EMPTY = { animals: [], groups: [], pastGroups: [], requests: [] } as const;

function scheduleOf(group: Pick<BreedingGroup, "startsOn">): UpcomingDate[] {
  return [
    { label: "CIDR in", from: groupDay(group, STEP_DAYS.cidr_in) },
    { label: "CIDR out and Lutalyse", from: groupDay(group, STEP_DAYS.cidr_out) },
    {
      label: "Bred on heat",
      from: groupDay(group, BREEDING_DAYS.from),
      to: groupDay(group, BREEDING_DAYS.to),
    },
  ];
}

const tagOf = (animal: Animal) => animal.tagNumber ?? animal.name ?? "No tag";

export async function customerView(
  actor: Actor,
  now: Date = new Date(),
  db: Database = database(),
): Promise<CustomerView> {
  const { propertyId } = actor;
  const timeZone = (await farmTimeZone(db, propertyId)) ?? DEFAULT_TIMEZONE;
  const found = await findUser(actor.id, now, db);
  if (found === undefined || found.user.role !== "customer") {
    return { state: "none", timeZone, ...EMPTY };
  }
  const accountName = found.user.name;
  const contactId = found.user.contactId;
  if (contactId === undefined) return { state: "pending", accountName, timeZone, ...EMPTY };

  const [contact, animals, requests] = await Promise.all([
    repositoryFor<Contact>(db, "contacts").findById(contactId),
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    requestsFor(propertyId, contactId, db),
  ]);
  if (contact === undefined || contact.propertyId !== propertyId) {
    return { state: "pending", accountName, timeZone, ...EMPTY };
  }

  const theirs = animals.filter(
    (animal) => animal.ownership === "client" && animal.ownerId === contactId,
  );
  const base = { state: "linked" as const, name: contact.name, accountName, timeZone, requests };
  if (theirs.length === 0) return { ...base, animals: [], groups: [], pastGroups: [] };

  const [breedings, steps, calvings, groups, drops] = await Promise.all([
    repositoryFor<BreedingRecord>(db, "breedingRecords").list({ propertyId }),
    repositoryFor<ProtocolStepLog>(db, "protocolStepLogs").list({ propertyId }),
    repositoryFor<CalvingRecord>(db, "calvingRecords").list({ propertyId }),
    repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
  ]);
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const groupName = (id: Ulid | undefined) =>
    id === undefined ? undefined : groupById.get(id)?.name;
  const theirIds = new Set(theirs.map((animal) => animal.id));
  const theirDrops = drops.filter((drop) => drop.ownerId === contactId);

  const customerAnimals = theirs
    .map((animal): CustomerAnimal => {
      const hers = breedings.filter((record) => record.damId === animal.id);
      const herCalvings = calvings
        .filter((calving) => calving.damId === animal.id)
        .sort((a, b) => b.date.getTime() - a.date.getTime());
      const standing = currentBreeding(animal.id, hers, herCalvings);
      const herGroups = theirDrops
        .filter((drop) => drop.animalIds.includes(animal.id))
        .map((drop) => groupById.get(drop.groupId))
        .filter((group): group is BreedingGroup => group !== undefined)
        .sort((a, b) => b.startsOn.getTime() - a.startsOn.getTime());
      const history: HistoryEntry[] = [
        ...hers.map((record): HistoryEntry => ({
          kind: "bred",
          at: record.date,
          method: record.method,
          group: groupName(record.groupId),
          checked: record.pregCheck?.result,
          checkedOn: record.pregCheck?.date,
        })),
        ...steps
          .filter((log) => log.animalId === animal.id)
          .map((log): HistoryEntry => ({
            kind: "step",
            at: log.doneAt,
            step: log.step,
            group: groupName(log.groupId),
          })),
        ...herCalvings.map((calving): HistoryEntry => ({ kind: "calved", at: calving.date })),
      ].sort((a, b) => b.at.getTime() - a.at.getTime());
      return {
        id: animal.id,
        tag: tagOf(animal),
        here: animal.status === "boarding" || animal.status === "active",
        notes: animal.notes,
        groups: [...new Set(herGroups.map((group) => group.name))],
        bred:
          standing === undefined
            ? undefined
            : { at: standing.date, checked: standing.pregCheck?.result },
        lastCalved: herCalvings[0]?.date,
        history,
      };
    })
    .sort((a, b) => Number(b.here) - Number(a.here) || a.tag.localeCompare(b.tag));

  const tagById = new Map(theirs.map((animal) => [animal.id, tagOf(animal)]));
  // One card per group, however many trips the trailer made: cows dropped
  // off on Monday and Wednesday are still one group of theirs.
  const dropsByGroup = new Map<Ulid, GroupDropOff[]>();
  for (const drop of theirDrops) {
    dropsByGroup.set(drop.groupId, [...(dropsByGroup.get(drop.groupId) ?? []), drop]);
  }
  const earliest = (dates: readonly Date[]) => dates.reduce((a, b) => (b < a ? b : a));
  const latestOf = (dates: readonly (Date | undefined)[]) => {
    const known = dates.filter((date): date is Date => date !== undefined);
    return known.length === 0 ? undefined : known.reduce((a, b) => (b > a ? b : a));
  };
  const customerGroups = [...dropsByGroup.entries()]
    .map(([groupId, groupDrops]): CustomerGroup | undefined => {
      const group = groupById.get(groupId);
      if (group === undefined) return undefined;
      // Picked up only once every load has gone home.
      const allPickedUp = groupDrops.every((drop) => drop.pickedUpOn !== undefined);
      return {
        id: group.id,
        name: group.name,
        startsOn: group.startsOn,
        closed: group.closedOn !== undefined && group.closedOn <= now,
        tags: [...new Set(groupDrops.flatMap((drop) => drop.animalIds))]
          .filter((id) => theirIds.has(id))
          .map((id) => tagById.get(id) ?? "No tag")
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
        droppedOffOn: earliest(groupDrops.map((drop) => drop.droppedOffOn)),
        pickedUpOn: allPickedUp ? latestOf(groupDrops.map((drop) => drop.pickedUpOn)) : undefined,
        pickUpOn: latestOf(groupDrops.map((drop) => drop.pickUpOn)),
        schedule: scheduleOf(group),
      };
    })
    .filter((group): group is CustomerGroup => group !== undefined);

  const isCurrent = (group: CustomerGroup) => !group.closed && group.pickedUpOn === undefined;
  return {
    ...base,
    animals: customerAnimals,
    groups: customerGroups
      .filter(isCurrent)
      .sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime()),
    pastGroups: customerGroups
      .filter((group) => !isCurrent(group))
      .sort((a, b) => b.startsOn.getTime() - a.startsOn.getTime()),
  };
}
