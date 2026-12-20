"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useState, type ReactNode } from "react";

import {
  AnimalFace,
  Button,
  Checkbox,
  EmptyState,
  Modal,
  optionLabel,
  StatusChip,
  PlusIcon,
  SafetyBadge,
  Select,
  TextArea,
  TextInput,
  toOptions,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  headCountOf,
  SAFETY_LEVEL_DEFAULTS,
  SEXES,
  ageInMonths,
  animalSchema,
  displayName,
  KIND_LABELS,
  kindsOf,
  type Animal,
  type AnimalStatus,
  type CollarColor,
  type CrudError,
  type FeedingPlan,
  type SafetyLevel,
  type Sex,
  type Ulid,
} from "@galaxy-farm/core";
import type { HealthRecord } from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";
import { PET_SPECIES, petBriefings, type PetSpecies } from "@galaxy-farm/module-pets";

import {
  ListRow,
  PencilIcon,
  RowIconButton,
  RowList,
} from "@/app/(admin)/admin/horses/_components/list-row";
import { PLACE_WORDS } from "@/app/_components/animal-editor";
import { CollarColorPicker } from "@/app/_components/tag-color-picker";
import { petHref } from "@/lib/animal-slug";
import { fromDateInput, toDateInput, todayInput } from "@/lib/date-input";
import { currentMedicinesFor, feedingLinesFor, plansFeeding } from "@/lib/pet-care";
import { useMutations } from "@/lib/local/mutations";
import { careWords, useEndCare } from "@/lib/end-care";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Who lives here (spec §5.8).
 *
 * A row per pet — name, one line, one chip — in the guide's own order, and
 * each row opens the pet's own page (`/admin/pets/[id]`), which leads with the
 * briefing: deliberately the housesitter's view of the pet rather than the
 * owner's — handling level, then instructions, then what it eats, then what it
 * is on. §5.8 asks for pets to appear in the guide automatically, and the
 * fastest way to notice that the guide would be useless is to be reading the
 * same thing yourself every time you open a pet.
 *
 * The editor is exported (`PetEditor`) so the pet's page edits through the
 * same form, schema and delete confirmation as this list.
 */

export const PET_SPECIES_LABELS: Readonly<Record<PetSpecies, string>> = {
  dog: "Dog",
  cat: "Cat",
  reptile: "Reptile",
};

/** The species as a pet — narrowed, since the type system only knows a string. */
export function petSpeciesOf(pet: Pick<Animal, "species">): PetSpecies {
  return (PET_SPECIES as readonly string[]).includes(pet.species)
    ? (pet.species as PetSpecies)
    : "dog";
}

/**
 * "Dog", "Cat", or the reptile's own kind — "Gecko" says more than "Reptile",
 * and is what anybody looking after it would call it.
 */
export function petSpeciesLabel(pet: Pick<Animal, "species" | "kind">): string {
  if (pet.kind !== undefined) return KIND_LABELS[pet.kind] ?? pet.kind;
  return PET_SPECIES_LABELS[petSpeciesOf(pet)];
}

const SAFETY_OPTIONS = Object.values(SAFETY_LEVEL_DEFAULTS).map((level) => ({
  value: String(level.level),
  label: `${level.level} — ${level.label}`,
}));

interface Draft {
  readonly name: string;
  readonly species: PetSpecies;
  /** Which kind, for a species that has kinds; "" until chosen. */
  readonly kind: string;
  /** Their coat, in the farm's words: "black and white", "orange tabby". */
  readonly color: string;
  /** A dog's collar; undefined for none, and for anything that is not a dog. */
  readonly collar: CollarColor | undefined;
  readonly sex: Sex;
  readonly dob: string;
  readonly dobIsEstimate: boolean;
  readonly safetyLevel: SafetyLevel;
  readonly safetyNotes: string;
  readonly customInstructions: string;
  readonly notes: string;
  /** With us, or died: the only two a pet moves between here. */
  readonly status: AnimalStatus;
  readonly diedOn: string;
  readonly cause: string;
  /** Barn cats kept as one record: how many, as typed. */
  readonly colony: string;
  readonly working: boolean;
  /** Spayed or neutered: "yes", "no", or "" for not known. */
  readonly fixed: "" | "yes" | "no";
}

