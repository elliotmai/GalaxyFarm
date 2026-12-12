"use client";

import { useId, useMemo, useState } from "react";

import {
  Button,
  Checkbox,
  Modal,
  PlusIcon,
  Section,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  animalNoteSchema,
  animalSchema,
  herdClash,
  needsColor,
  notesFor,
  OWNERSHIP_CHANGE_REASON_LABELS,
  OWNERSHIP_CHANGE_REASONS,
  ownershipChangeSchema,
  type Animal,
  type AnimalNote,
  type Contact,
  type OwnershipChange,
  type OwnershipChangeReason,
  type Ulid,
} from "@galaxy-farm/core";
import type { SaleRecord } from "@galaxy-farm/module-cattle";

import { dateValue, fromDateValue } from "@/app/(admin)/admin/glxy/_components/enroll-form";
import { moveToOwner } from "@/app/_components/herd-move";
import { labelerFor } from "@/lib/cattle-names";
import { contactPickerLabels } from "@/lib/contact-duplicates";
import { ownershipChangeWording } from "@/lib/ownership-wording";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * A cow's place in her owner's herd, on her page (Eli, 2026-12-01): whose
 * herd she is in and the moves between herds, her notes, and a prompt for
 * her color when she was entered before color was required.
 */

const OURS = "ours";

function day(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function HerdPanels({
  only,
  animal,
  animals,
  propertyId,
  actorId,
}: {
  /**
   * Which part to draw. The color prompt sits near the top of her page, where
   * it is seen; whose herd she is in and her notes sit under her history.
   */
  readonly only: "color" | "herd";
  readonly animal: Animal;
  readonly animals: readonly Animal[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: notes } = useRecords<AnimalNote>("animalNotes", query);
  const { records: moves } = useRecords<OwnershipChange>("ownershipChanges", query);
  const { records: sales } = useRecords<SaleRecord>("saleRecords", query);

  const names = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact.name] as const)),
    [contacts],
  );
  const ownerName = (id: Ulid | undefined) =>
    id === undefined ? "Ours" : (names.get(id) ?? "An owner not on file");

  if (only === "color") {
    return needsColor(animal) ? (
      <ColorPrompt animal={animal} animals={animals} propertyId={propertyId} actorId={actorId} />
    ) : null;
  }

  return (
    <>
      <OwnerSection
        animal={animal}
        animals={animals}
        contacts={contacts}
        moves={moves.filter((move) => move.deletedAt === undefined && move.animalId === animal.id)}
        sales={sales.filter((sale) => sale.deletedAt === undefined && sale.animalId === animal.id)}
        ownerName={ownerName}
        propertyId={propertyId}
        actorId={actorId}
      />
      <NotesSection
        animal={animal}
        notes={notesFor(notes, animal.id)}
        ownerName={ownerName}
        propertyId={propertyId}
        actorId={actorId}
      />
    </>
  );
}

