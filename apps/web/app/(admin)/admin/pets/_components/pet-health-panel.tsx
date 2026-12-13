"use client";

import Link from "next/link";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useId, useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  StatusChip,
  PlusIcon,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
  useHashTab,
  buttonClass,
} from "@galaxy-farm/ui";
import {
  displayName,
  formatMoney,
  fromDollars,
  type Animal,
  type Contact,
  type CrudError,
  type Ulid,
} from "@galaxy-farm/core";
import {
  HEALTH_RECORD_TYPES,
  healthRecordSchema,
  needsProduct,
  type HealthRecord,
  type HealthRecordType,
  type HeartwormResult,
  type Parasite,
} from "@galaxy-farm/module-cattle";
import { outstandingPetCare } from "@galaxy-farm/module-pets";

import {
  ChipRow,
  FilteredLine,
  ListRow,
  RowList,
} from "@/app/(admin)/admin/horses/_components/list-row";
import { careRecordsFor } from "@/lib/pet-care";
import { useMutations } from "@/lib/local/mutations";
import { todayInput } from "@/lib/date-input";
import { RecordsWait } from "@/app/_components/records-wait";
import { PhotoPanel } from "@/app/_components/photo-panel";

/**
 * Vet and medicine (spec §5.8).
 *
 * The same `HealthRecord` the herd uses — §5.8 asks for exactly that, and a
 * second table for pets would mean a second withdrawal rule, a second booster
 * derivation, and two places to fix whichever one was wrong.
 *
 * **The next-due date is the vet's answer, not ours.** Nothing here knows how
 * often a rabies shot is wanted; whoever gives it writes down when the next one
 * is, and the reminder derives from that. An app that computed "due" on its own
 * authority would be inventing a protocol for somebody else's animal.
 *
 * The two forms — recording a visit and correcting one — are exported
 * (`RecordVisit`, `EditVisit`) so a pet's own page writes through them too.
 */

export const PET_HEALTH_LABELS: Readonly<Record<HealthRecordType, string>> = {
  vaccination: "Vaccination",
  treatment: "Treatment",
  exam: "Check-up",
  injury: "Injury",
  deworming: "Worming",
  farrier: "Farrier",
  dental: "Dental",
};

/** What a worming dose is against (PETS-R9), in the words on the box. */
export const PARASITE_LABELS: Readonly<Record<Parasite, string>> = {
  heartworm: "Heartworm",
  flea_tick: "Flea and tick",
  intestinal: "Intestinal worms",
};

const PARASITE_OPTIONS = [
  { value: "", label: "Not said" },
  ...(Object.entries(PARASITE_LABELS) as [Parasite, string][]).map(([value, label]) => ({
    value,
    label,
  })),
];

const HEARTWORM_OPTIONS = [
  { value: "", label: "Not run" },
  { value: "negative", label: "Negative" },
  { value: "positive", label: "Positive" },
];

/** "Heartworm", or "heartworm test negative" on a check-up; undefined otherwise. */
export function parasiteWords(entry: HealthRecord): string | undefined {
  if (entry.type === "deworming" && entry.parasite !== undefined) {
    return PARASITE_LABELS[entry.parasite];
  }
  if (entry.type === "exam" && entry.heartwormTest !== undefined) {
    return `heartworm test ${entry.heartwormTest}`;
  }
  return undefined;
}

/**
 * The worming kind, the heartworm test and the certificate are a dog's and a
 * cat's: a horse's page writes through these forms too, and has none of them.
 */
function isDogOrCat(pets: readonly Animal[], id: string): boolean {
  const species = pets.find((pet) => pet.id === id)?.species;
  return species === "dog" || species === "cat";
}

interface Draft {
  readonly animalId: string;
  readonly type: HealthRecordType;
  readonly date: string;
  readonly product: string;
  readonly lotNumber: string;
  readonly vetContactId: string;
  readonly administeredBy: string;
  readonly cost: string;
  readonly boosterDueOn: string;
  readonly parasite: Parasite | "";
  readonly heartwormTest: HeartwormResult | "";
  readonly notes: string;
}

