"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useId, useState } from "react";

import { Button, Modal, TextInput, useToast } from "@galaxy-farm/ui";
import { displayName, type Animal, type Ulid } from "@galaxy-farm/core";
import {
  weightBefore,
  largeWeightDrop,
  weightRecordSchema,
  type WeightRecord,
} from "@galaxy-farm/module-cattle";

import { useMutations } from "@/lib/local/mutations";
import { todayInput } from "@/lib/date-input";

/**
 * A horse's weight, in the same weight log a cow's is (spec §5.2, §5.9): a
 * horse shares the Animal kernel, so the record is the same one. The context is
 * "other", since birth, weaning and yearling are cattle's marks.
 *
 * A large drop from the last weight is confirmed on a second press, as on the
 * cattle weights screen.
 */
export function HorseWeightForm({
  horse,
  weights,
  propertyId,
  actorId,
  onClose,
}: {
  readonly horse: Animal;
  readonly weights: readonly WeightRecord[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const api = useMutations<WeightRecord>(
    "weightRecords",
    "weightRecords",
    weightRecordSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const formId = useId();
  const [weight, setWeight] = useState("");
  const [date, setDate] = useState(() => todayInput());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [confirmedDrop, setConfirmedDrop] = useState<number | undefined>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    const entered = Number(weight);
    const when = new Date(`${date}T12:00:00`);
    const previous = weightBefore(weights, horse.id, when);
    const drop = largeWeightDrop(previous, entered);
    if (drop !== undefined && confirmedDrop !== entered) {
      setConfirmedDrop(entered);
      setError(
        `${entered} lb is ${Math.round(drop.share * 100)}% below the ${previous?.weightLb} lb recorded before. Check the figure, then press Record weight again to keep it.`,
      );
      return;
    }

    setBusy(true);
    try {
      const result = await api.create({
        animalId: horse.id,
        date: when,
        weightLb: entered,
        context: "other",
        ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
      } as never);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }

      show({ message: `${displayName(horse)} weighed`, tone: "success" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      placement="side"
      title={`Weigh ${displayName(horse)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            Record weight
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextInput
          label="Weight (lb)"
          type="number"
          inputMode="decimal"
          numeric
          value={weight}
          onChange={(event) => {
            setWeight(event.target.value);
            setConfirmedDrop(undefined);
          }}
          required
        />
        <TextInput
          label="Date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
        />
        <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
