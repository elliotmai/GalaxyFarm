"use client";

import { useId, useMemo, useState } from "react";

import {
  Button,
  Modal,
  PlusIcon,
  Section,
  Select,
  StatusChip,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  animalSchema,
  IDENTIFIER_LABELS,
  identifierKindsFor,
  identifierOf,
  officialTagHint,
  withIdentifier,
  type Animal,
  type AnimalIdentifier,
  type IdentifierKind,
  type Ulid,
} from "@galaxy-farm/core";
import { officialTagOwed, OFFICIAL_TAG_MONTHS } from "@galaxy-farm/module-cattle";
import type { ProgramEnrollment } from "@galaxy-farm/module-business";

import { pronounOf } from "@/lib/animal-story";
import { toDateInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * Her official numbers (CATTLE-R8, AI-R23): the official eartag, the calfhood
 * vaccination tag, a tattoo. One of each, with the day somebody last read it
 * off her, so a health paper or a sale reads the number from one place.
 *
 * When the federal rule reaches her and no official eartag is on file, the
 * section says so and why. It says who is owed a tag, not whether a trip is
 * legal: the state she is going to decides that.
 *
 * A dog, a cat or a reptile gets the same section on its own page with its own
 * kinds (PETS-R2): microchip, rabies tag, and a license that nothing reminds
 * about. Nothing is ever "owed" there: the flag above is the cattle rule's.
 */

const NUMBER_HINTS: Readonly<Record<IdentifierKind, string>> = {
  official_eartag: "The 15-digit 840 number, or the number on a metal tag.",
  calfhood_tag: "The orange tag from the brucellosis vaccination.",
  tattoo: "As it reads in the ear.",
  microchip: "The number a vet's scanner reads, usually 15 digits.",
  rabies_tag: "The number on the tag from the rabies shot. It changes with each shot.",
  license: "The city or county license number, if there is one.",
};

function formatDay(value: Date): string {
  return value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

export function OfficialIdSection({
  animal,
  propertyId,
  actorId,
}: {
  readonly animal: Animal;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const animals = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: enrollments } = useRecords<ProgramEnrollment>("programEnrollments", query);
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();
  const formId = useId();

  const onFile = animal.identifiers ?? [];
  const kinds = identifierKindsFor(animal.species);
  const missing = kinds.filter((kind) => identifierOf(animal, kind) === undefined);
  // A pet's numbers are not "official ID", and a reptile has only the one.
  const forPet = !kinds.includes("official_eartag");
  const words = !forPet
    ? { title: "Official ID", add: "Add official ID", none: "No official numbers recorded." }
    : kinds.length === 1
      ? { title: "Microchip", add: "Add microchip", none: "No microchip number recorded." }
      : {
          title: "Microchip and tags",
          add: "Add microchip or tag",
          none: "No microchip or tag numbers recorded.",
        };
  const they = pronounOf(animal);
  // On the show string now: the rule reaches a shown animal at any age.
  const shown = enrollments.some(
    (entry) => entry.animalId === animal.id && entry.active && entry.endedOn === undefined,
  );
  const owed = officialTagOwed(animal, new Date(), shown);

  /** The kind being added or changed; undefined while the panel is closed. */
  const [kind, setKind] = useState<IdentifierKind | undefined>();
  /** Whether the panel is changing one that is on file. */
  const [changing, setChanging] = useState(false);
  const [value, setValue] = useState("");
  const [checked, setChecked] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  function close() {
    setKind(undefined);
    setChanging(false);
    setValue("");
    setChecked("");
    setError(undefined);
  }

  function startAdd(first: IdentifierKind) {
    close();
    setKind(first);
  }

  function startEdit(entry: AnimalIdentifier) {
    setKind(entry.kind);
    setChanging(true);
    setValue(entry.value);
    setChecked(entry.checkedOn === undefined ? "" : toDateInput(entry.checkedOn));
    setError(undefined);
  }

  async function write(next: readonly AnimalIdentifier[]): Promise<boolean> {
    const result = await animals.update(animal.id, { identifiers: next } as Partial<Animal>);
    if (result.ok) return true;
    setError(
      result.error.kind === "validation"
        ? (result.error.issues[0]?.message ?? "That is not valid")
        : "Could not save that",
    );
    return false;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (kind === undefined) return;
    setError(undefined);
    if (value.trim() === "") {
      setError(`Type the number as it reads on ${they.object}.`);
      return;
    }

    setBusy(true);
    try {
      const saved = await write(
        withIdentifier(onFile, {
          kind,
          value,
          checkedOn: checked === "" ? undefined : new Date(`${checked}T12:00:00`),
        }),
      );
      if (!saved) return;
      show({ message: `${IDENTIFIER_LABELS[kind]} saved`, tone: "success" });
      close();
    } finally {
      setBusy(false);
    }
  }

  /**
   * The number is typed over on purpose (below); if it changes, the day it was
   * read off her belonged to the old number, so it is cleared with it.
   */
  function changeValue(next: string) {
    setValue(next);
    const before = changing && kind !== undefined ? identifierOf(animal, kind) : undefined;
    if (before?.checkedOn === undefined || next.trim() === before.value) return;
    if (checked === toDateInput(before.checkedOn)) setChecked("");
  }

  async function takeOff(entry: AnimalIdentifier) {
    const confirmed = await confirmDelete({
      tier: "standard",
      action: "Take off",
      entity: IDENTIFIER_LABELS[entry.kind].toLowerCase(),
      recordName: entry.value,
      dependents: [],
      undoHint: `It comes off ${they.possessive.toLowerCase()} record. To put it back, add it again.`,
    });
    if (!confirmed) return;
    close();
    const result = await animals.update(animal.id, {
      identifiers: withIdentifier(onFile, { kind: entry.kind, value: "" }),
    } as Partial<Animal>);
    show(
      result.ok
        ? { message: `${IDENTIFIER_LABELS[entry.kind]} taken off`, tone: "success" }
        : { message: "Could not take that off", tone: "danger" },
    );
  }

  const editing = changing && kind !== undefined ? identifierOf(animal, kind) : undefined;
  const hint = kind === "official_eartag" ? officialTagHint(value) : undefined;

  return (
    <Section
      title={words.title}
      description={onFile.length === 0 ? undefined : `${onFile.length} on file`}
      {...(missing[0] === undefined
        ? {}
        : {
            actions: (
              <Button aria-haspopup="dialog" onClick={() => startAdd(missing[0] as IdentifierKind)}>
                <PlusIcon />
                {words.add}
              </Button>
            ),
          })}
    >
      {owed === undefined ? null : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusChip kind="withheld" label="No official eartag on file" />
          <p className="text-sm text-ink">
            {owed === "shown"
              ? `${they.subject} is on the show string, and a shown animal needs one at any age to cross a state line.`
              : `Intact cattle ${OFFICIAL_TAG_MONTHS} months or older need one to cross a state line.`}
          </p>
        </div>
      )}

      {onFile.length === 0 ? (
        owed === undefined ? (
          <p className="text-sm text-muted">{words.none}</p>
        ) : null
      ) : (
        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
          {onFile.map((entry) => (
            <li key={entry.kind} className="flex items-center gap-2 py-2 pl-4 pr-1">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold text-ink [overflow-wrap:anywhere]">
                  {IDENTIFIER_LABELS[entry.kind]} <span className="gf-numeric">{entry.value}</span>
                </span>
                <span className="text-sm text-muted">
                  {entry.checkedOn === undefined
                    ? `Not checked against ${they.object} yet`
                    : `Checked against ${they.object} ${formatDay(entry.checkedOn)}`}
                </span>
              </span>
              <Button
                variant="ghost"
                aria-haspopup="dialog"
                aria-label={`Edit ${IDENTIFIER_LABELS[entry.kind]} ${entry.value}`}
                onClick={() => startEdit(entry)}
              >
                Edit
              </Button>
            </li>
          ))}
        </ul>
      )}

      {kind === undefined ? null : (
        <Modal
          placement="side"
          title={changing ? `Edit ${IDENTIFIER_LABELS[kind].toLowerCase()}` : words.add}
          onClose={close}
          footer={
            <>
              <Button variant="primary" type="submit" form={formId} busy={busy}>
                Save
              </Button>
              <Button onClick={close}>Cancel</Button>
              {editing === undefined ? null : (
                <Button variant="danger" className="ml-auto" onClick={() => void takeOff(editing)}>
                  Take off
                </Button>
              )}
            </>
          }
        >
          <form
            id={formId}
            onSubmit={(event) => void submit(event)}
            className="flex flex-col gap-density"
          >
            {changing ? null : (
              <Select
                label="Which"
                value={kind}
                onChange={(event) => setKind(event.target.value as IdentifierKind)}
                options={missing.map((entry) => ({
                  value: entry,
                  label: IDENTIFIER_LABELS[entry],
                }))}
              />
            )}
            <TextInput
              label="Number"
              hint={hint ?? NUMBER_HINTS[kind]}
              value={value}
              onChange={(event) => changeValue(event.target.value)}
              {...(error === undefined ? {} : { error })}
              required
            />
            <TextInput
              label={`Checked against ${they.object} on`}
              hint={`The day somebody read this number off ${they.object}. Blank if it was copied from a paper.`}
              type="date"
              value={checked}
              onChange={(event) => setChecked(event.target.value)}
            />
          </form>
        </Modal>
      )}
    </Section>
  );
}
