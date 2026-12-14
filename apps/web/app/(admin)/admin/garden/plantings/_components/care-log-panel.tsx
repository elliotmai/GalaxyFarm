"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { todayInput } from "@/lib/date-input";
import { useRef, useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
  useHashTab,
} from "@galaxy-farm/ui";
import type { CrudError, Ulid } from "@galaxy-farm/core";
import {
  gardenCareLogSchema,
  harvestAllowedFrom,
  type Bed,
  type Crop,
  type GardenCareAction,
  type GardenCareLog,
  type Planting,
  type Variety,
} from "@galaxy-farm/module-garden";

import {
  CARE_ACTION_LABEL,
  CARE_ACTION_OPTIONS,
  NO_INTERVAL,
  dateFromInput,
  dateInputValue,
  formatDate,
  intervalLine,
  optionalNumber,
  optionalText,
} from "@/app/(admin)/admin/garden/_components/labels";
import {
  AddAction,
  ChipGroup,
  FilteredLine,
  LandRow,
  RowList,
  FILTER_BAR_CHIPS_CLASS,
  FILTER_BAR_CLASS,
} from "@/app/(admin)/admin/pastures/_components/land-kit";
import { byId, varietyLabel } from "@/lib/garden";
import { useMutations } from "@/lib/local/mutations";
import { takenLine, useShelf } from "@/lib/shelf";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * What was done, and to what (spec §5.5).
 *
 * An entry names a bed **or** a planting, and the domain refuses one that
 * names neither. The two are genuinely different facts: amending a bed is
 * something done to the ground and outlives whatever is in it, while spraying
 * for hornworms is something done to the tomatoes and is meaningless once they
 * are pulled. Forcing everything onto the bed would lose which planting was
 * treated; forcing everything onto a planting would leave nowhere to record
 * the compost that went in before anything was planted at all.
 *
 * A planting entry is filed against its bed as well, so a bed's history is
 * complete either way.
 */

interface Draft {
  readonly target: string;
  readonly action: GardenCareAction;
  readonly performedOn: string;
  readonly product: string;
  readonly rate: string;
  readonly preHarvestDays: string;
  readonly notes: string;
  /** The shelf item it came from, and how much went on (GARDEN-R7, build step 16). */
  readonly shelfItemId: string;
  readonly used: string;
}

/** The picker holds both kinds, prefixed, because they are one question. */
const BED = "bed:";
const PLANTING = "planting:";

/** The day the form's own figures allow picking again, while they make sense. */
function allowedFrom(draft: Draft): Date | undefined {
  if (NO_INTERVAL.has(draft.action)) return undefined;
  const days = optionalNumber(draft.preHarvestDays);
  const on = dateFromInput(draft.performedOn);
  if (days === undefined || !Number.isInteger(days) || days < 0) return undefined;
  if (on === undefined || Number.isNaN(on.getTime())) return undefined;
  return harvestAllowedFrom({ performedOn: on, preHarvestDays: days });
}

