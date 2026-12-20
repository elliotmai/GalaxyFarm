"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  Button,
  buttonClass,
  Checkbox,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

import type { OwnerCow } from "@/lib/owner-cattle-store";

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
  // Open already when any of it is filled in, so an edit never hides what is on file.
  const [more] = useState(
    () =>
      value.identification !== "" ||
      value.breed !== "" ||
      value.bornMonth !== "" ||
      (value.notes ?? "") !== "",
  );
  return (
    <div className="flex flex-col gap-density">
      <div className="grid gap-density sm:grid-cols-2">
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
        {who === "cow" ? (
          <TextInput
            label="Name (optional)"
            value={value.name}
            onChange={(event) => set({ name: event.target.value })}
            maxLength={80}
            hint="What you call her."
          />
        ) : null}
      </div>
      {/* Color is enough to start (audit H2): the rest waits behind one line. */}
      <details open={more} className="rounded-density border border-rule bg-panel px-3">
        <summary className="flex min-h-target cursor-pointer items-center font-semibold text-action">
          {who === "cow" ? "More about her" : "More about the calf"}
        </summary>
        <div className="grid gap-density pb-3 sm:grid-cols-2">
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
          {who === "calf" ? (
            <TextArea
              label="Notes (optional)"
              value={value.notes ?? ""}
              onChange={(event) => set({ notes: event.target.value })}
              maxLength={5000}
              className="sm:col-span-2"
            />
          ) : null}
        </div>
      </details>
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
  /** Cows added in this sitting, listed above the form so each save shows it was kept. */
  const [added, setAdded] = useState<readonly { readonly id: string; readonly label: string }[]>(
    [],
  );
  /** Bumped after each add: a fresh key empties the fields and closes "More about her". */
  const [round, setRound] = useState(0);

  // Adding from a page stays on the form, ready for the next cow (audit H2):
  // most people bring several. Edits and the farm's sheet go back where they came from.
  function finish(savedId?: string) {
    if (onDone !== undefined) {
      onDone();
      router.refresh();
      return;
    }
    if (doneHref === undefined) return;
    if (cow === undefined && savedId !== undefined) {
      const label = [fields.tag.trim(), fields.color.trim(), fields.name.trim()]
        .filter((part) => part !== "")
        .join(", ");
      setAdded((now) => [...now, { id: savedId, label: label === "" ? "A cow" : label }]);
      setFields(fieldsOf(undefined));
      setCalf(fieldsOf(undefined));
      setHasCalf(false);
      setRound((now) => now + 1);
      return;
    }
    router.push(doneHref);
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
      {added.length > 0 && doneHref !== undefined ? (
        <section
          aria-label="Added so far"
          className="flex flex-col gap-2 rounded-density border border-rule bg-panel p-3"
        >
          <h2 className="text-base font-semibold text-ink">
            {added.length === 1 ? "1 cow added" : `${added.length} cows added`}
          </h2>
          <ul className="flex flex-col">
            {added.map((one) => (
              <li key={one.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-words text-ink">{one.label}</span>
                <Link
                  href={`${doneHref}/${one.id}/edit`}
                  className="inline-flex min-h-target shrink-0 items-center font-semibold text-action underline-offset-4 hover:underline"
                >
                  Edit
                </Link>
              </li>
            ))}
          </ul>
          <Link href={doneHref} className={buttonClass("secondary", { className: "self-start" })}>
            Done
          </Link>
        </section>
      ) : null}

      <fieldset className="flex flex-col gap-density">
        <legend className="mb-2 font-heading text-xl font-semibold text-ink">
          {added.length > 0 ? "Add another" : "The cow"}
        </legend>
        <CattleFields key={round} who="cow" value={fields} onChange={setFields} />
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
            <CattleFields key={round} who="calf" value={calf} onChange={setCalf} />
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
      </div>
      {/* Apart from Save and plainly red, so it is never pressed for it (audit H2). */}
      {cow === undefined ? null : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void remove()}
          className="mt-6 inline-flex min-h-target items-center self-start font-semibold text-danger underline-offset-4 hover:underline disabled:opacity-50"
        >
          {removeLabel}
        </button>
      )}
    </form>
  );
}
