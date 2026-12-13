"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useState } from "react";

import {
  Button,
  Checkbox,
  Modal,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import { type CrudError, type Ulid, type Zone } from "@galaxy-farm/core";
import {
  eggLogSchema,
  flockAdjustmentSchema,
  flockSchema,
  FLOCK_PURPOSES,
  FLOCK_SPECIES,
  headCountShortfall,
  suggestedLayerFeedOn,
  type FlockPurpose,
  type EggLog,
  type Flock,
  type FlockAdjustment,
  type FlockSpecies,
} from "@galaxy-farm/module-poultry";

import { REASON_LABEL } from "@/app/(admin)/admin/chickens/flock/_components/reasons";
import { useMutations } from "@/lib/local/mutations";
import { formatDay, fromDateInput, toDateInput } from "@/lib/date-input";

/**
 * A flock's own fields, in a side panel (spec §5.4).
 *
 * Lifted out of the flock list when each flock got a page of its own: the list
 * adds flocks here, and the flock's page edits and deletes it here, so there
 * is one form and one delete for a flock rather than one per screen.
 *
 * The count is never on it. What can be typed is the count on the day the
 * flock was first written down; everything after it comes from the log.
 */

export function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

export const SPECIES_LABEL: Readonly<Record<FlockSpecies, string>> = {
  chicken: "Chickens",
  quail: "Quail",
};

export const PURPOSE_LABEL: Readonly<Record<FlockPurpose, string>> = {
  laying: "Eggs",
  meat: "Meat",
};

const PURPOSE_OPTIONS = [
  { value: "", label: "Not set" },
  ...FLOCK_PURPOSES.map((purpose) => ({ value: purpose, label: PURPOSE_LABEL[purpose] })),
];

const SPECIES_OPTIONS = FLOCK_SPECIES.map((species) => ({
  value: species,
  label: SPECIES_LABEL[species],
}));

/**
 * Where a flock can live.
 *
 * Coops first, because that is what §5.4 says a flock's zone is, but not
 * coops only: a farm that has not drawn its coop as a zone yet would be left
 * with an empty dropdown and no way to say where the birds are.
 */
export function coopOptions(zones: readonly Zone[]): { value: string; label: string }[] {
  const places = [...zones.filter((zone) => zone.active)].sort((left, right) =>
    left.type === right.type ? 0 : left.type === "coop" ? -1 : right.type === "coop" ? 1 : 0,
  );
  return places.map((zone) => ({
    value: zone.id,
    label: zone.type === "coop" ? zone.name : `${zone.name} (${zone.type})`,
  }));
}

interface Draft {
  readonly name: string;
  readonly species: FlockSpecies;
  readonly zoneId: string;
  readonly breedMix: string;
  readonly openingCount: string;
  readonly active: boolean;
  readonly notes: string;
  readonly purpose: string;
  readonly arrivedOn: string;
  readonly source: string;
  readonly received: string;
  readonly deadOnArrival: string;
  readonly layerFeedOn: string;
}

const BLANK: Draft = {
  name: "",
  species: "chicken",
  zoneId: "",
  breedMix: "",
  openingCount: "0",
  active: true,
  notes: "",
  purpose: "",
  arrivedOn: "",
  source: "",
  received: "",
  deadOnArrival: "",
  layerFeedOn: "",
};

/** A whole count from a box: blank is none, anything else not whole is a mistake. */
function countOf(value: string): number | undefined {
  return value.trim() === "" ? undefined : Number(value.trim());
}

function draftOf(flock: Flock | undefined): Draft {
  if (flock === undefined) return BLANK;
  return {
    name: flock.name,
    species: flock.species,
    zoneId: flock.zoneId ?? "",
    breedMix: flock.breedMix ?? "",
    openingCount: String(flock.openingCount),
    active: flock.active,
    notes: flock.notes ?? "",
    purpose: flock.purpose ?? "",
    arrivedOn: toDateInput(flock.arrivedOn),
    source: flock.source ?? "",
    received: flock.received === undefined ? "" : String(flock.received),
    deadOnArrival: flock.deadOnArrival === undefined ? "" : String(flock.deadOnArrival),
    layerFeedOn: toDateInput(flock.layerFeedOn),
  };
}

/**
 * The box count changed. On a new flock the count to start from follows it,
 * the live chicks, so the dead on arrival are not counted twice.
 */
function withBoxCount(draft: Draft, change: Partial<Draft>, isNew: boolean): Draft {
  const next = { ...draft, ...change };
  const received = countOf(next.received);
  const dead = countOf(next.deadOnArrival) ?? 0;
  if (!isNew || received === undefined || !Number.isInteger(received) || !Number.isInteger(dead))
    return next;
  return { ...next, openingCount: String(Math.max(0, received - dead)) };
}

export function FlockEditor({
  flock,
  adjustments,
  flocks = [],
  zones,
  eggLogs,
  propertyId,
  actorId,
  onClose,
  onDeleted,
}: {
  /** The flock being edited; absent to add a new one. */
  readonly flock?: Flock | undefined;
  readonly adjustments: readonly FlockAdjustment[];
  /** Every flock, to name the other side of a move. */
  readonly flocks?: readonly Flock[] | undefined;
  readonly zones: readonly Zone[];
  /** Only to say what a deletion would take with it (§4.5 clause 3). */
  readonly eggLogs: readonly EggLog[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
  /** After a confirmed delete — a flock's page leaves, since it has nothing to show. */
  readonly onDeleted?: (flock: Flock) => void;
}) {
  const mutations = useMutations<Flock>("flocks", "flocks", flockSchema, propertyId, actorId);
  // Deleting a flock takes its own log with it and lets go of the egg logs
  // that named it — both of which are writes to other tables.
  const logMutations = useMutations<FlockAdjustment>(
    "flockAdjustments",
    "flockAdjustments",
    flockAdjustmentSchema,
    propertyId,
    actorId,
  );
  const eggMutations = useMutations<EggLog>(
    "eggLogs",
    "eggLogs",
    eggLogSchema,
    propertyId,
    actorId,
  );

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [draft, setDraft] = useState<Draft>(() => draftOf(flock));
  const [errors, setErrors] = useState<Record<string, string>>({});

  function reportErrors(error: CrudError) {
    // §4.5 clause 2: on the field, not in a banner over the form.
    setErrors(
      error.kind === "validation"
        ? Object.fromEntries(
            error.issues.map((issue) => [
              String(issue.path[0]),
              humanizeValidationMessage(issue.message),
            ]),
          )
        : { name: "Could not save. Check the fields and try again." },
    );
  }

  async function save() {
    setErrors({});

    const text = (value: string) => (value.trim() === "" ? undefined : value.trim());
    const fields = {
      name: draft.name.trim(),
      species: draft.species,
      // Explicitly undefined rather than left out: on an edit, a field the
      // patch never mentions keeps its old value, so a coop somebody cleared
      // would come straight back.
      zoneId: draft.zoneId === "" ? undefined : (draft.zoneId as Ulid),
      breedMix: text(draft.breedMix),
      openingCount: draft.openingCount.trim() === "" ? Number.NaN : Number(draft.openingCount),
      active: draft.active,
      notes: text(draft.notes),
      purpose: draft.purpose === "" ? undefined : (draft.purpose as FlockPurpose),
      arrivedOn: fromDateInput(draft.arrivedOn),
      source: text(draft.source),
      received: countOf(draft.received),
      deadOnArrival: countOf(draft.deadOnArrival),
      // Meat birds are not switched to layer feed.
      layerFeedOn: draft.purpose === "meat" ? undefined : fromDateInput(draft.layerFeedOn),
    };

    const result =
      flock === undefined
        ? await mutations.create(fields as never)
        : await mutations.update(flock.id, fields as Partial<Flock>);

    if (!result.ok) {
      reportErrors(result.error);
      return;
    }

    show({ message: flock === undefined ? "Flock added" : "Flock saved", tone: "success" });
    onClose();
  }

  /**
   * Delete a flock, and everything that only made sense next to it.
   *
   * Typed tier: a flock is an aggregate with a history hanging off it, which is
   * the case §4.5 names for the strongest confirmation. Its adjustments
   * **cascade** — an adjustment without its flock is a number about nothing —
   * and its egg logs **detach**, because eggs collected in June were still
   * collected in June whatever became of the birds.
   */
  async function removeFlock(target: Flock) {
    // A move in or out goes with it on both sides, so neither flock keeps half of it.
    const owned = adjustments.filter(
      (entry) => entry.flockId === target.id || entry.toFlockId === target.id,
    );
    const otherName = (id: Ulid | undefined) =>
      flocks.find((one) => one.id === id)?.name ?? "the other flock";

    // Taking a move away from the other flock must not leave it short later on.
    const remaining = adjustments.filter((entry) => !owned.includes(entry));
    const shortOther = flocks.find(
      (other) =>
        other.id !== target.id &&
        owned.some((entry) => entry.flockId === other.id || entry.toFlockId === other.id) &&
        headCountShortfall(other, remaining) !== undefined &&
        headCountShortfall(other, adjustments) === undefined,
    );
    if (shortOther !== undefined) {
      show({
        message: `Deleting ${target.name} would leave ${shortOther.name} short of birds it lost or sold later. Switch ${target.name} off instead.`,
        tone: "danger",
      });
      return;
    }
    const eggs = eggLogs.filter((log) => log.flockId === target.id);

    const confirmed = await confirmDelete({
      tier: "typed",
      recordName: target.name,
      entity: "flock",
      dependents: [
        ...owned.map((entry) => ({
          entity: "Headcount entry",
          label:
            entry.reason !== "moved"
              ? `${REASON_LABEL[entry.reason]} ${entry.quantity}, ${formatDate(entry.occurredOn)}`
              : entry.flockId === target.id
                ? `Moved ${entry.quantity} to ${otherName(entry.toFlockId)}, ${formatDate(entry.occurredOn)}; ${otherName(entry.toFlockId)} loses them`
                : `Moved ${entry.quantity} in from ${otherName(entry.flockId)}, ${formatDate(entry.occurredOn)}; ${otherName(entry.flockId)} gets them back`,
          effect: "deleted" as const,
        })),
        ...eggs.map((log) => ({
          entity: "Egg log",
          label: `${log.total} on ${formatDate(log.collectedOn)}`,
          effect: "detached" as const,
        })),
      ],
      consequence:
        eggs.length === 0
          ? "The headcount history goes with it. Switching the flock off instead keeps both."
          : "The headcount history goes with it; the egg logs stay but stop saying which coop they came from. Switching the flock off instead keeps both.",
      action: "Delete",
    });

    if (!confirmed) return;

    const result = await mutations.remove(target.id);
    if (!result.ok) {
      show({ message: "Could not delete that flock", tone: "danger" });
      return;
    }

    for (const entry of owned) await logMutations.remove(entry.id, `Flock ${target.name} deleted`);
    for (const log of eggs) await eggMutations.update(log.id, { flockId: undefined });

    show({
      message: `${target.name} deleted`,
      action: {
        label: "Undo",
        // All three parts, or the undo is a lie: the flock, its log, and the
        // egg logs that were pointed back at nothing to delete it.
        onAct: () => {
          void (async () => {
            await mutations.restoreRecord(target.id);
            for (const entry of owned) await logMutations.restoreRecord(entry.id);
            for (const log of eggs) await eggMutations.update(log.id, { flockId: target.id });
          })();
        },
      },
    });
    onDeleted?.(target);
  }

  return (
    <Modal
      placement="side"
      title={flock === undefined ? "New flock" : `Edit ${flock.name}`}
      description="Quail go here too — same screen, different species."
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => void save()}>
            {flock === undefined ? "Add flock" : "Save changes"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {flock === undefined ? null : (
            // The editor closes first, so the typed confirmation is the
            // only dialog on screen rather than a second one on this.
            <Button
              variant="danger"
              className="ml-auto"
              onClick={() => {
                onClose();
                void removeFlock(flock);
              }}
            >
              Delete
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-density">
        <TextInput
          label="Name"
          required
          hint="“The big coop”, “the bantams”."
          value={draft.name}
          error={errors["name"]}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        <Select
          label="Species"
          options={SPECIES_OPTIONS}
          value={draft.species}
          error={errors["species"]}
          onChange={(event) => setDraft({ ...draft, species: event.target.value as FlockSpecies })}
        />
        <Select
          label="Coop"
          hint="Coops are listed first."
          options={[{ value: "", label: "Not set" }, ...coopOptions(zones)]}
          value={draft.zoneId}
          error={errors["zoneId"]}
          onChange={(event) => setDraft({ ...draft, zoneId: event.target.value })}
        />
        <TextInput
          label="Breed mix"
          hint="“12 ISA Browns, 6 Easter Eggers”"
          value={draft.breedMix}
          error={errors["breedMix"]}
          onChange={(event) => setDraft({ ...draft, breedMix: event.target.value })}
        />
        <Select
          label="Kept for"
          options={PURPOSE_OPTIONS}
          value={draft.purpose}
          error={errors["purpose"]}
          hint={
            draft.purpose === "meat"
              ? "A batch raised for one processing day goes under Meat birds."
              : undefined
          }
          onChange={(event) => setDraft({ ...draft, purpose: event.target.value })}
        />
        <div className="grid grid-cols-2 gap-density">
          <TextInput
            label="Arrived"
            type="date"
            value={draft.arrivedOn}
            error={errors["arrivedOn"]}
            onChange={(event) => setDraft({ ...draft, arrivedOn: event.target.value })}
          />
          <TextInput
            label="From"
            hint="Hatchery, feed store, a neighbor."
            maxLength={200}
            value={draft.source}
            error={errors["source"]}
            onChange={(event) => setDraft({ ...draft, source: event.target.value })}
          />
          <TextInput
            label="In the box"
            hint="Dead ones included."
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            numeric
            value={draft.received}
            error={errors["received"]}
            onChange={(event) =>
              setDraft(withBoxCount(draft, { received: event.target.value }, flock === undefined))
            }
          />
          <TextInput
            label="Dead on arrival"
            hint="A hatchery claim needs it."
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            numeric
            value={draft.deadOnArrival}
            error={errors["deadOnArrival"]}
            onChange={(event) =>
              setDraft(
                withBoxCount(draft, { deadOnArrival: event.target.value }, flock === undefined),
              )
            }
          />
        </div>
        {draft.purpose === "meat" ? null : (
          <TextInput
            label="Switch to layer feed on"
            type="date"
            value={draft.layerFeedOn}
            error={errors["layerFeedOn"]}
            hint={
              fromDateInput(draft.arrivedOn) === undefined
                ? "From starter or grower. A reminder comes a week before."
                : `About 18 weeks from arrival as chicks: ${formatDay(toDateInput(suggestedLayerFeedOn(fromDateInput(draft.arrivedOn) as Date)))}. Sooner if they start to lay.`
            }
            onChange={(event) => setDraft({ ...draft, layerFeedOn: event.target.value })}
          />
        )}
        <TextInput
          label="Count to start from"
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          numeric
          // The one hint worth its line: changing this is not how a
          // count is corrected, and editing it to "fix" today's number
          // would rewrite the flock's whole history.
          hint="The first count only. Changes since go in the log."
          value={draft.openingCount}
          error={errors["openingCount"]}
          onChange={(event) => setDraft({ ...draft, openingCount: event.target.value })}
        />
        <Checkbox
          label="Still in the yard"
          hint="Untick a flock that is gone. It keeps its history."
          checked={draft.active}
          onChange={(event) => setDraft({ ...draft, active: event.target.checked })}
        />
        <TextArea
          label="Notes"
          rows={3}
          value={draft.notes}
          error={errors["notes"]}
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
        />
      </div>
    </Modal>
  );
}
