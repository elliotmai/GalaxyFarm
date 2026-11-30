"use client";

import { useMemo } from "react";

import {
  animalSchema,
  contactSchema,
  feedingPlanSchema,
  type Animal,
  type Contact,
  type FeedingPlan,
  type SafetyLevel,
  type TimeOfDay,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import {
  breedingGroupSchema,
  breedingRecordSchema,
  currentGroup,
  groupDropOffSchema,
  heatRecordSchema,
  LBS_PER_HEAD,
  protocolStepLogSchema,
  type BreedingGroup,
  type BreedingRecord,
  type CalvingRecord,
  type GroupDropOff,
  type GroupFacts,
  type HeatRecord,
  type ProtocolStepKey,
  type ProtocolStepLog,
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

  /** The client cows of the group, for its feeding plan. */
  const clientIds = (drops: readonly GroupDropOff[]) => [
    ...new Set(
      drops.filter((drop) => drop.pickedUpOn === undefined).flatMap((drop) => drop.animalIds),
    ),
  ];

  async function keepPlanCurrent(target: BreedingGroup, drops: readonly GroupDropOff[]) {
    const current = plans.records.find((candidate) => candidate.id === target.feedingPlanId);
    if (current === undefined) return;
    const ids = clientIds(drops);
    // A plan needs someone to feed: with everybody gone home it rests, and
    // wakes again when cattle are added.
    await planApi.update(
      current.id,
      ids.length === 0 ? { active: false } : { animalIds: ids, active: true },
    );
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
    }) {
      if (group === undefined) throw new Error("No group");
      let ownerId = input.ownerId;
      if (ownerId === undefined) {
        const made = await contactApi.create({
          name: input.ownerName.trim(),
          tags: ["customer"],
          phones: input.phone ? [{ label: "Mobile", number: input.phone.trim() }] : [],
          emails: [],
        });
        if (!made.ok) return made;
        ownerId = made.value.id;
      }
      return dropApi.create({
        groupId: group.id,
        ownerId,
        droppedOffOn: input.droppedOffOn,
        ...(input.pickUpOn === undefined ? {} : { pickUpOn: input.pickUpOn }),
        animalIds: [],
      });
    },

    async updateDropOff(id: Ulid, patch: Partial<GroupDropOff>) {
      return dropApi.update(id, patch);
    },

    /** Their cows, by tag: each one a client animal of theirs, boarding here. */
    async addCattle(drop: GroupDropOff, tags: readonly string[]) {
      const made: Ulid[] = [];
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
          if (!drop.animalIds.includes(known.id)) made.push(known.id);
          continue;
        }
        const result = await animalApi.create({
          species: "cattle",
          tagNumber: tag,
          sex: "female",
          dobIsEstimate: true,
          status: "boarding",
          ownership: "client",
          ownerId: drop.ownerId,
          safetyLevel: 1 as SafetyLevel,
          photoKeys: [],
        });
        if (result.ok) made.push(result.value.id);
      }
      const animalIds = [...drop.animalIds, ...made];
      await dropApi.update(drop.id, { animalIds });
      if (group !== undefined) {
        await keepPlanCurrent(
          group,
          groupDrops.map((candidate) =>
            candidate.id === drop.id ? { ...candidate, animalIds } : candidate,
          ),
        );
      }
      return made.length;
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
      for (const id of drop.animalIds) {
        const animal = animals.records.find((candidate) => candidate.id === id);
        if (animal?.status === "departed") await animalApi.update(id, { status: "boarding" });
      }
      const result = await dropApi.update(drop.id, { pickedUpOn: undefined });
      if (group !== undefined) {
        await keepPlanCurrent(group, withDrop({ ...drop, pickedUpOn: undefined }));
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
      return breedingApi.create({
        damId: animalId,
        method: "AI",
        date: at,
        groupId: group.id,
        ...(notes ? { notes } : {}),
      });
    },

    async undoBred(id: Ulid) {
      // crud-guard: allow-unconfirmed — the Undo on the toast for a breeding just marked.
      return breedingApi.remove(id, "Undone");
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
