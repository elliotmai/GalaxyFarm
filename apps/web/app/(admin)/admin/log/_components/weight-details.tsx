"use client";

import { useMemo, useState } from "react";
import { useLogDraft } from "@/lib/log-draft";

import { AnimalFace, Select, TextInput, faceOf, toOptions } from "@galaxy-farm/ui";
import {
  weightRecordSchema,
  WEIGHT_CONTEXTS,
  type WeightContext,
  type WeightRecord,
} from "@galaxy-farm/module-cattle";

import { MoreDisclosure } from "@/app/(admin)/_components/animal-page";
import { useMutations } from "@/lib/local/mutations";

import {
  atNoon,
  DetailsForm,
  errorText,
  forCount,
  todayValue,
  whoLine,
  type DetailsProps,
} from "./log-parts";

import { useAnimalLabel } from "@/lib/local/use-animal-label";
/**
 * Weights, one or a run of them (spec §5.2, issue #20).
 *
 * Weighing goes down a line of calves in a chute, so a run is one form with a
 * weight field per animal and the date and context shared. Each animal gets
 * its own `WeightRecord`, written through the weights screen's path and
 * schema. An animal left blank is skipped rather than weighed at nothing —
 * the one that would not go on the scale.
 */

export function WeightDetails({ propertyId, actorId, animals, onSaved }: DetailsProps) {
  const label = useAnimalLabel(propertyId);
  const api = useMutations<WeightRecord>(
    "weightRecords",
    "weightRecords",
    weightRecordSchema,
    propertyId,
    actorId,
  );

  // Kept like the other typed fields, as one line of text: a weight typed for
  // each animal, by id, so going back to change who is picked loses nothing.
  const [weightsText, setWeightsText] = useLogDraft("weight.values", "{}");
  const weights = useMemo(() => typedWeights(weightsText), [weightsText]);
  const setWeights = (
    change: (current: Readonly<Record<string, string>>) => Record<string, string>,
  ) => setWeightsText(JSON.stringify(change(weights)));
  const [context, setContext] = useState<WeightContext>("other");
  const [date, setDate] = useState(todayValue);
  const [notes, setNotes] = useLogDraft("weight.notes", "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const weighed = animals.filter((animal) => (weights[animal.id] ?? "").trim() !== "");

  async function submit() {
    setError(undefined);
    if (weighed.length === 0) {
      setError(animals.length === 1 ? "Enter the weight" : "Enter at least one weight");
      return;
    }

    setBusy(true);
    try {
      let saved = 0;
      for (const animal of weighed) {
        const result = await api.create({
          animalId: animal.id,
          date: atNoon(date),
          weightLb: Number(weights[animal.id]),
          context,
          ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
        } as never);

        if (!result.ok) {
          setError(
            `${label(animal)}: ${errorText(result.error)}${saved === 0 ? "" : ` (saved for ${forCount(saved)} before this)`}`,
          );
          // Keep what was not saved yet on screen to correct; drop the rest.
          setWeights((current) =>
            Object.fromEntries(
              Object.entries(current).filter(([id]) =>
                weighed.slice(saved).some((left) => left.id === id),
              ),
            ),
          );
          return;
        }
        saved += 1;
      }

      const skipped = animals.length - weighed.length;
      onSaved({
        headline: `Saved for ${forCount(saved)}`,
        detail:
          skipped === 0 ? "On each animal's history." : `${forCount(skipped)} left unweighed.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DetailsForm
      title="Weight"
      who={whoLine(animals, label)}
      onSubmit={() => void submit()}
      submitLabel={`Save for ${forCount(weighed.length === 0 ? animals.length : weighed.length)}`}
      busy={busy}
      error={error}
    >
      <TextInput
        label="Date"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        required
      />

      {/* One field per animal, in the order they come up the chute. The first
          one has focus on open: the scale is the reason the form is open. */}
      <ul
        aria-label="Weights"
        className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
      >
        {animals.map((animal, index) => (
          <li key={animal.id} className="flex items-center gap-3 px-3.5 py-2">
            <AnimalFace {...faceOf(animal, label(animal))} size="sm" />
            <span className="min-w-0 flex-1 truncate font-medium text-ink">{label(animal)}</span>
            <span className="w-32 shrink-0">
              <TextInput
                label={`Weight of ${label(animal)} (lb)`}
                hideLabel
                placeholder="lb"
                type="number"
                inputMode="decimal"
                numeric
                autoFocus={index === 0}
                value={weights[animal.id] ?? ""}
                onChange={(event) =>
                  setWeights((current) => ({ ...current, [animal.id]: event.target.value }))
                }
              />
            </span>
          </li>
        ))}
      </ul>

      <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />

      {/* Most weights are the same kind of weigh-in; the context is for the few that are not. */}
      <MoreDisclosure label="More">
        <Select
          label="When in her life"
          value={context}
          onChange={(event) => setContext(event.target.value as WeightContext)}
          options={toOptions(WEIGHT_CONTEXTS)}
        />
      </MoreDisclosure>
    </DetailsForm>
  );
}

/** What was typed, by animal id. Anything unreadable is nothing typed. */
function typedWeights(text: string): Readonly<Record<string, string>> {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}
