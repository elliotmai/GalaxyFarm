import {
  displayNameOr,
  taggedForOwner,
  type Actor,
  type Animal,
  type Contact,
  type TaggedAnimal,
  type Ulid,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  BREEDING_DAYS,
  calfIdsOf,
  cowsStillHere,
  SEMEN_SOURCE_LABELS,
  STEP_DAYS,
  currentBreeding,
  gnrhTick,
  groupDay,
  ownerDropDay,
  ownerSteps,
  type BreedingGroup,
  type BreedingRecord,
  type CalvingRecord,
  type GroupDropOff,
  type ProtocolStepKey,
  type ProtocolStepLog,
} from "@galaxy-farm/module-cattle";

import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { database } from "@/lib/credential-store";
import { isHere } from "@/lib/customer-profile";
import { ownerCows, type OwnerCow } from "@/lib/owner-cattle-store";
import { REQUEST_SERVICE_LABELS, requestsFor, type ServiceRequest } from "@/lib/request-store";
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

/** What her card is drawn from: her tags, her coat, and how she is called (decision 80). */
export type TagFace = TaggedAnimal;

/** Tag order as people read it: 7, 12, 104, not 104, 12, 7. */
const byTag = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export interface CustomerAnimal {
  readonly id: Ulid;
  readonly tag: string;
  readonly face: TagFace;
  readonly here: boolean;
  readonly notes?: string | undefined;
  /** The groups she has been in here, newest first. */
  readonly groups: readonly string[];
  /** Her latest breeding still standing: not calved, not checked open. */
  readonly bred?: { readonly at: Date; readonly checked?: PregResult | undefined } | undefined;
  readonly lastCalved?: Date | undefined;
  /** The calf with her while she is here (Eli, 2026-12-02): its tag, or its color. */
  readonly calfAtSide?: string | undefined;
  readonly history: readonly HistoryEntry[];
}

/** A calf of theirs on the farm or at home, with the cow it is with. */
export interface CustomerCalf {
  readonly id: Ulid;
  /** What it is called: its name, else its tag, else its color. */
  readonly name: string;
  readonly tag?: string | undefined;
  /** What its card is drawn from. */
  readonly mark: TaggedAnimal;
  readonly color?: string | undefined;
  readonly identification?: string | undefined;
  readonly breed?: string | undefined;
  readonly notes?: string | undefined;
  readonly sex: Animal["sex"];
  readonly bornOn?: Date | undefined;
  /** The cow it is with, by her tag or name. */
  readonly damId?: Ulid | undefined;
  readonly dam?: string | undefined;
  /** Here with its dam, here on its own, or at home. */
  readonly status: "with_dam" | "here" | "home";
}

export interface UpcomingDate {
  readonly label: string;
  readonly from: Date;
  readonly to?: Date | undefined;
  /**
   * For a protocol step: done only when every one of their cows in the group
   * has it in the step log. Unset for a day that is not a step (breeding days),
   * which is done once its day has gone.
   */
  readonly done?: boolean | undefined;
}

/** One of their cows in a group: the sire, and whether they can still change it. */
export interface CustomerCowPlan {
  readonly dropOffId: Ulid;
  readonly animalId: Ulid;
  readonly tag: string;
  /** What her face is drawn from; unset when she is no longer on their list. */
  readonly mark?: TaggedAnimal | undefined;
  readonly sireName?: string | undefined;
  readonly semen?: string | undefined;
  readonly semenSource?: string | undefined;
  readonly calfTag?: string | undefined;
  readonly bred: boolean;
}

export interface CustomerGroup {
  readonly id: Ulid;
  readonly name: string;
  /** What the farm does for their cows, in words. */
  readonly service: string;
  /** Breeding at their farm: the day and the place. */
  readonly breedingOn?: Date | undefined;
  readonly site?: string | undefined;
  readonly cows: readonly CustomerCowPlan[];
  readonly startsOn: Date;
  readonly closed: boolean;
  /** Their cows in this group. */
  readonly tags: readonly string[];
  /** The same cows, as tags to draw. */
  readonly faces: readonly (TagFace & { readonly id: Ulid })[];
  readonly droppedOffOn: Date;
  readonly pickedUpOn?: Date | undefined;
  readonly pickUpOn?: Date | undefined;
  readonly schedule: readonly UpcomingDate[];
}

