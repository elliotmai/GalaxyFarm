"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
  useHashSearch,
  useHashTab,
} from "@galaxy-farm/ui";
import type { CrudError, Ulid } from "@galaxy-farm/core";
import {
  isStaleSeed,
  seedInventorySchema,
  type Crop,
  type SeedInventory,
  type Variety,
} from "@galaxy-farm/module-garden";

import {
  SEED_UNIT_OPTIONS,
  optionalNumber,
  optionalText,
  quantityLabel,
} from "@/app/(admin)/admin/garden/_components/labels";
import {
  AddAction,
  ChipGroup,
  FilteredLine,
  LandRow,
  RowList,
  StatusLine,
  FILTER_BAR_CHIPS_CLASS,
  FILTER_BAR_CLASS,
} from "@/app/(admin)/admin/pastures/_components/land-kit";
import { byId, varietyLabel } from "@/lib/garden";
import { useMutations } from "@/lib/local/mutations";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * What is actually in the box (spec §5.5).
 *
 * The one derived thing on this panel is staleness, and it is the reason the
 * panel is worth having: seed keeps far longer than a packet claims, but two
 * seasons past its packed-for year it wants a germination test before a bed is
 * committed to it. `isStaleSeed` says so; nothing about a packet does.
 *
 * Deliberately a warning and never a filter. Old seed is usually fine, and a
 * screen that hid it would have people re-buying what they already have.
 */

interface Draft {
  readonly varietyId: string;
  readonly quantity: string;
  readonly unit: SeedInventory["unit"];
  readonly packedForYear: string;
  readonly source: string;
  readonly germinationNotes: string;
}

const BLANK: Draft = {
  varietyId: "",
  quantity: "1",
  unit: "packet",
  packedForYear: "",
  source: "",
  germinationNotes: "",
};