const BLANK: Draft = {
  name: "",
  species: "dog",
  kind: "",
  color: "",
  collar: undefined,
  sex: "female",
  dob: "",
  dobIsEstimate: true,
  safetyLevel: 1,
  safetyNotes: "",
  customInstructions: "",
  notes: "",
  status: "active",
  diedOn: "",
  cause: "",
  colony: "1",
  working: false,
  fixed: "",
};

export function petAgeLabel(pet: Animal, now: Date): string {
  const months = ageInMonths(pet, now);
  if (months === undefined) return "age unknown";
  const years = Math.floor(months / 12);
  const label = years === 0 ? `${months} month${months === 1 ? "" : "s"}` : `${years} yr`;
  return pet.dobIsEstimate ? `about ${label}` : label;
}

export function PetPanel({
  pets,
  health,
  plans,
  feeds,
  loading,
  propertyId,
  actorId,
}: {
  readonly pets: readonly Animal[];
  readonly health: readonly HealthRecord[];
  readonly plans: readonly FeedingPlan[];
  readonly feeds: readonly FeedType[];
  readonly loading: boolean;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  /** The editor: absent while closed, `{ pet: undefined }` while adding. */
  const [editor, setEditor] = useState<{ readonly pet: Animal | undefined } | undefined>();

  const now = new Date();

  /**
   * The guide's own words, used here for its order and its chips.
   *
   * Same function the housesitter guide calls, so the list reads in the order
   * a helper will — the animal that bites at the top.
   */
  const briefings = petBriefings(
    pets.map((pet) => ({
      pet,
      feeding: feedingLinesFor(pet.id, plans, feeds, pets).map((text) => ({ text })),
      medicines: currentMedicinesFor(pet.id, health, now),
    })),
  );

  if (loading) return <RecordsWait label="Loading pets…" />;

  return (
    <div className="flex flex-col gap-density">
      <div className="flex justify-end">
        <Button
          variant="primary"
          aria-haspopup="dialog"
          onClick={() => setEditor({ pet: undefined })}
        >
          <PlusIcon />
          Add pet
        </Button>
      </div>

      {pets.length === 0 ? (
        <EmptyState
          title="No pets yet"
          detail="Adding one here puts it on the housesitter guide."
          action={<Button onClick={() => setEditor({ pet: undefined })}>Add the first one</Button>}
        />
      ) : (
        // In the guide's own order, which puts the animal that bites first.
        <RowList label="The household">
          {briefings.map((briefing) => {
            const pet = pets.find((held) => held.id === briefing.animalId) as Animal;

            return (
              <ListRow
                key={pet.id}
                title={briefing.name}
                line={[
                  headCountOf(pet) > 1
                    ? `${petSpeciesLabel(pet)}, a colony of ${headCountOf(pet)}`
                    : pet.working === true
                      ? `Working ${petSpeciesLabel(pet).toLowerCase()}`
                      : petSpeciesLabel(pet),
                  optionLabel(pet.sex),
                  petAgeLabel(pet, now),
                ]}
                // One chip, in the order a helper needs it: how to handle
                // them, then a gap in the guide, then a medicine to give.
                chip={
                  briefing.handleWithCare ? (
                    <SafetyBadge level={pet.safetyLevel} size="compact" />
                  ) : briefing.feeding.length === 0 ? (
                    <StatusChip kind="due" label="No feeding plan" />
                  ) : briefing.medicines.length > 0 ? (
                    <StatusChip kind="info" label="On medication" />
                  ) : undefined
                }
                href={petHref(pet)}
                trailing={
                  <RowIconButton label={`Edit ${briefing.name}`} onClick={() => setEditor({ pet })}>
                    <PencilIcon />
                  </RowIconButton>
                }
              />
            );
          })}
        </RowList>
      )}

      {editor === undefined ? null : (
        <PetEditor
          key={editor.pet?.id ?? "new"}
          pet={editor.pet}
          health={health}
          plans={plans}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setEditor(undefined)}
        />
      )}
    </div>
  );
}

