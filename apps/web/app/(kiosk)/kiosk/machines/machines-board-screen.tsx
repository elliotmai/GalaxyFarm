"use client";

import { useMemo, useState, useTransition } from "react";
import { CaretRight } from "@phosphor-icons/react/dist/ssr";

import { PageBody, StatusChip, useToast } from "@galaxy-farm/ui";
import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import {
  latestReading,
  maintenanceDue,
  meterKindFor,
  type Equipment,
  type MaintenanceLog,
  type MaintenanceRule,
  type MeterKind,
  type MeterReading,
} from "@galaxy-farm/module-equipment";

import { KioskHeader, kioskDate } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { KEPT_NOTE, keptShows, useKeptTaps } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { RecordsWait } from "@/app/_components/records-wait";
import { useSyncEngine } from "@/app/_components/sync-provider";
import { useRecords } from "@/lib/local/use-records";

/**
 * Machines (the owner, 2026-12-10: "a meter reading by whoever fills up";
 * EQUIP-R4, R5).
 *
 * The list is the machines that run, each with its meter and anything due.
 * A tap opens one machine with two boxes, gallons and the meter, either or
 * both, and one button. A fill-up with no signal is kept and sent later, like
 * an egg count.
 */

/** Trailers and the chute have no engine, so nothing to fill or read. */
const ENGINELESS = new Set<Equipment["category"]>(["trailer", "handling"]);

const METER_WORDS: Readonly<Record<MeterKind, { label: string; unit: string }>> = {
  hours: { label: "Hour meter", unit: "hours" },
  miles: { label: "Odometer", unit: "miles" },
};

const amount = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** "12.5", "1,204" or "" read as a number, or undefined when blank or not one. */
function readNumber(typed: string): number | undefined {
  const cleaned = typed.replace(/[,\s]/g, "");
  if (cleaned === "") return undefined;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : Number.NaN;
}

