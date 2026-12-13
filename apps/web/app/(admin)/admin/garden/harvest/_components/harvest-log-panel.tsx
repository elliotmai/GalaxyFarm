"use client";

import Link from "next/link";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { todayInput } from "@/lib/date-input";
import { useState } from "react";
import { CaretRight } from "@phosphor-icons/react/dist/ssr";

import {
  Button,
  Callout,
  EmptyState,
  Modal,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
  buttonClass,
} from "@galaxy-farm/ui";
import type { CrudError, Ulid } from "@galaxy-farm/core";
import {
  type Bed,
  type Crop,
  type GardenCareLog,
  harvestHold,
  type HarvestHold,
  type HarvestLog,
  harvestLogSchema,
  type Planting,
  plantingSchema,
  type PreservationLog,
  preservationLogSchema,
  totalHarvest,
  type Variety,
} from "@galaxy-farm/module-garden";

import {
  HARVEST_UNIT_OPTIONS,
  dateFromInput,
  dateInputValue,
  formatDate,
  holdSource,
  optionalNumber,
  optionalText,
  quantityLabel,
} from "@/app/(admin)/admin/garden/_components/labels";
import { AddAction, LandRow, RowList } from "@/app/(admin)/admin/pastures/_components/land-kit";
import { byId, varietyLabel } from "@/lib/garden";
import { useMutations } from "@/lib/local/mutations";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * What came off, entry by entry (spec §5.5).
 *
 * A row per picking rather than a running total per planting, for §4.5's
 * reason: the total is derived from the log and the log carries the CRUD. It
 * also happens to be the only shape that answers the question worth asking —
 * "how long did it keep giving" is a question about dates, and a single total
 * has none.
 *
 * Units are per entry and are never added across. Six pounds and four bunches
 * is not ten of anything, and `totalHarvest` returns a map for exactly that
 * reason.
 */

interface Draft {
  readonly plantingId: string;
  readonly harvestedOn: string;
  readonly quantity: string;
  readonly unit: HarvestLog["unit"];
  readonly notes: string;
}

/** The warning a picking inside a pre-harvest interval gets (GARDEN-R7). */
function HoldWarning({ hold }: { readonly hold: HarvestHold | undefined }) {
  if (hold === undefined) return null;
  const days = hold.entry.preHarvestDays ?? 0;
  return (
    <Callout tone="danger" title="Inside a pre-harvest interval">
      <p>
        {holdSource(hold.entry)}, with {days} day{days === 1 ? "" : "s"} before harvest. Picking is
        allowed from {formatDate(hold.allowedFrom)}.
      </p>
      <p className="mt-1">This picking can still be saved.</p>
    </Callout>
  );
}

