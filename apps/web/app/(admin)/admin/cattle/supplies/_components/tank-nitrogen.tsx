"use client";

import { Trash } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useId, useState } from "react";

import {
  Button,
  Checkbox,
  Modal,
  Select,
  StatusChip,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import { startOfDay, type Ulid } from "@galaxy-farm/core";
import {
  formatInches,
  semenTankEntries,
  tankKey,
  tankReadingSchema,
  tankStates,
  type SemenInventory,
  type TankReading,
  type TankState,
} from "@galaxy-farm/module-cattle";

import { todayInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { useTankSources } from "@/lib/use-due-list";
import { humanizeValidationMessage } from "@/lib/validation-message";

/**
 * The nitrogen in the semen tank (AI-R5, AI-R6, AI-R7).
 *
 * One row per tank that holds straws: the last depth off the dipstick, when it
 * is next due, and one button to enter a reading. A tank with frost on it, a
 * depth under the maker's minimum, or a level falling fast enough to reach it
 * before the next check says so in red and names the straws at risk. The same
 * rows put the check and the alert on Today, the barn board and the calendar.
 *
 * A tank with nothing in it is not listed. Nothing in it can be lost.
 */

function formatDay(date: Date): string {
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

const PAST_SHOWN = 6;

export function TankNitrogen({
  straws,
  propertyId,
  actorId,
}: {
  readonly straws: readonly SemenInventory[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { records: readings } = useRecords<TankReading>("tankReadings", { propertyId });
  const { tankRule: rule } = useTankSources(propertyId);
  const api = useMutations<TankReading>(
    "tankReadings",
    "tankReadings",
    tankReadingSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  // The tank a reading is being entered for, by its key.
  const [adding, setAdding] = useState<string | undefined>();

  const states = tankStates(readings, straws, rule);
  if (states.length === 0) return null;

  // The alert's words come from the same rows Today and the calendar read.
  const alerts = new Map(
    semenTankEntries({ readings, straws, rule })
      .filter((entry) => entry.kind === "tank_alert")
      .map((entry) => [entry.source?.id, entry]),
  );
  const today = startOfDay(new Date());

  async function remove(reading: TankReading, tank: string) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${formatInches(reading.inches)} on ${formatDay(reading.readOn)}, ${tank}`,
      entity: "nitrogen reading",
      dependents: [],
    });
    if (!confirmed) return;

    const result = await api.remove(reading.id, "Deleted from the tank screen");
    show(
      result.ok
        ? { message: "Reading deleted", tone: "danger" }
        : { message: "Could not delete that", tone: "danger" },
    );
  }

  return (
    <section aria-labelledby="tank-nitrogen" className="flex flex-col gap-2">
      <h2 id="tank-nitrogen" className="gf-label">
        Nitrogen
      </h2>

      <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
        {states.map((state) => {
          const key = tankKey(state.tank);
          const alert = state.latest === undefined ? undefined : alerts.get(state.latest.id);
          const checkDue = state.nextCheckOn !== undefined && state.nextCheckOn <= today;
          const past = readings
            .filter((reading) => tankKey(reading.tank) === key)
            .sort((left, right) => right.readOn.getTime() - left.readOn.getTime());

          return (
            <li key={key} className="flex flex-col gap-2 px-density py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                  <span className="font-semibold text-ink">{state.name}</span>
                  <span className="text-sm text-muted">{levelLine(state)}</span>
                </div>
                {alert !== undefined ? (
                  <StatusChip kind="overdue" label={ALERT_WORD[state.alert ?? "low"]} />
                ) : checkDue ? (
                  <StatusChip kind="due" label="Check due" />
                ) : null}
                <Button aria-label={`Add reading: ${state.name}`} onClick={() => setAdding(key)}>
                  Add reading
                </Button>
              </div>

              {alert === undefined ? null : (
                <p role="alert" className="text-sm text-danger">
                  <span className="font-semibold">{alert.title}.</span> {alert.detail}.
                </p>
              )}

              {past.length === 0 ? null : (
                <details className="group">
                  <summary className="inline-flex min-h-target cursor-pointer list-none items-center text-sm font-semibold text-action underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
                    <span className="group-open:hidden">Past readings ({past.length})</span>
                    <span className="hidden group-open:inline">Hide past readings</span>
                  </summary>
                  <ul className="flex flex-col divide-y divide-rule">
                    {past.slice(0, PAST_SHOWN).map((reading) => (
                      <li key={reading.id} className="flex items-center gap-2 py-1">
                        <span className="min-w-0 flex-1 text-sm text-ink">
                          <span className="gf-numeric">{formatDay(reading.readOn)}</span>
                          {" · "}
                          <span className="gf-numeric">{formatInches(reading.inches)}</span>
                          {reading.frost ? " · frost on the outside" : ""}
                          {reading.notes === undefined ? null : (
                            <span className="text-muted"> · {reading.notes}</span>
                          )}
                        </span>
                        <button
                          type="button"
                          aria-label={`Delete the reading from ${formatDay(reading.readOn)}`}
                          onClick={() => void remove(reading, state.name)}
                          className="inline-flex min-h-target min-w-target shrink-0 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-danger focus-visible:outline-2 focus-visible:outline-action"
                        >
                          <Trash aria-hidden size={18} weight="regular" />
                        </button>
                      </li>
                    ))}
                  </ul>
                  {past.length <= PAST_SHOWN ? null : (
                    <p className="pt-1 text-sm text-muted">
                      {past.length - PAST_SHOWN} older not shown.
                    </p>
                  )}
                </details>
              )}
            </li>
          );
        })}
      </ul>

      {rule.holdingDays === undefined || rule.checkEveryDays <= rule.holdingDays ? null : (
        <p className="text-sm text-danger">
          The tank is read every {rule.checkEveryDays} days, but its maker says a full tank holds
          about {rule.holdingDays}. Read it more often, or the straws can thaw between checks.
        </p>
      )}

      {rule.minimumIsDefault !== true && rule.holdingDays !== undefined ? null : (
        <p className="text-sm text-muted">
          {rule.minimumIsDefault === true
            ? `Flagged below ${rule.minimumInches ?? 6} inches until the maker's minimum is entered.`
            : "The maker's holding time is not on record, so nobody can say a quarter between checks is safe."}{" "}
          Both numbers are on the tank or in its manual.{" "}
          <Link
            href="/admin/settings/watch"
            className="inline-flex min-h-target items-center font-semibold text-action underline underline-offset-2"
          >
            Enter the tank&rsquo;s numbers
          </Link>
        </p>
      )}

      {adding === undefined ? null : (
        <AddReading
          states={states}
          tank={adding}
          api={api}
          onClose={() => setAdding(undefined)}
          onSaved={(message) => show({ message, tone: "success" })}
        />
      )}
    </section>
  );
}

const ALERT_WORD: Readonly<Record<NonNullable<TankState["alert"]>, string>> = {
  frost: "Frost",
  low: "Low",
  falling: "Falling",
};

/** "6.5 in on Sep 12, 2026 · next check Dec 12, 2026", or that it has never been read. */
function levelLine(state: TankState): string {
  if (state.latest === undefined) return "No reading on record";
  const level = `${formatInches(state.latest.inches)} on ${formatDay(state.latest.readOn)}`;
  return state.nextCheckOn === undefined
    ? level
    : `${level} · next check ${formatDay(state.nextCheckOn)}`;
}

function AddReading({
  states,
  tank: initialTank,
  api,
  onClose,
  onSaved,
}: {
  readonly states: readonly TankState[];
  readonly tank: string;
  readonly api: ReturnType<typeof useMutations<TankReading>>;
  readonly onClose: () => void;
  readonly onSaved: (message: string) => void;
}) {
  const formId = useId();
  const [tank, setTank] = useState(initialTank);
  const [inches, setInches] = useState("");
  const [readOn, setReadOn] = useState(todayInput());
  const [frost, setFrost] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const state = states.find((one) => tankKey(one.tank) === tank) ?? states[0];
  const today = todayInput();

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    const depth = Number(inches);
    if (inches.trim() === "" || Number.isNaN(depth)) {
      setError("Enter the depth in inches, like 6.5");
      return;
    }
    if (readOn === "" || readOn > today) {
      setError("Pick the day it was read: today or earlier");
      return;
    }

    setBusy(true);
    try {
      const result = await api.create({
        // The name as the straws carry it, so the reading lands on their tank.
        ...(state?.tank === undefined ? {} : { tank: state.tank }),
        readOn: new Date(`${readOn}T12:00:00`),
        inches: depth,
        frost,
        source: "hand",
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
      onClose();
      onSaved(`Reading saved: ${formatInches(depth)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add nitrogen reading"
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Save reading
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-density"
      >
        {states.length < 2 ? null : (
          <Select
            label="Tank"
            value={tank}
            onChange={(event) => setTank(event.target.value)}
            options={states.map((one) => ({ value: tankKey(one.tank), label: one.name }))}
          />
        )}
        <TextInput
          label="Depth (inches)"
          hint="Off the dipstick, where the frost line stops."
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0"
          max="60"
          numeric
          value={inches}
          onChange={(event) => setInches(event.target.value)}
          required
          autoFocus
        />
        <TextInput
          label="Read on"
          type="date"
          max={today}
          value={readOn}
          onChange={(event) => setReadOn(event.target.value)}
          required
        />
        <Checkbox
          label="Frost or sweat on the outside of the tank"
          hint="A tank that frosts on the outside has lost its vacuum."
          checked={frost}
          onChange={(event) => setFrost(event.target.checked)}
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
