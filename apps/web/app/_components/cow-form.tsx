"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  Button,
  Checkbox,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

import type { OwnerCow } from "@/lib/owner-cattle-store";

/** The three house-rule conditions, in the order the form shows them. */
const CARRIER_FIELDS = [
  { defect: "TH", name: "Tibial hemimelia" },
  { defect: "PHA", name: "Pulmonary hypoplasia with anasarca" },
  { defect: "DS", name: "Developmental duplication" },
] as const;

const CONDITION_OPTIONS = [
  { value: "unknown", label: "Unknown" },
  { value: "free", label: "Free" },
  { value: "carrier", label: "Carrier" },
];

type Outcome =
  | { readonly ok: true; readonly id?: string | undefined }
  | { readonly ok: false; readonly error: string };

/** What the form sends: the browser's strings, checked again on the server. */
export interface CowFormInput {
  readonly id?: string | undefined;
  readonly cow: Fields;
  readonly calf?: (Fields & { readonly sex: string }) | null | undefined;
}

export interface Fields {
  name: string;
  tag: string;
  color: string;
  identification: string;
  breed: string;
  bornMonth: string;
  ageYears: string;
  /** TH, PHA and DS: "free", "carrier" or "unknown". Only a cow has them. */
  carriers?: Partial<Record<string, string>>;
  /** A calf's notes. A cow's are the farm's, so the cow form never sends them. */
  notes?: string;
}