export function HarvestLogPanel({
  harvests,
  pantry,
  care,
  plantings,
  beds,
  varieties,
  crops,
  loading,
  propertyId,
  actorId,
  onPreserve,
}: {
  readonly harvests: readonly HarvestLog[];
  readonly pantry: readonly PreservationLog[];
  /** The sprays and manure that may be holding a picking back (GARDEN-R7). */
  readonly care: readonly GardenCareLog[];
  readonly plantings: readonly Planting[];
  readonly beds: readonly Bed[];
  readonly varieties: readonly Variety[];
  readonly crops: readonly Crop[];
  readonly loading: boolean;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** Off to the pantry — with this picking chosen as the source, when there is one. */
  readonly onPreserve: (from?: HarvestLog) => void;
}) {
  const plantingApi = useMutations<Planting>(
    "plantings",
    "plantings",
    plantingSchema,
    propertyId,
    actorId,
  );
  const api = useMutations<HarvestLog>(
    "harvestLogs",
    "harvestLogs",
    harvestLogSchema,
    propertyId,
    actorId,
  );
  // Deleting a harvest lets go of the jars that named it — a write to the
  // pantry table.
  const pantryApi = useMutations<PreservationLog>(
    "preservationLogs",
    "preservationLogs",
    preservationLogSchema,
    propertyId,
    actorId,
  );

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [editing, setEditing] = useState<HarvestLog | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const plantingLabel = (id: Ulid) => {
    const planting = byId(plantings).get(id);
    if (planting === undefined) return "A planting that has been deleted";
    const variety = byId(varieties).get(planting.varietyId);
    const bed = planting.bedId === undefined ? undefined : byId(beds).get(planting.bedId)?.name;
    return `${varietyLabel(variety, crops)}${bed === undefined ? "" : ` · ${bed}`}`;
  };

  /**
   * The pre-harvest interval a draft's picking falls inside, if it does.
   * It warns and never blocks: whoever picked it knows something the log
   * does not, and a picking that happened is still a picking.
   */
  function holdFor(source: Draft): HarvestHold | undefined {
    const planting = byId(plantings).get(source.plantingId as Ulid);
    const day = dateFromInput(source.harvestedOn);
    if (planting === undefined || day === undefined || Number.isNaN(day.getTime())) {
      return undefined;
    }
    return harvestHold(planting, care, day);
  }

  /** What was put by from each picking, gathered once rather than per row. */
  const jarsByHarvest = new Map<Ulid, PreservationLog[]>();
  for (const entry of pantry) {
    if (entry.harvestLogId === undefined) continue;
    const list = jarsByHarvest.get(entry.harvestLogId) ?? [];
    list.push(entry);
    jarsByHarvest.set(entry.harvestLogId, list);
  }

  /**
   * What can still be picked from.
   *
   * Everything but planned and failed. A finished planting stays on the list
   * because the last picking is often recorded after somebody has already
   * pulled the plants and marked it finished.
   */
  const pickable = plantings.filter(
    (planting) => planting.status !== "planned" && planting.status !== "failed",
  );

  /**
   * The picker's options: what can be picked from, plus whatever the entry
   * being edited already names. A picking recorded against a planting since
   * marked failed must still show its own planting, or opening it to fix a
   * typo would quietly offer to move it.
   */
  const fromOptions = (current: string) => [
    { value: "", label: "Pick one" },
    ...pickable.map((planting) => ({ value: planting.id, label: plantingLabel(planting.id) })),
    ...(current === "" || pickable.some((planting) => planting.id === current)
      ? []
      : [{ value: current, label: plantingLabel(current as Ulid) }]),
  ];

  function startCreate() {
    setEditing(undefined);
    setDraft({
      plantingId: pickable[0]?.id ?? "",
      harvestedOn: todayInput(),
      quantity: "",
      unit: "lb",
      notes: "",
    });
    setErrors({});
  }

  function startEdit(log: HarvestLog) {
    setEditing(log);
    setDraft({
      plantingId: log.plantingId,
      harvestedOn: dateInputValue(log.harvestedOn),
      quantity: log.quantity === undefined ? "" : String(log.quantity),
      unit: log.unit,
      notes: log.notes ?? "",
    });
    setErrors({});
  }

  function reportErrors(error: CrudError) {
    setErrors(
      error.kind === "validation"
        ? Object.fromEntries(
            error.issues.map((issue) => [
              String(issue.path[0]),
              humanizeValidationMessage(issue.message),
            ]),
          )
        : { plantingId: "Could not save. Check the fields and try again." },
    );
  }

  async function save() {
    if (draft === undefined) return;
    setErrors({});

    // The day decides whether a spray still holds it, so a blank is refused
    // and not quietly read as today.
    const harvestedOn = dateFromInput(draft.harvestedOn);
    if (harvestedOn === undefined) {
      setErrors({ harvestedOn: "Pick the day it was picked." });
      return;
    }

    const fields = {
      plantingId: draft.plantingId as Ulid,
      harvestedOn,
      // Optional: a basket nobody weighed is still a picking worth dating.
      quantity: optionalNumber(draft.quantity),
      unit: draft.unit,
      notes: optionalText(draft.notes),
    };

    const result =
      editing === undefined
        ? await api.create(fields as never)
        : await api.update(editing.id, fields as Partial<HarvestLog>);

    if (!result.ok) {
      reportErrors(result.error);
      return;
    }

    // The first picking moves a growing planting on to harvesting, so its
    // status stays true without a second trip to another screen.
    const picked = byId(plantings).get(fields.plantingId);
    if (editing === undefined && picked?.status === "growing") {
      await plantingApi.update(picked.id, { status: "harvesting" } as Partial<Planting>);
    }

    show({
      message: editing === undefined ? "Harvest recorded" : "Harvest saved",
      tone: "success",
    });
    setDraft(undefined);
    setEditing(undefined);
  }

  /**
   * Delete one picking.
   *
   * Jars that point at it **detach** rather than cascade: six quarts of salsa
   * on a shelf are six quarts of salsa whatever happened to the log entry
   * saying where the tomatoes came from. They lose the link and keep the jars.
   */
  async function remove(log: HarvestLog) {
    const jars = jarsByHarvest.get(log.id) ?? [];
    const label = `${quantityLabel(log.quantity, log.unit, "A picking")} of ${plantingLabel(log.plantingId)}`;

    const confirmed = await confirmDelete({
      tier: jars.length > 0 ? "elevated" : "standard",
      recordName: label,
      entity: "harvest entry",
      dependents: jars.map((entry) => ({
        entity: "Pantry",
        label: `${entry.label} — ${quantityLabel(entry.quantity, entry.unit)}`,
        effect: "detached" as const,
      })),
      consequence:
        jars.length === 0
          ? "Nothing in the pantry points at it."
          : "The jars stay on the shelf; they stop saying which picking they came from.",
      action: "Delete",
    });
    if (!confirmed) return;

    const result = await api.remove(log.id, "Harvest entry removed");
    if (!result.ok) {
      show({ message: "Could not delete that entry", tone: "danger" });
      return;
    }

    // Together rather than one after another: each is a local write, and
    // nothing about one depends on the last.
    await Promise.all(jars.map((entry) => pantryApi.update(entry.id, { harvestLogId: undefined })));

    show({
      message: "Harvest entry deleted",
      action: {
        label: "Undo",
        onAct: () => {
          void (async () => {
            await api.restoreRecord(log.id);
            await Promise.all(
              jars.map((entry) => pantryApi.update(entry.id, { harvestLogId: log.id })),
            );
          })();
        },
      },
    });
  }

  if (loading) return <RecordsWait label="Loading the harvest log…" />;

  /** What each planting has given in total, for the summary under the list. */
  // One pass over the log, grouped, rather than a scan of it per planting.
  const pickedFrom = new Map<Ulid, HarvestLog[]>();
  for (const log of harvests) {
    const list = pickedFrom.get(log.plantingId) ?? [];
    list.push(log);
    pickedFrom.set(log.plantingId, list);
  }
  const yields = pickable
    .map((planting) => ({
      planting,
      totals: totalHarvest(pickedFrom.get(planting.id) ?? [], planting.id),
    }))
    .filter((row) => row.totals.size > 0)
    .sort((left, right) =>
      plantingLabel(left.planting.id).localeCompare(plantingLabel(right.planting.id)),
    );

  /** The one line: when, how much, what it became, anything noted. */
  function lineFor(log: HarvestLog): string {
    const jars = jarsByHarvest.get(log.id) ?? [];
    return [
      formatDate(log.harvestedOn),
      quantityLabel(log.quantity, log.unit, "not weighed"),
      jars.length === 0 ? undefined : `put by: ${jars.map((entry) => entry.label).join(", ")}`,
      log.notes,
    ]
      .filter((part) => part !== undefined)
      .join(" · ");
  }

  return (
    // One entry per picking — a log rather than a total, because the dates
    // are what tell you how long a variety kept giving.
    <div className="flex flex-col gap-density">
      {pickable.length === 0 ? (
        <EmptyState
          title="Nothing to harvest from"
          detail="A harvest is a harvest of a planting. Record what is in the ground first."
          action={
            <Link href="/admin/garden/plantings" className={buttonClass("secondary")}>
              Open Plantings
            </Link>
          }
        />
      ) : harvests.length === 0 ? (
        <EmptyState
          title="Nothing picked yet"
          detail="Record what comes off as it comes off — a weight and a date is enough."
          action={
            <Button variant="primary" onClick={startCreate}>
              Record the first harvest
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-density">
            <button
              type="button"
              onClick={() => onPreserve()}
              className="inline-flex min-h-target items-center text-sm font-semibold text-action underline-offset-2 hover:underline"
            >
              Put some of it by
            </button>
            <AddAction label="Record harvest" onClick={startCreate} />
          </div>

          <RowList label="Harvest log">
            {[...harvests]
              .sort((left, right) => right.harvestedOn.getTime() - left.harvestedOn.getTime())
              .map((log) => (
                <LandRow
                  key={log.id}
                  title={plantingLabel(log.plantingId)}
                  openLabel={`Edit ${quantityLabel(log.quantity, log.unit, "a picking")} of ${plantingLabel(log.plantingId)}, ${formatDate(log.harvestedOn)}`}
                  line={lineFor(log)}
                  onOpen={() => startEdit(log)}
                />
              ))}
          </RowList>

          {/* Totals per planting, folded: read at the end of a season, not
              every time somebody records a picking. Units never add across. */}
          {yields.length === 0 ? null : (
            <details className="group text-sm">
              <summary className="inline-flex min-h-target cursor-pointer list-none items-center gap-1 font-semibold text-action [&::-webkit-details-marker]:hidden">
                Totals by planting
                <CaretRight
                  aria-hidden="true"
                  size={16}
                  className="transition-transform group-open:rotate-90"
                />
              </summary>
              <ul className="flex flex-col gap-1 pt-1 text-muted">
                {yields.map(({ planting, totals }) => (
                  <li key={planting.id}>
                    <span className="font-medium text-ink">{plantingLabel(planting.id)}</span> ·{" "}
                    {[...totals.entries()]
                      .map(([unit, amount]) => quantityLabel(amount, unit))
                      .join(", ")}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {draft === undefined ? null : (
        <Modal
          key={editing?.id ?? "new"}
          placement="side"
          title={editing === undefined ? "Record a harvest" : "Edit harvest entry"}
          onClose={() => setDraft(undefined)}
          footer={
            <>
              <Button variant="primary" onClick={() => void save()}>
                {editing === undefined ? "Record it" : "Save changes"}
              </Button>
              <Button onClick={() => setDraft(undefined)}>Cancel</Button>
              {editing === undefined ? null : (
                // From the picking straight to a pantry batch that names it,
                // rather than to an empty form and a dropdown of every harvest.
                <Button
                  variant="ghost"
                  onClick={() => {
                    const log = editing;
                    setDraft(undefined);
                    setEditing(undefined);
                    onPreserve(log);
                  }}
                >
                  Put some by
                </Button>
              )}
              {editing === undefined ? null : (
                <Button
                  variant="danger"
                  className="ml-auto"
                  onClick={() => {
                    const log = editing;
                    setDraft(undefined);
                    setEditing(undefined);
                    void remove(log);
                  }}
                >
                  Delete
                </Button>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-density">
            <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">
              <Select
                label="From"
                required
                options={fromOptions(draft.plantingId)}
                value={draft.plantingId}
                error={errors["plantingId"]}
                onChange={(event) => setDraft({ ...draft, plantingId: event.target.value })}
              />
              <TextInput
                label="Picked on"
                type="date"
                required
                value={draft.harvestedOn}
                error={errors["harvestedOn"]}
                onChange={(event) => setDraft({ ...draft, harvestedOn: event.target.value })}
              />
              <TextInput
                label="How much"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                numeric
                hint="Optional — leave it blank if nobody weighed it."
                value={draft.quantity}
                error={errors["quantity"]}
                onChange={(event) => setDraft({ ...draft, quantity: event.target.value })}
              />
              <Select
                label="Unit"
                hint="What you measured in. Units are never added together."
                options={HARVEST_UNIT_OPTIONS}
                value={draft.unit}
                error={errors["unit"]}
                onChange={(event) =>
                  setDraft({ ...draft, unit: event.target.value as HarvestLog["unit"] })
                }
              />
            </div>

            <HoldWarning hold={holdFor(draft)} />

            <TextArea
              label="Notes"
              rows={3}
              placeholder="Size, quality, whether it split"
              value={draft.notes}
              error={errors["notes"]}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
