"use client";

import { useId, useState } from "react";

import {
  Button,
  Callout,
  Modal,
  PlusIcon,
  Section,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import { encodeUlid, startOfDay, withdrawalClearDay, type Ulid } from "@galaxy-farm/core";
import {
  flockSchema,
  withMedicine,
  withoutMedicine,
  type EggHold,
  type Flock,
  type FlockMedicine,
} from "@galaxy-farm/module-poultry";

import { formatDay, fromDateInput, todayInput, toDateInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";

/**
 * Medicine given to a flock, and what it does to the eggs (POULTRY-R12).
 *
 * A flock is treated as one: wormer in the water, an antibiotic from the vet.
 * Each entry keeps the day, the name on the bottle, the lot, and the days the
 * label holds the eggs. The hold itself is worked out, never typed: the day
 * given plus the label's days, the same rule that holds a steer from the
 * packer. A medicated feed holds them too, and is said here though it is
 * changed on the feeding plan.
 */

const day = (value: Date) => formatDay(toDateInput(new Date(value)));

/** "Eggs held until Dec 15, 2026", "Eggs clear since…", or that the label names none. */
function eggsLine(entry: FlockMedicine, today: Date): { text: string; held: boolean } {
  if (entry.eggWithdrawalDays === undefined) {
    return { text: "No egg withdrawal on the label", held: false };
  }
  const clearsOn = withdrawalClearDay(entry.givenOn, entry.eggWithdrawalDays);
  const held = clearsOn > startOfDay(today);
  return {
    text: held ? `Eggs held until ${day(clearsOn)}` : `Eggs clear since ${day(clearsOn)}`,
    held,
  };
}

export function FlockMedicineSection({
  flock,
  hold,
  propertyId,
  actorId,
}: {
  readonly flock: Flock;
  /** What holds the flock's eggs today, if anything. */
  readonly hold: EggHold | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const given = flock.medicines ?? [];
  const today = new Date();
  const [open, setOpen] = useState<"new" | FlockMedicine | undefined>();

  return (
    <Section
      title="Medicine"
      description={
        given.length === 0
          ? "What the flock was given, and how long the eggs are held after it."
          : `${given.length} on file`
      }
      actions={
        <Button aria-haspopup="dialog" onClick={() => setOpen("new")}>
          <PlusIcon />
          Add medicine
        </Button>
      }
    >
      {hold?.source !== "feed" ? null : (
        <Callout
          tone="danger"
          title={
            hold.clearsOn === undefined
              ? `Eggs are held while ${hold.product} is fed`
              : `Eggs are held until ${day(hold.clearsOn)}`
          }
        >
          <p>
            {hold.product} is a medicated feed{hold.notForLayers ? ", not for laying hens" : ""}.{" "}
            {hold.clearsOn === undefined
              ? "Switch their feeding plan off to stop it; the eggs stay held for the days on its tag after that."
              : "It was on their feeding plan, and the days on its tag are still running."}
          </p>
        </Callout>
      )}

      {given.length === 0 ? (
        <p className="text-sm text-muted">No medicine recorded.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
          {given.map((entry) => {
            const eggs = eggsLine(entry, today);
            return (
              <li key={entry.id} className="flex items-center gap-2 py-2 pl-4 pr-1">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold text-ink [overflow-wrap:anywhere]">
                    {entry.product}
                  </span>
                  <span className="text-sm text-muted [overflow-wrap:anywhere]">
                    Given {day(entry.givenOn)}
                    {entry.lotNumber === undefined ? "" : `, lot ${entry.lotNumber}`}
                  </span>
                  <span
                    className={`text-sm ${eggs.held ? "font-semibold text-danger" : "text-muted"}`}
                  >
                    {eggs.text}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  aria-haspopup="dialog"
                  aria-label={`Edit ${entry.product}, given ${day(entry.givenOn)}`}
                  onClick={() => setOpen(entry)}
                >
                  Edit
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      {open === undefined ? null : (
        <MedicinePanel
          key={open === "new" ? "new" : open.id}
          flock={flock}
          entry={open === "new" ? undefined : open}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Section>
  );
}

/** The form for one entry, new or on file. Also opened from "What happened?". */
export function MedicinePanel({
  flock,
  entry,
  propertyId,
  actorId,
  onClose,
}: {
  readonly flock: Flock;
  readonly entry?: FlockMedicine | undefined;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const flocks = useMutations<Flock>("flocks", "flocks", flockSchema, propertyId, actorId);
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();
  const formId = useId();

  const [product, setProduct] = useState(entry?.product ?? "");
  const [given, setGiven] = useState(
    entry === undefined ? todayInput() : toDateInput(entry.givenOn),
  );
  const [days, setDays] = useState(
    entry?.eggWithdrawalDays === undefined ? "" : String(entry.eggWithdrawalDays),
  );
  const [lot, setLot] = useState(entry?.lotNumber ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [refusal, setRefusal] = useState<{ field?: string; message: string } | undefined>();
  const [busy, setBusy] = useState(false);

  const givenOn = fromDateInput(given);
  const wholeDays = days.trim() === "" ? undefined : Number(days);
  const clearsOn =
    givenOn === undefined ||
    wholeDays === undefined ||
    !Number.isInteger(wholeDays) ||
    wholeDays < 0
      ? undefined
      : withdrawalClearDay(givenOn, wholeDays);
  // A medicine written down late can already be past its days.
  const stillHeld = clearsOn !== undefined && clearsOn > startOfDay(new Date());

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setRefusal(undefined);
    if (product.trim() === "") {
      setRefusal({ field: "product", message: "Say what was given, the name on the bottle." });
      return;
    }
    if (givenOn === undefined) {
      setRefusal({ field: "givenOn", message: "Pick the day it was given." });
      return;
    }
    if (wholeDays !== undefined && (!Number.isInteger(wholeDays) || wholeDays < 0)) {
      setRefusal({
        field: "eggWithdrawalDays",
        message: "Whole days, as the label gives them. Blank if it names none.",
      });
      return;
    }

    const next: FlockMedicine = {
      id: entry?.id ?? encodeUlid(Date.now()),
      givenOn,
      product: product.trim(),
      ...(lot.trim() === "" ? {} : { lotNumber: lot.trim() }),
      ...(wholeDays === undefined ? {} : { eggWithdrawalDays: wholeDays }),
      ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
    };

    setBusy(true);
    try {
      // shortcut: the list is one synced field, so two devices adding medicine
      // to the same flock while one is offline keep only the later list (the
      // superseded one is kept in the sync change log); give it its own store
      // if more than one person starts recording it.
      const result = await flocks.update(flock.id, {
        medicines: withMedicine(flock.medicines, next),
      } as Partial<Flock>);
      if (!result.ok) {
        const issue = result.error.kind === "validation" ? result.error.issues[0] : undefined;
        const field = issue?.path[issue.path.length - 1];
        setRefusal({
          message: issue?.message ?? "Could not save that.",
          ...(typeof field === "string" ? { field } : {}),
        });
        return;
      }
      show({
        message:
          clearsOn === undefined
            ? `${next.product} recorded`
            : `${next.product} recorded. ${stillHeld ? "Eggs held until" : "Eggs clear since"} ${day(clearsOn)}.`,
        tone: "success",
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function takeOff(target: FlockMedicine) {
    const confirmed = await confirmDelete({
      tier: "standard",
      action: "Take off",
      entity: "medicine",
      recordName: `${target.product}, given ${day(target.givenOn)}`,
      dependents: [],
      consequence:
        target.eggWithdrawalDays === undefined
          ? undefined
          : "The hold it put on the eggs goes with it.",
      undoHint: "It comes off the flock's record. To put it back, add it again.",
    });
    if (!confirmed) return;
    onClose();
    const result = await flocks.update(flock.id, {
      medicines: withoutMedicine(flock.medicines, target.id),
    } as Partial<Flock>);
    show(
      result.ok
        ? { message: `${target.product} taken off`, tone: "success" }
        : { message: "Could not take that off", tone: "danger" },
    );
  }

  const errorOn = (field: string) => (refusal?.field === field ? refusal.message : undefined);
  const general =
    refusal !== undefined &&
    !["product", "givenOn", "eggWithdrawalDays"].includes(refusal.field ?? "")
      ? refusal.message
      : undefined;

  return (
    <Modal
      placement="side"
      title={entry === undefined ? `Medicine for ${flock.name}` : `Edit ${entry.product}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {entry === undefined ? null : (
            <Button variant="danger" className="ml-auto" onClick={() => void takeOff(entry)}>
              Take off
            </Button>
          )}
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextInput
          label="What was given"
          hint="The name on the bottle."
          value={product}
          maxLength={120}
          onChange={(event) => setProduct(event.target.value)}
          required
          error={errorOn("product")}
        />
        <TextInput
          label="Given"
          type="date"
          value={given}
          onChange={(event) => setGiven(event.target.value)}
          required
          error={errorOn("givenOn")}
        />
        <TextInput
          label="Egg withdrawal (days)"
          hint={
            clearsOn === undefined
              ? "Off the label: days the eggs are held after it. Blank if it names none."
              : stillHeld
                ? `Eggs held until ${day(clearsOn)}. From that day they are clear.`
                : `Eggs were held until ${day(clearsOn)}. They are clear now.`
          }
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          numeric
          value={days}
          onChange={(event) => setDays(event.target.value)}
          error={errorOn("eggWithdrawalDays")}
        />
        <TextInput
          label="Lot"
          hint="Off the bottle, if it has one."
          value={lot}
          maxLength={60}
          onChange={(event) => setLot(event.target.value)}
        />
        <TextArea
          label="Notes"
          rows={2}
          value={notes}
          maxLength={1000}
          onChange={(event) => setNotes(event.target.value)}
        />
        {general === undefined ? null : (
          <p role="alert" className="text-sm font-semibold text-danger">
            {general}
          </p>
        )}
      </form>
    </Modal>
  );
}
