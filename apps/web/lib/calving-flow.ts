"use client";

import { useCallback } from "react";

import {
  animalSchema,
  assignmentInSlot,
  encodeUlid,
  moveToZone,
  suggestedLevelAfterCalving,
  zoneAssignmentSchema,
  type Animal,
  type SafetyLevel,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import {
  calfFromCalving,
  calvingRecordSchema,
  calvingRecorded,
  cattleProfileSchema,
  pedigreeDam,
  serviceFor,
  twinFromCalving,
  weightRecordSchema,
  type BreedingRecord,
  type CalfDraft,
  type CalfVigor,
  type CalvingRecord,
  type CattleProfile,
  type ParentRef,
  type SemenInventory,
  type TwinCalf,
  type WeightRecord,
} from "@galaxy-farm/module-cattle";

import { publish } from "@/lib/events";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { humanizeValidationMessage } from "@/lib/validation-message";

/**
 * Recording a calving (spec §5.2, issue #13).
 *
 * One tap on a phone in a barn produces up to five records: the calving, the
 * calf, the calf's cattle profile with its pedigree already wired, the birth
 * weight as a `WeightRecord`, and the id written back so the flow cannot run
 * twice. Twins are the same calving with a second calf on it (CATTLE-R3), so
 * the calf's four are written once for each. Doing that as five separate things somebody remembers to do is how a
 * calf ends up in the herd with no dam and no sire, three months later, when
 * nobody can remember which bull it was.
 *
 * It lives in `apps/web` rather than in the cattle module because it composes
 * repositories, and §4.1 keeps the module pure. The *decisions* are all in the
 * module — `calfFromCalving` says what the calf is, `serviceFor` says which
 * breeding it came from — and what is here is only the order of the writes.
 *
 * **Order matters and is not arbitrary.** The calf is created before the
 * calving record is updated with its id, because the id is what makes the
 * second run a no-op. A crash between the two leaves a calving with no back
 * reference to a calf that does exist — visible on the screen as a blank Calf
 * column, and fixable. Writing the id first and crashing would leave a calving
 * pointing at an animal that was never created, which nothing can detect.
 */

/** The second calf, as the form gathers it. */
export interface TwinInput {
  readonly vigor: CalfVigor;
  readonly calfSex?: "male" | "female" | "steer" | "unknown";
  readonly birthWeightLb?: number;
  /** Blank for a customer's calf with no tag yet, and for a stillborn one. */
  readonly calfTag: string;
  readonly calfColor?: string;
}

export interface CalvingInput {
  readonly damId: Ulid;
  readonly date: Date;
  readonly calvingEase: 1 | 2 | 3 | 4 | 5;
  readonly vigor: CalfVigor;
  readonly calfSex?: "male" | "female" | "steer" | "unknown";
  readonly birthWeightLb?: number;
  readonly assisted: boolean;
  readonly assistDetail?: string;
  readonly notes?: string;
  /** What goes in the ear. `suggestedCalfTag` prefills the form field. Blank for a customer's calf with no tag yet. */
  readonly calfTag: string;
  /** A customer's calf with no tag: her color is what finds her. */
  readonly calfColor?: string;
  /** She had twins: the second calf. */
  readonly twin?: TwinInput;
}

export interface CalvingOutcome {
  readonly ok: boolean;
  readonly message: string;
  readonly calving?: CalvingRecord;
  /** The first calf made, for a caller that acts on one. */
  readonly calf?: Animal;
  /** Every calf made: none for a stillbirth, two for live twins. */
  readonly calves?: readonly Animal[];
  /** The dam's suggested level, when calving would raise it (§5.1). */
  readonly suggestedDamLevel?: SafetyLevel;
}

/**
 * The sire of the calf, resolved from the service rather than asked for.
 *
 * Three ways in, in order of how directly they name him: the bull on the
 * record, the ancestor on the record, and the straw — the tank knows whose
 * semen it is, so a breeding entered as "that cane in canister 3" still
 * pedigrees the calf.
 *
 * Returns undefined when the service names its sire only by name, which is a
 * real answer for semen this farm never held. An unresolvable sire is left off
 * the pedigree rather than guessed — a wrong sire on a registration
 * application is a real problem, and an absent one is only an incomplete tree.
 * The name stays on the breeding record either way, so whoever fills in the
 * application has it.
 */
export function sireOf(
  service: BreedingRecord | undefined,
  straws: readonly SemenInventory[] = [],
): ParentRef | undefined {
  if (service === undefined) return undefined;
  if (service.bullId !== undefined) return { kind: "animal", id: service.bullId };
  if (service.sireExternalId !== undefined) return { kind: "external", id: service.sireExternalId };

  const straw =
    service.semenInventoryId === undefined
      ? undefined
      : straws.find((entry) => entry.id === service.semenInventoryId);
  if (straw?.sireAnimalId !== undefined) return { kind: "animal", id: straw.sireAnimalId };
  if (straw?.sireExternalId !== undefined) return { kind: "external", id: straw.sireExternalId };
  return undefined;
}

/** What the twin on the record holds, from what the form gathered. */
function twinFields(twin: TwinInput): TwinCalf {
  return {
    vigor: twin.vigor,
    ...(twin.calfSex === undefined ? {} : { sex: twin.calfSex }),
    ...(twin.birthWeightLb === undefined ? {} : { birthWeightLb: twin.birthWeightLb }),
  };
}

/** A calf as the message names it. */
const calfWord = (calf: Animal): string => calf.tagNumber ?? "A calf with no tag yet";

/** What to say once the calves are in the herd. */
function calvedMessage(calving: CalvingRecord, calves: readonly Animal[]): string {
  const [first, second] = calves;
  if (first === undefined) return "Calving recorded";
  if (calving.twin === undefined) {
    return first.tagNumber === undefined
      ? "Calved. The calf is in the herd."
      : `Calved. ${first.tagNumber} is in the herd.`;
  }
  return second === undefined
    ? `Calved twins. ${calfWord(first)} is in the herd; the other was stillborn.`
    : `Calved twins. ${calfWord(first)} and ${calfWord(second)} are in the herd.`;
}

/** Whose the calf is, and who is on its papers. */
interface CalfParents {
  readonly dam: Animal | undefined;
  /** The service the calving answers: the sire, and the donor of an embryo. */
  readonly service: BreedingRecord | undefined;
}

/**
 * The writes that bring one calf into the herd: the animal, its pen, its
 * profile with the pedigree wired, and its birth weight. Used once for a
 * single calf and once more for a twin.
 */
function useCalfWrites(propertyId: Ulid, actorId: Ulid) {
  const animals = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const profiles = useMutations<CattleProfile>(
    "cattleProfiles",
    "cattleProfiles",
    cattleProfileSchema,
    propertyId,
    actorId,
  );
  const placements = useMutations<ZoneAssignment>(
    "zoneAssignments",
    "zoneAssignments",
    zoneAssignmentSchema,
    propertyId,
    actorId,
  );
  const weights = useMutations<WeightRecord>(
    "weightRecords",
    "weightRecords",
    weightRecordSchema,
    propertyId,
    actorId,
  );
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", { propertyId });
  const { records: zones } = useRecords<Zone>("zones", { propertyId });
  // The tank, so a calf out of a straw still gets its sire (§5.2).
  const { records: straws } = useRecords<SemenInventory>("semenInventory", { propertyId });

  /** The draft of one calf: the first, or the twin. */
  const draftOf = useCallback(
    (
      calving: CalvingRecord,
      which: "first" | "second",
      parents: CalfParents,
      mark: { readonly tagNumber?: string | undefined; readonly color?: string | undefined },
    ): CalfDraft | undefined => {
      const sire = sireOf(parents.service, straws);
      const context = {
        propertyId,
        // The calf belongs to whoever the dam belongs to. A client's cow
        // calves a client's calf, and §5.6's boarding invoices depend on
        // that being right from the moment it hits the ground.
        ownership: parents.dam?.ownership === "client" ? ("client" as const) : ("own" as const),
        ...(parents.dam?.ownerId === undefined ? {} : { ownerId: parents.dam.ownerId }),
        tagNumber: mark.tagNumber,
        ...(mark.color === undefined ? {} : { color: mark.color }),
      };
      const named = {
        ...(sire?.kind === "animal" ? { animalId: sire.id } : {}),
        ...(sire?.kind === "external" ? { externalId: sire.id } : {}),
      };
      return which === "first"
        ? calfFromCalving(calving, named, context)
        : twinFromCalving(calving, named, context);
    },
    [propertyId, straws],
  );

  /** Saves the calf. Undefined when the animal itself could not be created. */
  const bring = useCallback(
    async (
      calving: CalvingRecord,
      draft: CalfDraft,
      parents: CalfParents,
    ): Promise<Animal | undefined> => {
      const calf = await animals.create(draft.animal as never);
      if (!calf.ok) return undefined;

      // A calf runs with its dam, so it is born into her pen rather than
      // nowhere. Without this every calf arrives unplaced, missing from the
      // Pen Board on the one morning somebody most wants to find it — and
      // "everything on the place stands somewhere outdoors" would be a rule
      // this app broke itself, every calving.
      const indoorZoneIds = new Set(zones.filter((zone) => zone.indoor).map((zone) => zone.id));
      const damPen = assignmentInSlot(assignments, calving.damId, "outside", indoorZoneIds);
      const pen = zones.find((zone) => zone.id === damPen?.zoneId);

      if (pen !== undefined) {
        const { opened } = moveToZone(
          assignments,
          {
            id: encodeUlid(calving.date.getTime() + 1) as Ulid,
            propertyId,
            createdAt: calving.date,
            updatedAt: calving.date,
            animalId: calf.value.id,
            zoneId: pen.id,
            indoor: pen.indoor,
            // Dated to the calving, not to when the form was filled in. A calf
            // entered three days later was still in that pen for three days.
            at: calving.date,
          },
          indoorZoneIds,
        );
        if (opened !== undefined) await placements.create(opened);
      }

      const sire = sireOf(parents.service, straws);
      // The cow who calved, or the donor of an embryo (see `pedigreeDam`).
      const damId = pedigreeDam(calving.damId, parents.service);
      await profiles.create({
        animalId: calf.value.id,
        breedComposition: [],
        registrations: [],
        ...(damId === undefined ? {} : { dam: { kind: "animal", id: damId } }),
        ...(sire === undefined ? {} : { sire }),
      } as never);

      // §5.2: the birth weight is a WeightRecord in the `birth` context, not a
      // loose field, so the growth chart and the 205-day figure read one series.
      if (draft.birthWeightLb !== undefined) {
        await weights.create({
          animalId: calf.value.id,
          date: calving.date,
          weightLb: draft.birthWeightLb,
          context: "birth",
        } as never);
      }

      return calf.value;
    },
    [animals, assignments, placements, profiles, propertyId, straws, weights, zones],
  );

  return { draftOf, bring };
}

export function useRecordCalving(
  propertyId: Ulid,
  actorId: Ulid,
): (
  input: CalvingInput,
  context: {
    readonly dam: Animal | undefined;
    readonly breedings: readonly BreedingRecord[];
    /** What she has already calved, so one service cannot answer twice. */
    readonly calvings?: readonly CalvingRecord[];
  },
) => Promise<CalvingOutcome> {
  const calvings = useMutations<CalvingRecord>(
    "calvingRecords",
    "calvingRecords",
    calvingRecordSchema,
    propertyId,
    actorId,
  );
  const { draftOf, bring } = useCalfWrites(propertyId, actorId);

  return useCallback(
    async (input, context) => {
      // The calvings already on file are passed so a service that produced a
      // calf is not credited with a second one: one service, one calving.
      const service = serviceFor(context.breedings, input.damId, input.date, context.calvings);

      const created = await calvings.create({
        damId: input.damId,
        ...(service === undefined ? {} : { breedingRecordId: service.id }),
        date: input.date,
        calvingEase: input.calvingEase,
        vigor: input.vigor,
        ...(input.calfSex === undefined ? {} : { calfSex: input.calfSex }),
        ...(input.birthWeightLb === undefined ? {} : { birthWeightLb: input.birthWeightLb }),
        assisted: input.assisted,
        ...(input.assistDetail === undefined ? {} : { assistDetail: input.assistDetail }),
        ...(input.notes === undefined ? {} : { notes: input.notes }),
        ...(input.twin === undefined ? {} : { twin: twinFields(input.twin) }),
      } as never);

      if (!created.ok) {
        return {
          ok: false,
          message:
            created.error.kind === "validation"
              ? humanizeValidationMessage(
                  humanizeValidationMessage(
                    created.error.issues[0]?.message ?? "That is not valid",
                  ),
                )
              : "Could not save the calving",
        };
      }

      const calving = created.value;
      const parents: CalfParents = { dam: context.dam, service };
      const damLevel =
        context.dam === undefined
          ? {}
          : { suggestedDamLevel: suggestedLevelAfterCalving(context.dam.safetyLevel) };

      // A stillborn calf is recorded and no animal is created. It still
      // matters to the dam's history and to any decision about keeping her.
      const firstDraft = draftOf(calving, "first", parents, {
        tagNumber: input.calfTag,
        color: input.calfColor,
      });
      const secondDraft = draftOf(calving, "second", parents, {
        tagNumber: input.twin?.calfTag,
        color: input.twin?.calfColor,
      });

      const first =
        firstDraft === undefined ? undefined : await bring(calving, firstDraft, parents);
      const second =
        secondDraft === undefined ? undefined : await bring(calving, secondDraft, parents);
      const calves = [first, second].filter((calf): calf is Animal => calf !== undefined);

      // Last, and deliberately: this is what makes a second run a no-op.
      const link: Partial<CalvingRecord> = {
        ...(first === undefined ? {} : { calfAnimalId: first.id }),
        ...(second === undefined || calving.twin === undefined
          ? {}
          : { twin: { ...calving.twin, animalId: second.id } }),
      };
      const linked = calves.length === 0 ? undefined : await calvings.update(calving.id, link);
      const final = linked?.ok === true ? linked.value : { ...calving, ...link };
      await publish(calvingRecorded(final, { liveCalf: calves.length > 0 }));

      if (linked !== undefined && !linked.ok) {
        // The animal exists and the calving does not point at it. Recording
        // the calving again would make the calf twice, so it says not to.
        return {
          ok: false,
          message: NOT_LINKED,
          calving,
          ...(calves[0] === undefined ? {} : { calf: calves[0] }),
          calves,
        };
      }

      const missed =
        (firstDraft !== undefined && first === undefined) ||
        (secondDraft !== undefined && second === undefined);
      if (missed) {
        // The calving is saved and a calf is not. Say so plainly rather than
        // reporting success — a silent half-write here is a calf that exists
        // on paper and not in the app.
        return {
          ok: false,
          message:
            calves.length === 0
              ? "Calving saved, but the calf is not in the herd yet. Open the calving in the calving log to add it."
              : "Calving saved with one calf. The other is not in the herd yet. Open the calving in the calving log to add it.",
          calving: final,
          ...(calves[0] === undefined ? {} : { calf: calves[0] }),
          calves,
        };
      }

      return {
        ok: true,
        message: calvedMessage(final, calves),
        calving: final,
        ...(first === undefined ? {} : { calf: first }),
        calves,
        ...damLevel,
      };
    },
    [bring, calvings, draftOf],
  );
}

// The calving's sheet finds the animal again by its dam and birth day
// (`unmarkedCalves`) and offers to mark the calving with it, not to add it.
const NOT_LINKED =
  "The calf is in the herd, but the calving could not be marked with it. Do not record the calving again: open it in the calving log and press Mark the calving.";

/**
 * The animal for a live calf the calving already holds.
 *
 * A calving can be on file with a calf that never became an animal: the write
 * that makes it failed part way. This finishes it from the calving, so nobody
 * has to record the calving a second time to get the calf.
 */
export function useFinishCalf(
  propertyId: Ulid,
  actorId: Ulid,
): (
  calving: CalvingRecord,
  which: "first" | "second",
  mark: { readonly tagNumber: string; readonly color?: string | undefined },
  context: { readonly dam: Animal | undefined; readonly breedings: readonly BreedingRecord[] },
  /** The animal an earlier try made, when only marking the calving failed. */
  made?: Animal,
) => Promise<CalvingOutcome> {
  const calvings = useMutations<CalvingRecord>(
    "calvingRecords",
    "calvingRecords",
    calvingRecordSchema,
    propertyId,
    actorId,
  );
  const { draftOf, bring } = useCalfWrites(propertyId, actorId);

  return useCallback(
    async (calving, which, mark, context, made) => {
      const twin = calving.twin;
      if (which === "second" && twin === undefined) {
        return { ok: false, message: "This calving has no second calf." };
      }
      if ((which === "first" ? calving.calfAnimalId : twin?.animalId) !== undefined) {
        return { ok: false, message: "That calf is already in the herd." };
      }

      const parents: CalfParents = {
        dam: context.dam,
        // The service this calving answers, not whichever is nearest today.
        service: context.breedings.find((record) => record.id === calving.breedingRecordId),
      };
      // Made on an earlier try: it is marked on the calving, never made twice.
      let calf = made;
      if (calf === undefined) {
        const draft = draftOf(calving, which, parents, mark);
        if (draft === undefined) {
          return { ok: false, message: "A calf born dead is not added to the herd." };
        }
        calf = await bring(calving, draft, parents);
        if (calf === undefined) {
          return { ok: false, message: "The calf could not be added. Try again.", calving };
        }
      }

      const linked = await calvings.update(
        calving.id,
        (which === "first" || twin === undefined
          ? { calfAnimalId: calf.id }
          : { twin: { ...twin, animalId: calf.id } }) as Partial<CalvingRecord>,
      );
      if (!linked.ok) return { ok: false, message: NOT_LINKED, calving, calf, calves: [calf] };

      return {
        ok: true,
        message:
          calf.tagNumber === undefined
            ? `The ${which === "first" ? "calf" : "second calf"} is in the herd.`
            : `${calf.tagNumber} is in the herd.`,
        calving: linked.value,
        calf,
        calves: [calf],
      };
    },
    [bring, calvings, draftOf],
  );
}

/**
 * A second calf on a calving already on file.
 *
 * The first calf is written down from the barn, and the twin arrives half an
 * hour later. The calving is the same one, so the calf is added to it: no
 * second calving, and the same service answered.
 */
export function useAddSecondCalf(
  propertyId: Ulid,
  actorId: Ulid,
): (
  calving: CalvingRecord,
  twin: TwinInput,
  context: { readonly dam: Animal | undefined; readonly breedings: readonly BreedingRecord[] },
) => Promise<CalvingOutcome> {
  const calvings = useMutations<CalvingRecord>(
    "calvingRecords",
    "calvingRecords",
    calvingRecordSchema,
    propertyId,
    actorId,
  );
  const finish = useFinishCalf(propertyId, actorId);

  return useCallback(
    async (calving, twin, context) => {
      if (calving.twin !== undefined) {
        return { ok: false, message: "This calving already has a second calf." };
      }

      const saved = await calvings.update(calving.id, {
        twin: twinFields(twin),
      } as Partial<CalvingRecord>);
      if (!saved.ok) {
        return {
          ok: false,
          message:
            saved.error.kind === "validation"
              ? humanizeValidationMessage(saved.error.issues[0]?.message ?? "That is not valid")
              : "Could not save the second calf",
        };
      }

      // Born dead: it is on the calving, and there is no animal to make.
      if (twin.vigor === "stillborn") {
        return { ok: true, message: "Second calf recorded", calving: saved.value, calves: [] };
      }

      const added = await finish(
        saved.value,
        "second",
        { tagNumber: twin.calfTag, color: twin.calfColor },
        context,
      );
      if (added.ok || added.calf !== undefined) return added;
      return {
        ok: false,
        message:
          "Second calf saved, but it is not in the herd yet. Open the calving again to add it.",
        calving: saved.value,
      };
    },
    [calvings, finish],
  );
}