function monthOf(date: Date | undefined): string {
  if (date === undefined) return "";
  const d = new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function fieldsOf(
  animal:
    | (Pick<OwnerCow, "tag" | "color" | "identification" | "breed" | "born"> & {
        readonly name?: string | undefined;
        readonly carriers?: Partial<Record<string, string>> | undefined;
        readonly notes?: string | undefined;
      })
    | undefined,
): Fields {
  return {
    notes: animal?.notes ?? "",
    name: animal?.name ?? "",
    tag: animal === undefined || animal.tag === "No tag" ? "" : animal.tag,
    color: animal?.color ?? "",
    identification: animal?.identification ?? "",
    breed: animal?.breed ?? "",
    bornMonth: monthOf(animal?.born),
    ageYears: "",
    carriers: animal?.carriers,
  };
}

/** The same fields for a cow and her calf: color required, the rest optional. */
function CattleFields({
  who,
  value,
  onChange,
}: {
  readonly who: "cow" | "calf";
  readonly value: Fields;
  readonly onChange: (next: Fields) => void;
}) {
  const set = (patch: Partial<Fields>) => onChange({ ...value, ...patch });
  return (
    <div className="grid gap-density sm:grid-cols-2">
      {who === "cow" ? (
        <TextInput
          label="Name (optional)"
          value={value.name}
          onChange={(event) => set({ name: event.target.value })}
          maxLength={80}
          hint="What you call her."
        />
      ) : null}
      <TextInput
        label="Color"
        value={value.color}
        onChange={(event) => set({ color: event.target.value })}
        hint={who === "cow" ? "Black, red baldy, gray..." : undefined}
        required
      />
      <TextInput
        label="Tag (optional)"
        value={value.tag}
        onChange={(event) => set({ tag: event.target.value })}
      />
      <TextInput
        label="Other identification (optional)"
        value={value.identification}
        onChange={(event) => set({ identification: event.target.value })}
        hint="Brand, tattoo, unique markings."
      />
      <TextInput
        label="Breed (optional)"
        value={value.breed}
        onChange={(event) => set({ breed: event.target.value })}
      />
      {who === "cow"
        ? CARRIER_FIELDS.map(({ defect, name }) => (
            <Select
              key={defect}
              label={`${defect} (${name})`}
              hint="A hair test says it. Unknown until one is on file."
              value={value.carriers?.[defect] ?? "unknown"}
              options={CONDITION_OPTIONS}
              onChange={(event) =>
                set({ carriers: { ...value.carriers, [defect]: event.target.value } })
              }
            />
          ))
        : null}
      {who === "calf" ? (
        <TextArea
          label="Notes (optional)"
          value={value.notes ?? ""}
          onChange={(event) => set({ notes: event.target.value })}
          maxLength={5000}
          className="sm:col-span-2"
        />
      ) : null}
      <TextInput
        label="Born (month and year)"
        type="month"
        value={value.bornMonth}
        onChange={(event) => set({ bornMonth: event.target.value, ageYears: "" })}
        hint="Or give an age instead."
      />
      <TextInput
        label="Age in years"
        type="number"
        inputMode="numeric"
        min={0}
        max={30}
        value={value.ageYears}
        onChange={(event) => set({ ageYears: event.target.value, bornMonth: "" })}
      />
    </div>
  );
}

/**
 * One cow and her calf at side. The owner uses it from "My cattle", and the
 * farm from Customers for somebody without an account; each passes its own
 * server actions, which check who may write for whom.
 */
export function CowForm({
  cow,
  save,
  remove: removeAction,
  doneHref,
  onDone,
  removeLabel = "Take her off my list",
}: {
  readonly cow?: OwnerCow | undefined;
  readonly save: (input: CowFormInput) => Promise<Outcome>;
  readonly remove: (id: string) => Promise<Outcome>;
  /** Where to go once saved, from a page. */
  readonly doneHref?: string | undefined;
  /** What to do once saved, from a sheet. */
  readonly onDone?: (() => void) | undefined;
  readonly removeLabel?: string | undefined;
}) {
  const router = useRouter();
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [busy, startTransition] = useTransition();
  const [fields, setFields] = useState<Fields>(fieldsOf(cow));
  const [hasCalf, setHasCalf] = useState(cow?.calf !== undefined);
  const [calf, setCalf] = useState<Fields>(fieldsOf(cow?.calf));
  const [calfSex, setCalfSex] = useState<string>(cow?.calf?.sex === "male" ? "male" : "female");
  const [error, setError] = useState<string | undefined>();

  // A new cow goes to her own page once saved, so the form does not sit on
  // with nothing to show it was kept. Edits go back to where they came from.
  function finish(savedId?: string) {
    if (onDone !== undefined) {
      onDone();
      router.refresh();
      return;
    }
    if (doneHref === undefined) return;
    // A new cow goes to her edit page, which exists; there is no detail page.
    const target =
      cow === undefined && savedId !== undefined ? `${doneHref}/${savedId}/edit` : doneHref;
    router.push(target);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const result = await save({
        ...(cow === undefined ? {} : { id: cow.id }),
        cow: { ...fields, notes: undefined },
        // Unticked on a cow that had a calf listed takes the calf off.
        calf: hasCalf ? { ...calf, sex: calfSex } : cow?.calf === undefined ? undefined : null,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: cow === undefined ? "Cow added" : "Saved", tone: "success" });
      finish(result.id);
    });
  }

  async function remove() {
    if (cow === undefined) return;
    // A cow is a whole animal with her history, so her name is typed to
    // delete her (§4.5 clause 3). With no tag and no color there is nothing
    // to type, and the dialog names what goes with her instead.
    const named = cow.tag !== "No tag" || cow.color !== undefined;
    const ok = await confirm({
      tier: named ? "typed" : "elevated",
      recordName: cow.tag === "No tag" ? (cow.color ?? "This cow") : cow.tag,
      entity: "cow",
      dependents:
        cow.calf === undefined ? [] : [{ entity: "Calf", label: cow.calf.tag, effect: "deleted" }],
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await removeAction(cow.id);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: "Taken off the list", tone: "success" });
      finish();
    });
  }

  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-6">
      <fieldset className="flex flex-col gap-density">
        <legend className="mb-2 font-heading text-xl font-semibold text-ink">The cow</legend>
        <CattleFields who="cow" value={fields} onChange={setFields} />
      </fieldset>

      <fieldset className="flex flex-col gap-density">
        <legend className="mb-2 font-heading text-xl font-semibold text-ink">Calf at side</legend>
        <Checkbox
          label="She has a calf with her"
          checked={hasCalf}
          onChange={(event) => setHasCalf(event.target.checked)}
        />
        {hasCalf ? (
          <>
            <Select
              label="Bull or heifer calf"
              value={calfSex}
              onChange={(event) => setCalfSex(event.target.value)}
              options={[
                { value: "female", label: "Heifer" },
                { value: "male", label: "Bull" },
              ]}
            />
            <CattleFields who="calf" value={calf} onChange={setCalf} />
          </>
        ) : null}
      </fieldset>

      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={busy}>
          {cow === undefined ? "Add cow" : "Save"}
        </Button>
        {cow === undefined ? null : (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void remove()}>
            {removeLabel}
          </Button>
        )}
      </div>
    </form>
  );
}
