"use client";

import { useRef, useState } from "react";

import { Button, Checkbox, Select, TextInput, useToast } from "@galaxy-farm/ui";
import { fromDollars, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  currentMeter,
  equipmentSchema,
  fuelLogSchema,
  maintenanceLogSchema,
  maintenanceRuleSchema,
  METER_KINDS,
  meterReadingSchema,
  openRepairsOf,
  statusAfterRepairs,
  type Equipment,
  type FuelLog,
  type MaintenanceLog,
  type MaintenanceRule,
  type MeterKind,
  type MeterReading,
} from "@galaxy-farm/module-equipment";

import { useMutations } from "@/lib/local/mutations";
import { takenLine, type Shelf, type ShelfTake } from "@/lib/shelf";

import { KitFormPanel as FormPanel } from "../../_components/kit-controls";
import { atNoon, errorMessage, num, today } from "./equipment-format";

/**
 * The four ledger forms on one machine's page (spec §5.6).
 *
 * Each is a side panel — a bottom sheet on a phone — rather than a form at the
 * top of its tab, so reading the meter never pushes the readings down the page
 * and editing one never scrolls you away from the row you tapped. Each mounts
 * fresh when it opens, which is what lets its initializers read the record
 * being edited, or the rule being recorded, exactly once.
 */

export interface Common {
  readonly machine: Equipment;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
  /** Present when editing: closes the panel and asks to delete. */
  readonly onDelete?: (() => void) | undefined;
}

/* ----------------------------------------------------------------- meters */

/**
 * The meter a machine is read by: the one it has been read on, else miles for
 * something with wheels on the road and hours for the rest (EQUIP-R4).
 */
export function meterKindFor(machine: Equipment, readings: readonly MeterReading[]): MeterKind {
  const own = readings
    .filter((reading) => reading.equipmentId === machine.id)
    .sort((left, right) => right.readOn.getTime() - left.readOn.getTime())[0];
  if (own !== undefined) return own.kind;
  return machine.category === "vehicle" ? "miles" : "hours";
}

