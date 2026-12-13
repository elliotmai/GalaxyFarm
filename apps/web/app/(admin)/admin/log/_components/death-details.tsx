"use client";

import { useState } from "react";
import { useLogDraft } from "@/lib/log-draft";

import { Button, Checkbox, Modal, TextInput, useToast } from "@galaxy-farm/ui";
import { animalSchema, type Animal } from "@galaxy-farm/core";

import { formatDay } from "@/lib/date-input";
import { beforeDeath, deathPatch } from "@/lib/herd-events";
import { useMutations } from "@/lib/local/mutations";
import { careWords, useEndCare } from "@/lib/end-care";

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
 * Death, from the Log: one date and one cause for an animal or a run of them.
 *
 * Writes the animal itself (status, date of death, cause) in one update, the
 * same fields the animal's own page reads. Nothing else is touched: a dead
 * cow's past records stay where they were. Her own chores and feedings are
 * offered to end with her (Q15), on by default, and Undo brings them back too.
 *
 * One deliberate confirm, naming every animal, because a quick group ("Whole
 * House 4") is one tap away from this form. And Undo, on the saved screen and
 * in a toast, which puts each animal back exactly as it was.
 */
export function DeathDetails({ propertyId, actorId, animals, onSaved }: DetailsProps) {
  const label = useAnimalLabel(propertyId);
  const api = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const { show } = useToast();

  const [date, setDate] = useState(todayValue);
  const [cause, setCause] = useLogDraft("death.cause", "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const endCare = useEndCare(propertyId, actorId);
  const [endingCare, setEndingCare] = useState(true);
  const care = endCare.find(animals.map((animal) => animal.id));
  const careToEnd = careWords(care);

  const one = animals.length === 1 ? animals[0] : undefined;
  const action =
    animals.length === 1 ? "Record death" : `Record death for ${forCount(animals.length)}`;

  async function undo(recorded: readonly Animal[]) {
    const failed: string[] = [];
    for (const animal of recorded) {
      const result = await api.update(animal.id, beforeDeath(animal));
      if (!result.ok) failed.push(label(animal));
    }
    if (failed.length > 0) {
      show({ message: `Could not put back ${failed.join(", ")}`, tone: "danger" });
      return;
    }
    onSaved({
      headline: "Taken back",
      detail:
        recorded.length === 1
          ? `${label(recorded[0] as Animal)} is as before. Nothing was recorded.`
          : `All ${recorded.length} are as before. Nothing was recorded.`,
    });
  }

  async function record() {
    setConfirming(false);
    setBusy(true);
    try {
      const recorded: Animal[] = [];
      for (const animal of animals) {
        const result = await api.update(animal.id, deathPatch({ diedOn: atNoon(date), cause }));
        if (!result.ok) {
          setError(
            `${label(animal)}: ${errorText(result.error)}${recorded.length === 0 ? "" : ` (recorded for ${forCount(recorded.length)} before this)`}`,
          );
          return;
        }
        recorded.push(animal);
      }

      const ended =
        endingCare && careToEnd !== undefined
          ? await endCare.end(
              recorded.map((animal) => animal.id),
              care,
            )
          : undefined;
      const undoAll = () =>
        void (async () => {
          await ended?.undo();
          await undo(recorded);
        })();
      show({
        message:
          (one === undefined
            ? `Death recorded for ${forCount(recorded.length)}`
            : `Death recorded for ${label(one)}`) +
          (ended === undefined
            ? ""
            : ended.ok
              ? `. ${careToEnd} ended`
              : ". Some chores and feedings could not be ended"),
        tone: ended?.ok === false ? "danger" : undefined,
        action: { label: "Undo", onAct: undoAll },
      });
      onSaved({
        headline: `Recorded for ${forCount(recorded.length)}`,
        detail: `Died ${formatDay(date)}. ${
          one === undefined ? "Each one's page" : `${label(one)}'s page`
        } keeps every record.`,
        followUp: (
          <Button variant="ghost" onClick={undoAll}>
            Undo
          </Button>
        ),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DetailsForm
        title="Death"
        who={whoLine(animals, label)}
        onSubmit={() => {
          setError(undefined);
          if (date === "") return setError("Say the day it happened.");
          setConfirming(true);
        }}
        submitLabel={action}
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

      {confirming ? (
        <Modal
          title={
            one === undefined
              ? `Record that these ${animals.length} died on ${formatDay(date, { year: false })}?`
              : `Record that ${label(one)} died on ${formatDay(date, { year: false })}?`
          }
          description="Every record stays on the animal's page. You can undo this."
          onClose={() => setConfirming(false)}
          footer={
            <>
              <Button variant="primary" onClick={() => void record()}>
                {action}
              </Button>
              <Button onClick={() => setConfirming(false)}>Cancel</Button>
            </>
          }
        >
          {one === undefined ? (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-density text-ink">
              {animals.map((animal) => (
                <li key={animal.id}>{label(animal)}</li>
              ))}
            </ul>
          ) : null}
          {careToEnd === undefined ? null : (
            <Checkbox
              className="mt-3"
              label={`End ${one === undefined ? "their" : `${label(one)}'s`} ${careToEnd}`}
              hint="Undo puts them back."
              checked={endingCare}
              onChange={(event) => setEndingCare(event.target.checked)}
            />
          )}
        </Modal>
      ) : null}
    </>
  );
}
