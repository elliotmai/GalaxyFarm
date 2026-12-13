"use client";

import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";

import {
  Button,
  PlusIcon,
  Select,
  TextInput,
  useConfirmDelete,
  useToast,
  useHashSearch,
} from "@galaxy-farm/ui";
import {
  animalSchema,
  OWNERSHIP_CHANGE_REASON_LABELS,
  OWNERSHIP_CHANGE_REASONS,
  ownedName,
  ownershipChangeSchema,
  surnameOf,
  type Animal,
  type Contact,
  type OwnershipChange,
  type OwnershipChangeReason,
  type Ulid,
} from "@galaxy-farm/core";
import { cattleClass, CATTLE_CLASS_SINGULAR } from "@galaxy-farm/module-cattle";

import { ageLabel } from "@/app/(admin)/admin/cattle/_components/herd-row";
import { dateValue, fromDateValue } from "@/app/(admin)/admin/glxy/_components/enroll-form";
import { AnimalEditor, PLACE_WORDS } from "@/app/_components/animal-editor";
import { matchesTag, RowTag } from "@/app/_components/ear-tag";
import { moveToOwner } from "@/app/_components/herd-move";
import { SEARCH_FROM, TagSearch } from "@/app/_components/tag-search";
import { animalHref } from "@/lib/animal-slug";
import { labelerFor, ownerNamesOf } from "@/lib/cattle-names";
import { useMutations } from "@/lib/local/mutations";

/**
 * An owner's herd, worked on where it is read (Eli, 2026-12-01: "it feels
 * awkward trying to edit owners' herds"). Before, every change left the
 * owner's page: a cow opened her own page with no edit on it, and adding one
 * went to the cattle screen and asked for a pen. Now a cow opens in place,
 * under her row, and "Add a cow" opens the same form at the top. Moving her to
 * another owner and taking her out of the herd sit under the form.
 */

const OURS = "ours";

type Open = { readonly kind: "add" } | { readonly kind: "edit"; readonly id: Ulid } | undefined;