function draftOf(pet: Animal | undefined, species?: PetSpecies): Draft {
  if (pet === undefined) {
    if (species === undefined) return BLANK;
    const kinds = kindsOf(species);
    return { ...BLANK, species, kind: kinds.length === 1 ? (kinds[0] ?? "") : "" };
  }
  return {
    name: pet.name ?? "",
    species: petSpeciesOf(pet),
    kind: pet.kind ?? "",
    color: pet.color ?? "",
    collar: pet.collarColor,
    sex: pet.sex,
    dob: toDateInput(pet.dob),
    dobIsEstimate: pet.dobIsEstimate,
    safetyLevel: pet.safetyLevel,
    safetyNotes: pet.safetyNotes ?? "",
    customInstructions: pet.customInstructions ?? "",
    notes: pet.notes ?? "",
    status: pet.status,
    diedOn: toDateInput(pet.diedOn),
    cause: pet.causeOfDeath ?? "",
    colony: String(headCountOf(pet)),
    working: pet.working === true,
    fixed: pet.fixed === undefined ? "" : pet.fixed ? "yes" : "no",
  };
}

/**
 * Adding a pet, or editing one — and deleting it, behind a typed confirmation.
 *
 * One component for the list and the pet's own page, so both write through
 * `animalSchema` the same way. `onDeleted` is the page's chance to leave: a
 * page left standing on a pet that has just gone would show "no pet by that
 * name" under the undo toast.
 */
