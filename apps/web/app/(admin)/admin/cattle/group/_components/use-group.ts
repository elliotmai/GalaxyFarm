"use client";

import { useMemo, useRef } from "react";

import {
  animalSchema,
  contactSchema,
  feedingPlanSchema,
  validate,
  type Animal,
  type Contact,
  type CrudError,
  type FeedingPlan,
  type Property,
  type Result,
  type SafetyLevel,
  type TagColor,
  type TimeOfDay,
  type Ulid,
  type UsState,
  type Zone,
} from "@galaxy-farm/core";
import {
  breedingGroupSchema,
  breedingRecordSchema,
  calvesAtSide,
  cattleProfileSchema,
  currentGroup,
  isFinished,
  liveGroups,
  drawStraw,
  groupDropOffSchema,
  heatRecordSchema,
  LBS_PER_HEAD,
  protocolStepLogSchema,
  planWithCalf,
  returnStraw,
  semenInventorySchema,
  cowsStillHere,
  markCowsPickedUp,
  unmarkCowsPickedUp,
  type BreedingGroup,
  type BreedingRecord,
  type CalvingRecord,
  type CattleProfile,
  type GroupDropOff,
  type GroupFacts,
  GROUP_SERVICES,
  type GroupCowPlan,
  type GroupService,
  type HeatRecord,
  type ProtocolStepKey,
  type ProtocolStepLog,
  type SemenInventory,
  withCalves,
} from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";

import { dropOffProblem } from "@/lib/drop-off-problem";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/** What a pick-up of some cows gave back: the saved drop-off and how to undo it, or why it was refused. */
export type PickUpOutcome =
  | {
      readonly ok: true;
      readonly dropId: Ulid;
      readonly complete: boolean;
      readonly undo: () => Promise<unknown>;
    }
  | { readonly ok: false; readonly error: string };

/**
 * Everything the breeding-group screens read and write, in one place.
 *
 * The records are the farm's own: a client cow is an animal, an owner is a
 * contact, a breeding is a breeding record and a heat is a heat record, so
 * the herd, the calving watch and the breeding screen all see the group's
 * work without being told about it.
 */

export type HeatKind = "standing" | "patch";

/** The bull read off his sheet: a straw from the tank, or his name typed in. Neither is no bull. */
export interface BullChoice {
  readonly strawId?: Ulid | undefined;
  readonly sireName?: string | undefined;
}

/** What naming a bull did: saved, and what to say about the tank if a straw moved. */
export type BullOutcome =
  | {
      readonly ok: true;
      readonly bull: string | undefined;
      /** What the tank did, for the toast. */
      readonly tank?: string;
      /** The bull is saved and the tank's count could not be: said as a warning. */
      readonly tankFailed?: true;
    }
  | { readonly ok: false };

/** The bull picked when a cow is marked bred: a straw from the tank, and a note. */
export interface BredChoice {
  readonly strawId?: Ulid | undefined;
  readonly note?: string | undefined;
}

