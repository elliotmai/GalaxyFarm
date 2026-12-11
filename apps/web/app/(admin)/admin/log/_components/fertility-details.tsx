"use client";

import { useState } from "react";
import { useLogDraft } from "@/lib/log-draft";

import { Select, TextInput, toOptions } from "@galaxy-farm/ui";
import {
  fertilityTestSchema,
  FERTILITY_VERDICTS,
  type FertilityTest,
  type FertilityVerdict,
} from "@galaxy-farm/module-cattle";

import { defaultRetestDate, canTestFertility } from "@/lib/herd-events";
import { toDateInput } from "@/lib/date-input";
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
 * Breeding soundness exam on a bull, from the Log (spec §5.2).
 *
 * The verdict is the vet's call, so it starts blank: a result nobody chose is
 * the one that gets recorded by mistake. One exam per bull, all with the same
 * date, vet and notes. The next exam is due a year on by default and can be
 * changed.
 */

function optionalNumber(value: string): number | undefined {
  return value.trim() === "" ? undefined : Number(value);
}

export function FertilityDetails({ propertyId, actorId, animals, onSaved }: DetailsProps) {
  const label = useAnimalLabel(propertyId);
  const api = useMutations<FertilityTest>(
    "fertilityTests",
    "fertilityTests",
    fertilityTestSchema,
    propertyId,
    actorId,
  );

  const [date, setDate] = useState(todayValue);
  const [retestDue, setRetestDue] = useState(() => toDateInput(defaultRetestDate(new Date())));
  const [verdict, setVerdict] = useState<FertilityVerdict | "">("");
  const [scrotal, setScrotal] = useLogDraft("fertility.scrotal", "");
  const [motility, setMotility] = useLogDraft("fertility.motility", "");
  const [morphology, setMorphology] = useLogDraft("fertility.morphology", "");
  const [vet, setVet] = useLogDraft("fertility.vet", "");
  const [notes, setNotes] = useLogDraft("fertility.notes", "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  // Only bulls can take the exam (the Log's eligibility already says so); the
  // filter here keeps the write honest if one is ever handed in by mistake.
  const bulls = animals.filter((animal) => canTestFertility(animal));

  async function submit() {
    setError(undefined);
    if (verdict === "") return setError("Choose the result the vet gave.");
    if (date === "") return setError("Say the day of the exam.");

    setBusy(true);
    try {
      let saved = 0;
      for (const bull of bulls) {
        const result = await api.create({
          animalId: bull.id,
          date: atNoon(date),
          verdict,
          ...(optionalNumber(scrotal) === undefined
            ? {}
            : { scrotalCircumferenceCm: optionalNumber(scrotal) }),
          ...(optionalNumber(motility) === undefined
            ? {}
            : { motilityPercent: optionalNumber(motility) }),
          ...(optionalNumber(morphology) === undefined
            ? {}
            : { morphologyPercent: optionalNumber(morphology) }),
          ...(vet.trim() === "" ? {} : { vet: vet.trim() }),
          ...(retestDue === "" ? {} : { retestDueOn: atNoon(retestDue) }),
          ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
        } as never);
        if (!result.ok) {
          setError(
            `${bull.tagNumber ?? "A bull"}: ${errorText(result.error)}${saved === 0 ? "" : ` (recorded for ${forCount(saved)} before this)`}`,
          );
          return;
        }
        saved += 1;
      }
      onSaved({
        headline: `Exam recorded for ${forCount(saved)}`,
        detail: `${verdict}. On each bull's record.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <DetailsForm
      title="Fertility test"
      who={whoLine(bulls, label)}
      onSubmit={() => void submit()}
      submitLabel={`Save for ${forCount(bulls.length)}`}
      submitDisabled={bulls.length === 0}
      busy={busy}
      error={error}
    >
      <div className="grid grid-cols-2 gap-density">
        <TextInput
          label="Date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
        />
        <TextInput
          label="Next exam due"
          type="date"
          value={retestDue}
          onChange={(event) => setRetestDue(event.target.value)}
        />
      </div>
      <Select
        label="Result"
        value={verdict}
        placeholder="Choose the result"
        onChange={(event) => setVerdict(event.target.value as FertilityVerdict)}
        options={toOptions(FERTILITY_VERDICTS)}
        required
      />
      <div className="grid grid-cols-3 gap-density">
        <TextInput
          label="Scrotal (cm)"
          type="number"
          inputMode="decimal"
          step="0.1"
          value={scrotal}
          onChange={(event) => setScrotal(event.target.value)}
        />
        <TextInput
          label="Motility (%)"
          type="number"
          inputMode="decimal"
          value={motility}
          onChange={(event) => setMotility(event.target.value)}
        />
        <TextInput
          label="Normal (%)"
          type="number"
          inputMode="decimal"
          value={morphology}
          onChange={(event) => setMorphology(event.target.value)}
        />
      </div>
      <TextInput label="Vet" value={vet} onChange={(event) => setVet(event.target.value)} />
      <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
    </DetailsForm>
  );
}