export function PetEditor({
  pet: editing,
  health,
  plans,
  propertyId,
  actorId,
  onClose,
  onDeleted,
  species,
}: {
  /** Absent to add a new one. */
  readonly pet: Animal | undefined;
  /** What a new one starts as — the Cats page adds a cat. */
  readonly species?: PetSpecies;
  /** Every health record and plan, so the delete can say what goes with it. */
  readonly health: readonly HealthRecord[];
  readonly plans: readonly FeedingPlan[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
  readonly onDeleted?: () => void;
}) {
  const mutations = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const endCare = useEndCare(propertyId, actorId);
  const [endingCare, setEndingCare] = useState(true);
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [draft, setDraft] = useState<Draft>(() => draftOf(editing, species));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  function reportErrors(error: CrudError) {
    // §4.5 clause 2: on the field, not in a banner.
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

  /**
   * The draft, as `animalSchema` wants it.
   *
   * Cleared boxes travel as an explicit `undefined`: on an edit, a field the
   * patch never mentions keeps its old value, so a safety note somebody
   * deleted because it stopped being true would come straight back.
   */
  function fields(source: Draft) {
    const text = (value: string) => (value.trim() === "" ? undefined : value.trim());

    return {
      species: source.species,
      // Only a species with kinds carries one; switching a draft from Reptile
      // back to Cat must not leave "gecko" behind on a cat.
      kind: kindsOf(source.species).length === 0 ? undefined : text(source.kind),
      name: text(source.name),
      color: text(source.color),
      // Only a dog wears one here; switching a draft to Cat drops it.
      collarColor: source.species === "dog" ? source.collar : undefined,
      sex: source.sex,
      dob: source.dob === "" ? undefined : new Date(`${source.dob}T12:00:00`),
      dobIsEstimate: source.dobIsEstimate,
      // A pet is not sold, boarded, or processed. Everything this screen
      // creates is a member of the household until it is not.
      status: source.status,
      // The date of death travels with the status both ways: the schema
      // refuses one on a living animal, so putting a pet back clears it.
      ...(source.status === "deceased"
        ? { diedOn: fromDateInput(source.diedOn), causeOfDeath: text(source.cause) }
        : editing?.diedOn === undefined
          ? {}
          : { diedOn: undefined, causeOfDeath: undefined }),
      ownership: "own" as const,
      safetyLevel: source.safetyLevel,
      safetyNotes: text(source.safetyNotes),
      photoKeys: editing?.photoKeys ?? [],
      customInstructions: text(source.customInstructions),
      notes: text(source.notes),
      // Each only where it means something, and cleared when the species
      // changes, so a cat switched to a dog does not keep a colony.
      colonyCount:
        source.species === "cat" && Number(source.colony) > 1 ? Number(source.colony) : undefined,
      working: source.species === "dog" && source.working ? true : undefined,
      fixed:
        source.species === "reptile" || source.fixed === "" ? undefined : source.fixed === "yes",
    };
  }

  // A death is asked about once before it saves (decision 99), in place where
  // the Save button is. Asked again if the status or the day changes.
  const [askedDeath, setAskedDeath] = useState<string | undefined>();
  const deathKey = `${draft.status}:${draft.diedOn}`;
  const newDeath = draft.status === "deceased" && editing?.status !== "deceased";
  const askingDeath = newDeath && askedDeath === deathKey;
  // Q15: her chores and feedings end with her, offered here and on by default.
  const care = editing === undefined ? undefined : endCare.find([editing.id]);
  const careToEnd = care === undefined ? undefined : careWords(care);
  const diedOnWords = fromDateInput(draft.diedOn)?.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
  });

  async function save() {
    setErrors({});
    // Eli, 2026-12-16: every pet has a color. It is how a housesitter tells
    // two black cats apart, and what their face in every list is drawn from.
    if (draft.color.trim() === "") {
      setErrors({ color: "Say their color, like black and white or orange tabby." });
      return;
    }
    if (draft.status === "deceased" && fromDateInput(draft.diedOn) === undefined) {
      setErrors({ diedOn: "Say the day it happened." });
      return;
    }
    if (newDeath && !askingDeath) {
      setAskedDeath(deathKey);
      return;
    }
    setBusy(true);

    try {
      const patch = fields(draft);
      const result =
        editing === undefined
          ? await mutations.create(patch as never)
          : await mutations.update(editing.id, patch as Partial<Animal>);

      if (!result.ok) {
        reportErrors(result.error);
        return;
      }

      if (
        askingDeath &&
        editing !== undefined &&
        care !== undefined &&
        careToEnd !== undefined &&
        endingCare
      ) {
        const ended = await endCare.end([editing.id], care);
        show({
          message: ended.ok
            ? `Saved. ${careToEnd} ended`
            : "Saved, but some of the chores and feedings could not be ended",
          tone: ended.ok ? "success" : "danger",
          // Takes the whole save back: every field it wrote, as it was, and
          // the chores and feedings it ended.
          action: {
            label: "Undo",
            onAct: () =>
              void (async () => {
                await ended.undo();
                const before = Object.fromEntries(
                  Object.keys(patch).map((key) => [key, editing[key as keyof Animal]]),
                ) as Partial<Animal>;
                const back = await mutations.update(editing.id, before);
                show(
                  back.ok
                    ? { message: `${displayName(editing)} is as before`, tone: "success" }
                    : { message: `Could not put back ${displayName(editing)}`, tone: "danger" },
                );
              })(),
          },
        });
        onClose();
        return;
      }

      show({
        message: editing === undefined ? `${patch.name ?? "Pet"} added` : "Saved",
        tone: "success",
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove(pet: Animal) {
    const records = health.filter((record) => record.animalId === pet.id).length;
    const rations = plansFeeding(pet.id, plans).length;

    const confirmed = await confirmDelete({
      // An animal is an aggregate root: everything about it hangs off this
      // record (§4.5 clause 3).
      tier: "typed",
      recordName: displayName(pet),
      entity: "pet",
      dependents: [
        ...(records === 0
          ? []
          : [
              {
                entity: "Health record",
                label: `${records} vet visit${records === 1 ? "" : "s"} and treatment${records === 1 ? "" : "s"}`,
                effect: "deleted" as const,
              },
            ]),
        ...(rations === 0
          ? []
          : [
              {
                entity: "Feeding plan",
                label: `${rations} feeding plan${rations === 1 ? "" : "s"}`,
                effect: "detached" as const,
              },
            ]),
      ],
      consequence:
        "They come off the housesitter guide with everything recorded about them. Restorable from Trash.",
    });
    if (!confirmed) return;

    const result = await mutations.remove(pet.id);
    if (!result.ok) {
      show({ message: "Could not delete that pet", tone: "danger" });
      return;
    }

    show({
      message: `${displayName(pet)} deleted`,
      action: { label: "Undo", onAct: () => void mutations.restoreRecord(pet.id) },
    });
    onDeleted?.();
  }

  return (
    <Modal
      placement="side"
      // The Cats page adds a cat, and says so; switching the species retitles it.
      title={
        editing === undefined
          ? `Add a ${PET_SPECIES_LABELS[draft.species].toLowerCase()}`
          : `Edit ${displayName(editing)}`
      }
      onClose={onClose}
      footer={
        <>
          {askingDeath ? (
            <p role="status" className="w-full text-density text-ink">
              Record that {draft.name.trim() || "this pet"} died
              {diedOnWords === undefined ? "" : ` on ${diedOnWords}`}? Every record stays on the
              pet&apos;s page, and changing the status puts them back.
            </p>
          ) : null}
          {askingDeath && careToEnd !== undefined ? (
            <Checkbox
              className="w-full"
              label={`End ${draft.name.trim() || "this pet"}'s ${careToEnd}`}
              hint="Undo puts them back."
              checked={endingCare}
              onChange={(event) => setEndingCare(event.target.checked)}
            />
          ) : null}
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            {askingDeath ? "Record death" : editing === undefined ? "Add them" : "Save changes"}
          </Button>
          {askingDeath ? (
            <Button onClick={() => setAskedDeath(undefined)}>Go back</Button>
          ) : (
            <Button onClick={onClose}>Cancel</Button>
          )}
          {editing === undefined ? null : (
            // The editor closes first, so the typed confirmation is the
            // only dialog on screen.
            <Button
              variant="danger"
              className="ml-auto"
              onClick={() => {
                onClose();
                void remove(editing);
              }}
            >
              Delete
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <FormGroup title="Who they are">
          <TextInput
            label="Name"
            required
            value={draft.name}
            error={errors["name"] ?? errors["tagNumber"]}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
          <div className="grid grid-cols-1 items-start gap-density sm:grid-cols-2">
            <Select
              label="Species"
              value={draft.species}
              options={PET_SPECIES.map((species) => ({
                value: species,
                label: PET_SPECIES_LABELS[species],
              }))}
              onChange={(event) => {
                const species = event.target.value as PetSpecies;
                const kinds = kindsOf(species);
                // One kind to choose from is no choice: fill it in.
                setDraft({ ...draft, species, kind: kinds.length === 1 ? (kinds[0] ?? "") : "" });
              }}
            />
            {kindsOf(draft.species).length === 0 ? null : (
              <Select
                label="Kind"
                required
                value={draft.kind}
                error={errors["kind"]}
                options={[
                  { value: "", label: "Choose…" },
                  ...kindsOf(draft.species).map((kind) => ({
                    value: kind,
                    label: KIND_LABELS[kind] ?? kind,
                  })),
                ]}
                onChange={(event) => setDraft({ ...draft, kind: event.target.value })}
              />
            )}
          </div>
          {draft.species === "cat" ? (
            <TextInput
              label="How many cats"
              type="number"
              inputMode="numeric"
              step="1"
              min={1}
              max={200}
              hint="Barn cats kept as one colony go on one record. Feeding counts every cat."
              value={draft.colony}
              error={errors["colonyCount"]}
              onChange={(event) => setDraft({ ...draft, colony: event.target.value })}
            />
          ) : null}
          {draft.species === "dog" ? (
            <Checkbox
              label="Working dog"
              hint="Works stock or guards."
              checked={draft.working}
              onChange={(event) => setDraft({ ...draft, working: event.target.checked })}
            />
          ) : null}
        </FormGroup>

        <FormGroup title="How they look">
          {/* Their face as every list will draw it, redrawn as the color is typed. */}
          <div className="flex items-start gap-density">
            <AnimalFace
              name={draft.name.trim() || PET_SPECIES_LABELS[draft.species]}
              coat={draft.color}
              collar={draft.species === "dog" ? draft.collar : undefined}
              decorative
              size="lg"
            />
            <TextInput
              className="min-w-0 flex-1"
              label="Color"
              required
              hint="Black and white, orange tabby, seal point, calico."
              value={draft.color}
              error={errors["color"]}
              onChange={(event) => {
                setDraft({ ...draft, color: event.target.value });
                // The ask goes once it is answered, not at the next save.
                if (errors["color"] !== undefined) {
                  const { color: _answered, ...rest } = errors;
                  setErrors(rest);
                }
              }}
            />
          </div>
          {draft.species === "dog" ? (
            <CollarColorPicker
              label="Collar"
              value={draft.collar}
              onChange={(collar) => setDraft({ ...draft, collar })}
            />
          ) : null}
        </FormGroup>

        <FormGroup title="Age and sex">
          <div className="grid grid-cols-1 items-start gap-density sm:grid-cols-2">
            <Select
              label="Sex"
              value={draft.sex}
              error={errors["sex"]}
              options={toOptions(SEXES.filter((sex) => sex !== "steer"))}
              onChange={(event) => setDraft({ ...draft, sex: event.target.value as Sex })}
            />
            {draft.species === "reptile" ? null : (
              <Select
                label="Spayed or neutered"
                value={draft.fixed}
                error={errors["fixed"]}
                options={[
                  { value: "", label: "Not known" },
                  { value: "yes", label: "Yes" },
                  { value: "no", label: "No" },
                ]}
                onChange={(event) =>
                  setDraft({ ...draft, fixed: event.target.value as Draft["fixed"] })
                }
              />
            )}
          </div>
          <TextInput
            label="Date of birth"
            type="date"
            hint="A rescue rarely has one. Put your best guess."
            value={draft.dob}
            error={errors["dob"]}
            onChange={(event) => setDraft({ ...draft, dob: event.target.value })}
          />
          <Checkbox
            label="That date is a guess"
            checked={draft.dobIsEstimate}
            onChange={(event) => setDraft({ ...draft, dobIsEstimate: event.target.checked })}
          />
        </FormGroup>

        <FormGroup title="Handling" detail="A housesitter reads this first.">
          <Select
            label="Handling level"
            value={String(draft.safetyLevel)}
            error={errors["safetyLevel"]}
            options={SAFETY_OPTIONS}
            onChange={(event) =>
              setDraft({ ...draft, safetyLevel: Number(event.target.value) as SafetyLevel })
            }
          />
          <TextArea
            label="Why that level"
            rows={2}
            hint='"Barks at the gate but is fine once you are in."'
            value={draft.safetyNotes}
            error={errors["safetyNotes"]}
            onChange={(event) => setDraft({ ...draft, safetyNotes: event.target.value })}
          />
          <TextArea
            label="Instructions"
            rows={3}
            hint="Goes on the guide word for word."
            value={draft.customInstructions}
            error={errors["customInstructions"]}
            onChange={(event) => setDraft({ ...draft, customInstructions: event.target.value })}
          />
        </FormGroup>

        <FormGroup title="Notes">
          <TextArea
            label="Notes"
            hideLabel
            rows={2}
            value={draft.notes}
            error={errors["notes"]}
            onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          />
        </FormGroup>

        {editing === undefined ? null : (
          // The way back from a death recorded by mistake, and the place to
          // correct its date. A new pet is with us, so it is not asked.
          <FormGroup title="Status">
            <Select
              label="Status"
              hideLabel
              value={draft.status}
              options={[...new Set<AnimalStatus>(["active", "deceased", editing.status])].map(
                (status) => ({ value: status, label: PLACE_WORDS[status] }),
              )}
              onChange={(event) => {
                const status = event.target.value as AnimalStatus;
                setDraft({
                  ...draft,
                  status,
                  diedOn:
                    status === "deceased" && draft.diedOn === "" ? todayInput() : draft.diedOn,
                });
              }}
            />
            {draft.status === "deceased" ? (
              <>
                <TextInput
                  label="Died on"
                  type="date"
                  required
                  value={draft.diedOn}
                  error={errors["diedOn"]}
                  onChange={(event) => setDraft({ ...draft, diedOn: event.target.value })}
                />
                <TextInput
                  label="Cause"
                  hint="What happened, if known."
                  value={draft.cause}
                  error={errors["causeOfDeath"]}
                  onChange={(event) => setDraft({ ...draft, cause: event.target.value })}
                />
              </>
            ) : null}
          </FormGroup>
        )}
      </div>
    </Modal>
  );
}

/**
 * One part of the pet form, under its own heading.
 *
 * A fieldset with a floated legend: floated, the legend sits inside the
 * group as its first row instead of on its border, so the hairline above
 * each group after the first is the only line drawn.
 */
function FormGroup({
  title,
  detail,
  children,
}: {
  readonly title: string;
  readonly detail?: string;
  readonly children: ReactNode;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-density border-t border-rule pt-5 first:border-t-0 first:pt-0">
      <legend className="float-left w-full">
        <span className="block font-heading text-lg font-semibold text-ink">{title}</span>
        {detail === undefined ? null : <span className="block text-sm text-muted">{detail}</span>}
      </legend>
      {children}
    </fieldset>
  );
}
