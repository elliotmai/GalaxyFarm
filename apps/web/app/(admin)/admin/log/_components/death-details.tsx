"use client";

import { useState } from "react";

import { TextInput } from "@galaxy-farm/ui";
import { animalSchema, displayName, type Animal } from "@galaxy-farm/core";

import { deathPatch } from "@/lib/herd-events";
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

/**
 * Death, from the Log: one date and one cause for an animal or a run of them.
 *
 * Writes the animal itself (status, date of death, cause) in one update, the
 * same fields the animal's own page reads. Nothing else is touched: a dead
 * cow's past records stay where they were.
 */
export function DeathDetails({ propertyId, actorId, animals, onSaved }: DetailsProps) {
  const api = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);

  const [date, setDate] = useState(todayValue);
  const [cause, setCause] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(undefined);
    if (date === "") return setError("Say the day it happened.");

    setBusy(true);
    try {
      let saved = 0;
      for (const animal of animals) {
        const result = await api.update(animal.id, deathPatch({ diedOn: atNoon(date), cause }));
        if (!result.ok) {
          setError(
            `${displayName(animal)}: ${errorText(result.error)}${saved === 0 ? "" : ` (recorded for ${forCount(saved)} before this)`}`,
          );
          return;
        }
        saved += 1;
      }
      onSaved({
        headline: `Recorded for ${forCount(saved)}`,
        detail: `Status set to deceased, ${date}. Her records stay on her page.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DetailsForm
      title="Death"
      who={whoLine(animals)}
      onSubmit={() => void submit()}
      submitLabel={`Record death${animals.length === 1 ? "" : ` for ${forCount(animals.length)}`}`}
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
      <TextInput
        label="Cause"
        hint="What happened, if known. It is what turns single losses into a pattern."
        value={cause}
        onChange={(event) => setCause(event.target.value)}
      />
    </DetailsForm>
  );
}
