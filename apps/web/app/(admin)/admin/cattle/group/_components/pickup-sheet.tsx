"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Checkbox, Modal, TextInput, useToast } from "@galaxy-farm/ui";
import type { Animal, Ulid } from "@galaxy-farm/core";
import {
  calvesAtSide,
  cowPickedUpOn,
  cowsStillHere,
  type GroupDropOff,
} from "@galaxy-farm/module-cattle";

import { CalfBornButton } from "@/app/(admin)/admin/customers/[id]/_components/calves-here";
import { fromDateInput, todayInput } from "@/lib/date-input";

import { ownerCowLabel } from "./format";
import type { GroupApi } from "./use-group";

/**
 * Picked up: the day they went home, and which of their cows did. A ticked box
 * means "going home on this day"; nothing is ticked to begin with, so a cow
 * only goes home when someone ticks her. A cow left unticked stays on the
 * drop-off for the next pick-up, and her calf goes with whichever of them goes
 * (Eli, 2026-12-07: one group, each cow marked on its own day, open until the
 * last one is home).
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
  const still = cowsStillHere(drop);
  const gone = drop.animalIds.filter((id) => !still.includes(id));
  const animalOf = (id: Ulid) => api.animals.find((animal) => animal.id === id);
  const cows = still.map(animalOf).filter((animal): animal is Animal => animal !== undefined);
  const home = gone
    .map((id) => ({ id, animal: animalOf(id), on: cowPickedUpOn(drop, id) }))
    .filter(
      (entry): entry is { id: Ulid; animal: Animal; on: Date | undefined } =>
        entry.animal !== undefined,
    );
  const calves = calvesAtSide(drop);
  const [day, setDay] = useState(() => todayInput());
  const [checked, setChecked] = useState<ReadonlySet<Ulid>>(() => new Set<Ulid>());
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  // Once the pick-up is saved, the sheet offers the invoice when the drop-off is complete.
  const [saved, setSaved] = useState<
    { dropId: Ulid; complete: boolean; remaining: number; on: string } | undefined
  >(undefined);
  const router = useRouter();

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
    const ids = still.filter((id) => checked.has(id));
    if (ids.length === 0) {
      setError("Tick the cows who went home");
      return;
    }
    setBusy(true);
    try {
      const made = await api.pickUpCows(drop, on, ids);
      if (!made.ok) {
        show({ message: `Could not record the pick-up. ${made.error}`, tone: "danger" });
        return;
      }
      const partial = ids.length === still.length ? "" : ` (${ids.length} of ${still.length})`;
      show({
        message: `${owner?.name ?? "Owner"}'s cattle picked up${partial}`,
        tone: "success",
        action: { label: "Undo", onAct: () => void made.undo() },
      });
      setSaved({
        dropId: made.dropId,
        complete: made.complete,
        remaining: still.length - ids.length,
        on: on.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
      });
    } catch {
      setError("That did not save. Check the signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function undoOne(id: Ulid) {
    const result = await api.undoPickUpCows(drop, [id]);
    if (!result.ok) show({ message: "Could not put her back", tone: "danger" });
    else show({ message: "Put back on the place", tone: "success" });
  }

  const finished = saved !== undefined;

  return (
    <Modal
      title={`Picked up · ${owner?.name ?? "Owner"}`}
      description="Tick the cows going home on this day. The rest stay on this drop-off until they go."
      placement="side"
      onClose={onClose}
      footer={
        finished ? (
          <>
            {saved.complete ? (
              <Button
                variant="primary"
                onClick={() => router.push(`/admin/cattle/invoices?build=${saved.dropId}`)}
              >
                Build invoice
              </Button>
            ) : null}
            <Button onClick={onClose}>Not now</Button>
          </>
        ) : (
          <>
            <Button variant="primary" busy={busy} onClick={() => void save()}>
              Picked up
            </Button>
            <Button onClick={onClose}>Cancel</Button>
          </>
        )
      }
    >
      {finished ? (
        <p className="text-density text-ink">
          {saved.complete
            ? `Picked up on ${saved.on}. Build the invoice now, or later from the Money list on Business.`
            : saved.remaining === 0
              ? `Picked up on ${saved.on}. The invoice waits until every head they said they would bring is identified and home.`
              : `Picked up on ${saved.on}. ${saved.remaining} still here: the invoice is built when the last one goes home.`}
        </p>
      ) : null}
      {finished ? (
        <Link
          href={`/admin/customers/${drop.ownerId}/invoice`}
          className="min-h-target text-action underline"
        >
          Add services and charges for {owner?.name ?? "them"}
        </Link>
      ) : null}
      {finished ? null : (
        <TextInput
          label="Went home on"
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
          error={error}
          required
        />
      )}
      {finished ? null : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-ink">Going home on this day</legend>
          {cows.map((cow) => {
            const calf = calves.get(cow.id);
            return (
              <div key={cow.id} className="flex flex-wrap items-center gap-2">
                <Checkbox
                  className="min-w-0 flex-1"
                  label={ownerCowLabel(cow, api.contacts)}
                  hint={calf === undefined ? undefined : "Her calf goes with her"}
                  checked={checked.has(cow.id)}
                  onChange={() => toggle(cow.id)}
                />
                <CalfBornButton
                  cows={[cow]}
                  label={(animal) => ownerCowLabel(animal, api.contacts)}
                  propertyId={api.propertyId}
                  actorId={api.actorId}
                  customerName={owner?.name ?? "the customer"}
                  email={owner?.emails[0]?.address}
                  preselect={cow.id}
                />
              </div>
            );
          })}
        </fieldset>
      )}
      {home.length === 0 ? null : (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-ink">Already home</legend>
          {home.map((entry) => (
            <div key={entry.id} className="flex items-center justify-between gap-2">
              <span className="text-ink">
                {ownerCowLabel(entry.animal, api.contacts)}
                {entry.on === undefined
                  ? ""
                  : ` · went home ${entry.on.toLocaleDateString("en-US", { day: "numeric", month: "short" })}`}
              </span>
              <Button variant="ghost" onClick={() => void undoOne(entry.id)}>
                Not picked up yet
              </Button>
            </div>
          ))}
        </fieldset>
      )}
    </Modal>
  );
}