/** Entered before color was required: ask, once, right on her page. */
function ColorPrompt({
  animal,
  animals,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  readonly animals: readonly Animal[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const mutations = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const { show } = useToast();
  const [color, setColor] = useState("");
  const [error, setError] = useState<string | undefined>();

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const value = color.trim();
    if (value === "") return setError("Give her color");
    const clash = herdClash({ ...animal, color: value }, animals, animal.id);
    if (clash !== undefined) {
      return setError("Another in this herd has the same tag and color. Add marks first.");
    }
    const result = await mutations.update(animal.id, { color: value });
    if (!result.ok) return setError("That could not be saved.");
    show({ message: "Color saved.", tone: "success" });
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="flex flex-wrap items-end gap-3 rounded-density border border-action bg-panel p-density"
    >
      <div className="min-w-0 flex-1">
        <TextInput
          label="What color is she?"
          hint="Every animal has a color now, so an untagged cow can still be told apart."
          value={color}
          error={error}
          onChange={(event) => setColor(event.target.value)}
        />
      </div>
      <Button variant="primary" type="submit">
        Save color
      </Button>
    </form>
  );
}

function OwnerSection({
  animal,
  animals,
  contacts,
  moves,
  sales,
  ownerName,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  readonly animals: readonly Animal[];
  readonly contacts: readonly Contact[];
  readonly moves: readonly OwnershipChange[];
  readonly sales: readonly SaleRecord[];
  readonly ownerName: (id: Ulid | undefined) => string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const [moving, setMoving] = useState(false);
  const current = animal.ownership === "client" ? animal.ownerId : undefined;
  const sorted = [...moves].sort(
    (a, b) => new Date(b.changedOn).getTime() - new Date(a.changedOn).getTime(),
  );

  return (
    <Section
      title="Herd"
      actions={
        <Button variant="ghost" aria-haspopup="dialog" onClick={() => setMoving(true)}>
          Move to another owner
        </Button>
      }
    >
      <div className="flex flex-col gap-2 text-density">
        <p className="text-ink">
          {current === undefined ? "In our herd." : `In ${ownerName(current)}'s herd.`}
        </p>
        {sorted.length === 0 ? null : (
          <ul className="flex flex-col gap-1 text-sm text-muted">
            {sorted.map((move) => (
              <li key={move.id}>
                {day(move.changedOn)}: {ownershipChangeWording(move, ownerName, sales)}
                {move.notes === undefined ? "" : `. ${move.notes}`}
              </li>
            ))}
          </ul>
        )}
      </div>
      {moving ? (
        <MoveOwner
          animal={animal}
          animals={animals}
          contacts={contacts}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setMoving(false)}
        />
      ) : null}
    </Section>
  );
}

/**
 * Moving her to another herd: who to, when and why. Writes the move first,
 * then changes her owner, so her page always shows how she got there.
 * Breedings, drop-offs and bills keep the owner they were for.
 */
function MoveOwner({
  animal,
  animals,
  contacts,
  propertyId,
  actorId,
  onClose,
}: {
  readonly animal: Animal;
  readonly animals: readonly Animal[];
  readonly contacts: readonly Contact[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const animalMutations = useMutations<Animal>(
    "animals",
    "animals",
    animalSchema,
    propertyId,
    actorId,
  );
  const moveMutations = useMutations<OwnershipChange>(
    "ownershipChanges",
    "ownershipChanges",
    ownershipChangeSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const label = useMemo(() => labelerFor(contacts), [contacts]);
  const formId = useId();
  const current = animal.ownership === "client" ? animal.ownerId : undefined;
  const [to, setTo] = useState<string>("");
  const [on, setOn] = useState(dateValue(new Date()));
  const [reason, setReason] = useState<OwnershipChangeReason>("sold");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const owners = contacts
    .filter(
      (contact) =>
        contact.deletedAt === undefined &&
        contact.tags.includes("customer") &&
        contact.id !== current,
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const ownerLabels = contactPickerLabels(owners);
  const options = [
    ...(current === undefined ? [] : [{ value: OURS, label: "Ours" }]),
    ...owners.map((contact) => ({
      value: contact.id,
      label: ownerLabels.get(contact.id) ?? contact.name,
    })),
  ];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (to === "") return setError("Pick who she belongs to now.");
    const changedOn = fromDateValue(on);
    if (changedOn === undefined) return setError("Say the day she changed hands.");
    const toOwnerId = to === OURS ? undefined : (to as Ulid);
    setBusy(true);
    setError(undefined);
    try {
      const outcome = await moveToOwner(animal, { toOwnerId, changedOn, reason, notes }, animals, {
        animals: animalMutations,
        moves: moveMutations,
      });
      if (!outcome.ok) {
        return setError(
          outcome.clash === undefined ? outcome.error : `${label(outcome.clash)} ${outcome.error}`,
        );
      }
      show({ message: "Moved to the new herd.", tone: "success" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      placement="side"
      title="Move to another owner"
      description="Her records come with her. Past breedings, drop-offs and bills keep the owner they were for."
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            Move her
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <Select
          label="Belongs to"
          value={to}
          placeholder="Pick an owner"
          options={options}
          hint="Owners are the customers in People."
          onChange={(event) => setTo(event.target.value)}
        />
        <TextInput
          label="Since"
          type="date"
          value={on}
          onChange={(event) => setOn(event.target.value)}
        />
        <Select
          label="Why"
          value={reason}
          options={OWNERSHIP_CHANGE_REASONS.map((value) => ({
            value,
            label: OWNERSHIP_CHANGE_REASON_LABELS[value],
          }))}
          onChange={(event) => setReason(event.target.value as OwnershipChangeReason)}
        />
        <TextInput label="Note" value={notes} onChange={(event) => setNotes(event.target.value)} />
        {error === undefined ? null : (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/**
 * Her notes, newest first. A note is the farm's unless shared with her
 * owner, and the older single notes box on her record shows at the bottom
 * until someone moves it into a dated note.
 */
function NotesSection({
  animal,
  notes,
  ownerName,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  readonly notes: readonly AnimalNote[];
  readonly ownerName: (id: Ulid | undefined) => string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const mutations = useMutations<AnimalNote>(
    "animalNotes",
    "animalNotes",
    animalNoteSchema,
    propertyId,
    actorId,
  );
  const confirm = useConfirmDelete();
  const { show } = useToast();
  const [editing, setEditing] = useState<AnimalNote | "new" | undefined>();
  const theirs = animal.ownership === "client" && animal.ownerId !== undefined;

  async function remove(note: AnimalNote) {
    const others = note.animalIds.length - 1;
    const ok = await confirm({
      tier: "standard",
      recordName: `the note from ${day(note.notedOn)}`,
      entity: "note",
      dependents: [],
      ...(others > 0
        ? {
            consequence: `It is also on ${others} other animal${others === 1 ? "" : "s"}, and goes from theirs too. It can be restored from Trash.`,
          }
        : {}),
    });
    if (!ok) return;
    const result = await mutations.remove(note.id, "Deleted from the animal page");
    if (result.ok) show({ message: "Note deleted.", tone: "success" });
  }

  return (
    <Section
      title="Notes"
      actions={
        <Button variant="ghost" aria-haspopup="dialog" onClick={() => setEditing("new")}>
          <PlusIcon /> Add a note
        </Button>
      }
    >
      {notes.length === 0 && (animal.notes === undefined || animal.notes === "") ? (
        <p className="text-density text-muted">No notes yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule">
          {notes.map((note) => (
            <li key={note.id} className="flex flex-col gap-1 py-2">
              <span className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-muted">
                <span>
                  {day(note.notedOn)}
                  {note.sharedWithOwner && theirs
                    ? ` · ${ownerName(animal.ownerId)} sees this`
                    : ""}
                  {note.animalIds.length > 1 ? ` · on ${note.animalIds.length} animals` : ""}
                </span>
                <span className="flex gap-1">
                  <Button variant="ghost" onClick={() => setEditing(note)}>
                    Edit
                  </Button>
                  <Button variant="ghost" onClick={() => void remove(note)}>
                    Delete
                  </Button>
                </span>
              </span>
              <p className="whitespace-pre-line text-density text-ink">{note.body}</p>
            </li>
          ))}
          {animal.notes === undefined || animal.notes === "" ? null : (
            <li className="flex flex-col gap-1 py-2">
              <span className="text-sm text-muted">Older note, from before notes were dated</span>
              <p className="whitespace-pre-line text-density text-ink">{animal.notes}</p>
            </li>
          )}
        </ul>
      )}
      {editing === undefined ? null : (
        <NoteForm
          animal={animal}
          note={editing === "new" ? undefined : editing}
          canShare={theirs}
          ownerName={ownerName(animal.ownerId)}
          onSave={async (values) => {
            const result =
              editing === "new"
                ? await mutations.create({
                    ...values,
                    animalIds: [animal.id],
                    writtenBy: actorId,
                  })
                : await mutations.update(editing.id, values);
            if (!result.ok) return "That note could not be saved.";
            setEditing(undefined);
            show({ message: "Note saved.", tone: "success" });
            return undefined;
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
    </Section>
  );
}

function NoteForm({
  note,
  canShare,
  ownerName,
  onSave,
  onClose,
}: {
  readonly animal: Animal;
  readonly note: AnimalNote | undefined;
  readonly canShare: boolean;
  readonly ownerName: string;
  readonly onSave: (
    values: Pick<AnimalNote, "body" | "notedOn" | "sharedWithOwner">,
  ) => Promise<string | undefined>;
  readonly onClose: () => void;
}) {
  const formId = useId();
  const [body, setBody] = useState(note?.body ?? "");
  const [on, setOn] = useState(dateValue(note?.notedOn ?? new Date()));
  const [shared, setShared] = useState(note?.sharedWithOwner ?? false);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (body.trim() === "") return setError("Write the note.");
    const notedOn = fromDateValue(on);
    if (notedOn === undefined) return setError("Say the day.");
    setBusy(true);
    const failure = await onSave({
      body: body.trim(),
      notedOn,
      sharedWithOwner: canShare && shared,
    });
    setBusy(false);
    if (failure !== undefined) setError(failure);
  }

  return (
    <Modal
      placement="side"
      title={note === undefined ? "Add a note" : "Edit note"}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            Save note
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextArea
          label="Note"
          rows={5}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <TextInput
          label="Day"
          type="date"
          value={on}
          onChange={(event) => setOn(event.target.value)}
        />
        {canShare ? (
          <Checkbox
            label={`Show ${ownerName} this note`}
            hint="Notes are the farm's unless you share them."
            checked={shared}
            onChange={(event) => setShared(event.target.checked)}
          />
        ) : null}
        {error === undefined ? null : (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