export function MachinesBoardScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const { store, syncNow } = useSyncEngine();
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: machines, loading } = useRecords<Equipment>("equipment", query);
  const { records: readings } = useRecords<MeterReading>("meterReadings", query);
  const { records: rules } = useRecords<MaintenanceRule>("maintenanceRules", query);
  const { records: logs } = useRecords<MaintenanceLog>("maintenanceLogs", query);
  const { kept } = useKeptTaps();
  const [openId, setOpenId] = useState<Ulid | undefined>();
  // A meter just saved, shown until the pull brings the reading itself back,
  // so the list never shows the old number right after a new one was typed.
  const [justRead, setJustRead] = useState<ReadonlyMap<Ulid, number>>(new Map());

  const running = useMemo(
    () =>
      machines
        .filter(
          (machine) =>
            machine.deletedAt === undefined &&
            (machine.status === "in_service" || machine.status === "down") &&
            !ENGINELESS.has(machine.category),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [machines],
  );

  const due = useMemo(() => {
    const live = (row: { deletedAt?: Date | undefined }) => row.deletedAt === undefined;
    return maintenanceDue(
      rules.filter(live),
      logs.filter(live),
      readings.filter(live),
      new Date(),
    ).filter((entry) => entry.overdue);
  }, [rules, logs, readings]);

  // A reading still waiting to send is shown as the latest, so the list agrees
  // with what was just typed.
  const waiting = keptShows(kept, "machine");
  const open = running.find((machine) => machine.id === openId);
  const overdueCount = new Set(due.map((entry) => entry.rule.equipmentId)).size;

  return (
    <PageBody>
      <KioskHeader
        title="Machines"
        fact={
          loading
            ? "…"
            : `${running.length} ${running.length === 1 ? "machine" : "machines"}${
                overdueCount === 0 ? "" : ` · ${overdueCount} with service due`
              }`
        }
      />

      {loading || store === undefined ? (
        <RecordsWait />
      ) : open !== undefined ? (
        <MachineEntry
          machine={open}
          readings={readings.filter((reading) => reading.deletedAt === undefined)}
          onDone={(meter) => {
            if (meter !== undefined) setJustRead((now) => new Map(now).set(open.id, meter));
            setOpenId(undefined);
          }}
          syncNow={syncNow}
        />
      ) : running.length === 0 ? (
        <p className="text-base text-muted">
          No machines yet. They are added on the Equipment page in the farm app.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule border border-rule bg-panel">
          {running.map((machine) => {
            const kind = meterKindFor(machine, readings);
            const last = latestReading(readings, machine.id, kind);
            const pending = waiting.get(machine.id);
            const typed = justRead.get(machine.id);
            const fresh = typed !== undefined && (last === undefined || last.value < typed);
            const owed = due.filter((entry) => entry.rule.equipmentId === machine.id);
            return (
              <li key={machine.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(machine.id)}
                  className="flex min-h-20 w-full items-center gap-density px-4 py-3 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-heading text-2xl font-semibold text-ink">
                      {machine.name}
                    </span>
                    <span className="text-density text-muted tabular-nums">
                      {typeof pending === "string"
                        ? `${pending} · waiting to send`
                        : fresh
                          ? `${amount(typed)} ${METER_WORDS[kind].unit}, read just now`
                          : last === undefined
                            ? `${METER_WORDS[kind].label} not read yet`
                            : `${amount(last.value)} ${METER_WORDS[kind].unit}, read ${kioskDate(last.readOn)}`}
                    </span>
                    {machine.status === "down" || owed.length > 0 ? (
                      <span className="flex flex-wrap gap-2">
                        {machine.status === "down" ? (
                          <StatusChip kind="withheld" label="Down" />
                        ) : null}
                        {owed.map((entry) => (
                          <StatusChip
                            key={entry.rule.id}
                            kind="overdue"
                            label={`${entry.rule.task} due`}
                          />
                        ))}
                      </span>
                    ) : null}
                  </span>
                  <CaretRight aria-hidden size={28} weight="bold" className="shrink-0 text-muted" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </PageBody>
  );
}

function MachineEntry({
  machine,
  readings,
  onDone,
  syncNow,
}: {
  readonly machine: Equipment;
  readonly readings: readonly MeterReading[];
  /** Back to the list, with the meter that was saved, if one was. */
  readonly onDone: (meter?: number) => void;
  readonly syncNow: () => Promise<unknown>;
}) {
  const { show } = useToast();
  const { send } = useKeptTaps();
  const [pending, startTransition] = useTransition();
  const [gallons, setGallons] = useState("");
  const [meter, setMeter] = useState("");
  const [error, setError] = useState<string | undefined>();

  const kind = meterKindFor(machine, readings);
  const words = METER_WORDS[kind];
  const last = latestReading(readings, machine.id, kind);

  const gallonsValue = readNumber(gallons);
  const meterValue = readNumber(meter);
  const problem =
    gallonsValue === undefined && meterValue === undefined
      ? "Enter the gallons, the meter, or both"
      : Number.isNaN(gallonsValue) || (gallonsValue !== undefined && gallonsValue <= 0)
        ? "Enter the gallons as a number, like 12.5"
        : Number.isNaN(meterValue) || (meterValue !== undefined && meterValue < 0)
          ? `Enter the ${words.label.toLowerCase()} as it reads, like 412.7`
          : meterValue !== undefined && last !== undefined && meterValue < last.value
            ? `That is below the last reading, ${amount(last.value)} ${words.unit}`
            : undefined;

  function save() {
    if (problem !== undefined) {
      setError(problem);
      return;
    }
    startTransition(async () => {
      const now = Date.now();
      const filled = gallonsValue !== undefined;
      const read = meterValue !== undefined;
      const result = await send(
        "machine",
        {
          equipmentId: machine.id,
          ...(filled ? { gallons: gallonsValue, fuelId: encodeUlid(now) } : {}),
          ...(read ? { meter: meterValue, meterId: encodeUlid(now + 1) } : {}),
        },
        read ? { [machine.id]: `${amount(meterValue)} ${words.unit}` } : {},
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const said = [
        filled ? `${amount(gallonsValue)} gallons` : undefined,
        read ? `${amount(meterValue)} ${words.unit}` : undefined,
      ]
        .filter(Boolean)
        .join(" and ");
      show({
        message: `${machine.name}: ${said} saved.${"kept" in result ? ` ${KEPT_NOTE}` : ""}`,
        tone: "success",
      });
      onDone("kept" in result ? undefined : meterValue);
      await syncNow();
    });
  }

  const box =
    "min-h-20 w-full border-2 border-rule bg-panel px-4 font-heading text-4xl font-semibold tabular-nums text-ink focus-visible:border-action focus-visible:outline-none";

  return (
    <form
      className="flex flex-col gap-density"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading text-3xl font-semibold text-ink">{machine.name}</h2>
        <button
          type="button"
          onClick={() => onDone()}
          className="inline-flex min-h-16 items-center px-2 text-density font-semibold text-action underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-action"
        >
          Pick another machine
        </button>
      </div>

      <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
        <label className="flex flex-col gap-2">
          <span className="text-density font-semibold text-ink">Gallons in</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={gallons}
            onChange={(event) => {
              setGallons(event.target.value);
              setError(undefined);
            }}
            aria-describedby="machine-entry-error"
            className={box}
          />
          <span className="text-sm text-muted">Leave it blank if you only read the meter.</span>
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-density font-semibold text-ink">{words.label}</span>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={meter}
            onChange={(event) => {
              setMeter(event.target.value);
              setError(undefined);
            }}
            aria-describedby="machine-entry-error"
            className={box}
          />
          <span className="text-sm text-muted">
            {last === undefined
              ? `Not read yet. Enter it as it reads, in ${words.unit}.`
              : `Last ${amount(last.value)} ${words.unit}, on ${kioskDate(last.readOn)}.`}
          </span>
        </label>
      </div>

      <p id="machine-entry-error" role="alert" className="min-h-6 text-density text-danger">
        {error ?? ""}
      </p>

      <button type="submit" disabled={pending} className="gf-kiosk-egg-log">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