export function CareLogPanel({
  care,
  beds,
  plantings,
  varieties,
  crops,
  loading,
  propertyId,
  actorId,
  startForBedId,
}: {
  readonly care: readonly GardenCareLog[];
  readonly beds: readonly Bed[];
  readonly plantings: readonly Planting[];
  readonly varieties: readonly Variety[];
  readonly crops: readonly Crop[];
  readonly loading: boolean;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** A bed's page handing over "Spray or manure": the form opens on that bed. */
  readonly startForBedId?: Ulid | undefined;
}) {
  const api = useMutations<GardenCareLog>(
    "gardenCareLogs",
    "gardenCareLogs",
    gardenCareLogSchema,
    propertyId,
    actorId,
  );

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [editing, setEditing] = useState<GardenCareLog | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>(() =>
    startForBedId === undefined
      ? undefined
      : {
          target: `${BED}${startForBedId}`,
          // A product with a label is why they came: the one-tap buttons on
          // the bed already cover water and weeds.
          action: "pest_treatment",
          performedOn: todayInput(),
          product: "",
          rate: "",
          preHarvestDays: "",
          notes: "",
          shelfItemId: "",
          used: "",
        },
  );
  const shelf = useShelf(propertyId, actorId);
  const shelfOptions = shelf.options(["sprays", "pasture_seed_chem"], { only: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  // One save at a time: a second tap mid-write would take from the shelf twice.
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);

  const bedName = (id: Ulid | undefined) =>
    id === undefined ? undefined : byId(beds).get(id)?.name;

  const plantingName = (id: Ulid | undefined) => {
    if (id === undefined) return undefined;
    const planting = byId(plantings).get(id);
    if (planting === undefined) return undefined;
    const variety = byId(varieties).get(planting.varietyId);
    return `${varietyLabel(variety, crops)} in ${bedName(planting.bedId) ?? "a bed"}`;
  };

  const targetLabel = (entry: GardenCareLog) =>
    plantingName(entry.plantingId) ?? bedName(entry.bedId) ?? "Something that has been deleted";

  /**
   * The bed or planting an entry can name: what is in use, plus whatever the
   * entry being edited already names. Spraying a planting that has since been
   * pulled is still a fact about that planting, and opening the entry must
   * show it rather than whatever happens to be first in the list.
   */
  const optionsFor = (current: string) =>
    current === "" || options.some((option) => option.value === current)
      ? options
      : [
          ...options,
          {
            value: current,
            label: current.startsWith(PLANTING)
              ? `${plantingName(current.slice(PLANTING.length) as Ulid) ?? "A planting"} (finished)`
              : `${bedName(current.slice(BED.length) as Ulid) ?? "A bed"} (switched off)`,
          },
        ];

  const options = [
    { value: "", label: "Pick one" },
    ...beds
      .filter((bed) => bed.active)
      .map((bed) => ({ value: `${BED}${bed.id}`, label: `${bed.name} (the bed itself)` })),
    ...plantings
      .filter((planting) => planting.status !== "finished" && planting.status !== "failed")
      .map((planting) => ({
        value: `${PLANTING}${planting.id}`,
        label: plantingName(planting.id) ?? "A planting",
      })),
  ];

  function startCreate() {
    setEditing(undefined);
    setDraft({
      target: "",
      action: "water",
      performedOn: todayInput(),
      product: "",
      rate: "",
      preHarvestDays: "",
      notes: "",
      shelfItemId: "",
      used: "",
    });
    setErrors({});
  }

  function startEdit(entry: GardenCareLog) {
    setEditing(entry);
    setDraft({
      target:
        entry.plantingId !== undefined
          ? `${PLANTING}${entry.plantingId}`
          : entry.bedId !== undefined
            ? `${BED}${entry.bedId}`
            : "",
      action: entry.action,
      performedOn: dateInputValue(entry.performedOn),
      product: entry.product ?? "",
      rate: entry.rate ?? "",
      preHarvestDays: entry.preHarvestDays === undefined ? "" : String(entry.preHarvestDays),
      notes: entry.notes ?? "",
      shelfItemId: "",
      used: "",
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
        : { bedId: "Could not save. Check the fields and try again." },
    );
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await write();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function write() {
    if (draft === undefined) return;
    setErrors({});

    const isPlanting = draft.target.startsWith(PLANTING);
    const id = draft.target.slice(draft.target.indexOf(":") + 1) as Ulid;
    const planting = isPlanting ? byId(plantings).get(id) : undefined;

    // The day starts the pre-harvest interval, so a blank is refused and
    // not quietly read as today.
    const performedOn = dateFromInput(draft.performedOn);
    if (performedOn === undefined) {
      setErrors({ performedOn: "Pick the day it was done." });
      return;
    }
    // How much came off the shelf: optional, but if said it must be there.
    const takes =
      // Water and weeding take nothing; a pick made before the action changed is dropped.
      NO_INTERVAL.has(draft.action) || draft.shelfItemId === "" || draft.used.trim() === ""
        ? []
        : [{ itemId: draft.shelfItemId, quantity: draft.used }];
    const short = shelf.refusal(takes);
    if (short !== undefined) {
      setErrors({ used: short });
      return;
    }

    const fields = {
      // A planting entry carries its bed too, so "what has this bed had done
      // to it" is one query rather than a join the caller has to remember.
      bedId: isPlanting ? planting?.bedId : draft.target === "" ? undefined : id,
      plantingId: isPlanting ? id : undefined,
      action: draft.action,
      performedOn,
      product: optionalText(draft.product),
      // Water and weeding put nothing on the crop: a figure typed before the
      // action was changed must not go on holding the harvest.
      rate: NO_INTERVAL.has(draft.action) ? undefined : optionalText(draft.rate),
      preHarvestDays: NO_INTERVAL.has(draft.action)
        ? undefined
        : optionalNumber(draft.preHarvestDays),
      notes: optionalText(draft.notes),
    };

    const result =
      editing === undefined
        ? await api.create(fields as never)
        : await api.update(editing.id, fields as Partial<GardenCareLog>);

    if (!result.ok) {
      reportErrors(result.error);
      return;
    }

    const took =
      takes.length === 0
        ? { written: [], failed: [] }
        : await shelf.take(
            takes,
            result.value.id,
            performedOn,
            `Garden: ${optionalText(draft.product) ?? "care"}`,
          );
    show({
      message: [
        editing === undefined ? "Care recorded" : "Entry saved",
        took.written.length === 0 ? undefined : "taken off the shelf",
        took.failed.length === 0
          ? undefined
          : "the amount did not come off the shelf, record it on Supplies",
      ]
        .filter(Boolean)
        .join(", "),
      tone: took.failed.length === 0 ? "success" : "danger",
    });
    setDraft(undefined);
    setEditing(undefined);
  }

  /** Standard tier: a log entry with nothing hanging off it (§4.5). */
  async function remove(entry: GardenCareLog) {
    const label = `${CARE_ACTION_LABEL[entry.action]} — ${targetLabel(entry)}`;

    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: label,
      entity: "care entry",
      dependents:
        shelf.takenFor(entry.id).length === 0
          ? []
          : [
              {
                entity: "What it took from the shelf",
                label: "put back",
                effect: "deleted" as const,
              },
            ],
      consequence:
        shelf.takenFor(entry.id).length === 0
          ? "Nothing else points at it."
          : "What it took goes back on the shelf.",
      action: "Delete",
    });
    if (!confirmed) return;

    const result = await api.remove(entry.id, "Care entry removed");
    if (!result.ok) {
      show({ message: "Could not delete that entry", tone: "danger" });
      return;
    }
    const { returned, failed } = await shelf.putBack(entry.id, "Its garden entry was deleted");

    show({
      message:
        failed === 0
          ? "Care entry deleted"
          : "Care entry deleted, but what it took did not go back on the shelf, correct the count on Supplies",
      ...(failed === 0 ? {} : { tone: "danger" as const }),
      action: {
        label: "Undo",
        onAct: () => {
          void api.restoreRecord(entry.id);
          void shelf.restore(returned);
        },
      },
    });
  }

  const [filter, setFilter] = useHashTab<string>(
    "care",
    ["", ...CARE_ACTION_OPTIONS.map((option) => option.value)],
    "",
  );

  if (loading) return <RecordsWait label="Loading the care log…" />;

  // Only the actions that have actually been recorded, so the row of chips is
  // this garden's habits rather than every verb the schema knows.
  const used = CARE_ACTION_OPTIONS.filter((option) =>
    care.some((entry) => entry.action === option.value),
  );
  const chips = [
    { key: "", label: "All", count: care.length },
    ...used.map((option) => ({
      key: option.value,
      label: option.label,
      count: care.filter((entry) => entry.action === option.value).length,
    })),
  ];
  const shown = [...care]
    .filter((entry) => filter === "" || entry.action === filter)
    .sort((left, right) => right.performedOn.getTime() - left.performedOn.getTime());

  return (
    <div className="flex flex-col gap-density">
      {/* Against a bed when it is the ground being treated, against a
          planting when it is the crop. */}
      {care.length === 0 ? (
        <EmptyState
          title="Nothing recorded yet"
          detail="What went on the beds and when. The product is what makes it worth keeping — next year's question is which one worked."
          action={
            <Button
              variant="primary"
              onClick={startCreate}
              disabled={options.length === 1}
              why={"Add a bed or a planting first"}
            >
              Record the first entry
            </Button>
          }
        />
      ) : (
        <>
          <div className={FILTER_BAR_CLASS}>
            <div className={FILTER_BAR_CHIPS_CLASS}>
              <ChipGroup
                label="Filter by what was done"
                chips={chips}
                value={filter}
                onChange={setFilter}
              />
            </div>
            <AddAction
              label="Record care"
              onClick={startCreate}
              disabled={options.length === 1}
              why="Add a bed or a planting first"
            />
          </div>
          <FilteredLine
            shown={shown.length}
            total={care.length}
            labels={filter === "" ? [] : [chips.find((chip) => chip.key === filter)?.label ?? ""]}
            onClear={() => setFilter("")}
          />
          <RowList label="Garden care log">
            {shown.map((entry) => (
              <LandRow
                key={entry.id}
                title={`${CARE_ACTION_LABEL[entry.action]} · ${targetLabel(entry)}`}
                openLabel={`Edit ${CARE_ACTION_LABEL[entry.action]} — ${targetLabel(entry)}, ${formatDate(entry.performedOn)}`}
                line={[
                  formatDate(entry.performedOn),
                  entry.product,
                  entry.rate,
                  intervalLine(entry),
                  entry.notes,
                ]
                  .filter((part) => part !== undefined)
                  .join(" · ")}
                onOpen={() => startEdit(entry)}
              />
            ))}
          </RowList>
        </>
      )}

      {draft === undefined ? null : (
        <Modal
          key={editing?.id ?? "new"}
          placement="side"
          title={editing === undefined ? "Record care" : "Edit entry"}
          onClose={() => setDraft(undefined)}
          footer={
            <>
              <Button variant="primary" busy={busy} onClick={() => void save()}>
                {editing === undefined ? "Record it" : "Save changes"}
              </Button>
              <Button onClick={() => setDraft(undefined)}>Cancel</Button>
              {editing === undefined ? null : (
                <Button
                  variant="danger"
                  className="ml-auto"
                  onClick={() => {
                    const entry = editing;
                    setDraft(undefined);
                    setEditing(undefined);
                    void remove(entry);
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
                label="Bed or planting"
                required
                hint="The bed for the ground; the planting for the crop."
                options={optionsFor(draft.target)}
                value={draft.target}
                error={errors["bedId"]}
                onChange={(event) => setDraft({ ...draft, target: event.target.value })}
              />
              <Select
                label="What was done"
                options={CARE_ACTION_OPTIONS}
                value={draft.action}
                error={errors["action"]}
                onChange={(event) =>
                  setDraft({ ...draft, action: event.target.value as GardenCareAction })
                }
              />
              <TextInput
                label="When"
                type="date"
                required
                value={draft.performedOn}
                error={errors["performedOn"]}
                onChange={(event) => setDraft({ ...draft, performedOn: event.target.value })}
              />
              {NO_INTERVAL.has(draft.action) || shelfOptions.length === 0 ? null : (
                <Select
                  label="From the shelf"
                  hint="Fills the product and its days before harvest from Supplies."
                  value={draft.shelfItemId}
                  placeholder="Not from the shelf"
                  placeholderChoosable
                  onChange={(event) => {
                    const item = shelf.items.find((entry) => entry.id === event.target.value);
                    setDraft({
                      ...draft,
                      shelfItemId: event.target.value,
                      ...(item === undefined
                        ? {}
                        : {
                            product: item.name,
                            // The picked product's own wait, or none: never the last pick's.
                            preHarvestDays:
                              item.preHarvestDays === undefined ? "" : String(item.preHarvestDays),
                          }),
                    });
                  }}
                  options={shelfOptions}
                />
              )}
              {draft.shelfItemId === "" || NO_INTERVAL.has(draft.action) ? null : (
                <TextInput
                  label="How much came off the shelf"
                  hint="In the shelf's own unit. Blank takes nothing off."
                  type="number"
                  inputMode="decimal"
                  min={0}
                  numeric
                  value={draft.used}
                  error={errors["used"]}
                  onChange={(event) => setDraft({ ...draft, used: event.target.value })}
                />
              )}
              <TextInput
                label="Product"
                placeholder="Fish emulsion, spinosad"
                value={draft.product}
                error={errors["product"]}
                onChange={(event) => setDraft({ ...draft, product: event.target.value })}
              />
              {NO_INTERVAL.has(draft.action) ? null : (
                <>
                  <TextInput
                    label="Rate"
                    placeholder="2 oz per gallon"
                    value={draft.rate}
                    error={errors["rate"]}
                    onChange={(event) => setDraft({ ...draft, rate: event.target.value })}
                  />
                  <TextInput
                    label="Days before harvest"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    numeric
                    hint="The pre-harvest interval on the label. Manure gets one too."
                    value={draft.preHarvestDays}
                    error={errors["preHarvestDays"]}
                    onChange={(event) => setDraft({ ...draft, preHarvestDays: event.target.value })}
                  />
                </>
              )}
            </div>

            {allowedFrom(draft) === undefined ? null : (
              // Said as it is typed: the date is the point of the two fields.
              <p role="status" className="text-density text-ink">
                Harvest allowed from{" "}
                <span className="font-semibold">{formatDate(allowedFrom(draft) as Date)}</span>. The
                bed and the harvest form will say so until then.
              </p>
            )}

            {editing === undefined || shelf.takenFor(editing.id).length === 0 ? null : (
              <p className="m-0 text-sm text-muted">
                Took from the shelf: {takenLine(shelf, shelf.takenFor(editing.id))}.
              </p>
            )}

            <TextArea
              label="Notes"
              rows={3}
              placeholder="What it was for, whether it worked"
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