export interface CustomerView {
  /** pending: an account with no owner (none since sign-up makes one). none: not a customer. */
  readonly state: "linked" | "pending" | "none";
  /** The cows they have listed, with calves at side, for "My cattle". */
  readonly cows: readonly OwnerCow[];
  /** When the farm last got in touch, if it has. */
  readonly contactedOn?: Date | undefined;
  readonly name?: string | undefined;
  readonly accountName?: string | undefined;
  readonly timeZone: string;
  readonly animals: readonly CustomerAnimal[];
  /** Their calves, each with the cow it is with. Calves are editable from the portal. */
  readonly calves: readonly CustomerCalf[];
  /** Groups their cows are in now or coming up, soonest first. */
  readonly groups: readonly CustomerGroup[];
  /** Past groups, newest first. */
  readonly pastGroups: readonly CustomerGroup[];
  readonly requests: readonly ServiceRequest[];
}

const EMPTY = {
  animals: [],
  calves: [],
  cows: [],
  groups: [],
  pastGroups: [],
  requests: [],
} as const;

/**
 * The days that matter to them. Steps they do at home are labeled theirs; a
 * breeding at their farm is the one day the farm comes.
 */
function scheduleOf(
  group: Pick<BreedingGroup, "startsOn">,
  drops: readonly Pick<GroupDropOff, "service" | "ownerPullsCidrs" | "breedingOn">[],
  stepDone: (step: ProtocolStepKey) => boolean,
): UpcomingDate[] {
  // Two loads in one group can differ: a step any of them leaves to the owner
  // is shown as theirs, so it is never missed.
  const theirs = [...new Set(drops.flatMap((drop) => ownerSteps(drop)))];
  const drop = drops.find((candidate) => candidate.service === "on_site");
  const who = (mine: boolean) => (mine ? "You: " : "");
  const out = theirs.includes("cidr_out");
  const lutalyse = theirs.includes("lutalyse");
  const day7 =
    out === lutalyse
      ? `${who(out)}CIDR out and Lutalyse`
      : `${who(out)}CIDR out, ${who(lutalyse) || "farm: "}Lutalyse`;
  return [
    {
      label: `${who(theirs.includes("cidr_in"))}CIDR in and GnRH`,
      from: groupDay(group, STEP_DAYS.cidr_in),
      done: stepDone("cidr_in") && stepDone("gnrh"),
    },
    {
      label: day7,
      from: groupDay(group, STEP_DAYS.cidr_out),
      done: stepDone("cidr_out") && stepDone("lutalyse"),
    },
    ...(lutalyse && drops.every((candidate) => candidate.service === "own_cidr_lutalyse")
      ? [
          {
            label: "You: bring them for breeding",
            from: ownerDropDay({ startsOn: group.startsOn }),
          },
        ]
      : []),
    drop?.service === "on_site" && drop.breedingOn !== undefined
      ? { label: "The farm comes to breed them", from: drop.breedingOn }
      : {
          label: "Bred on heat",
          from: groupDay(group, BREEDING_DAYS.from),
          to: groupDay(group, BREEDING_DAYS.to),
        },
  ];
}