function blank(animalId: string, type: HealthRecordType = "vaccination"): Draft {
  return {
    animalId,
    type,
    date: todayInput(),
    product: "",
    lotNumber: "",
    vetContactId: "",
    administeredBy: "",
    cost: "",
    boosterDueOn: "",
    parasite: "",
    heartwormTest: "",
    notes: "",
  };
}

const formatDate = (value: Date | undefined): string =>
  value === undefined
    ? "—"
    : value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

/** A record as `healthRecordSchema` wants it, from either form's draft. */
function fields(source: Draft) {
  const text = (value: string) => (value.trim() === "" ? undefined : value.trim());

  return {
    animalId: source.animalId as Ulid,
    type: source.type,
    date: new Date(`${source.date}T12:00:00`),
    product: text(source.product),
    // Only an entry that gives something has a bottle to read a lot off.
    lotNumber: needsProduct(source.type) ? text(source.lotNumber) : undefined,
    vetContactId: source.vetContactId === "" ? undefined : (source.vetContactId as Ulid),
    administeredBy: text(source.administeredBy),
    cost: source.cost.trim() === "" ? undefined : fromDollars(Number(source.cost)),
    boosterDueOn:
      source.boosterDueOn === "" ? undefined : new Date(`${source.boosterDueOn}T12:00:00`),
    // Each belongs to one kind of entry; switching the kind leaves it behind.
    parasite: source.type === "deworming" && source.parasite !== "" ? source.parasite : undefined,
    heartwormTest:
      source.type === "exam" && source.heartwormTest !== "" ? source.heartwormTest : undefined,
    notes: text(source.notes),
  };
}

/** §4.5 clause 2: on the field, not in a banner. */
function fieldErrors(error: CrudError): Record<string, string> {
  return error.kind === "validation"
    ? Object.fromEntries(
        error.issues.map((issue) => [
          String(issue.path[0]),
          humanizeValidationMessage(issue.message),
        ]),
      )
    : { animalId: "Could not save. Check the fields and try again." };
}

/** Who may have given it: the vets and the AI tech, from Contacts. */
function vetsIn(contacts: readonly Contact[]): Contact[] {
  return contacts.filter(
    (contact) => contact.tags.includes("vet") || contact.tags.includes("ai_tech"),
  );
}