export function useGroup(propertyId: Ulid, actorId: Ulid, chosenId: Ulid | undefined) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  /** Straws drawn by a breeding marked here, so its Undo can put them back. */
  const drawnFor = useRef(new Map<Ulid, SemenInventory>());
  const groups = useRecords<BreedingGroup>("breedingGroups", query);
  const dropOffs = useRecords<GroupDropOff>("groupDropOffs", query);
  const steps = useRecords<ProtocolStepLog>("protocolStepLogs", query);
  const animals = useRecords<Animal>("animals", query);
  const heats = useRecords<HeatRecord>("heatRecords", query);
  const breedings = useRecords<BreedingRecord>("breedingRecords", query);
  const calvings = useRecords<CalvingRecord>("calvingRecords", query);
  const contacts = useRecords<Contact>("contacts", query);
  const plans = useRecords<FeedingPlan>("feedingPlans", query);
  const zones = useRecords<Zone>("zones", query);
  const feeds = useRecords<FeedType>("feedTypes", query);
  const farms = useRecords<Property>("properties", query);

  const groupApi = useMutations<BreedingGroup>(
    "breedingGroups",
    "breedingGroups",
    breedingGroupSchema,
    propertyId,
    actorId,
  );
  const dropApi = useMutations<GroupDropOff>(
    "groupDropOffs",
    "groupDropOffs",
    groupDropOffSchema,
    propertyId,
    actorId,
  );
  const stepApi = useMutations<ProtocolStepLog>(
    "protocolStepLogs",
    "protocolStepLogs",
    protocolStepLogSchema,
    propertyId,
    actorId,
  );
  const animalApi = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const heatApi = useMutations<HeatRecord>(
    "heatRecords",
    "heatRecords",
    heatRecordSchema,
    propertyId,
    actorId,
  );
  const breedingApi = useMutations<BreedingRecord>(
    "breedingRecords",
    "breedingRecords",
    breedingRecordSchema,
    propertyId,
    actorId,
  );
  const contactApi = useMutations<Contact>(
    "contacts",
    "contacts",
    contactSchema,
    propertyId,
    actorId,
  );
  const strawApi = useMutations<SemenInventory>(
    "semenInventory",
    "semenInventory",
    semenInventorySchema,
    propertyId,
    actorId,
  );
  const straws = useRecords<SemenInventory>("semenInventory", query);
  const profileApi = useMutations<CattleProfile>(
    "cattleProfiles",
    "cattleProfiles",
    cattleProfileSchema,
    propertyId,
    actorId,
  );
  const planApi = useMutations<FeedingPlan>(
    "feedingPlans",
    "feedingPlans",
    feedingPlanSchema,
    propertyId,
    actorId,
  );

  const now = new Date();
  const group =
    groups.records.find((candidate) => candidate.id === chosenId) ??
    currentGroup(groups.records, now, dropOffs.records);
  // A drop-off with no cow list reads as none, so one odd record cannot take the
  // whole group screen down.
  const groupDrops = dropOffs.records
    .filter((drop) => drop.groupId === group?.id)
    .map(sanitizeDrop);
  const plan = plans.records.find((candidate) => candidate.id === group?.feedingPlanId);

  const facts: GroupFacts<Animal> | undefined =
    group === undefined
      ? undefined
      : {
          group,
          dropOffs: groupDrops,
          animals: animals.records,
          steps: steps.records,
          heats: heats.records,
          breedings: breedings.records,
          calvings: calvings.records,
        };

  // Every store that feeds `facts` (and so the default tab, `catchList`) must have
  // answered before the screen draws its tabs. The tabs read their default once,
  // on mount, so a store still loading then would lock in the wrong view.
  const loading =
    groups.loading ||
    dropOffs.loading ||
    steps.loading ||
    animals.loading ||
    heats.loading ||
    breedings.loading ||
    calvings.loading;

  /**
   * The client cows of the group on the place, for its feeding plan. Cows
   * still expected (not here yet, or bred at their own farm) are not fed
   * here. `arriving` and `leaving` are cows whose status is being saved right
   * now, which the records on screen do not show yet.
   */
  const clientIds = (
    drops: readonly GroupDropOff[],
    arriving: ReadonlySet<Ulid> = new Set(),
    leaving: ReadonlySet<Ulid> = new Set(),
  ) => [
    ...new Set(
      drops
        .filter((drop) => drop.pickedUpOn === undefined && drop.service !== "on_site")
        .flatMap((drop) => cowsStillHere(drop))
        .filter((id) => {
          if (leaving.has(id)) return false;
          if (arriving.has(id)) return true;
          const animal = animals.records.find((candidate) => candidate.id === id);
          return (
            animal !== undefined && (animal.status === "boarding" || animal.status === "active")
          );
        }),
    ),
  ];

  async function keepPlanCurrent(
    target: BreedingGroup,
    drops: readonly GroupDropOff[],
    arriving: ReadonlySet<Ulid> = new Set(),
    leaving: ReadonlySet<Ulid> = new Set(),
  ) {
    const current = plans.records.find((candidate) => candidate.id === target.feedingPlanId);
    if (current === undefined) return;
    const ids = clientIds(drops, arriving, leaving);
    // A plan needs someone to feed: with everybody gone home it rests, and
    // wakes again when cattle are added.
    await planApi.update(
      current.id,
      ids.length === 0 ? { active: false } : { animalIds: ids, active: true },
    );
  }

  /** What `admit` changed: the cows it put on the drop-off, and each status it moved. */
  interface Admitted {
    readonly made: readonly Ulid[];
    readonly was: readonly { readonly id: Ulid; readonly status: Animal["status"] }[];
  }

  /**
   * Put cows on a drop-off as they come off the trailer: picked from this
   * owner's herd (the same animal again), or new cows of theirs just added.
   * Nobody gets a stand-in cow (Eli, 2026-12-01): until each is identified
   * the drop-off only counts the head they said they are bringing.
   */
  async function admit(
    drop: GroupDropOff,
    returning: readonly Ulid[] = [],
    added: readonly Ulid[] = [],
  ): Promise<Admitted> {
    const made: Ulid[] = [];
    const was: { id: Ulid; status: Animal["status"] }[] = [];
    const boarding = new Set<Ulid>();
    // Picked from this owner's cattle on file: the same animal again, so her
    // heats, breedings and calvings stay one history across the years.
    for (const id of returning) {
      const known = animals.records.find((animal) => animal.id === id);
      if (known === undefined || known.ownerId !== drop.ownerId) continue;
      if (known.status !== "boarding") {
        was.push({ id: known.id, status: known.status });
        await animalApi.update(known.id, { status: "boarding" });
      }
      boarding.add(known.id);
      if (!drop.animalIds.includes(known.id) && !made.includes(known.id)) made.push(known.id);
    }
    for (const id of added) {
      boarding.add(id);
      if (!drop.animalIds.includes(id) && !made.includes(id)) made.push(id);
    }
    const animalIds = [...drop.animalIds, ...made];
    await dropApi.update(drop.id, { animalIds });
    if (group !== undefined) {
      await keepPlanCurrent(
        group,
        groupDrops.filter((candidate) => candidate.id !== drop.id).concat({ ...drop, animalIds }),
        boarding,
      );
    }
    return { made, was };
  }

  /**
   * These cows went home on `on` (Eli, 2026-12-07). Each keeps her own day and
   * her calf goes with her; the drop-off stays open until its last cow goes.
   */
  async function applyPickUp(
    drop: GroupDropOff,
    on: Date,
    cowIds: readonly Ulid[],
  ): Promise<Result<GroupDropOff, CrudError>> {
    const marked = markCowsPickedUp(drop, on, cowIds);
    // Check the drop-off before anything moves. A drop-off the schema refuses
    // must not leave its cows marked as departed with the pick-up not recorded.
    const checked = validate(groupDropOffSchema, {
      ...drop,
      cows: marked.cows,
      pickedUpOn: marked.pickedUpOn,
      updatedAt: new Date(),
    });
    if (!checked.ok) return checked;
    for (const id of withCalves(drop, cowIds)) {
      const animal = animals.records.find((candidate) => candidate.id === id);
      if (animal?.status === "boarding") await animalApi.update(id, { status: "departed" });
    }
    const result = await dropApi.update(drop.id, {
      cows: marked.cows,
      pickedUpOn: marked.pickedUpOn,
    });
    if (group !== undefined) {
      await keepPlanCurrent(
        group,
        withDrop({ ...drop, cows: marked.cows, pickedUpOn: marked.pickedUpOn }),
        new Set(),
        new Set(withCalves(drop, cowIds)),
      );
    }
    return result;
  }

  /** Puts these cows back on the place, with their calves, and reopens the drop-off. */
  async function unapplyPickUp(drop: GroupDropOff, cowIds: readonly Ulid[]) {
    const back = new Set<Ulid>();
    for (const id of withCalves(drop, cowIds)) {
      const animal = animals.records.find((candidate) => candidate.id === id);
      if (animal?.status === "departed") {
        const result = await animalApi.update(id, { status: "boarding" });
        if (result.ok) back.add(id);
      }
    }
    const reopened = unmarkCowsPickedUp(drop, cowIds);
    const result = await dropApi.update(drop.id, {
      cows: reopened.cows,
      pickedUpOn: undefined,
    });
    if (group !== undefined) {
      await keepPlanCurrent(
        group,
        withDrop({ ...drop, cows: reopened.cows, pickedUpOn: undefined }),
        back,
      );
    }
    return result;
  }

  /** The whole drop-off picked up on `on`: every cow still here goes home. */
  async function markPickedUp(drop: GroupDropOff, on: Date) {
    return applyPickUp(drop, on, cowsStillHere(drop));
  }

  async function unmarkPickedUp(drop: GroupDropOff) {
    return unapplyPickUp(drop, drop.animalIds);
  }

  /** The drop-offs as they will be once `drop` is changed. */
  const withDrop = (drop: GroupDropOff) =>
    groupDrops.map((candidate) => (candidate.id === drop.id ? drop : candidate));

  /** The sire and straw planned for a cow on her owner's open drop-off. */
  function plannedFor(animalId: Ulid) {
    return groupDrops
      .filter((drop) => drop.pickedUpOn === undefined)
      .flatMap((drop) => drop.cows ?? [])
      .find((entry) => entry.animalId === animalId);
  }

  /**
   * The straws she can be bred from: in our tank with straws left, and either
   * ours or her own owner's (one customer's semen never goes in another's cow).
   */
  function tankFor(animalId: Ulid): SemenInventory[] {
    const ownerId = animals.records.find((animal) => animal.id === animalId)?.ownerId;
    return straws.records.filter(
      (straw) =>
        straw.strawsOnHand > 0 &&
        (straw.ownerContactId === undefined || straw.ownerContactId === ownerId),
    );
  }

  return {
    loading,
    propertyId,
    actorId,
    groups: groups.records,
    /** Groups still worth quick access, and the finished ones for the history list. */
    liveGroups: liveGroups(groups.records, now, dropOffs.records),
    pastGroups: groups.records
      .filter((candidate) => isFinished(candidate, dropOffs.records, now))
      .sort((a, b) => b.startsOn.getTime() - a.startsOn.getTime()),
    group,
    drops: groupDrops,
    facts,
    animals: animals.records,
    contacts: contacts.records,
    /** The farm's own state, which a customer's drop-off from another state crosses into. */
    homeState: farms.records.find((farm) => farm.id === propertyId)?.state,
    zones: zones.records,
    feeds: feeds.records,
    plan,
    heats: heats.records,
    /** Every breeding on file, whole: `facts` carries only what the protocol reads. */
    breedings: breedings.records,
    /** The whole tank, empty canes too, so a breeding's straw can still be named. */
    straws: straws.records,
    /** Every straw in our tank with some left, for the bull picker. */
    tank: straws.records.filter((straw) => straw.strawsOnHand > 0),
    plannedFor,
    tankFor,

    async createGroup(input: { name: string; startsOn: Date }) {
      return groupApi.create({ name: input.name, startsOn: input.startsOn, animalIds: [] });
    },

    async updateGroup(id: Ulid, patch: Partial<BreedingGroup>) {
      return groupApi.update(id, patch);
    },

    /**
     * An owner coming with how many head (Eli, 2026-12-01): a contact (new or
     * existing) and the drop-off. Which cows they are is settled at the trailer.
     */
    /**
     * The one drop-off writer for the walk-in path. It takes the union of the
     * request path's fields (cows with sire, semen, straw and calf; the service;
     * CIDR pulled by them; the drop, pick-up and breeding days; the site), and
     * the walk-in's head count. Cows that went home earlier come back as the
     * same animals, expected again, as the request path does.
     */
    async addDropOff(input: {
      ownerId?: Ulid | undefined;
      ownerName: string;
      phone?: string | undefined;
      /** The state their cattle come from, kept on their card (AI-R23). */
      state?: UsState | undefined;
      droppedOffOn: Date;
      pickUpOn?: Date | undefined;
      /** How many head they are bringing. */
      head: number;
      /** What the farm does for them; defaults to full service. */
      service?: GroupService | undefined;
      ownerPullsCidrs?: boolean | undefined;
      breedingOn?: Date | undefined;
      site?: string | undefined;
      /** Cows of theirs on the drop-off, each with her plan. */
      cows?: readonly GroupCowPlan[] | undefined;
    }) {
      if (group === undefined) throw new Error("No group");
      let ownerId = input.ownerId;
      if (ownerId === undefined) {
        // "Bob Waller": first and last, because their cattle go by the last
        // name (the Waller 52 cow). One word is a last name alone.
        const words = input.ownerName.trim().split(/\s+/);
        const made = await contactApi.create({
          name: input.ownerName.trim(),
          ...(words.length > 1 ? { firstName: words.slice(0, -1).join(" ") } : {}),
          lastName: words[words.length - 1],
          tags: ["customer"],
          phones: input.phone ? [{ label: "Mobile", number: input.phone.trim() }] : [],
          emails: [],
          ...(input.state === undefined ? {} : { state: input.state }),
        });
        if (!made.ok) return made;
        ownerId = made.value.id;
      } else if (input.state !== undefined) {
        const card = contacts.records.find((contact) => contact.id === ownerId);
        if (card !== undefined && card.state !== input.state) {
          const kept = await contactApi.update(ownerId, { state: input.state });
          if (!kept.ok) return kept;
        }
      }
      const cows = input.cows ?? [];
      const onSite = input.service === "on_site";
      const result = await dropApi.create({
        groupId: group.id,
        ownerId,
        // Breeding at their farm: nothing is dropped off, so the day is the visit.
        droppedOffOn:
          onSite && input.breedingOn !== undefined ? input.breedingOn : input.droppedOffOn,
        ...(onSite || input.pickUpOn === undefined ? {} : { pickUpOn: input.pickUpOn }),
        animalIds: cows.map((cow) => cow.animalId),
        expectedHead: input.head,
        ...(input.service === undefined ? {} : { service: input.service }),
        ...(input.service === "own_cidr"
          ? { ownerPullsCidrs: input.ownerPullsCidrs === true }
          : {}),
        ...(onSite && input.breedingOn !== undefined
          ? { breedingOn: input.breedingOn, site: (input.site ?? "").trim() }
          : {}),
        ...(cows.length === 0 ? {} : { cows: cows.map((cow) => ({ ...cow })) }),
      });
      if (!result.ok) return result;
      // Cows home from an earlier round are expected again until they arrive.
      const coming = new Set([
        ...cows.map((cow) => cow.animalId),
        ...cows.flatMap((cow) => (cow.calfId === undefined ? [] : [cow.calfId])),
      ]);
      for (const animal of animals.records) {
        if (coming.has(animal.id) && animal.status === "departed") {
          await animalApi.update(animal.id, { status: "expected" });
        }
      }
      return result;
    },

    async updateDropOff(id: Ulid, patch: Partial<GroupDropOff>) {
      return dropApi.update(id, patch);
    },

    /** How many head they say they are bringing, changed with - and +. */
    async setExpectedHead(drop: GroupDropOff, head: number) {
      return dropApi.update(drop.id, { expectedHead: Math.max(0, Math.round(head)) });
    },

    /** Their cows from their herd, identified as they come off the trailer. */
    async addReturning(drop: GroupDropOff, ids: readonly Ulid[]) {
      return admit(drop, ids);
    },

    /**
     * The Undo on "came for <owner>" (decision 99): the cows just added come
     * back off the drop-off, each with the status she had. `drop` is the
     * drop-off as it was before they were added.
     */
    async undoReturning(drop: GroupDropOff, added: Admitted) {
      for (const cow of added.was) await animalApi.update(cow.id, { status: cow.status });
      const off = new Set(added.made);
      const animalIds = drop.animalIds.filter((id) => !off.has(id));
      await dropApi.update(drop.id, { animalIds });
      if (group !== undefined) {
        await keepPlanCurrent(
          group,
          withDrop({ ...drop, animalIds }),
          new Set(),
          new Set([...added.made, ...added.was.map((cow) => cow.id)]),
        );
      }
    },

    /**
     * A cow of theirs not in their herd yet, identified at the trailer: color
     * is required, tags and marks if there are any (spec decision 69).
     */
    async addNewCow(
      drop: GroupDropOff,
      cow: {
        tagNumber?: string | undefined;
        tagColor?: TagColor | undefined;
        color: string;
        marks?: string | undefined;
        breed?: string | undefined;
        name?: string | undefined;
      },
    ) {
      const result = await animalApi.create({
        species: "cattle",
        sex: "female",
        dobIsEstimate: true,
        status: "boarding",
        ownership: "client",
        ownerId: drop.ownerId,
        safetyLevel: 1 as SafetyLevel,
        photoKeys: [],
        color: cow.color,
        ...(cow.tagNumber === undefined ? {} : { tagNumber: cow.tagNumber }),
        ...(cow.tagNumber === undefined || cow.tagColor === undefined
          ? {}
          : { tagColor: cow.tagColor }),
        ...(cow.marks === undefined ? {} : { marks: cow.marks }),
        ...(cow.breed === undefined ? {} : { breed: cow.breed }),
        ...(cow.name === undefined ? {} : { name: cow.name }),
      });
      if (result.ok) await admit(drop, [], [result.value.id]);
      return result;
    },

    /**
     * A calf at side, recorded at the trailer (Eli, 2026-12-02): her owner's,
     * with her as its dam, here when she is and home when she goes. A pair is
     * one head, so the calf is not on the drop-off's head or the feed plan.
     */
    async addCalf(drop: GroupDropOff, cowId: Ulid, calf: CalfAtSide) {
      const dam = animals.records.find((animal) => animal.id === cowId);
      if (dam === undefined || !drop.animalIds.includes(cowId)) {
        return { ok: false as const, error: "She is not on this drop-off." };
      }
      const made = await animalApi.create({
        species: "cattle",
        sex: calf.sex,
        dobIsEstimate: calf.born === undefined,
        status: dam.status === "boarding" ? "boarding" : "expected",
        ownership: "client",
        ownerId: drop.ownerId,
        safetyLevel: 1 as SafetyLevel,
        photoKeys: [],
        color: calf.color,
        ...calfTags(calf),
        ...(calf.born === undefined ? {} : { dob: calf.born }),
        ...(calf.marks === undefined ? {} : { marks: calf.marks }),
      });
      if (!made.ok) return { ok: false as const, error: "Could not add the calf." };
      // Her calf by the record the portal and the calving screens read too.
      await profileApi.create({
        animalId: made.value.id,
        breedComposition: [],
        geneticTests: [],
        registrations: [],
        color: calf.color,
        dam: { kind: "animal", id: cowId },
      });
      const saved = await dropApi.update(drop.id, {
        cows: planWithCalf(drop, cowId, made.value.id),
      });
      if (!saved.ok) return { ok: false as const, error: "Could not put the calf with her." };
      return { ok: true as const, value: made.value };
    },

    /** The calf's tag put in later, or its details fixed. */
    async updateCalf(calfId: Ulid, calf: CalfAtSide) {
      return animalApi.update(calfId, {
        sex: calf.sex,
        color: calf.color,
        // Said even when empty, so clearing them clears them.
        tagNumber: calf.tagNumber,
        tagColor: calf.tagColor,
        marks: calf.marks,
        dob: calf.born,
        dobIsEstimate: calf.born === undefined,
      });
    },

    /** Not her calf after all: off the drop-off, and the record taken off. */
    // crud-guard: allow-unconfirmed — the calf sheet confirms with useConfirmDelete first.
    async removeCalf(drop: GroupDropOff, cowId: Ulid) {
      const calfId = calvesAtSide(drop).get(cowId);
      if (calfId === undefined) return;
      await dropApi.update(drop.id, { cows: planWithCalf(drop, cowId, undefined) });
      // crud-guard: allow-unconfirmed — the sheet's Remove asks first.
      await animalApi.remove(calfId, "Not her calf at side");
    },

    /**
     * This owner's cattle on file that could come back: theirs, alive and not
     * sold, and not already in this group.
     */
    returningFor(ownerId: Ulid | undefined) {
      if (ownerId === undefined) return [];
      const inGroup = new Set(groupDrops.flatMap((drop) => drop.animalIds));
      // A calf at side goes home and comes back with her dam, never on its own.
      const calves = new Set(dropOffs.records.flatMap((drop) => [...calvesAtSide(drop).values()]));
      return animals.records.filter(
        (animal) =>
          animal.species === "cattle" &&
          animal.ownership === "client" &&
          animal.ownerId === ownerId &&
          !inGroup.has(animal.id) &&
          !calves.has(animal.id) &&
          !["sold", "deceased", "processed"].includes(animal.status),
      );
    },

    /** The tag read off a cow that came in without one. */
    async tagCow(
      id: Ulid,
      tags: {
        name?: string | undefined;
        tagNumber: string;
        tagColor?: TagColor | undefined;
        secondTag?: string | undefined;
        secondTagColor?: TagColor | undefined;
      },
    ) {
      const second = tags.secondTag?.trim() || undefined;
      return animalApi.update(id, {
        // Said even when empty, so clearing a name clears it.
        name: tags.name?.trim() || undefined,
        tagNumber: tags.tagNumber.trim(),
        // Said even when empty, so taking a color or second tag off clears it.
        tagColor: tags.tagColor,
        secondTag: second,
        secondTagColor: second === undefined ? undefined : tags.secondTagColor,
      });
    },

    /**
     * Their cows came off the trailer: expected cows become boarding, so they
     * are penned, fed and counted. Only the ones ticked; a cow that did not
     * come stays expected on the drop-off.
     */
    async arrive(drop: GroupDropOff, cowIds: readonly Ulid[]) {
      const arriving = new Set<Ulid>();
      // Her calf at side comes off the trailer with her.
      for (const id of withCalves(drop, cowIds)) {
        const animal = animals.records.find((candidate) => candidate.id === id);
        if (animal?.status !== "expected") continue;
        const result = await animalApi.update(id, { status: "boarding" });
        if (result.ok) arriving.add(id);
      }
      if (group !== undefined) await keepPlanCurrent(group, groupDrops, arriving);
      return [...arriving];
    },

    async undoArrive(animalIds: readonly Ulid[]) {
      for (const id of animalIds) await animalApi.update(id, { status: "expected" });
      if (group !== undefined) {
        await keepPlanCurrent(group, groupDrops, new Set(), new Set(animalIds));
      }
    },

    /**
     * The breeding day at their farm is done: the drop-off is closed on that
     * day, and their cows, never here, are recorded as at home.
     */
    async finishVisit(drop: GroupDropOff, on: Date) {
      const went: Ulid[] = [];
      for (const id of withCalves(drop, drop.animalIds)) {
        const animal = animals.records.find((candidate) => candidate.id === id);
        if (animal?.status === "expected") {
          await animalApi.update(id, { status: "departed" });
          went.push(id);
        }
      }
      await dropApi.update(drop.id, { pickedUpOn: on });
      // The cows this closed, which is what the Undo opens again.
      return went;
    },

    /** The Undo on "breeding day done": the visit is open again and its cows expected. */
    async undoFinishVisit(drop: GroupDropOff, went: readonly Ulid[]) {
      for (const id of went) await animalApi.update(id, { status: "expected" });
      return dropApi.update(drop.id, { pickedUpOn: undefined });
    },

    /** One of ours, in or out of the group. */
    async toggleOurs(animalId: Ulid) {
      if (group === undefined) return;
      const animalIds = group.animalIds.includes(animalId)
        ? group.animalIds.filter((id) => id !== animalId)
        : [...group.animalIds, animalId];
      await groupApi.update(group.id, { animalIds });
    },

    /** The owner came back for them. */
    async pickUp(drop: GroupDropOff, on: Date) {
      return markPickedUp(drop, on);
    },

    async undoPickUp(drop: GroupDropOff) {
      return unmarkPickedUp(drop);
    },

    /**
     * The cows ticked on the pick-up sheet went home on `on`. The rest stay
     * on the same drop-off (Eli, 2026-12-07). `complete` says whether that was
     * the last of them, which is when the invoice can be built. The returned
     * `undo` puts those cows back.
     */
    async pickUpCows(
      drop: GroupDropOff,
      on: Date,
      cowIds: readonly Ulid[],
    ): Promise<PickUpOutcome> {
      const still = new Set(cowsStillHere(drop));
      const ids = cowIds.filter((id) => still.has(id));
      if (ids.length === 0) return { ok: false, error: "No cow ticked is still on the place." };
      const saved = await applyPickUp(drop, on, ids);
      if (!saved.ok) {
        return {
          ok: false,
          error:
            saved.error.kind === "validation"
              ? dropOffProblem(saved.error.issues)
              : "The drop-off could not be found. Reload the page and try again.",
        };
      }
      return {
        ok: true,
        dropId: drop.id,
        complete: markCowsPickedUp(drop, on, ids).pickedUpOn !== undefined,
        undo: () => unapplyPickUp(drop, ids),
      };
    },

    /** One cow who went home by mistake: back on the place, the drop-off open again. */
    async undoPickUpCows(drop: GroupDropOff, cowIds: readonly Ulid[]) {
      return unapplyPickUp(drop, cowIds);
    },

    async markStep(animalIds: readonly Ulid[], stepKeys: readonly ProtocolStepKey[]) {
      if (group === undefined) return [] as Ulid[];
      const made: Ulid[] = [];
      for (const animalId of animalIds) {
        for (const step of stepKeys) {
          const already = steps.records.some(
            (log) => log.groupId === group.id && log.animalId === animalId && log.step === step,
          );
          if (already) continue;
          const result = await stepApi.create({
            groupId: group.id,
            animalId,
            step,
            doneAt: new Date(),
          });
          if (result.ok) made.push(result.value.id);
        }
      }
      return made;
    },

    async undoSteps(ids: readonly Ulid[]) {
      // crud-guard: allow-unconfirmed — the Undo on the toast for steps just ticked.
      for (const id of ids) await stepApi.remove(id, "Undone");
    },

    /**
     * Mark her bred. The bull is the one picked on the day (the same picker
     * as the breeder's page), or the one planned for her on her drop-off when
     * none is picked. The straw comes off the tank count, never blocking the
     * breeding (§5.2).
     */
    async markBred(animalId: Ulid, at: Date, choice: BredChoice = {}) {
      if (group === undefined) throw new Error("No group");
      const plan = plannedFor(animalId);
      const picked =
        choice.strawId === undefined
          ? undefined
          : tankFor(animalId).find((straw) => straw.id === choice.strawId);
      const strawId = picked?.id ?? plan?.semenInventoryId;
      const sireName = picked?.sireName ?? plan?.sireName;
      const note = choice.note?.trim() ?? "";
      const made = await breedingApi.create({
        damId: animalId,
        method: "AI",
        date: at,
        groupId: group.id,
        ...(sireName === undefined ? {} : { sireName }),
        ...(strawId === undefined ? {} : { semenInventoryId: strawId }),
        ...(note === "" ? {} : { notes: note }),
      });
      const straw =
        strawId === undefined
          ? undefined
          : straws.records.find((candidate) => candidate.id === strawId);
      if (made.ok && straw !== undefined) {
        // Off the tank count, never blocking the breeding (§5.2).
        const drawn = drawStraw(straw, new Date());
        if (drawn.ok) {
          const saved = await strawApi.update(drawn.item.id, {
            strawsOnHand: drawn.item.strawsOnHand,
          });
          if (saved.ok) drawnFor.current.set(made.value.id, drawn.item);
        }
      }
      return made;
    },

    /**
     * The bull on a breeding already marked (AI-R3; the owner, 2026-12-10: he
     * taps Bred and writes the bull on his sheet). The office reads it off the
     * sheet's photo, and the straw leaves the tank count now, when the bull is
     * entered. A straw named before goes back, so changing the bull moves one
     * straw, not two. The tank never blocks the save (§5.2).
     */
    async nameBull(breedingId: Ulid, choice: BullChoice): Promise<BullOutcome> {
      const record = breedings.records.find((candidate) => candidate.id === breedingId);
      if (record === undefined) return { ok: false };
      const straw =
        choice.strawId === undefined
          ? undefined
          : straws.records.find((candidate) => candidate.id === choice.strawId);
      const typed = choice.sireName?.trim() ?? "";
      const bull = straw?.sireName ?? (typed === "" ? undefined : typed);
      // Each of the four named, so a way of saying him that no longer holds is
      // emptied: a straw hands over its bull's own references with his name,
      // and a name typed in (or no bull) clears them.
      const saved = await breedingApi.update(breedingId, {
        semenInventoryId: straw?.id,
        bullId: straw?.sireAnimalId,
        sireExternalId: straw?.sireExternalId,
        sireName: bull,
      });
      if (!saved.ok) return { ok: false };
      if (record.semenInventoryId === straw?.id) return { ok: true, bull };

      // The Undo on the toast for the breeding just marked puts back the straw
      // it remembers: from here that is the straw named now, not the one before.
      // crud-guard: allow-unconfirmed — forgets a remembered straw, nothing saved.
      drawnFor.current.delete(breedingId);
      const named = straws.records.find((candidate) => candidate.id === record.semenInventoryId);
      // A straw nothing has written since the breeding was made was never drawn
      // for it (the tank showed none that day), so there is none to put back.
      // shortcut: one counted or drawn for another cow since is taken as drawn
      // here, so its count can read one high; count the cane to settle it.
      const before =
        named !== undefined &&
        new Date(named.updatedAt).getTime() < new Date(record.createdAt).getTime()
          ? undefined
          : named;
      const unsaved = {
        ok: true,
        bull,
        tank: "the tank count could not be updated",
        tankFailed: true,
      } as const;
      if (before !== undefined) {
        const back = returnStraw(before, new Date());
        const returned = await strawApi.update(before.id, { strawsOnHand: back.strawsOnHand });
        // The bull is saved; the tank is not touched again on a count already wrong.
        if (!returned.ok) return unsaved;
      }
      if (straw === undefined) return { ok: true, bull };
      const drawn = drawStraw(straw, new Date());
      if (!drawn.ok) {
        return { ok: true, bull, tank: `tank left alone, ${straw.sireName} shows none on hand` };
      }
      const counted = await strawApi.update(straw.id, { strawsOnHand: drawn.item.strawsOnHand });
      if (!counted.ok) return unsaved;
      drawnFor.current.set(breedingId, drawn.item);
      const left = drawn.item.strawsOnHand;
      return {
        ok: true,
        bull,
        tank: `${left} ${left === 1 ? "straw" : "straws"} of ${straw.sireName} left`,
      };
    },

    /**
     * The bull the owner names for a cow at check-in (Eli, 2026-12-15): a
     * straw in the tank (hers or ours) or a name typed in. It is saved on her
     * owner's open drop-off, and nothing leaves the tank until she is marked
     * bred, which draws this straw (and she can still be bred to another).
     */
    async planBull(animalId: Ulid, choice: BullChoice): Promise<boolean> {
      const drop = groupDrops.find(
        (candidate) => candidate.pickedUpOn === undefined && candidate.animalIds.includes(animalId),
      );
      if (drop === undefined) return false;
      const straw =
        choice.strawId === undefined
          ? undefined
          : straws.records.find((candidate) => candidate.id === choice.strawId);
      const typed = choice.sireName?.trim() ?? "";
      const bull = straw?.sireName ?? (typed === "" ? undefined : typed);
      const rest = (drop.cows ?? []).filter((plan) => plan.animalId !== animalId);
      const before = (drop.cows ?? []).find((plan) => plan.animalId === animalId);
      const next: GroupCowPlan = {
        animalId,
        ...(bull === undefined ? {} : { sireName: bull }),
        ...(straw === undefined
          ? {}
          : {
              semenInventoryId: straw.id,
              // The owner's own straws are the owner's semen; the rest is ours.
              semenSource: straw.ownerContactId === undefined ? "stock" : "owner",
            }),
        ...(before?.calfId === undefined ? {} : { calfId: before.calfId }),
        ...(before?.pickedUpOn === undefined ? {} : { pickedUpOn: before.pickedUpOn }),
      };
      const saved = await dropApi.update(drop.id, { cows: [...rest, next] });
      return saved.ok;
    },

    async undoBred(id: Ulid) {
      // crud-guard: allow-unconfirmed — the Undo on the toast for a breeding just marked.
      const result = await breedingApi.remove(id, "Undone");
      const drawn = drawnFor.current.get(id);
      if (result.ok && drawn !== undefined) {
        // crud-guard: allow-unconfirmed — forgets a remembered straw, nothing saved.
        drawnFor.current.delete(id);
        // The records on screen may not show the draw yet; the newer one counts.
        const shown = straws.records.find((candidate) => candidate.id === drawn.id);
        const straw =
          shown !== undefined && new Date(shown.updatedAt) >= new Date(drawn.updatedAt)
            ? shown
            : drawn;
        const back = returnStraw(straw, new Date());
        await strawApi.update(straw.id, { strawsOnHand: back.strawsOnHand });
      }
      return result;
    },

    async logHeat(animalId: Ulid, at: Date, kind: HeatKind) {
      return heatApi.create({
        animalId,
        observedAt: at,
        intensity: kind === "standing" ? "standing" : "strong",
        observedBy: kind === "standing" ? "Seen standing" : "Heat patch rubbed",
      });
    },

    async undoHeat(id: Ulid) {
      // crud-guard: allow-unconfirmed — the Undo on the toast for a heat just logged.
      return heatApi.remove(id, "Undone");
    },

    /** The group's client cows fed in the pasture, at five pounds a head. */
    async startFeeding(input: { zoneId: Ulid; feedTypeId: Ulid; timeOfDay: TimeOfDay }) {
      if (group === undefined) throw new Error("No group");
      const ids = clientIds(groupDrops);
      if (ids.length === 0) return undefined;
      const made = await planApi.create({
        name: `${group.name}: breeding cattle`,
        species: "cattle",
        animalIds: ids,
        flockIds: [],
        portion: "each",
        placeZoneId: input.zoneId,
        lines: [
          {
            feedTypeId: input.feedTypeId,
            amount: { amount: LBS_PER_HEAD, unit: "lb" },
            frequency: "once_daily",
            timeOfDay: input.timeOfDay,
          },
        ],
        active: true,
      });
      if (made.ok) await groupApi.update(group.id, { feedingPlanId: made.value.id });
      return made;
    },
  };
}

export type GroupApi = ReturnType<typeof useGroup>;

/**
 * A drop-off as the group's protocol can read it. A record with no cow list
 * reads as none, and a service the farm does not know reads as the default
 * (full service): the protocol's step table has no row for it, so it would throw.
 */
function sanitizeDrop(drop: GroupDropOff): GroupDropOff {
  const service = (GROUP_SERVICES as readonly string[]).includes(drop.service ?? "")
    ? drop.service
    : undefined;
  const animalIds = Array.isArray(drop.animalIds) ? drop.animalIds : [];
  if (service === drop.service && animalIds === drop.animalIds) return drop;
  return { ...drop, service, animalIds };
}

/** A calf at side as typed at the trailer: color and sex, the rest if known. */
export interface CalfAtSide {
  readonly sex: "male" | "female";
  readonly color: string;
  readonly tagNumber?: string | undefined;
  readonly tagColor?: TagColor | undefined;
  readonly marks?: string | undefined;
  readonly born?: Date | undefined;
}

function calfTags(calf: CalfAtSide) {
  if (calf.tagNumber === undefined) return {};
  return {
    tagNumber: calf.tagNumber,
    ...(calf.tagColor === undefined ? {} : { tagColor: calf.tagColor }),
  };
}
