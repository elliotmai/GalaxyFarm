"use client";

import { useId, useRef, useState } from "react";

import { Button, Modal, PlusIcon, Section, TextArea, TextInput, useToast } from "@galaxy-farm/ui";
import { daysBetween, encodeUlid, startOfDay, type Ulid } from "@galaxy-farm/core";
import {
  brooderGuide,
  brooderGuideWords,
  flockSchema,
  withBrooderReading,
  withoutBrooderReading,
  type BrooderReading,
  type Flock,
} from "@galaxy-farm/module-poultry";

import { formatDay, fromDateInput, todayInput, toDateInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";

/**
 * A flock's first weeks (POULTRY-R9, R10): the brooder log and the layer feed
 * switch.
 *
 * The guide beside a reading is a guide only: the design refuses brooder
 * ranges as rules until the source is read in full, so nothing is flagged
 * against it. Readings are a list on the flock, saved the way its medicine is.
 */

const day = (value: Date) => formatDay(toDateInput(new Date(value)));

/** Weeks after arrival the brooder log is offered, past the guide's four. */
const BROODER_SHOWN_WEEKS = 8;
const READINGS_SHOWN = 7;

/** Whether the brooder log belongs on the page: young chicks, or readings already kept. */
export function showsBrooder(flock: Flock, today: Date): boolean {
  if ((flock.brooderReadings ?? []).length > 0) return true;
  if (flock.arrivedOn === undefined || flock.purpose === "meat") return false;
  const days = daysBetween(startOfDay(flock.arrivedOn), startOfDay(today));
  return days >= 0 && days < BROODER_SHOWN_WEEKS * 7;
}

export function BrooderSection({
  flock,
  propertyId,
  actorId,
}: {
  readonly flock: Flock;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const flocks = useMutations<Flock>("flocks", "flocks", flockSchema, propertyId, actorId);
  const { show } = useToast();
  const [adding, setAdding] = useState(false);
  // The flock as it is now, so an Undo puts a reading back into today's list.
  const latest = useRef(flock);
  latest.current = flock;
  const today = new Date();
  const readings = flock.brooderReadings ?? [];
  const guide = brooderGuide(flock.arrivedOn, today);

  async function takeOff(target: BrooderReading) {
    const before = flock.brooderReadings;
    const result = await flocks.update(flock.id, {
      brooderReadings: withoutBrooderReading(before, target.id),
    } as Partial<Flock>);
    if (!result.ok) {
      show({ message: "Could not take that reading off. Try again.", tone: "danger" });
      return;
    }
    show({
      message: `${target.degreesF} °F on ${day(target.takenOn)} taken off`,
      action: {
        label: "Undo",
        onAct: () =>
          void flocks.update(flock.id, {
            brooderReadings: withBrooderReading(latest.current.brooderReadings, target),
          } as Partial<Flock>),
      },
    });
  }

  return (
    <Section
      title="Brooder"
      description={
        guide === undefined
          ? "Chick-level temperature, once a day."
          : `${brooderGuideWords(guide)}. A guide; how the chicks spread under the lamp says more.`
      }
      actions={
        <Button aria-haspopup="dialog" onClick={() => setAdding(true)}>
          <PlusIcon />
          Add a reading
        </Button>
      }
    >
      {readings.length === 0 ? (
        <p className="text-sm text-muted">
          No readings yet. Read it at the chicks&apos; height, not the lamp&apos;s.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
          {readings.slice(0, READINGS_SHOWN).map((reading) => {
            const then = brooderGuide(flock.arrivedOn, reading.takenOn);
            return (
              <li key={reading.id} className="flex items-center gap-2 py-2 pl-4 pr-1">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="gf-numeric font-semibold text-ink">{reading.degreesF} °F</span>
                  <span className="text-sm text-muted [overflow-wrap:anywhere]">
                    {[
                      day(reading.takenOn),
                      then === undefined ? undefined : `guide ${then.low} to ${then.high}`,
                      reading.notes,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  aria-label={`Take off ${reading.degreesF} °F on ${day(reading.takenOn)}`}
                  onClick={() => void takeOff(reading)}
                >
                  Take off
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {readings.length > READINGS_SHOWN ? (
        <p className="text-sm text-muted">
          The last {READINGS_SHOWN} of {readings.length} readings.
        </p>
      ) : null}

      {adding ? (
        <ReadingPanel
          flock={flock}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Section>
  );
}

function ReadingPanel({
  flock,
  propertyId,
  actorId,
  onClose,
}: {
  readonly flock: Flock;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const flocks = useMutations<Flock>("flocks", "flocks", flockSchema, propertyId, actorId);
  const { show } = useToast();
  const formId = useId();
  const [degrees, setDegrees] = useState("");
  const [taken, setTaken] = useState(todayInput());
  const [notes, setNotes] = useState("");
  const [refusal, setRefusal] = useState<{ field: string; message: string } | undefined>();
  const [busy, setBusy] = useState(false);

  const takenOn = fromDateInput(taken);
  const guide = takenOn === undefined ? undefined : brooderGuide(flock.arrivedOn, takenOn);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setRefusal(undefined);
    const value = Number(degrees.trim());
    if (degrees.trim() === "" || !Number.isFinite(value)) {
      setRefusal({ field: "degreesF", message: "Write the temperature in °F, like 90." });
      return;
    }
    if (takenOn === undefined) {
      setRefusal({ field: "takenOn", message: "Pick the day it was read." });
      return;
    }
    const next: BrooderReading = {
      id: encodeUlid(Date.now()),
      takenOn,
      degreesF: value,
      ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
    };
    setBusy(true);
    try {
      // shortcut: the list is one synced field, like the flock's medicine; two
      // devices adding readings offline keep only the later list. Give it its
      // own store if more than one person starts reading the brooder.
      const result = await flocks.update(flock.id, {
        brooderReadings: withBrooderReading(flock.brooderReadings, next),
      } as Partial<Flock>);
      if (!result.ok) {
        const issue = result.error.kind === "validation" ? result.error.issues[0] : undefined;
        setRefusal({
          field: String(issue?.path[issue.path.length - 1] ?? "degreesF"),
          message: issue?.message ?? "Could not save that. Try again.",
        });
        return;
      }
      show({ message: `${value} °F recorded`, tone: "success" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const errorOn = (field: string) => (refusal?.field === field ? refusal.message : undefined);
  const general =
    refusal !== undefined && !["degreesF", "takenOn", "notes"].includes(refusal.field)
      ? refusal.message
      : undefined;

  return (
    <Modal
      placement="side"
      title={`Brooder reading for ${flock.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" type="submit" form={formId} busy={busy}>
            Save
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
          label="Temperature (°F)"
          hint={
            guide === undefined
              ? "At the chicks' height, not the lamp's."
              : `${brooderGuideWords(guide)}.`
          }
          type="number"
          inputMode="decimal"
          step="0.5"
          numeric
          required
          value={degrees}
          onChange={(event) => setDegrees(event.target.value)}
          error={errorOn("degreesF")}
        />
        <TextInput
          label="Read on"
          type="date"
          required
          value={taken}
          onChange={(event) => setTaken(event.target.value)}
          error={errorOn("takenOn")}
        />
        <TextArea
          label="Note"
          rows={2}
          maxLength={500}
          hint="Huddled, spread out, panting at the edges."
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          error={errorOn("notes")}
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

/**
 * The layer feed switch (POULTRY-R9): the day set, and a tap when it is done,
 * which takes it off the due list.
 */
export function LayerFeedSection({
  flock,
  propertyId,
  actorId,
}: {
  readonly flock: Flock;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const flocks = useMutations<Flock>("flocks", "flocks", flockSchema, propertyId, actorId);
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  if (flock.layerFeedOn === undefined && flock.layerFeedStartedOn === undefined) return null;

  async function switched() {
    setBusy(true);
    try {
      const result = await flocks.update(flock.id, {
        layerFeedStartedOn: fromDateInput(todayInput()),
      } as Partial<Flock>);
      if (!result.ok) {
        show({ message: "Could not save that. Try again.", tone: "danger" });
        return;
      }
      show({
        message: `${flock.name} on layer feed from today`,
        tone: "success",
        action: {
          label: "Undo",
          onAct: () =>
            void flocks.update(flock.id, { layerFeedStartedOn: undefined } as Partial<Flock>),
        },
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Layer feed">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-density border border-rule bg-panel py-2 pl-4 pr-1">
        <span className="text-sm text-ink">
          {flock.layerFeedStartedOn !== undefined
            ? `On layer feed since ${day(flock.layerFeedStartedOn)}.`
            : `Switch from starter or grower on ${day(flock.layerFeedOn as Date)}, sooner if they start to lay.`}
        </span>
        {flock.layerFeedStartedOn !== undefined ? null : (
          <Button busy={busy} onClick={() => void switched()}>
            Switched today
          </Button>
        )}
      </div>
    </Section>
  );
}