export function PetHealthPanel({
  pets,
  records,
  contacts,
  loading,
  propertyId,
  actorId,
}: {
  readonly pets: readonly Animal[];
  readonly records: readonly HealthRecord[];
  readonly contacts: readonly Contact[];
  readonly loading: boolean;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const [editing, setEditing] = useState<HealthRecord | undefined>();
  const [filter, setFilter] = useHashTab<string>(
    "pet",
    ["all", ...pets.map((pet) => pet.id as string)],
    "all",
  );
  /** Whether the visit form is open — a side panel, so the history stays put. */
  const [recording, setRecording] = useState(false);

  const petName = (id: Ulid) => {
    const pet = pets.find((held) => held.id === id);
    return pet === undefined ? "a pet" : displayName(pet);
  };
  const contactName = (id: Ulid | undefined) =>
    id === undefined ? undefined : contacts.find((held) => held.id === id)?.name;

  const due = outstandingPetCare(careRecordsFor(records), new Date());
  const shown = filter === "all" ? records : records.filter((record) => record.animalId === filter);
  const history = [...shown].sort((left, right) => right.date.getTime() - left.date.getTime());

  if (loading) return <RecordsWait label="Loading health records…" />;

  return (
    <div className="flex flex-col gap-density">
      <div className="flex justify-end">
        <Button variant="primary" aria-haspopup="dialog" onClick={() => setRecording(true)}>
          <PlusIcon />
          Record a visit
        </Button>
      </div>

      {/*
        Coming up — derived from the next-due date on the last one, so nothing
        has to be ticked off. All clear is one quiet line, not an empty box.
      */}
      {due.length === 0 ? (
        <p className="rounded-density bg-calm/15 px-4 py-3 text-sm text-calm">
          Nothing due in the next fortnight.
        </p>
      ) : (
        <section aria-labelledby="pets-coming-up" className="flex flex-col gap-2.5">
          <h2 id="pets-coming-up" className="gf-label">
            Coming up · {due.length}
          </h2>
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {due.map((need) => (
              <li key={need.recordId} className="flex min-h-[64px] items-center gap-3 px-4 py-2">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold text-ink">{petName(need.animalId)}</span>
                  <span className="truncate text-sm text-muted">
                    {need.label} · {formatDate(need.dueOn)}
                  </span>
                </span>
                {need.status === "overdue" ? (
                  <StatusChip kind="overdue" label="overdue" />
                ) : (
                  <StatusChip kind="due" label={`in ${need.daysUntil}d`} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="pets-history" className="flex flex-col gap-2.5">
        <h2 id="pets-history" className="gf-label">
          Everything recorded
        </h2>

        {pets.length < 2 ? null : (
          <ChipRow
            label="Filter by pet"
            value={filter}
            onChange={setFilter}
            chips={[
              { key: "all", label: "Every pet" },
              ...pets.map((pet) => ({ key: pet.id as string, label: displayName(pet) })),
            ]}
          />
        )}

        {filter === "all" ? null : (
          <FilteredLine
            shown={history.length}
            total={records.length}
            what={petName(filter as Ulid)}
            onClear={() => setFilter("all")}
          />
        )}

        {history.length === 0 ? (
          <EmptyState
            title="Nothing recorded yet"
            detail="Shots, worming and check-ups land here."
          />
        ) : (
          <RowList label="Pet health history">
            {history.map((entry) => (
              <ListRow
                key={entry.id}
                title={`${petName(entry.animalId)} · ${PET_HEALTH_LABELS[entry.type]}`}
                line={[
                  formatDate(entry.date),
                  entry.product,
                  parasiteWords(entry),
                  contactName(entry.vetContactId) ?? entry.administeredBy,
                  entry.boosterDueOn === undefined
                    ? undefined
                    : `next ${formatDate(entry.boosterDueOn)}`,
                  entry.cost === undefined ? undefined : formatMoney(entry.cost),
                ]}
                label={`Edit ${PET_HEALTH_LABELS[entry.type]} for ${petName(entry.animalId)}, ${formatDate(entry.date)}`}
                onOpen={() => setEditing(entry)}
              />
            ))}
          </RowList>
        )}
      </section>

      {!recording ? null : (
        <RecordVisit
          pets={pets}
          contacts={contacts}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setRecording(false)}
        />
      )}

      {editing === undefined ? null : (
        <EditVisit
          key={editing.id}
          entry={editing}
          pets={pets}
          contacts={contacts}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}

/**
 * Shots, worming, flea and tick, the annual check-up.
 *
 * It stays open after each entry: a vet visit is usually two or three for the
 * same animal. `petId` and `type` start it part-way — "Worming" on a dog's
 * page is that dog's worming — and with a single pet the pet is not asked.
 */
export function RecordVisit({
  pets,
  contacts,
  petId,
  type,
  types = HEALTH_RECORD_TYPES,
  propertyId,
  actorId,
  onClose,
}: {
  readonly pets: readonly Animal[];
  readonly contacts: readonly Contact[];
  readonly petId?: Ulid | undefined;
  readonly type?: HealthRecordType | undefined;
  /** What the visit can be, when a species has its own list (a horse's farrier). */
  readonly types?: readonly HealthRecordType[] | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const mutations = useMutations<HealthRecord>(
    "healthRecords",
    "healthRecords",
    healthRecordSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const [draft, setDraft] = useState<Draft>(() => blank(petId ?? pets[0]?.id ?? "", type));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const formId = useId();

  /**
   * Which pet the form is actually on.
   *
   * The pets arrive from a live query, so the first render has none of them and
   * the draft starts empty. Left as state alone, the select would show the
   * first pet while the draft still held "" — and saving would complain about
   * the pet visibly chosen.
   */
  const chosen = pets.some((pet) => pet.id === draft.animalId)
    ? draft.animalId
    : (pets[0]?.id ?? "");

  const petName = (id: Ulid) => {
    const pet = pets.find((held) => held.id === id);
    return pet === undefined ? "a pet" : displayName(pet);
  };
  const vets = vetsIn(contacts);
  const dogOrCat = isDogOrCat(pets, chosen);

  async function record(event: React.FormEvent) {
    event.preventDefault();
    setErrors({});

    if (chosen === "") {
      setErrors({ animalId: "Add a pet before recording anything against one" });
      return;
    }

    setBusy(true);
    try {
      const result = await mutations.create(fields({ ...draft, animalId: chosen }) as never);
      if (!result.ok) {
        setErrors(fieldErrors(result.error));
        return;
      }

      show({
        message: `${PET_HEALTH_LABELS[draft.type]} recorded for ${petName(chosen as Ulid)}`,
        tone: "success",
      });
      // The pet and the date stay: a vet visit is usually two or three entries
      // for the same animal on the same day.
      setDraft({
        ...blank(chosen, draft.type),
        date: draft.date,
        vetContactId: draft.vetContactId,
      });
    } finally {
      setBusy(false);
    }
  }

  const single = pets.length === 1 ? pets[0] : undefined;

  return (
    <Modal
      placement="side"
      title={single === undefined ? "Record a visit" : `Record a visit for ${displayName(single)}`}
      description="Put the next-due date on if the vet gave one — that is the reminder."
      onClose={onClose}
      footer={
        pets.length === 0 ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <Button type="submit" form={formId} variant="primary" busy={busy}>
              Record it
            </Button>
            <Button onClick={onClose}>Done</Button>
          </>
        )
      }
    >
      {pets.length === 0 ? (
        <EmptyState
          title="No pets yet"
          detail="Add a pet before recording anything for one."
          action={
            <Link href="/admin/pets/dogs" className={buttonClass("secondary")}>
              Open the dogs
            </Link>
          }
        />
      ) : (
        <form
          id={formId}
          onSubmit={(event) => void record(event)}
          className="flex flex-col gap-density"
        >
          <div className="grid grid-cols-2 gap-density">
            {single !== undefined ? null : (
              <Select
                label="Pet"
                value={chosen}
                error={errors["animalId"]}
                options={pets.map((pet) => ({ value: pet.id, label: displayName(pet) }))}
                onChange={(event) => setDraft({ ...draft, animalId: event.target.value })}
              />
            )}
            <Select
              label="What"
              value={draft.type}
              options={types.map((value) => ({
                value,
                label: PET_HEALTH_LABELS[value],
              }))}
              onChange={(event) =>
                setDraft({ ...draft, type: event.target.value as HealthRecordType })
              }
            />
            <TextInput
              label="Date"
              type="date"
              required
              value={draft.date}
              error={errors["date"]}
              onChange={(event) => setDraft({ ...draft, date: event.target.value })}
            />
            <TextInput
              label="Next due"
              type="date"
              hint="Blank if it does not come round."
              value={draft.boosterDueOn}
              error={errors["boosterDueOn"]}
              onChange={(event) => setDraft({ ...draft, boosterDueOn: event.target.value })}
            />
          </div>
          <TextInput
            label="Product"
            hint="Rabies, Bravecto, Heartgard."
            required={needsProduct(draft.type)}
            value={draft.product}
            error={errors["product"]}
            onChange={(event) => setDraft({ ...draft, product: event.target.value })}
          />
          {needsProduct(draft.type) ? (
            <TextInput
              label="Lot"
              hint="Off the vial or the vet's certificate."
              value={draft.lotNumber}
              error={errors["lotNumber"]}
              onChange={(event) => setDraft({ ...draft, lotNumber: event.target.value })}
            />
          ) : null}
          {draft.type === "deworming" && dogOrCat ? (
            <Select
              label="Against"
              hint="A flea chew does not count as the heartworm dose."
              value={draft.parasite}
              error={errors["parasite"]}
              options={PARASITE_OPTIONS}
              onChange={(event) =>
                setDraft({ ...draft, parasite: event.target.value as Draft["parasite"] })
              }
            />
          ) : null}
          {draft.type === "exam" && dogOrCat ? (
            <Select
              label="Heartworm test"
              value={draft.heartwormTest}
              error={errors["heartwormTest"]}
              options={HEARTWORM_OPTIONS}
              onChange={(event) =>
                setDraft({ ...draft, heartwormTest: event.target.value as Draft["heartwormTest"] })
              }
            />
          ) : null}
          {draft.type === "vaccination" && dogOrCat ? (
            <p className="text-sm text-muted">
              The certificate photo goes on once it is recorded: open it from the history.
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-density">
            <Select
              label="Vet"
              value={draft.vetContactId}
              error={errors["vetContactId"]}
              options={[
                { value: "", label: "Not a vet visit" },
                ...vets.map((vet) => ({ value: vet.id, label: vet.name })),
              ]}
              onChange={(event) => setDraft({ ...draft, vetContactId: event.target.value })}
            />
            <TextInput
              label="Or given by"
              value={draft.administeredBy}
              error={errors["administeredBy"]}
              onChange={(event) => setDraft({ ...draft, administeredBy: event.target.value })}
            />
          </div>
          <TextInput
            label="Cost ($)"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={draft.cost}
            error={errors["cost"]}
            onChange={(event) => setDraft({ ...draft, cost: event.target.value })}
          />
          <TextArea
            label="Notes"
            rows={2}
            value={draft.notes}
            error={errors["notes"]}
            onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          />
          {single === undefined || errors["animalId"] === undefined ? null : (
            <p role="alert" className="text-sm text-danger">
              {errors["animalId"]}
            </p>
          )}
        </form>
      )}
    </Modal>
  );
}

/** Correcting one entry — what was given, by whom, when the next is due — or deleting it. */
export function EditVisit({
  entry,
  pets,
  contacts,
  types = HEALTH_RECORD_TYPES,
  propertyId,
  actorId,
  onClose,
}: {
  readonly entry: HealthRecord;
  readonly pets: readonly Animal[];
  readonly contacts: readonly Contact[];
  readonly types?: readonly HealthRecordType[] | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const mutations = useMutations<HealthRecord>(
    "healthRecords",
    "healthRecords",
    healthRecordSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [editDraft, setEditDraft] = useState<Draft>(() => ({
    animalId: entry.animalId,
    type: entry.type,
    date: entry.date.toISOString().slice(0, 10),
    product: entry.product ?? "",
    lotNumber: entry.lotNumber ?? "",
    vetContactId: entry.vetContactId ?? "",
    administeredBy: entry.administeredBy ?? "",
    cost: entry.cost === undefined ? "" : String(entry.cost.cents / 100),
    boosterDueOn: entry.boosterDueOn?.toISOString().slice(0, 10) ?? "",
    parasite: entry.parasite ?? "",
    heartwormTest: entry.heartwormTest ?? "",
    notes: entry.notes ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const petName = (id: Ulid) => {
    const pet = pets.find((held) => held.id === id);
    return pet === undefined ? "a pet" : displayName(pet);
  };
  const vets = vetsIn(contacts);
  const dogOrCat = isDogOrCat(pets, editDraft.animalId);

  async function saveEdit() {
    const result = await mutations.update(entry.id, fields(editDraft));
    if (!result.ok) {
      setErrors(fieldErrors(result.error));
      return;
    }

    show({ message: "Entry saved", tone: "success" });
    onClose();
  }

  async function remove(target: HealthRecord) {
    const confirmed = await confirmDelete({
      // Standard tier: one line in a history, with nothing hanging off it.
      tier: "standard",
      recordName: `${PET_HEALTH_LABELS[target.type]} — ${petName(target.animalId)}, ${formatDate(target.date)}`,
      entity: "health record",
      dependents: [],
      consequence:
        target.boosterDueOn === undefined
          ? "It comes off that pet's history."
          : "Its next-due date goes with it, so the reminder stops.",
      action: "Delete",
    });
    if (!confirmed) return;

    const result = await mutations.remove(target.id);
    if (!result.ok) {
      show({ message: "Could not delete that entry", tone: "danger" });
      return;
    }

    show({
      message: "Entry deleted",
      action: { label: "Undo", onAct: () => void mutations.restoreRecord(target.id) },
    });
  }

  return (
    <Modal
      placement="side"
      title={`Edit ${PET_HEALTH_LABELS[entry.type]} — ${petName(entry.animalId)}`}
      description="Correct what was given, by whom, and when the next one is due."
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" onClick={() => void saveEdit()}>
            Save changes
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            className="ml-auto"
            onClick={() => {
              // The editor closes first, so the confirmation is the only
              // dialog on screen.
              onClose();
              void remove(entry);
            }}
          >
            Delete
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
        {pets.length < 2 ? null : (
          <Select
            label="Pet"
            value={editDraft.animalId}
            error={errors["animalId"]}
            options={pets.map((pet) => ({ value: pet.id, label: displayName(pet) }))}
            onChange={(event) => setEditDraft({ ...editDraft, animalId: event.target.value })}
          />
        )}
        <Select
          label="What"
          value={editDraft.type}
          options={types.map((value) => ({
            value,
            label: PET_HEALTH_LABELS[value],
          }))}
          onChange={(event) =>
            setEditDraft({ ...editDraft, type: event.target.value as HealthRecordType })
          }
        />
        <TextInput
          label="Date"
          type="date"
          value={editDraft.date}
          error={errors["date"]}
          onChange={(event) => setEditDraft({ ...editDraft, date: event.target.value })}
        />
        <TextInput
          label="Product"
          required={needsProduct(editDraft.type)}
          value={editDraft.product}
          error={errors["product"]}
          onChange={(event) => setEditDraft({ ...editDraft, product: event.target.value })}
        />
        {needsProduct(editDraft.type) ? (
          <TextInput
            label="Lot"
            hint="Off the vial or the vet's certificate."
            value={editDraft.lotNumber}
            error={errors["lotNumber"]}
            onChange={(event) => setEditDraft({ ...editDraft, lotNumber: event.target.value })}
          />
        ) : null}
        {editDraft.type === "deworming" && dogOrCat ? (
          <Select
            label="Against"
            hint="A flea chew does not count as the heartworm dose."
            value={editDraft.parasite}
            error={errors["parasite"]}
            options={PARASITE_OPTIONS}
            onChange={(event) =>
              setEditDraft({ ...editDraft, parasite: event.target.value as Draft["parasite"] })
            }
          />
        ) : null}
        {editDraft.type === "exam" && dogOrCat ? (
          <Select
            label="Heartworm test"
            value={editDraft.heartwormTest}
            error={errors["heartwormTest"]}
            options={HEARTWORM_OPTIONS}
            onChange={(event) =>
              setEditDraft({
                ...editDraft,
                heartwormTest: event.target.value as Draft["heartwormTest"],
              })
            }
          />
        ) : null}
        <Select
          label="Vet"
          value={editDraft.vetContactId}
          error={errors["vetContactId"]}
          options={[
            { value: "", label: "Not a vet visit" },
            ...vets.map((vet) => ({ value: vet.id, label: vet.name })),
          ]}
          onChange={(event) => setEditDraft({ ...editDraft, vetContactId: event.target.value })}
        />
        <TextInput
          label="Or given by"
          value={editDraft.administeredBy}
          error={errors["administeredBy"]}
          onChange={(event) => setEditDraft({ ...editDraft, administeredBy: event.target.value })}
        />
        <TextInput
          label="Next due"
          type="date"
          value={editDraft.boosterDueOn}
          error={errors["boosterDueOn"]}
          onChange={(event) => setEditDraft({ ...editDraft, boosterDueOn: event.target.value })}
        />
        <TextInput
          label="Cost ($)"
          type="number"
          inputMode="decimal"
          step="0.01"
          value={editDraft.cost}
          error={errors["cost"]}
          onChange={(event) => setEditDraft({ ...editDraft, cost: event.target.value })}
        />
        <TextArea
          label="Notes"
          rows={2}
          className="sm:col-span-2"
          value={editDraft.notes}
          error={errors["notes"]}
          onChange={(event) => setEditDraft({ ...editDraft, notes: event.target.value })}
        />
      </div>
      {/* PETS-R3: the paper the vet hands over, kept with the shot it proves. */}
      {entry.type === "vaccination" && dogOrCat ? (
        <PhotoPanel
          propertyId={propertyId}
          actorId={actorId}
          ownerEntity="HealthRecord"
          ownerId={entry.id}
          recordName={`${entry.product ?? "Vaccination"} for ${petName(entry.animalId)}`}
          title="Certificate"
        />
      ) : null}
    </Modal>
  );
}
