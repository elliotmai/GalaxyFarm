"use client";

import { useState } from "react";

import { Button, Checkbox, Modal, TextInput, useToast } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import { calvesAtSide, type GroupDropOff } from "@galaxy-farm/module-cattle";

import { fromDateInput, todayInput } from "@/lib/date-input";

import { ownerCowLabel } from "./format";
import type { GroupApi } from "./use-group";

/**
 * Picked up: the day they went home, and which of their cows did. Everybody is
 * ticked to begin with, so the common case is one tap on Picked up. A cow left
 * unticked stays on the drop-off for the next pick-up, and her calf goes with
 * whichever of them goes.
 */
export function PickUpSheet({
  api,
  drop,
  onClose,
}: {
  readonly api: GroupApi;
  readonly drop: GroupDropOff;
  readonly onClose: () => void;
}) {
  const { show } = useToast();
  const owner = api.contacts.find((contact) => contact.id === drop.ownerId);
  const cows = drop.animalIds
    .map((id) => api.animals.find((animal) => animal.id === id))
    .filter((animal): animal is Animal => animal !== undefined);
  const calves = calvesAtSide(drop);
  const [day, setDay] = useState(() => todayInput());
  const [checked, setChecked] = useState<ReadonlySet<Ulid>>(() => new Set(drop.animalIds));
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  function toggle(id: Ulid) {
    setChecked((current) => {
      const next = new Set(current);
      // crud-guard: allow-unconfirmed — unticking a box, nothing is stored
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save() {
    setError(undefined);
    const on = fromDateInput(day);
    if (on === undefined) {
      setError("Say the day they went home");
      return;
    }
    const ids = drop.animalIds.filter((id) => checked.has(id));
    if (ids.length === 0) {
      setError("Tick the cows who went home");
      return;
    }
    setBusy(true);
    const made = await api.pickUpCows(drop, on, ids);
    setBusy(false);
    if (made === undefined) {
      show({ message: "Could not record the pick-up", tone: "danger" });
      return;
    }
    const partial =
      ids.length === drop.animalIds.length ? "" : ` (${ids.length} of ${drop.animalIds.length})`;
    show({
      message: `${owner?.name ?? "Owner"}'s cattle picked up${partial}`,
      tone: "success",
      action: { label: "Undo", onAct: () => void made.undo() },
    });
    onClose();
  }

  return (
    <Modal
      title={`Picked up · ${owner?.name ?? "Owner"}`}
      description="Tick the cows who went home. The rest stay on this drop-off."
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            Picked up
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <TextInput
        label="Went home on"
        type="date"
        value={day}
        onChange={(event) => setDay(event.target.value)}
        error={error}
        required
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-ink">Cows</legend>
        {cows.map((cow) => {
          const calf = calves.get(cow.id);
          return (
            <Checkbox
              key={cow.id}
              label={ownerCowLabel(cow, api.contacts)}
              hint={calf === undefined ? undefined : "Her calf goes with her"}
              checked={checked.has(cow.id)}
              onChange={() => toggle(cow.id)}
            />
          );
        })}
      </fieldset>
    </Modal>
  );
}