export function OwnerHerd({
  contact,
  herd,
  animals,
  contacts,
  propertyId,
  actorId,
}: {
  readonly contact: Contact;
  /** This owner's animals, live, in name order. */
  readonly herd: readonly Animal[];
  /** Everybody's animals, for the herd-key check. */
  readonly animals: readonly Animal[];
  readonly contacts: readonly Contact[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();
  const mutations = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const [open, setOpen] = useState<Open>(undefined);
  const [moving, setMoving] = useState<Ulid | undefined>(undefined);
  // Its own box on the owner page, so its text is `herdq`, apart from the list search.
  const [query, setQuery] = useHashSearch("herdq");
  const surname = surnameOf(contact);
  const owner = ownerNamesOf(contact);
  const now = useMemo(() => new Date(), []);
  const shown = herd.filter((animal) =>
    matchesTag(animal, query, [animal.color, animal.marks, animal.breed].join(" ")),
  );

  async function remove(animal: Animal) {
    const name = ownedName(animal, owner);
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: name,
      entity: "animal",
      dependents: [],
      consequence: "She goes to Trash with everything recorded about her, and can be restored.",
    });
    if (!confirmed) return;
    const result = await mutations.remove(animal.id);
    if (!result.ok) {
      show({ message: `Could not take ${name} out`, tone: "danger" });
      return;
    }
    setOpen(undefined);
    show({
      message: `${name} taken out of the herd`,
      action: { label: "Undo", onAct: () => void mutations.restoreRecord(animal.id) },
    });
  }

  const count = herd.length;

  return (
    <section aria-labelledby={`herd-${contact.id}`} className="flex flex-col gap-3">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col">
          <h3 id={`herd-${contact.id}`} className="font-heading text-xl font-semibold text-ink">
            Herd
            <span className="ml-2 font-sans text-base font-normal text-muted tabular-nums">
              {count === 0 ? "none yet" : `${count} head`}
            </span>
          </h3>
          <p className="text-sm text-muted">Every animal of theirs on file, here or at home.</p>
        </div>
        {open?.kind === "add" ? null : (
          <Button
            variant="primary"
            onClick={() => {
              setMoving(undefined);
              setOpen({ kind: "add" });
            }}
          >
            <PlusIcon />
            Add a cow
          </Button>
        )}
      </header>

      {open?.kind === "add" ? (
        <div className="rounded-density border-2 border-action bg-panel p-density">
          <h4 className="mb-3 font-heading text-lg font-semibold">
            New cow for {surname || contact.name}
          </h4>
          <AnimalEditor
            ownerId={contact.id}
            ownerName={surname || contact.name}
            owner={owner}
            animals={animals}
            propertyId={propertyId}
            actorId={actorId}
            onSaved={(animal) => {
              show({ message: `${ownedName(animal, owner)} added`, tone: "success" });
              setOpen(undefined);
            }}
            onCancel={() => setOpen(undefined)}
          />
        </div>
      ) : null}

      {count >= SEARCH_FROM ? (
        <TagSearch value={query} onChange={setQuery} count={count} shown={shown.length} />
      ) : null}

      {count === 0 && open?.kind !== "add" ? (
        <p className="rounded-density border border-dashed border-edge p-density text-density text-muted">
          No animals on file for them yet. Add each cow once, and she is here for every group after.
        </p>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-density border border-rule bg-panel">
          {shown.map((animal) => {
            const editing = open?.kind === "edit" && open.id === animal.id;
            const name = ownedName(animal, owner);
            const kind = cattleClass(animal, now);
            const line = [
              animal.color ?? "Color not recorded",
              animal.marks,
              animal.breed,
              [kind === undefined ? undefined : CATTLE_CLASS_SINGULAR[kind], ageLabel(animal, now)]
                .filter(Boolean)
                .join(" "),
            ]
              .filter((part) => part !== undefined && part !== "")
              .join(", ");
            return (
              <li
                key={animal.id}
                className={`border-b border-rule last:border-b-0 ${editing ? "bg-canvas" : ""}`}
              >
                <button
                  type="button"
                  aria-expanded={editing}
                  onClick={() => {
                    setMoving(undefined);
                    setOpen(editing ? undefined : { kind: "edit", id: animal.id });
                  }}
                  className="flex min-h-target w-full items-center gap-3 px-3 py-2 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                >
                  <RowTag animal={animal} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-density font-semibold text-ink">{name}</span>
                    <span
                      className={`truncate text-sm ${animal.color === undefined ? "font-semibold text-danger" : "text-muted"}`}
                    >
                      {line}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${
                      animal.status === "boarding"
                        ? "bg-calm/15 text-calm"
                        : animal.status === "expected"
                          ? "border border-dashed border-calm text-calm"
                          : "bg-raised text-muted"
                    }`}
                  >
                    {PLACE_WORDS[animal.status]}
                  </span>
                  <span className="shrink-0 text-sm font-semibold text-action max-sm:sr-only">
                    {editing ? "Close" : "Edit"}
                  </span>
                </button>
                {editing ? (
                  <div className="border-t border-rule p-density">
                    {moving === animal.id ? (
                      <MoveForm
                        animal={animal}
                        name={name}
                        animals={animals}
                        contacts={contacts}
                        propertyId={propertyId}
                        actorId={actorId}
                        onDone={(moved) => {
                          setMoving(undefined);
                          if (moved) setOpen(undefined);
                        }}
                      />
                    ) : (
                      <AnimalEditor
                        key={animal.id}
                        animal={animal}
                        ownerName={surname || contact.name}
                        owner={owner}
                        animals={animals}
                        propertyId={propertyId}
                        actorId={actorId}
                        onSaved={(saved) => {
                          show({ message: `${ownedName(saved, owner)} saved`, tone: "success" });
                          setOpen(undefined);
                        }}
                        onCancel={() => setOpen(undefined)}
                      >
                        <span className="flex flex-wrap items-center gap-1 sm:ml-auto">
                          <Button variant="ghost" onClick={() => setMoving(animal.id)}>
                            Move to another owner
                          </Button>
                          <Link
                            href={animalHref(animal)}
                            className="inline-flex min-h-target items-center px-3 text-density font-semibold text-action underline-offset-4 hover:underline"
                          >
                            Her page
                          </Link>
                          <Button variant="ghost" onClick={() => void remove(animal)}>
                            <span className="text-danger">Take out</span>
                          </Button>
                        </span>
                      </AnimalEditor>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
          {shown.length === 0 && count > 0 ? (
            <li className="p-density text-density text-muted">No cow of theirs matches that.</li>
          ) : null}
        </ul>
      )}
    </section>
  );
}

/**
 * Move her to another owner, in place. The same dated ownership change her
 * own page writes: past breedings, drop-offs and bills keep their owner.
 */
function MoveForm({
  animal,
  name,
  animals,
  contacts,
  propertyId,
  actorId,
  onDone,
}: {
  readonly animal: Animal;
  readonly name: string;
  readonly animals: readonly Animal[];
  readonly contacts: readonly Contact[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onDone: (moved: boolean) => void;
}) {
  const formId = useId();
  const { show } = useToast();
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
  const label = useMemo(() => labelerFor(contacts), [contacts]);
  const [to, setTo] = useState("");
  const [on, setOn] = useState(dateValue(new Date()));
  const [reason, setReason] = useState<OwnershipChangeReason>("sold");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  const options = [
    { value: OURS, label: "Ours" },
    ...contacts
      .filter(
        (contact) =>
          contact.deletedAt === undefined &&
          contact.tags.includes("customer") &&
          contact.id !== animal.ownerId,
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((contact) => ({ value: contact.id, label: contact.name })),
  ];

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    if (to === "") return setError("Pick who she belongs to now.");
    const changedOn = fromDateValue(on);
    if (changedOn === undefined) return setError("Say the day she changed hands.");
    saving.current = true;
    setBusy(true);
    try {
      const outcome = await moveToOwner(
        animal,
        { toOwnerId: to === OURS ? undefined : (to as Ulid), changedOn, reason },
        animals,
        { animals: animalMutations, moves: moveMutations },
      );
      if (!outcome.ok) {
        setError(
          outcome.clash === undefined ? outcome.error : `${label(outcome.clash)} ${outcome.error}`,
        );
        return;
      }
      const where = options.find((option) => option.value === to)?.label ?? "the new owner";
      show({ message: `${name} moved to ${where}`, tone: "success" });
      onDone(true);
    } catch {
      setError("That did not save. Check the signal and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form
      id={formId}
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-density"
      aria-label={`Move ${name}`}
    >
      <p className="text-density font-semibold text-ink">Move {name} to another owner</p>
      <p className="text-sm text-muted">
        Her records go with her. Past breedings, drop-offs and bills keep the owner they were for.
      </p>
      <div className="grid gap-density sm:grid-cols-3">
        <Select
          label="Belongs to"
          value={to}
          placeholder="Pick an owner"
          options={options}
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
      </div>
      {error === undefined ? null : (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 border-t border-rule pt-density">
        <Button type="submit" variant="primary" busy={busy}>
          Move her
        </Button>
        <Button onClick={() => onDone(false)}>Back</Button>
      </div>
    </form>
  );
}