export function SeedBoxPanel({
  seed,
  varieties,
  crops,
  loading,
  propertyId,
  actorId,
  onNeedsCatalog,
}: {
  readonly seed: readonly SeedInventory[];
  readonly varieties: readonly Variety[];
  readonly crops: readonly Crop[];
  readonly loading: boolean;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onNeedsCatalog: () => void;
}) {
  const mutations = useMutations<SeedInventory>(
    "seedInventory",
    "seedInventory",
    seedInventorySchema,
    propertyId,
    actorId,
  );

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [editing, setEditing] = useState<SeedInventory | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const now = new Date();
  const nameOf = (varietyId: Ulid) => varietyLabel(byId(varieties).get(varietyId), crops);

  const varietyOptions = [...varieties]
    .map((variety) => ({ value: variety.id, label: varietyLabel(variety, crops) }))
    .sort((left, right) => left.label.localeCompare(right.label));

  function startCreate() {
    setEditing(undefined);
    setDraft(BLANK);
    setErrors({});
  }

  function startEdit(entry: SeedInventory) {
    setEditing(entry);
    setDraft({
      varietyId: entry.varietyId,
      quantity: entry.quantity === undefined ? "" : String(entry.quantity),
      unit: entry.unit,
      packedForYear: entry.packedForYear === undefined ? "" : String(entry.packedForYear),
      source: entry.source ?? "",
      germinationNotes: entry.germinationNotes ?? "",
    });
    setErrors({});
  }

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
        : { varietyId: "Could not save. Check the fields and try again." },
    );
  }

  async function save() {
    if (draft === undefined) return;
    setErrors({});

    const text = optionalText;
    const fields = {
      varietyId: draft.varietyId as Ulid,
      // Optional: a packet whose count nobody knows is still in the box.
      quantity: optionalNumber(draft.quantity),
      unit: draft.unit,
      // Explicitly undefined rather than left out: on an edit, a field the
      // patch never mentions keeps its old value, so a year somebody cleared
      // would come straight back.
      packedForYear:
        draft.packedForYear.trim() === "" ? undefined : Number(draft.packedForYear.trim()),
      source: text(draft.source),
      germinationNotes: text(draft.germinationNotes),
    };

    const result =
      editing === undefined
        ? await mutations.create(fields as never)
        : await mutations.update(editing.id, fields as Partial<SeedInventory>);

    if (!result.ok) {
      reportErrors(result.error);
      return;
    }

    show({ message: editing === undefined ? "Seed added" : "Seed saved", tone: "success" });
    setDraft(undefined);
    setEditing(undefined);
  }

  /**
   * Delete one seed entry.
   *
   * Standard tier: nothing points at a packet. A planting names the *variety*,
   * not the seed it came out of, so removing an entry from the box takes
   * nothing else with it — which is exactly why the undo toast is enough here
   * and a typed confirmation would be theater.
   */
  async function remove(entry: SeedInventory) {
    const label = nameOf(entry.varietyId);

    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${quantityLabel(entry.quantity, entry.unit, "Some")} of ${label}`,
      entity: "seed entry",
      dependents: [],
      consequence: "Nothing else points at it — a planting names the plant, not the packet.",
      action: "Delete",
    });
    if (!confirmed) return;

    const result = await mutations.remove(entry.id, "Removed from the seed box");
    if (!result.ok) {
      show({ message: "Could not delete that seed entry", tone: "danger" });
      return;
    }

    show({
      message: `${label} removed from the box`,
      action: {
        label: "Undo",
        onAct: () => void mutations.restoreRecord(entry.id),
      },
    });
  }

  // In the hash: `stock` (the chip), `q` (search), `crop` (the crop select).
  const [filter, setFilter] = useHashTab<string>("stock", ["", "stale", "empty"], "");
  const [search, setSearch] = useHashSearch("q");
  const [cropFilter, setCropFilter] = useHashTab<string>(
    "crop",
    ["", ...crops.map((crop) => crop.id as string)],
    "",
  );

  if (loading) return <RecordsWait label="Loading the seed box…" />;

  // Named once each, not twice per comparison.
  const sorted = seed
    .map((entry) => ({ entry, name: nameOf(entry.varietyId) }))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map(({ entry }) => entry);
  const staleCount = seed.filter((entry) => isStaleSeed(entry, now)).length;
  const emptyCount = seed.filter((entry) => entry.quantity === 0).length;
  const chips = [
    { key: "", label: "All", count: seed.length },
    ...(staleCount === 0 ? [] : [{ key: "stale", label: "Worth testing", count: staleCount }]),
    ...(emptyCount === 0 ? [] : [{ key: "empty", label: "Used up", count: emptyCount }]),
  ];
  const cropOf = (varietyId: Ulid) => {
    const variety = byId(varieties).get(varietyId);
    return (variety && byId(crops).get(variety.cropId)?.name) || "Other";
  };
  const needle = search.trim().toLowerCase();
  const shown = sorted.filter((entry) => {
    if (filter === "stale" && !isStaleSeed(entry, now)) return false;
    if (filter === "empty" && entry.quantity !== 0) return false;
    if (cropFilter !== "" && cropOf(entry.varietyId) !== cropFilter) return false;
    if (needle === "") return true;
    return [nameOf(entry.varietyId), cropOf(entry.varietyId), entry.source ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
  const cropOptions = [
    { value: "", label: "All crops" },
    ...[...new Set(seed.map((entry) => cropOf(entry.varietyId)))]
      .sort((left, right) => left.localeCompare(right))
      .map((crop) => ({ value: crop, label: crop })),
  ];
  const groups = [...new Set(shown.map((entry) => cropOf(entry.varietyId)))]
    .sort((left, right) => left.localeCompare(right))
    .map((crop) => ({
      crop,
      entries: shown.filter((entry) => cropOf(entry.varietyId) === crop),
    }));

  /** The one line: how much, how old, where from. */
  function lineFor(entry: SeedInventory): string {
    return [
      quantityLabel(entry.quantity, entry.unit, "amount not counted"),
      entry.packedForYear === undefined ? "no year on it" : `packed for ${entry.packedForYear}`,
      entry.source,
      entry.germinationNotes,
    ]
      .filter((part) => part !== undefined && part !== "")
      .join(" · ");
  }

  return (
    <div className="flex flex-col gap-density">
      {varieties.length === 0 ? (
        <EmptyState
          title="No plants yet"
          detail="Nothing to record yet. Add ideas first; when you buy or save seed for one, put the packet here."
          action={
            <Button variant="primary" onClick={onNeedsCatalog}>
              Go to ideas
            </Button>
          }
        />
      ) : seed.length === 0 ? (
        <EmptyState
          title="The box is empty"
          detail="Add what you have on hand. The packed-for year is what makes the staleness warning work."
          action={
            <Button variant="primary" onClick={startCreate}>
              Add the first packet
            </Button>
          }
        />
      ) : (
        <>
          {/*
            Old seed is flagged, never hidden: it is usually fine, and a box
            that hid it would have people re-buying what they already have. So
            the warning is one line and a chip, and the seed stays in the list.
          */}
          {staleCount === 0 || filter === "stale" ? null : (
            <StatusLine tone="danger">
              {staleCount} worth a germination test — two seasons past the packed-for year.{" "}
              <button
                type="button"
                onClick={() => setFilter("stale")}
                className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
              >
                Show them
              </button>
            </StatusLine>
          )}

          <div className={FILTER_BAR_CLASS}>
            <div className={FILTER_BAR_CHIPS_CLASS}>
              <ChipGroup label="Filter seed" chips={chips} value={filter} onChange={setFilter} />
            </div>
            <AddAction label="Add seed" onClick={startCreate} />
          </div>

          <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">
            <TextInput
              label="Search seed"
              type="search"
              placeholder="Name, crop or source"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Select
              label="Crop"
              options={cropOptions}
              value={cropFilter}
              onChange={(event) => setCropFilter(event.target.value)}
            />
          </div>

          <FilteredLine
            shown={shown.length}
            total={seed.length}
            labels={[
              ...(filter === "" ? [] : [chips.find((chip) => chip.key === filter)?.label ?? ""]),
              ...(cropFilter === "" ? [] : [cropFilter]),
              ...(needle === "" ? [] : [`“${search.trim()}”`]),
            ]}
            onClear={() => {
              setFilter("");
              setCropFilter("");
              setSearch("");
            }}
          />

          {/* Grouped by crop: a box of 75 packets is unreadable as one flat list,
              and "all the peppers" is the question somebody opening it has. */}
          {groups.map((group) => (
            <section key={group.crop} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-muted">
                {group.crop} <span className="font-normal">· {group.entries.length}</span>
              </h3>
              <RowList label={`${group.crop} seed`}>
                {group.entries.map((entry) => (
                  <LandRow
                    key={entry.id}
                    title={nameOf(entry.varietyId)}
                    openLabel={`Edit ${nameOf(entry.varietyId)}`}
                    line={lineFor(entry)}
                    chip={
                      isStaleSeed(entry, now)
                        ? { tone: "danger", label: "Test first" }
                        : entry.quantity === 0
                          ? { tone: "neutral", label: "Used up" }
                          : undefined
                    }
                    quiet={entry.quantity === 0}
                    onOpen={() => startEdit(entry)}
                  />
                ))}
              </RowList>
            </section>
          ))}
        </>
      )}

      {draft === undefined ? null : (
        <Modal
          key={editing?.id ?? "new"}
          placement="side"
          title={editing === undefined ? "Add seed" : `Edit ${nameOf(editing.varietyId)}`}
          description="Packets for what you bought, grams for what you saved."
          onClose={() => setDraft(undefined)}
          footer={
            <>
              <Button variant="primary" onClick={() => void save()}>
                {editing === undefined ? "Add seed" : "Save changes"}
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
            {/* The why behind the row's chip, where somebody deciding what to
                do about it is looking. */}
            {editing === undefined || !isStaleSeed(editing, now) ? null : (
              <StatusLine tone="danger">
                Two seasons past {editing.packedForYear}. Run ten on a damp paper towel before you
                commit a bed to it.
              </StatusLine>
            )}
            <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">
              <Select
                label="Plant"
                required
                placeholder="Pick one"
                options={[{ value: "", label: "Pick one" }, ...varietyOptions]}
                value={draft.varietyId}
                error={errors["varietyId"]}
                onChange={(event) => setDraft({ ...draft, varietyId: event.target.value })}
              />
              <TextInput
                label="Source"
                placeholder="Baker Creek, saved 2025"
                value={draft.source}
                error={errors["source"]}
                onChange={(event) => setDraft({ ...draft, source: event.target.value })}
              />
              <TextInput
                label="Quantity"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                numeric
                hint="Optional — leave it blank if you have not counted."
                value={draft.quantity}
                error={errors["quantity"]}
                onChange={(event) => setDraft({ ...draft, quantity: event.target.value })}
              />
              <Select
                label="Unit"
                options={SEED_UNIT_OPTIONS}
                value={draft.unit}
                error={errors["unit"]}
                onChange={(event) =>
                  setDraft({ ...draft, unit: event.target.value as SeedInventory["unit"] })
                }
              />
              <TextInput
                label="Packed for"
                type="number"
                inputMode="numeric"
                min={1900}
                max={2100}
                step={1}
                numeric
                hint="The year on the packet — it is what flags old seed."
                value={draft.packedForYear}
                error={errors["packedForYear"]}
                onChange={(event) => setDraft({ ...draft, packedForYear: event.target.value })}
              />
            </div>

            <TextArea
              label="Germination notes"
              rows={3}
              placeholder="Last test, how it was stored, stratifying"
              value={draft.germinationNotes}
              error={errors["germinationNotes"]}
              onChange={(event) => setDraft({ ...draft, germinationNotes: event.target.value })}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