/** Name and tag, the way every list of cattle reads (Eli, 2026-12-01). */
const tagOf = (animal: Animal) => displayNameOr(animal, "No tag");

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

  const [contact, animals, requests, cows] = await Promise.all([
    repositoryFor<Contact>(db, "contacts").findById(contactId),
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    requestsFor(propertyId, contactId, db),
    ownerCows(propertyId, contactId, db),
  ]);
  if (contact === undefined || contact.propertyId !== propertyId) {
    return { state: "pending", accountName, timeZone, ...EMPTY };
  }

  const theirs = animals.filter(
    (animal) => animal.ownership === "client" && animal.ownerId === contactId,
  );
  const contactedOn = requests
    .map((request) => request.contactedAt)
    .filter((date): date is Date => date !== undefined)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  const base = {
    state: "linked" as const,
    name: contact.name,
    accountName,
    timeZone,
    requests,
    cows,
    contactedOn,
  };
  if (theirs.length === 0) return { ...base, animals: [], calves: [], groups: [], pastGroups: [] };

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
  // "Here" is the admin's rule (customer-profile.ts): a cow is here only while
  // she is on a drop-off that is present and she has not been picked up. A cow
  // the customer added but has not brought is not here; her calf follows her.
  const presentNow = new Set(
    theirDrops.filter((drop) => isHere(drop, now)).flatMap((drop) => cowsStillHere(drop)),
  );

  // A calf at side is shown with its mother, not as an animal of its own.
  const calfOfDam = new Map<Ulid, Ulid>();
  for (const drop of theirDrops) {
    for (const plan of drop.cows ?? []) {
      if (plan.calfId !== undefined) calfOfDam.set(plan.animalId, plan.calfId);
    }
  }
  // A calf born through the calving flow is named by its calving record. It is
  // a calf at side too, not a cow of its own.
  const calfDamOf = new Map<Ulid, Ulid>();
  // Every calf at a cow's side: the one on her drop-off, or what she calved
  // here, which is two for twins.
  const calvesOfDam = new Map<Ulid, Ulid[]>([...calfOfDam].map(([dam, calf]) => [dam, [calf]]));
  for (const calving of calvings) {
    if (!theirIds.has(calving.damId)) continue;
    const born = calfIdsOf(calving).filter((id) => theirIds.has(id));
    for (const id of born) calfDamOf.set(id, calving.damId);
    // Added to what her drop-off named, never in place of it: the calf on the
    // plan is often one of the twins.
    const hers = calvesOfDam.get(calving.damId) ?? [];
    const more = born.filter((id) => !hers.includes(id));
    if (more.length > 0) calvesOfDam.set(calving.damId, [...hers, ...more]);
  }
  const atSide = new Set([...calfOfDam.values(), ...calfDamOf.keys()]);
  const nameOfCalf = (calf: Animal | undefined) =>
    calf === undefined
      ? undefined
      : (calf.tagNumber ?? (calf.color === undefined ? "No tag" : `${calf.color}, no tag yet`));

  const customerAnimals = theirs
    .filter((animal) => animal.status !== "expected" && !atSide.has(animal.id))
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
        face: taggedForOwner(animal),
        here: presentNow.has(animal.id),
        calfAtSide: (() => {
          if (!presentNow.has(animal.id)) return undefined;
          const names = (calvesOfDam.get(animal.id) ?? [])
            .map((calfId) => nameOfCalf(theirs.find((one) => one.id === calfId)))
            .filter((name): name is string => name !== undefined);
          return names.length === 0 ? undefined : names.join(" and ");
        })(),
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
    .sort((a, b) => Number(b.here) - Number(a.here) || byTag(a.tag, b.tag));

  const tagById = new Map(theirs.map((animal) => [animal.id, tagOf(animal)]));
  const animalById = new Map(theirs.map((animal) => [animal.id, animal]));
  // A calf put in at the trailer may have no tag yet: its color names it.
  const calfName = (calfId: Ulid) => nameOfCalf(animalById.get(calfId));
  const calves = theirs
    .filter(
      (calf) => atSide.has(calf.id) && calf.status !== "expected" && calf.deletedAt === undefined,
    )
    .map((calf): CustomerCalf => {
      const damId = calfDamOf.get(calf.id) ?? [...calfOfDam].find(([, id]) => id === calf.id)?.[0];
      const dam = damId === undefined ? undefined : animalById.get(damId);
      // A calf at side is here exactly when her dam is. A calf with no dam on
      // the records falls back to its own status.
      const damHere = damId !== undefined && presentNow.has(damId);
      const here =
        damId === undefined ? calf.status === "boarding" || calf.status === "active" : damHere;
      return {
        id: calf.id,
        name: calf.name ?? nameOfCalf(calf) ?? "Calf",
        mark: taggedForOwner(calf),
        ...(calf.tagNumber === undefined ? {} : { tag: calf.tagNumber }),
        ...(calf.color === undefined ? {} : { color: calf.color }),
        ...(calf.marks === undefined ? {} : { identification: calf.marks }),
        ...(calf.breed === undefined ? {} : { breed: calf.breed }),
        ...(calf.notes === undefined ? {} : { notes: calf.notes }),
        sex: calf.sex,
        bornOn: calf.dob,
        ...(damId === undefined ? {} : { damId }),
        ...(dam === undefined ? {} : { dam: tagOf(dam) }),
        status: !here ? "home" : damHere ? "with_dam" : "here",
      };
    })
    .sort(
      (a, b) => Number(b.status !== "home") - Number(a.status !== "home") || byTag(a.name, b.name),
    );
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
      const plans = groupDrops.flatMap((drop) =>
        (drop.cows ?? []).map((plan): CustomerCowPlan => ({
          dropOffId: drop.id,
          animalId: plan.animalId,
          tag: tagById.get(plan.animalId) ?? "No tag",
          mark: ((cow) => (cow === undefined ? undefined : taggedForOwner(cow)))(
            animalById.get(plan.animalId),
          ),
          sireName: plan.sireName,
          semenSource: plan.semenSource,
          semen: plan.semenSource === undefined ? undefined : SEMEN_SOURCE_LABELS[plan.semenSource],
          calfTag: plan.calfId === undefined ? undefined : calfName(plan.calfId),
          bred: breedings.some(
            (record) => record.damId === plan.animalId && record.groupId === group.id,
          ),
        })),
      );
      const onSite = groupDrops.find((drop) => drop.service === "on_site");
      const cowsInGroup = [...new Set(groupDrops.flatMap((drop) => drop.animalIds))].filter((id) =>
        theirIds.has(id),
      );
      return {
        id: group.id,
        name: group.name,
        service: [
          ...new Set(groupDrops.map((drop) => REQUEST_SERVICE_LABELS[drop.service ?? "full"])),
        ].join("; "),
        breedingOn: onSite?.breedingOn,
        site: onSite?.site,
        cows: plans,
        startsOn: group.startsOn,
        closed: group.closedOn !== undefined && group.closedOn <= now,
        tags: [...new Set(groupDrops.flatMap((drop) => drop.animalIds))]
          .filter((id) => theirIds.has(id))
          .map((id) => tagById.get(id) ?? "No tag")
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
        faces: [...new Set(groupDrops.flatMap((drop) => drop.animalIds))]
          .map((id) => animalById.get(id))
          .filter((animal): animal is Animal => animal !== undefined)
          .sort((a, b) => byTag(tagOf(a), tagOf(b)))
          .map((animal) => ({ id: animal.id, ...taggedForOwner(animal) })),
        droppedOffOn: earliest(groupDrops.map((drop) => drop.droppedOffOn)),
        pickedUpOn: allPickedUp ? latestOf(groupDrops.map((drop) => drop.pickedUpOn)) : undefined,
        pickUpOn: latestOf(groupDrops.map((drop) => drop.pickUpOn)),
        schedule: scheduleOf(
          group,
          groupDrops,
          (step) =>
            // Done only from the step log: each of their cows in this group has it.
            cowsInGroup.length > 0 &&
            cowsInGroup.every((animalId) =>
              step === "gnrh"
                ? gnrhTick(steps, group.id, animalId) !== undefined
                : steps.some(
                    (log) =>
                      log.groupId === group.id && log.animalId === animalId && log.step === step,
                  ),
            ),
        ),
      };
    })
    .filter((group): group is CustomerGroup => group !== undefined);

  const isCurrent = (group: CustomerGroup) => !group.closed && group.pickedUpOn === undefined;
  return {
    ...base,
    animals: customerAnimals,
    calves,
    groups: customerGroups
      .filter(isCurrent)
      .sort((a, b) => a.startsOn.getTime() - b.startsOn.getTime()),
    pastGroups: customerGroups
      .filter((group) => !isCurrent(group))
      .sort((a, b) => b.startsOn.getTime() - a.startsOn.getTime()),
  };
}
