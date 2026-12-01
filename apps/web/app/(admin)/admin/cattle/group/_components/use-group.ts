"use client";

import { useMemo, useRef } from "react";

import {
  animalSchema,
  contactSchema,
  feedingPlanSchema,
  type Animal,
  type Contact,
  type FeedingPlan,
  type SafetyLevel,
  type TagColor,
  type TimeOfDay,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import {
  breedingGroupSchema,
  breedingRecordSchema,
  currentGroup,
  drawStraw,
  groupDropOffSchema,
  heatRecordSchema,
  LBS_PER_HEAD,
  protocolStepLogSchema,
  returnStraw,
  semenInventorySchema,
  type BreedingGroup,
  type BreedingRecord,
  type CalvingRecord,
  type GroupDropOff,
  type GroupFacts,
  type HeatRecord,
  type ProtocolStepKey,
  type ProtocolStepLog,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * Everything the breeding-group screens read and write, in one place.
 *
 * The records are the farm's own: a client cow is an animal, an owner is a
 * contact, a breeding is a breeding record and a heat is a heat record, so
 * the herd, the calving watch and the breeding screen all see the group's
 * work without being told about it.
 */

export type HeatKind = "standing" | "patch";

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
    currentGroup(groups.records, now);
  const groupDrops = dropOffs.records.filter((drop) => drop.groupId === group?.id);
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

  const loading = groups.loading || animals.loading;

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
        .flatMap((drop) => drop.animalIds)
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

  /**
   * Put cows on a drop-off: by tag (the same animal again when this owner has
   * brought her before), and any number with no tag yet.
   */
  async function admit(
    drop: GroupDropOff,
    tags: readonly string[],
    untagged: number,
    ownerName?: string,
    tagColor?: TagColor,
    returning: readonly Ulid[] = [],
  ): Promise<number> {
    const made: Ulid[] = [];
    const boarding = new Set<Ulid>();
    // Picked from this owner's cattle on file: the same animal again, so her
    // heats, breedings and calvings stay one history across the years.
    for (const id of returning) {
      const known = animals.records.find((animal) => animal.id === id);
      if (known === undefined || known.ownerId !== drop.ownerId) continue;
      if (known.status !== "boarding") await animalApi.update(known.id, { status: "boarding" });
      boarding.add(known.id);
      if (!drop.animalIds.includes(known.id) && !made.includes(known.id)) made.push(known.id);
    }
    const fresh = {
      species: "cattle",
      sex: "female",
      dobIsEstimate: true,
      status: "boarding",
      ownership: "client",
      ownerId: drop.ownerId,
      safetyLevel: 1 as SafetyLevel,
      photoKeys: [],
    } as const;
    for (const tag of tags) {
      // A cow this owner has brought before is the same animal again, so
      // her heats, breedings and calvings stay one history across rounds.
      const known = animals.records.find(
        (animal) =>
          animal.species === "cattle" &&
          animal.ownership === "client" &&
          animal.ownerId === drop.ownerId &&
          animal.tagNumber?.trim().toLowerCase() === tag.trim().toLowerCase(),
      );
      if (known !== undefined) {
        if (known.status !== "boarding") await animalApi.update(known.id, { status: "boarding" });
        boarding.add(known.id);
        if (!drop.animalIds.includes(known.id)) made.push(known.id);
        continue;
      }
      const result = await animalApi.create({
        ...fresh,
        tagNumber: tag,
        ...(tagColor === undefined ? {} : { tagColor }),
      });
      if (result.ok) {
        made.push(result.value.id);
        boarding.add(result.value.id);
      }
    }
    if (untagged > 0) {
      const name =
        ownerName ?? contacts.records.find((contact) => contact.id === drop.ownerId)?.name ?? "";
      const first = name.trim().split(/\s+/)[0] || "Their";
      // Numbered on from the stand-ins this owner already has, so a second
      // trailer load does not make a second "cow 1".
      const already = animals.records.filter(
        (animal) =>
          animal.ownerId === drop.ownerId &&
          animal.tagNumber === undefined &&
          animal.name?.startsWith(`${first} cow `) === true,
      ).length;
      for (let k = 1; k <= untagged; k++) {
        const result = await animalApi.create({ ...fresh, name: `${first} cow ${already + k}` });
        if (result.ok) {
          made.push(result.value.id);
          boarding.add(result.value.id);
        }
      }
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
    return made.length;
  }

  /** The drop-offs as they will be once `drop` is changed. */
  const withDrop = (drop: GroupDropOff) =>
    groupDrops.map((candidate) => (candidate.id === drop.id ? drop : candidate));

  return {
    loading,
    groups: groups.records,
    group,
    drops: groupDrops,
    facts,
    animals: animals.records,
    contacts: contacts.records,
    zones: zones.records,
    feeds: feeds.records,
    plan,
    heats: heats.records,

    async createGroup(input: { name: string; startsOn: Date }) {
      return groupApi.create({ name: input.name, startsOn: input.startsOn, animalIds: [] });
    },

    async updateGroup(id: Ulid, patch: Partial<BreedingGroup>) {
      return groupApi.update(id, patch);
    },

    /** An owner drops cows off: a contact (new or existing) and the drop-off. */
    async addDropOff(input: {
      ownerId?: Ulid | undefined;
      ownerName: string;
      phone?: string | undefined;
      droppedOffOn: Date;
      pickUpOn?: Date | undefined;
      /** Tags read off the cows at the trailer, if anybody could read them. */
      tags?: readonly string[] | undefined;
      /** How many head came off, tagged or not. Untagged ones are counted in. */
      head?: number | undefined;
      /** The colour of the tags typed in, when they are all one colour. */
      tagColor?: TagColor | undefined;
      /** Their cows on file from earlier years, back again. */
      returning?: readonly Ulid[] | undefined;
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
        });
        if (!made.ok) return made;
        ownerId = made.value.id;
      }
      const made = await dropApi.create({
        groupId: group.id,
        ownerId,
        droppedOffOn: input.droppedOffOn,
        ...(input.pickUpOn === undefined ? {} : { pickUpOn: input.pickUpOn }),
        animalIds: [],
      });
      if (!made.ok) return made;
      const tags = (input.tags ?? []).map((tag) => tag.trim()).filter((tag) => tag !== "");
      const returning = input.returning ?? [];
      const untagged = Math.max(0, (input.head ?? 0) - tags.length - returning.length);
      if (tags.length > 0 || untagged > 0 || returning.length > 0) {
        await admit(made.value, tags, untagged, input.ownerName, input.tagColor, returning);
      }
      return made;
    },

    async updateDropOff(id: Ulid, patch: Partial<GroupDropOff>) {
      return dropApi.update(id, patch);
    },

    /** Their cows, by tag: each one a client animal of theirs, boarding here. */
    async addCattle(drop: GroupDropOff, tags: readonly string[], tagColor?: TagColor) {
      return admit(drop, tags, 0, undefined, tagColor);
    },

    /** Their cows on file from earlier years, back for this group. */
    async addReturning(drop: GroupDropOff, ids: readonly Ulid[]) {
      return admit(drop, [], 0, undefined, undefined, ids);
    },

    /**
     * This owner's cattle on file that could come back: theirs, alive and not
     * sold, and not already in this group.
     */
    returningFor(ownerId: Ulid | undefined) {
      if (ownerId === undefined) return [];
      const inGroup = new Set(groupDrops.flatMap((drop) => drop.animalIds));
      return animals.records.filter(
        (animal) =>
          animal.species === "cattle" &&
          animal.ownership === "client" &&
          animal.ownerId === ownerId &&
          !inGroup.has(animal.id) &&
          !["sold", "deceased", "processed"].includes(animal.status),
      );
    },

    /**
     * Cows off the trailer with no tag anybody could read. Each is a client
     * animal of theirs straight away, so she is penned, fed and counted, and
     * gets a stand-in name ("Butch cow 1") until her tag is put in.
     */
    async addUntagged(drop: GroupDropOff, count: number) {
      return admit(drop, [], count);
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
        // Said even when empty, so taking a colour or second tag off clears it.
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
    async arrive(animalIds: readonly Ulid[]) {
      const arriving = new Set<Ulid>();
      for (const id of animalIds) {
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
      for (const id of drop.animalIds) {
        const animal = animals.records.find((candidate) => candidate.id === id);
        if (animal?.status === "expected") await animalApi.update(id, { status: "departed" });
      }
      return dropApi.update(drop.id, { pickedUpOn: on });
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
      for (const id of drop.animalIds) {
        const animal = animals.records.find((candidate) => candidate.id === id);
        if (animal?.status === "boarding") await animalApi.update(id, { status: "departed" });
      }
      const result = await dropApi.update(drop.id, { pickedUpOn: on });
      if (group !== undefined) await keepPlanCurrent(group, withDrop({ ...drop, pickedUpOn: on }));
      return result;
    },

    async undoPickUp(drop: GroupDropOff) {
      const back = new Set<Ulid>();
      for (const id of drop.animalIds) {
        const animal = animals.records.find((candidate) => candidate.id === id);
        if (animal?.status === "departed") {
          const result = await animalApi.update(id, { status: "boarding" });
          if (result.ok) back.add(id);
        }
      }
      const result = await dropApi.update(drop.id, { pickedUpOn: undefined });
      if (group !== undefined) {
        await keepPlanCurrent(group, withDrop({ ...drop, pickedUpOn: undefined }), back);
      }
      return result;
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

    async markBred(animalId: Ulid, at: Date, notes?: string) {
      if (group === undefined) throw new Error("No group");
      // The sire and straw planned for her on her owner's drop-off.
      const plan = groupDrops
        .filter((drop) => drop.pickedUpOn === undefined)
        .flatMap((drop) => drop.cows ?? [])
        .find((entry) => entry.animalId === animalId);
      const made = await breedingApi.create({
        damId: animalId,
        method: "AI",
        date: at,
        groupId: group.id,
        ...(plan?.sireName === undefined ? {} : { sireName: plan.sireName }),
        ...(plan?.semenInventoryId === undefined
          ? {}
          : { semenInventoryId: plan.semenInventoryId }),
        ...(notes ? { notes } : {}),
      });
      if (made.ok && plan?.semenSource === "stock" && plan.semenInventoryId !== undefined) {
        // Off the tank count, never blocking the breeding (§5.2).
        const straw = straws.records.find((candidate) => candidate.id === plan.semenInventoryId);
        const drawn = straw === undefined ? undefined : drawStraw(straw, new Date());
        if (drawn?.ok) {
          const saved = await strawApi.update(drawn.item.id, {
            strawsOnHand: drawn.item.strawsOnHand,
          });
          if (saved.ok) drawnFor.current.set(made.value.id, drawn.item);
        }
      }
      return made;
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
