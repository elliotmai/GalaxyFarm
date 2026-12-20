"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useId, useRef, useState } from "react";

import {
  animalSchema,
  herdClash,
  HORNS,
  HORNS_LABELS,
  SEXES,
  type Animal,
  type Horns,
  type NamePart,
  type OwnerNames,
  type AnimalStatus,
  type SafetyLevel,
  type Sex,
  type TagColor,
  type Ulid,
} from "@galaxy-farm/core";
import { Button, Checkbox, Select, TextInput } from "@galaxy-farm/ui";
import {
  carrierSummary,
  cattleProfileSchema,
  withCarriers,
  type CattleProfile,
} from "@galaxy-farm/module-cattle";

import { CarrierFields, carriersToSave } from "./carrier-fields";
import { HerdIdentityFields, identityFields, type HerdIdentity } from "./herd-identity-fields";
import { NamePicker } from "./name-picker";
import { SecondTag } from "./second-tag";
import { TagColorPicker } from "./tag-color-picker";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * Who an animal is, edited in one short form (Eli, 2026-12-01): her tags,
 * color, marks and breed, her name, sex, birthday and where she is. The
 * owner's page edits her herd with it in place, and her own page opens it from
 * its Edit button. Pens, handling and papers stay on their own screens: this
 * is the part people fix while standing beside her.
 *
 * Color is required. No two animals in one herd share tag color, tag number,
 * color and marks.
 */

/** Where a customer's cow is, in the words people use about her. */
const CLIENT_PLACES: readonly { value: AnimalStatus; label: string }[] = [
  { value: "departed", label: "At home" },
  { value: "expected", label: "Coming" },
  { value: "boarding", label: "Here" },
  { value: "sold", label: "Sold" },
  { value: "deceased", label: "Died" },
];

const OUR_PLACES: readonly { value: AnimalStatus; label: string }[] = [
  { value: "active", label: "Here" },
  { value: "retired", label: "Retired" },
  { value: "sold", label: "Sold" },
  { value: "deceased", label: "Died" },
  { value: "processed", label: "Processed" },
];

const SEX_WORDS: Readonly<Record<Sex, string>> = {
  female: "Female",
  male: "Bull",
  steer: "Steer",
  unknown: "Not sure",
};

export const PLACE_WORDS: Readonly<Record<AnimalStatus, string>> = {
  active: "Here",
  boarding: "Here",
  departed: "At home",
  expected: "Coming",
  retired: "Retired",
  sold: "Sold",
  deceased: "Died",
  processed: "Processed",
};

interface Draft {
  tagNumber: string;
  tagSays: string;
  registeredName: string;
  tagColor: TagColor | undefined;
  secondTag: string;
  secondTagColor: TagColor | undefined;
  identity: HerdIdentity;
  name: string;
  callName: string;
  nameParts: readonly NamePart[] | undefined;
  horns: Horns | undefined;
  sex: Sex;
  dob: string;
  dobIsEstimate: boolean;
  status: AnimalStatus;
}

function draftOf(animal: Animal | undefined, client: boolean): Draft {
  return {
    tagNumber: animal?.tagNumber ?? "",
    tagSays: animal?.tagSays ?? "",
    registeredName: animal?.registeredName ?? "",
    tagColor: animal?.tagColor,
    secondTag: animal?.secondTag ?? "",
    secondTagColor: animal?.secondTagColor,
    identity: {
      color: animal?.color ?? "",
      marks: animal?.marks ?? "",
      breed: animal?.breed ?? "",
    },
    name: animal?.name ?? "",
    callName: animal?.callName ?? "",
    nameParts: animal?.nameParts,
    horns: animal?.horns,
    sex: animal?.sex ?? "female",
    dob: animal?.dob === undefined ? "" : new Date(animal.dob).toISOString().slice(0, 10),
    dobIsEstimate: animal?.dobIsEstimate ?? true,
    status: animal?.status ?? (client ? "departed" : "active"),
  };
}