export function MeterForm({
  machine,
  readings,
  editing,
  propertyId,
  actorId,
  onClose,
  onDelete,
}: Common & {
  readonly readings: readonly MeterReading[];
  readonly editing?: MeterReading | undefined;
}) {
  const api = useMutations<MeterReading>(
    "meterReadings",
    "meterReadings",
    meterReadingSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const [kind, setKind] = useState<MeterKind>(editing?.kind ?? meterKindFor(machine, readings));
  const [value, setValue] = useState(editing === undefined ? "" : String(editing.value));
  const [readOn, setReadOn] = useState(
    editing === undefined ? today() : editing.readOn.toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const latest = currentMeter(readings, machine.id, kind);
  // A meter does not run backwards on its own. It does when one is replaced,
  // which is worth a sentence rather than a rejection — the domain allows it
  // and the note is what makes the history readable a year later.
  const wentBackwards =
    latest !== undefined && value !== "" && Number(value) < latest && editing === undefined;
  // The lower figure the farmer has been asked about. Pressing save again with
  // the same figure keeps it; changing the figure asks again.
  const [confirmedLower, setConfirmedLower] = useState<string | undefined>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    if (wentBackwards && confirmedLower !== value) {
      setConfirmedLower(value);
      setError(
        `${num(Number(value), 1)} is lower than the last ${kind} reading of ${num(latest, 1)}. Check the figure; press save again if the meter was replaced.`,
      );
      return;
    }

    setBusy(true);

    try {
      const payload = {
        equipmentId: machine.id,
        kind,
        value: Number(value),
        readOn: atNoon(readOn),
        notes: notes.trim() === "" ? undefined : notes.trim(),
      };

      const result =
        editing === undefined
          ? await api.create(payload as never)
          : await api.update(editing.id, payload as Partial<MeterReading>);

      if (!result.ok) {
        setError(errorMessage(result.error));
        return;
      }

      show({ message: editing === undefined ? "Meter read" : "Reading updated" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormPanel
      title={editing === undefined ? "Read the meter" : "Edit this reading"}
      submitLabel={editing === undefined ? "Record reading" : "Save reading"}
      busy={busy}
      error={error}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
      onDelete={onDelete}
    >
      <Select
        label="Meter"
        value={kind}
        onChange={(event) => {
          setKind(event.target.value as MeterKind);
          // Another meter has another last reading: ask again about a lower figure.
          setConfirmedLower(undefined);
        }}
        options={METER_KINDS.map((option) => ({ value: option, label: option }))}
      />
      <TextInput
        label="Reading"
        type="number"
        inputMode="decimal"
        step="0.1"
        numeric
        // Two taps from the fleet: the row's Meter, then save (EQUIP-R4).
        {...(editing === undefined ? { "data-autofocus": "" } : {})}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setConfirmedLower(undefined);
        }}
        hint={latest === undefined ? "First reading" : `Last: ${num(latest, 1)}`}
        required
      />
      <TextInput
        label="Read on"
        type="date"
        value={readOn}
        onChange={(event) => setReadOn(event.target.value)}
        required
      />
      <TextInput label="Note" value={notes} onChange={(event) => setNotes(event.target.value)} />
      {wentBackwards ? (
        <p className="text-sm text-muted sm:col-span-2">
          Lower than the last {kind} reading. If the meter was replaced, say so in the note — every
          interval from here measures against it.
        </p>
      ) : null}
    </FormPanel>
  );
}

/* ------------------------------------------------------------ maintenance */

export function RuleForm({
  machine,
  editing,
  propertyId,
  actorId,
  onClose,
  onDelete,
  onRecord,
}: Common & {
  readonly editing?: MaintenanceRule | undefined;
  /** "Record this job" from inside the rule's own panel. */
  readonly onRecord?: (() => void) | undefined;
}) {
  const api = useMutations<MaintenanceRule>(
    "maintenanceRules",
    "maintenanceRules",
    maintenanceRuleSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const [task, setTask] = useState(editing?.task ?? "");
  const [everyHours, setEveryHours] = useState(
    editing?.everyHours === undefined ? "" : String(editing.everyHours),
  );
  const [everyMiles, setEveryMiles] = useState(
    editing?.everyMiles === undefined ? "" : String(editing.everyMiles),
  );
  const [everyMonths, setEveryMonths] = useState(
    editing?.everyMonths === undefined ? "" : String(editing.everyMonths),
  );
  const [parts, setParts] = useState(editing?.parts ?? "");
  const [active, setActive] = useState(editing?.active ?? true);
  // A new rule can say when the job was last done. The schema keeps no
  // "last done" on the rule itself: the last service is the log, so the rule
  // is written and, when asked, one log entry is written beside it.
  const [lastDoneOn, setLastDoneOn] = useState("");
  const [lastHours, setLastHours] = useState("");
  const [lastMiles, setLastMiles] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const logApi = useMutations<MaintenanceLog>(
    "maintenanceLogs",
    "maintenanceLogs",
    maintenanceLogSchema,
    propertyId,
    actorId,
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);

    try {
      const payload = {
        equipmentId: machine.id,
        task: task.trim(),
        everyHours: everyHours === "" ? undefined : Number(everyHours),
        everyMiles: everyMiles === "" ? undefined : Number(everyMiles),
        everyMonths: everyMonths === "" ? undefined : Number(everyMonths),
        parts: parts.trim() === "" ? undefined : parts.trim(),
        active,
      };

      const result =
        editing === undefined
          ? await api.create(payload as never)
          : await api.update(editing.id, payload as Partial<MaintenanceRule>);

      if (!result.ok) {
        setError(errorMessage(result.error));
        return;
      }

      const asked = lastDoneOn !== "" || lastHours !== "" || lastMiles !== "";
      if (editing === undefined && asked) {
        const logged = await logApi.create({
          equipmentId: machine.id,
          ruleId: result.value.id,
          task: task.trim(),
          performedOn: atNoon(lastDoneOn === "" ? today() : lastDoneOn),
          hours: lastHours === "" ? undefined : Number(lastHours),
          miles: lastMiles === "" ? undefined : Number(lastMiles),
        } as never);
        if (!logged.ok) {
          setError(
            "The rule was added, but the last time it was done did not save. Add it from the service log.",
          );
          return;
        }
      }

      show({ message: editing === undefined ? "Rule added" : "Rule updated" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormPanel
      title={editing === undefined ? "Add rule" : `Edit ${editing.task}`}
      // Said once, where the triggers are chosen: it is what keeps oil in an
      // engine that sits all winter.
      description="Hours, miles, months, or any mix. It comes due at whichever arrives first."
      submitLabel={editing === undefined ? "Add rule" : "Save rule"}
      busy={busy}
      error={error}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
      onDelete={onDelete}
    >
      <TextInput
        label="Job"
        className="sm:col-span-2"
        placeholder="Engine oil and filter"
        value={task}
        onChange={(event) => setTask(event.target.value)}
        required
      />
      <TextInput
        label="Every N hours"
        type="number"
        inputMode="decimal"
        numeric
        value={everyHours}
        onChange={(event) => setEveryHours(event.target.value)}
      />
      <TextInput
        label="Every N miles"
        type="number"
        inputMode="decimal"
        numeric
        value={everyMiles}
        onChange={(event) => setEveryMiles(event.target.value)}
      />
      <TextInput
        label="Every N months"
        type="number"
        inputMode="decimal"
        numeric
        value={everyMonths}
        onChange={(event) => setEveryMonths(event.target.value)}
      />
      <TextInput
        label="Parts"
        hint="The filter number, so nobody looks it up twice."
        value={parts}
        onChange={(event) => setParts(event.target.value)}
      />
      {editing === undefined ? (
        <>
          <TextInput
            label="Last done on"
            type="date"
            hint="Leave blank if it has never been done."
            value={lastDoneOn}
            onChange={(event) => setLastDoneOn(event.target.value)}
          />
          {everyHours === "" ? null : (
            <TextInput
              label="Hours when last done"
              type="number"
              inputMode="decimal"
              numeric
              hint="The meter then, so the next one is counted from there."
              value={lastHours}
              onChange={(event) => setLastHours(event.target.value)}
            />
          )}
          {everyMiles === "" ? null : (
            <TextInput
              label="Miles when last done"
              type="number"
              inputMode="decimal"
              numeric
              value={lastMiles}
              onChange={(event) => setLastMiles(event.target.value)}
            />
          )}
        </>
      ) : null}
      <Checkbox
        label="Still asking"
        hint="Off stops it coming due without losing what it recorded."
        checked={active}
        onChange={(event) => setActive(event.target.checked)}
      />
      {onRecord === undefined ? null : (
        <div className="sm:col-span-2">
          <Button onClick={onRecord}>Record this job</Button>
        </div>
      )}
    </FormPanel>
  );
}

/* ------------------------------------------------------------ service log */

export function ServiceForm({
  machine,
  rules,
  editing,
  prefill,
  hours,
  miles,
  shelf,
  propertyId,
  actorId,
  onClose,
  onDelete,
}: Common & {
  readonly rules: readonly MaintenanceRule[];
  readonly editing?: MaintenanceLog | undefined;
  /** The rule a "Record this job" came from, read once as the opening state. */
  readonly prefill?: MaintenanceRule | undefined;
  readonly hours: number | undefined;
  readonly miles: number | undefined;
  /** The supplies shelf, for the parts the job took (EQUIP-R9). */
  readonly shelf: Shelf;
}) {
  const api = useMutations<MaintenanceLog>(
    "maintenanceLogs",
    "maintenanceLogs",
    maintenanceLogSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const [takes, setTakes] = useState<ShelfTake[]>([]);
  const taken = shelf.takenFor(editing?.id);
  const partOptions = shelf.options(["engine_parts"]);

  const [ruleId, setRuleId] = useState<string>(editing?.ruleId ?? prefill?.id ?? "");
  const [task, setTask] = useState(editing?.task ?? prefill?.task ?? "");
  const [performedOn, setPerformedOn] = useState(
    editing === undefined ? today() : editing.performedOn.toISOString().slice(0, 10),
  );
  const [cost, setCost] = useState(
    editing?.cost === undefined ? "" : (editing.cost.cents / 100).toFixed(2),
  );
  const [parts, setParts] = useState(editing?.parts ?? prefill?.parts ?? "");
  // Prefilled from the latest reading: the meter at the time of the work is
  // what the next interval measures from, and typing it again from memory is
  // how an interval ends up two hundred hours out.
  const initialHours = editing === undefined ? hours : editing.hours;
  const initialMiles = editing === undefined ? miles : editing.miles;
  const [atHours, setAtHours] = useState(initialHours === undefined ? "" : String(initialHours));
  const [atMiles, setAtMiles] = useState(initialMiles === undefined ? "" : String(initialMiles));
  /** Whether somebody typed a meter figure, which then stays theirs. */
  const [meterTyped, setMeterTyped] = useState(false);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // One save at a time: Enter or a second tap mid-write would take the parts twice.
  const saving = useRef(false);

  /**
   * The prefill is today's meter. For work done on another day it would put
   * today's hours on last month's service, so an untouched box goes blank and
   * the job reads the meter off the reading nearest that day (EQUIP-R6).
   */
  function changeDay(next: string) {
    setPerformedOn(next);
    if (editing !== undefined || meterTyped) return;
    const isToday = next === today();
    setAtHours(isToday && hours !== undefined ? String(hours) : "");
    setAtMiles(isToday && miles !== undefined ? String(miles) : "");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);
    // Checked before anything is written: a part the shelf does not hold.
    const short = shelf.refusal(takes);
    if (short !== undefined) {
      setError(short);
      return;
    }
    saving.current = true;
    setBusy(true);

    try {
      const payload = {
        equipmentId: machine.id,
        ruleId: ruleId === "" ? undefined : (ruleId as Ulid),
        task: task.trim(),
        performedOn: atNoon(performedOn),
        cost: cost.trim() === "" ? undefined : fromDollars(Number(cost)),
        parts: parts.trim() === "" ? undefined : parts.trim(),
        hours: atHours === "" ? undefined : Number(atHours),
        miles: atMiles === "" ? undefined : Number(atMiles),
        notes: notes.trim() === "" ? undefined : notes.trim(),
      };

      const result =
        editing === undefined
          ? await api.create(payload as never)
          : await api.update(editing.id, payload as Partial<MaintenanceLog>);

      if (!result.ok) {
        setError(errorMessage(result.error));
        return;
      }

      const took =
        takes.length === 0
          ? { written: [], failed: [] }
          : await shelf.take(
              takes,
              result.value.id,
              payload.performedOn,
              `${machine.name}: ${payload.task}`,
            );

      show({
        message: [
          editing !== undefined
            ? "Entry updated"
            : ruleId === ""
              ? "Service recorded"
              : "Service recorded — the rule counts from here now",
          took.written.length === 0
            ? undefined
            : `${took.written.length} part${took.written.length === 1 ? "" : "s"} off the shelf`,
          took.failed.length === 0
            ? undefined
            : `${took.failed.join(", ")} did not come off the shelf, record it on Supplies`,
        ]
          .filter(Boolean)
          .join(", "),
        tone: took.failed.length === 0 ? "success" : "danger",
      });
      onClose();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <FormPanel
      title={editing === undefined ? "Record work done" : "Edit this entry"}
      // The one thing about this form that is easy to get wrong.
      description="Naming the rule is what resets its interval. Leave it blank for a repair."
      submitLabel={editing === undefined ? "Record service" : "Save entry"}
      busy={busy}
      error={error}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
      onDelete={onDelete}
    >
      <Select
        label="Against a rule"
        value={ruleId}
        placeholder="A one-off"
        onChange={(event) => {
          setRuleId(event.target.value);
          const rule = rules.find((entry) => entry.id === event.target.value);
          // The rule's own words, unless somebody has already typed
          // theirs — a job description overwritten mid-form is worse
          // than one that has to be typed.
          if (rule !== undefined && task.trim() === "") setTask(rule.task);
        }}
        options={rules.map((rule) => ({ value: rule.id, label: rule.task }))}
      />
      <TextInput
        label="Job"
        value={task}
        onChange={(event) => setTask(event.target.value)}
        required
      />
      <TextInput
        label="Done"
        type="date"
        value={performedOn}
        onChange={(event) => changeDay(event.target.value)}
        required
      />
      <TextInput
        label="Hours at the time"
        hint="What the next interval counts from. Left blank, it is read off the meter reading nearest that day."
        type="number"
        inputMode="decimal"
        step="0.1"
        numeric
        value={atHours}
        onChange={(event) => {
          setMeterTyped(true);
          setAtHours(event.target.value);
        }}
      />
      <TextInput
        label="Miles at the time"
        type="number"
        inputMode="decimal"
        numeric
        value={atMiles}
        onChange={(event) => {
          setMeterTyped(true);
          setAtMiles(event.target.value);
        }}
      />
      <TextInput
        label="Cost ($)"
        type="number"
        inputMode="decimal"
        step="0.01"
        numeric
        value={cost}
        onChange={(event) => setCost(event.target.value)}
      />
      <TextInput
        label="Parts, in words"
        hint="Anything not on the shelf."
        value={parts}
        onChange={(event) => setParts(event.target.value)}
      />
      <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
      <fieldset className="flex flex-col gap-2 sm:col-span-2">
        <legend className="gf-label">Parts from the shelf</legend>
        {taken.length === 0 ? null : (
          <p className="m-0 text-sm text-muted">Already taken: {takenLine(shelf, taken)}.</p>
        )}
        {partOptions.length === 0 ? (
          <p className="m-0 text-sm text-muted">
            Nothing on the shelf to take. Add engine parts on{" "}
            <a href="/admin/supplies" className="text-action underline underline-offset-2">
              Supplies
            </a>
            , with a reorder point, and they come off here.
          </p>
        ) : (
          <>
            {takes.map((line, index) => (
              <div key={index} className="flex flex-wrap items-end gap-2">
                <Select
                  label={`Part ${index + 1}`}
                  className="min-w-0 flex-1"
                  value={line.itemId}
                  placeholder="Pick a part"
                  onChange={(event) =>
                    setTakes(
                      takes.map((held, at) =>
                        at === index ? { ...held, itemId: event.target.value } : held,
                      ),
                    )
                  }
                  options={partOptions}
                />
                <TextInput
                  label="How many"
                  className="w-28"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  numeric
                  value={line.quantity}
                  onChange={(event) =>
                    setTakes(
                      takes.map((held, at) =>
                        at === index ? { ...held, quantity: event.target.value } : held,
                      ),
                    )
                  }
                />
                <Button
                  variant="ghost"
                  aria-label={`Remove part ${index + 1}`}
                  onClick={() => setTakes(takes.filter((_, at) => at !== index))}
                >
                  Remove
                </Button>
              </div>
            ))}
            <div>
              <Button onClick={() => setTakes([...takes, { itemId: "", quantity: "1" }])}>
                Add a part from the shelf
              </Button>
            </div>
          </>
        )}
      </fieldset>
    </FormPanel>
  );
}

/* ------------------------------------------------------------------- fuel */

export function FuelForm({
  machine,
  editing,
  hours,
  miles,
  propertyId,
  actorId,
  onClose,
  onDelete,
}: Common & {
  readonly editing?: FuelLog | undefined;
  readonly hours: number | undefined;
  readonly miles: number | undefined;
}) {
  const api = useMutations<FuelLog>("fuelLogs", "fuelLogs", fuelLogSchema, propertyId, actorId);
  const meterApi = useMutations<MeterReading>(
    "meterReadings",
    "meterReadings",
    meterReadingSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const [gallons, setGallons] = useState(editing === undefined ? "" : String(editing.gallons));
  const [cost, setCost] = useState(
    editing?.cost === undefined ? "" : (editing.cost.cents / 100).toFixed(2),
  );
  const [filledOn, setFilledOn] = useState(
    editing === undefined ? today() : editing.filledOn.toISOString().slice(0, 10),
  );
  const initialHours = editing === undefined ? hours : editing.hours;
  const initialMiles = editing === undefined ? miles : editing.miles;
  const [atHours, setAtHours] = useState(initialHours === undefined ? "" : String(initialHours));
  const [atMiles, setAtMiles] = useState(initialMiles === undefined ? "" : String(initialMiles));
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);

    try {
      const payload = {
        equipmentId: machine.id,
        gallons: Number(gallons),
        // Blank is "no receipt" — bulk-tank diesel — not a free tank.
        cost: cost.trim() === "" ? undefined : fromDollars(Number(cost)),
        filledOn: atNoon(filledOn),
        hours: atHours === "" ? undefined : Number(atHours),
        miles: atMiles === "" ? undefined : Number(atMiles),
        notes: notes.trim() === "" ? undefined : notes.trim(),
      };

      const result =
        editing === undefined
          ? await api.create(payload as never)
          : await api.update(editing.id, payload as Partial<FuelLog>);

      if (!result.ok) {
        setError(errorMessage(result.error));
        return;
      }

      // Whoever fills it reads its meter (EQUIP-R4): a figure past the last
      // reading is a reading, written beside the fill. One no higher is the
      // prefilled last reading, or a slip, and writes nothing.
      let meterRead = false;
      let meterFailed = false;
      if (editing === undefined) {
        const typed: [MeterKind, string, number | undefined][] = [
          ["hours", atHours, hours],
          ["miles", atMiles, miles],
        ];
        for (const [kind, raw, last] of typed) {
          if (raw.trim() === "" || Number.isNaN(Number(raw))) continue;
          if (last !== undefined && Number(raw) <= last) continue;
          const read = await meterApi.create({
            equipmentId: machine.id,
            kind,
            value: Number(raw),
            readOn: atNoon(filledOn),
            notes: "Read at the pump",
          } as never);
          if (read.ok) meterRead = true;
          else meterFailed = true;
        }
      }

      show({
        message:
          editing !== undefined
            ? "Fill updated"
            : meterFailed
              ? "Fill recorded, but the meter reading did not save. Read the meter again."
              : meterRead
                ? "Fill and meter recorded"
                : "Fill recorded",
        ...(meterFailed ? { tone: "danger" as const } : {}),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormPanel
      title={editing === undefined ? "Record a fill" : "Edit this fill"}
      // Without the odometer this is only a record of what fuel cost.
      description="The odometer at the pump is what gives miles per gallon."
      submitLabel={editing === undefined ? "Record fill" : "Save fill"}
      busy={busy}
      error={error}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
      onDelete={onDelete}
    >
      <TextInput
        label="Gallons"
        type="number"
        inputMode="decimal"
        step="0.01"
        numeric
        value={gallons}
        onChange={(event) => setGallons(event.target.value)}
        required
      />
      <TextInput
        label="Cost ($)"
        hint="Blank for the farm tank."
        type="number"
        inputMode="decimal"
        step="0.01"
        min="0"
        numeric
        value={cost}
        onChange={(event) => setCost(event.target.value)}
      />
      <TextInput
        label="Filled"
        type="date"
        value={filledOn}
        onChange={(event) => setFilledOn(event.target.value)}
        required
      />
      <TextInput
        label="Miles at the pump"
        type="number"
        inputMode="decimal"
        numeric
        value={atMiles}
        onChange={(event) => setAtMiles(event.target.value)}
      />
      <TextInput
        label="Hours at the pump"
        type="number"
        inputMode="decimal"
        step="0.1"
        numeric
        value={atHours}
        onChange={(event) => setAtHours(event.target.value)}
      />
      <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
    </FormPanel>
  );
}

/* ---------------------------------------------------------------- repairs */

/** Contacts who fix machines: mechanics and dealers, then whoever is picked. */
function fixerOptions(contacts: readonly Contact[], picked: string) {
  return contacts
    .filter(
      (contact) =>
        contact.tags.includes("mechanic") ||
        contact.tags.includes("dealer") ||
        contact.id === picked,
    )
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((contact) => ({ value: contact.id, label: contact.name }));
}

/**
 * A breakdown and its repair, one entry (EQUIP-R16, R17).
 *
 * Written when it breaks: what went wrong, and the machine goes down with that
 * as its reason. Opened again when it runs: the day it was fixed, who fixed it
 * and what it cost, and the machine is back in service once nothing else on it
 * is still open.
 */
export function RepairForm({
  machine,
  logs,
  contacts,
  editing,
  fixing = false,
  propertyId,
  actorId,
  onClose,
  onDelete,
}: Common & {
  /** This machine's entries, to know whether another repair is still open. */
  readonly logs: readonly MaintenanceLog[];
  readonly contacts: readonly Contact[];
  readonly editing?: MaintenanceLog | undefined;
  /** Opened from "Fixed": the fixed day starts as today. */
  readonly fixing?: boolean;
}) {
  const api = useMutations<MaintenanceLog>(
    "maintenanceLogs",
    "maintenanceLogs",
    maintenanceLogSchema,
    propertyId,
    actorId,
  );
  const machineApi = useMutations<Equipment>(
    "equipment",
    "equipment",
    equipmentSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const [symptom, setSymptom] = useState(
    editing?.symptom ?? editing?.task ?? (fixing ? (machine.downReason ?? "") : ""),
  );
  const [noticed, setNoticed] = useState(
    editing === undefined ? today() : editing.performedOn.toISOString().slice(0, 10),
  );
  const [contactId, setContactId] = useState<string>(
    editing?.contactId ?? machine.mechanicId ?? "",
  );
  const [cost, setCost] = useState(
    editing?.cost === undefined ? "" : (editing.cost.cents / 100).toFixed(2),
  );
  const [fixedOn, setFixedOn] = useState(
    editing?.fixedOn !== undefined
      ? editing.fixedOn.toISOString().slice(0, 10)
      : fixing
        ? today()
        : "",
  );
  const [down, setDown] = useState(true);
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const fixers = fixerOptions(contacts, contactId);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    if (fixedOn !== "" && fixedOn < noticed) {
      setError("The day it was fixed is before the day it broke. Check the two dates.");
      return;
    }
    setBusy(true);

    try {
      const said = symptom.trim();
      const payload = {
        equipmentId: machine.id,
        kind: "repair" as const,
        task: said,
        symptom: said,
        performedOn: atNoon(noticed),
        fixedOn: fixedOn === "" ? undefined : atNoon(fixedOn),
        contactId: contactId === "" ? undefined : (contactId as Ulid),
        cost: cost.trim() === "" ? undefined : fromDollars(Number(cost)),
        notes: notes.trim() === "" ? undefined : notes.trim(),
      };

      const result =
        editing === undefined
          ? await api.create(payload as never)
          : await api.update(editing.id, payload as Partial<MaintenanceLog>);

      if (!result.ok) {
        setError(errorMessage(result.error));
        return;
      }

      // Down until fixed: a new breakdown takes it out of service, and the
      // last open one fixed puts it back.
      let message = editing === undefined ? "Breakdown recorded" : "Repair updated";
      const before = openRepairsOf(logs, machine.id);
      const after = openRepairsOf(
        [...logs.filter((log) => log.id !== result.value.id), result.value],
        machine.id,
      );
      const change = statusAfterRepairs(machine, before, after, down);
      if (change !== undefined) {
        const moved = await machineApi.update(machine.id, change as Partial<Equipment>);
        if (moved.ok && change.status === "down") message = `${machine.name} is down`;
        if (moved.ok && change.status === "in_service")
          message = `${machine.name} is back in service`;
        if (!moved.ok)
          message = `Repair saved, but ${machine.name}'s status did not change. Set it on the machine.`;
      }

      show({ message, tone: message.startsWith("Repair saved, but") ? "danger" : "success" });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const open = editing !== undefined && editing.fixedOn === undefined;

  return (
    <FormPanel
      title={
        editing === undefined
          ? fixing
            ? "It runs again"
            : "It broke down"
          : open
            ? `Fix ${editing.symptom ?? editing.task}`
            : "Edit this repair"
      }
      {...(editing === undefined && !fixing
        ? { description: "Leave the fixed day blank while it is still broken." }
        : {})}
      submitLabel={
        editing === undefined ? (fixing ? "Back in service" : "Record breakdown") : "Save repair"
      }
      busy={busy}
      error={error}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
      onDelete={onDelete}
    >
      <TextInput
        label="What went wrong"
        className="sm:col-span-2"
        placeholder="Won't start, hydraulic leak at the loader"
        value={symptom}
        onChange={(event) => setSymptom(event.target.value)}
        required
      />
      <TextInput
        label="Broke on"
        type="date"
        value={noticed}
        onChange={(event) => setNoticed(event.target.value)}
        required
      />
      <TextInput
        label="Fixed on"
        type="date"
        hint="Blank while it is still broken."
        value={fixedOn}
        onChange={(event) => setFixedOn(event.target.value)}
      />
      <Select
        label="Who is fixing it"
        value={contactId}
        placeholder={fixers.length === 0 ? "No mechanic or dealer in Contacts" : "Fixed at home"}
        placeholderChoosable
        {...(fixers.length === 0
          ? { hint: "Tag a contact as mechanic or dealer in Contacts to pick them here." }
          : {})}
        disabled={fixers.length === 0}
        onChange={(event) => setContactId(event.target.value)}
        options={fixers}
      />
      <TextInput
        label="Cost ($)"
        type="number"
        inputMode="decimal"
        step="0.01"
        min="0"
        numeric
        value={cost}
        onChange={(event) => setCost(event.target.value)}
      />
      <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
      {/* Only a new breakdown takes a running machine down; an edit never does. */}
      {editing === undefined && fixedOn === "" && machine.status === "in_service" ? (
        <Checkbox
          label="Down until it is fixed"
          hint="Shows on the fleet, with what went wrong, until the fixed day is filled in."
          checked={down}
          onChange={(event) => setDown(event.target.checked)}
        />
      ) : null}
    </FormPanel>
  );
}

/* ---------------------------------------------------------- pre-use check */

/** The last name typed on a check, so the next one on this device starts with it. */
const CHECKED_BY_KEY = "gf.equipment.checkedBy";

function rememberedName(): string {
  try {
    return window.localStorage.getItem(CHECKED_BY_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * The pre-use check, ticked from the phone (EQUIP-R15, R26).
 *
 * Each item is OK or a problem; none is assumed, so an item left unanswered is
 * asked about rather than passed. The check is one entry with the day and the
 * name; each problem is a repair entry of its own, linked to the check, and
 * the machine goes down with the problems as its reason unless that is untold.
 */
export function CheckForm({
  machine,
  logs,
  propertyId,
  actorId,
  onClose,
}: Common & {
  /** This machine's entries, for the repairs already open. */
  readonly logs: readonly MaintenanceLog[];
}) {
  const api = useMutations<MaintenanceLog>(
    "maintenanceLogs",
    "maintenanceLogs",
    maintenanceLogSchema,
    propertyId,
    actorId,
  );
  const machineApi = useMutations<Equipment>(
    "equipment",
    "equipment",
    equipmentSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();

  const items = machine.checklist ?? [];
  const [answers, setAnswers] = useState<Record<number, "ok" | "problem">>({});
  const [doneBy, setDoneBy] = useState(rememberedName);
  const [checkedOn, setCheckedOn] = useState(today());
  const [takeOut, setTakeOut] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const problems = items.filter((_, index) => answers[index] === "problem");
  const left = items.length - Object.keys(answers).length;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    if (left > 0) {
      setError(`Mark each item OK or a problem: ${left} left.`);
      return;
    }
    if (doneBy.trim() === "") {
      setError("Say who checked it.");
      return;
    }
    setBusy(true);

    try {
      const name = doneBy.trim();
      try {
        window.localStorage.setItem(CHECKED_BY_KEY, name);
      } catch {
        // A private window has no storage; the name is asked again next time.
      }
      const on = atNoon(checkedOn);
      const check = await api.create({
        equipmentId: machine.id,
        kind: "check",
        task: "Pre-use check",
        performedOn: on,
        doneBy: name,
        notes:
          problems.length === 0 ? `All ${items.length} OK` : `Problem with ${problems.join(", ")}`,
      } as never);
      if (!check.ok) {
        setError(errorMessage(check.error));
        return;
      }

      const made: Ulid[] = [check.value.id];
      const opened: MaintenanceLog[] = [];
      for (const item of problems) {
        const repair = await api.create({
          equipmentId: machine.id,
          kind: "repair",
          task: item,
          symptom: item,
          performedOn: on,
          checkId: check.value.id,
          ...(machine.mechanicId === undefined ? {} : { contactId: machine.mechanicId }),
        } as never);
        if (repair.ok) {
          made.push(repair.value.id);
          opened.push(repair.value);
        }
      }
      const written = made.length - 1;
      const unwritten = problems.length - written;

      const before = { status: machine.status, downReason: machine.downReason };
      let wentDown = false;
      let changed = false;
      let statusFailed = false;
      const openBefore = openRepairsOf(logs, machine.id);
      const change = statusAfterRepairs(machine, openBefore, [...openBefore, ...opened], takeOut);
      if (change !== undefined) {
        const moved = await machineApi.update(machine.id, change as Partial<Equipment>);
        changed = moved.ok;
        wentDown = moved.ok && change.status === "down";
        statusFailed = !moved.ok;
      }

      show({
        message:
          problems.length === 0
            ? `Checked, all ${items.length} OK`
            : [
                `${written} problem${written === 1 ? "" : "s"} written as repairs`,
                unwritten > 0 ? `${unwritten} did not save, add it from Broke down` : undefined,
                wentDown ? `${machine.name} is down` : undefined,
                statusFailed
                  ? `${machine.name}'s status did not change, set it on the machine`
                  : undefined,
              ]
                .filter(Boolean)
                .join(", "),
        tone: problems.length === 0 ? "success" : "danger",
        action: {
          label: "Undo",
          onAct: () => {
            for (const id of made) {
              // crud-guard: allow-unconfirmed — Undo of the check just written, from its own toast
              void api.remove(id, "Undone");
            }
            if (changed) void machineApi.update(machine.id, before as Partial<Equipment>);
          },
        },
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormPanel
      title={`Check ${machine.name}`}
      description="Look at each before it runs. A problem is written as a repair."
      submitLabel={problems.length === 0 ? "Record check" : "Record check and repairs"}
      busy={busy}
      error={error}
      onSubmit={(event) => void submit(event)}
      onClose={onClose}
    >
      <ul aria-label="Pre-use check" className="flex flex-col divide-y divide-rule sm:col-span-2">
        {items.map((item, index) => {
          const answer = answers[index];
          const set = (value: "ok" | "problem") =>
            setAnswers((current) => ({ ...current, [index]: value }));
          return (
            <li key={`${index}:${item}`} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1 font-semibold">{item}</span>
              <span className="flex gap-2" role="group" aria-label={item}>
                <Button
                  aria-pressed={answer === "ok"}
                  variant={answer === "ok" ? "primary" : "secondary"}
                  className="min-h-[48px] min-w-[72px]"
                  onClick={() => set("ok")}
                >
                  OK
                </Button>
                <Button
                  aria-pressed={answer === "problem"}
                  variant={answer === "problem" ? "danger" : "secondary"}
                  className="min-h-[48px] min-w-[88px]"
                  onClick={() => set("problem")}
                >
                  Problem
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      <TextInput
        label="Checked by"
        autoComplete="name"
        value={doneBy}
        onChange={(event) => setDoneBy(event.target.value)}
        required
      />
      <TextInput
        label="Checked on"
        type="date"
        value={checkedOn}
        onChange={(event) => setCheckedOn(event.target.value)}
        required
      />
      {problems.length > 0 && machine.status === "in_service" ? (
        <Checkbox
          label="Take it out of service"
          hint="Down until the repairs are marked fixed."
          checked={takeOut}
          onChange={(event) => setTakeOut(event.target.checked)}
        />
      ) : null}
    </FormPanel>
  );
}