export function AnimalEditor({
  animal,
  ownerId,
  ownerName,
  owner,
  animals,
  propertyId,
  actorId,
  onSaved,
  onCancel,
  children,
}: {
  /** The animal to edit; leave out to add one. */
  readonly animal?: Animal | undefined;
  /** For a new animal: whose herd she joins. Leave out for ours. */
  readonly ownerId?: Ulid | undefined;
  /** For the clash message: "already in Haney's herd". */
  readonly ownerName?: string | undefined;
  /** Her owner's first and last name, to show what she will be called. */
  readonly owner?: OwnerNames | undefined;
  readonly animals: readonly Animal[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onSaved: (animal: Animal) => void;
  readonly onCancel: () => void;
  /** More actions under the form, beside Save and Cancel. */
  readonly children?: React.ReactNode;
}) {
  const formId = useId();
  const mutations = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const client = animal === undefined ? ownerId !== undefined : animal.ownership === "client";
  const [draft, setDraft] = useState<Draft>(() => draftOf(animal, client));
  // The horns as the editor opened. Only a change made here is written to the
  // profile, so a profile that arrives after the form opened is never overwritten.
  const [hornsAtOpen] = useState(draft.horns);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  // A death is asked about once before it saves (decision 99): one stray tap
  // on "Died" must not be what takes her off the herd. Asked in place, where
  // the Save button is, so no second dialog opens over an editor in a sheet.
  const [askingDeath, setAskingDeath] = useState(false);
  const newDeath = draft.status === "deceased" && animal?.status !== "deceased";
  // Her carrier results: the cattle profile holds them. Only the ones changed here
  // are written, so a result on file that nobody touched is never overwritten.
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", { propertyId });
  const profileMutations = useMutations<CattleProfile>(
    "cattleProfiles",
    "cattleProfiles",
    cattleProfileSchema,
    propertyId,
    actorId,
  );
  const profile =
    animal === undefined ? undefined : profiles.find((entry) => entry.animalId === animal.id);
  const savedCarriers: Record<string, string | undefined> = Object.fromEntries(
    carrierSummary(profile?.geneticTests ?? []).map(({ defect, condition }) => [defect, condition]),
  );
  const [carriers, setCarriers] = useState<Record<string, string | undefined>>({});

  const places = client ? CLIENT_PLACES : OUR_PLACES;
  const placeOptions = places.some((place) => place.value === draft.status)
    ? places
    : [...places, { value: draft.status, label: PLACE_WORDS[draft.status] }];

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors({});
    setAskingDeath(false);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    const identity = identityFields(draft.identity);
    if (identity.color === undefined) {
      setErrors({ color: "Give her color. With no tag it is how she is told apart." });
      return;
    }
    const tagNumber = draft.tagNumber.trim() === "" ? undefined : draft.tagNumber.trim();
    const owner = animal === undefined ? ownerId : animal.ownerId;
    const ownership = client ? ("client" as const) : ("own" as const);
    const clash = herdClash(
      {
        ownership,
        ownerId: client ? owner : undefined,
        tagColor: draft.tagColor,
        tagNumber,
        ...identity,
      },
      animals,
      animal?.id,
    );
    if (clash !== undefined) {
      const who = ownerName === undefined ? "this herd" : `${ownerName}'s herd`;
      const message = `${clash.tagNumber ?? clash.name ?? "Another animal"} is already in ${who} with the same tag, color and marks. Add marks that tell them apart.`;
      setErrors({ marks: message });
      return;
    }
    const second = draft.secondTag.trim() === "" ? undefined : draft.secondTag.trim();
    const fields = {
      ...identity,
      tagNumber,
      // Said even when empty too, so clearing them clears them.
      tagSays: draft.tagSays.trim() === "" ? undefined : draft.tagSays.trim(),
      registeredName:
        client || draft.registeredName.trim() === "" ? undefined : draft.registeredName.trim(),
      // Said even when empty, so taking a tag or its color off clears it. A
      // blank tag keeps its color: "the Haney blue tag cow" (Eli, 2026-12-03).
      tagColor: draft.tagColor,
      secondTag: second,
      secondTagColor: second === undefined ? undefined : draft.secondTagColor,
      name: draft.name.trim() === "" ? undefined : draft.name.trim(),
      callName: !client || draft.callName.trim() === "" ? undefined : draft.callName.trim(),
      // Picking "what we call her" with nothing typed there would name her by
      // nothing, so the pick goes with the name.
      nameParts:
        draft.nameParts?.includes("callName") === true && (!client || draft.callName.trim() === "")
          ? draft.nameParts.filter((part) => part !== "callName").length === 0
            ? undefined
            : draft.nameParts.filter((part) => part !== "callName")
          : draft.nameParts,
      sex: draft.sex,
      dob: draft.dob === "" ? undefined : new Date(`${draft.dob}T00:00:00Z`),
      dobIsEstimate: draft.dobIsEstimate,
      status: draft.status,
      // A date of death on a living animal does not save, so putting her back
      // takes the date and the cause with it.
      ...(animal?.diedOn !== undefined &&
      draft.status !== "deceased" &&
      draft.status !== "processed"
        ? { diedOn: undefined, causeOfDeath: undefined }
        : {}),
    };
    if (newDeath && !askingDeath) {
      setAskingDeath(true);
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const result =
        animal === undefined
          ? await mutations.create({
              species: "cattle",
              ownership,
              ...(client && owner !== undefined ? { ownerId: owner } : {}),
              safetyLevel: 1 as SafetyLevel,
              photoKeys: [],
              ...fields,
            })
          : await mutations.update(animal.id, fields);
      if (!result.ok) {
        setErrors(
          result.error.kind === "validation"
            ? Object.fromEntries(
                result.error.issues.map((issue) => [
                  String(issue.path[0]),
                  humanizeValidationMessage(issue.message),
                ]),
              )
            : { color: "Could not save. Check the fields and try again." },
        );
        return;
      }
      const saved = result.value as Animal;
      // The horns live on the cattle profile (`hornStatus`), the one source. Only
      // a change made here is written, so a value on file is never overwritten.
      const changed = carriersToSave(carriers);
      const carrierPatch =
        Object.keys(changed).length > 0
          ? { geneticTests: withCarriers(profile?.geneticTests ?? [], changed) }
          : {};
      const hornPatch = draft.horns === hornsAtOpen ? {} : { hornStatus: draft.horns };
      if (Object.keys(carrierPatch).length + Object.keys(hornPatch).length > 0) {
        const written =
          profile === undefined
            ? await profileMutations.create({
                animalId: saved.id,
                breedComposition: [],
                geneticTests: [],
                registrations: [],
                ...carrierPatch,
                ...hornPatch,
              })
            : await profileMutations.update(profile.id, { ...carrierPatch, ...hornPatch });
        if (!written.ok) {
          setErrors({ carriers: "Her carrier results could not be saved. Try again." });
          return;
        }
      }
      onSaved(saved);
    } catch {
      setErrors({ color: "That did not save. Check the signal and try again." });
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
      aria-label={animal === undefined ? "New animal" : "Edit animal"}
    >
      <div className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-start gap-density max-sm:grid-cols-1">
        <TextInput
          label="Tag"
          numeric
          autoComplete="off"
          value={draft.tagNumber}
          error={errors["tagNumber"]}
          hint="Blank if the tag has no number, or she has no tag. Pick a color for a blank tag."
          onChange={(event) => set("tagNumber", event.target.value)}
        />
        <TagColorPicker
          label="Tag color"
          value={draft.tagColor}
          onChange={(value) => set("tagColor", value)}
        />
      </div>
      <div className="grid grid-cols-2 items-start gap-density max-sm:grid-cols-1">
        <TextInput
          label="Tag says"
          autoComplete="off"
          value={draft.tagSays}
          error={errors["tagSays"]}
          hint="Only when the tag is not just her number: Cass, Paisley. The tag is drawn exactly like this."
          onChange={(event) => set("tagSays", event.target.value)}
        />
        {client ? null : (
          <TextInput
            label="Registered name"
            autoComplete="off"
            value={draft.registeredName}
            error={errors["registeredName"]}
            hint="With the herd prefix, if she is registered: GLXY Cassiopeia. Her tag number is her ID."
            onChange={(event) => set("registeredName", event.target.value)}
          />
        )}
      </div>
      <SecondTag
        value={draft.secondTag}
        color={draft.secondTagColor}
        onChange={(value, color) => {
          set("secondTag", value);
          set("secondTagColor", color);
        }}
      />
      <div className="grid gap-density sm:grid-cols-2">
        <HerdIdentityFields
          idPrefix={`${formId}-identity`}
          value={draft.identity}
          errors={errors}
          onChange={(value) => set("identity", value)}
        />
        <CarrierFields
          value={{ ...savedCarriers, ...carriers }}
          onChange={(defect, condition) =>
            setCarriers((current) => ({ ...current, [defect]: condition }))
          }
        />
        {errors["carriers"] === undefined ? null : (
          <p role="alert" className="text-sm font-semibold text-danger sm:col-span-2">
            {errors["carriers"]}
          </p>
        )}
        <TextInput
          label={client ? "Owner's name for her" : "Name"}
          autoComplete="off"
          value={draft.name}
          error={errors["name"]}
          hint={
            client ? "What her owner calls her, or her tag says." : "If she is called something."
          }
          onChange={(event) => set("name", event.target.value)}
        />
        {client ? (
          <TextInput
            label="What we call her"
            autoComplete="off"
            value={draft.callName}
            error={errors["callName"]}
            hint="When the farm calls her something else. Philly, though her tag says Paisley."
            onChange={(event) => {
              const typed = event.target.value;
              setDraft((current) => ({
                ...current,
                callName: typed,
                // Giving her our own name means that is what she goes by,
                // unless somebody already picked how she is called.
                nameParts:
                  current.nameParts === undefined &&
                  current.callName.trim() === "" &&
                  typed.trim() !== ""
                    ? ["callName"]
                    : current.nameParts?.length === 1 &&
                        current.nameParts[0] === "callName" &&
                        typed.trim() === ""
                      ? undefined
                      : current.nameParts,
              }));
              setErrors({});
            }}
          />
        ) : null}
      </div>
      <div className="grid gap-density sm:grid-cols-3">
        <Select
          label="Sex"
          value={draft.sex}
          options={SEXES.map((value) => ({ value, label: SEX_WORDS[value] }))}
          onChange={(event) => set("sex", event.target.value as Sex)}
        />
        <Select
          label="Horns"
          value={draft.horns ?? ""}
          options={[
            { value: "", label: "Not sure" },
            ...HORNS.map((value) => ({ value, label: HORNS_LABELS[value] })),
          ]}
          onChange={(event) =>
            set("horns", event.target.value === "" ? undefined : (event.target.value as Horns))
          }
        />
        <div className="flex flex-col gap-1">
          <TextInput
            label="Born"
            type="date"
            value={draft.dob}
            error={errors["dob"]}
            onChange={(event) => set("dob", event.target.value)}
          />
          <Checkbox
            label="About then"
            checked={draft.dobIsEstimate}
            onChange={(event) => set("dobIsEstimate", event.target.checked)}
          />
        </div>
      </div>
      {client ? (
        <NamePicker
          animal={{
            ownership: "client",
            name: draft.name.trim() === "" ? undefined : draft.name,
            callName: draft.callName.trim() === "" ? undefined : draft.callName,
            tagNumber: draft.tagNumber.trim() === "" ? undefined : draft.tagNumber,
            tagSays: draft.tagSays.trim() === "" ? undefined : draft.tagSays,
            tagColor: draft.tagColor,
            color: draft.identity.color.trim() === "" ? undefined : draft.identity.color,
            marks: draft.identity.marks.trim() === "" ? undefined : draft.identity.marks,
            breed: draft.identity.breed.trim() === "" ? undefined : draft.identity.breed,
            horns: draft.horns,
          }}
          owner={owner}
          value={draft.nameParts}
          onChange={(value) => set("nameParts", value)}
        />
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-density font-semibold text-ink">Where she is</legend>
        <div className="flex flex-wrap gap-2">
          {placeOptions.map((place) => {
            const on = draft.status === place.value;
            return (
              <label
                key={place.value}
                className={`inline-flex min-h-target cursor-pointer items-center rounded-full border px-4 text-density font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action ${
                  on ? "border-action bg-action text-action-ink" : "border-edge bg-panel text-ink"
                }`}
              >
                <input
                  type="radio"
                  className="sr-only"
                  name={`${formId}-place`}
                  value={place.value}
                  checked={on}
                  onChange={() => set("status", place.value)}
                />
                {place.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-density">
        {askingDeath ? (
          <p role="status" className="w-full text-density text-ink">
            Record that {draft.name.trim() || draft.tagNumber.trim() || "this cow"} died? Every
            record stays on her page, and changing where she is puts her back.
          </p>
        ) : null}
        <Button type="submit" variant="primary" busy={busy}>
          {askingDeath ? "Record death" : animal === undefined ? "Add her" : "Save"}
        </Button>
        {askingDeath ? (
          <Button onClick={() => setAskingDeath(false)}>Go back</Button>
        ) : (
          <Button onClick={onCancel}>Cancel</Button>
        )}
        {children}
      </div>
    </form>
  );
}
