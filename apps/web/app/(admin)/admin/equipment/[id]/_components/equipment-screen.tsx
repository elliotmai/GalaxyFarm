"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { EmptyState, PageBody, PageHeader, useConfirmDelete, useToast } from "@galaxy-farm/ui";
import { formatMoney, type Contact, type Ulid, type Zone } from "@galaxy-farm/core";
import {
  costOfOwnership,
  currentMeter,
  equipmentSchema,
  fuelEfficiency,
  openRepairsOf,
  statusAfterRepairs,
  fuelLogSchema,
  maintenanceDue,
  maintenanceLogSchema,
  maintenanceRuleSchema,
  meterReadingSchema,
  type Equipment,
  type FuelLog,
  type MaintenanceDue,
  type MaintenanceLog,
  type MaintenanceRule,
  type MeterReading,
} from "@galaxy-farm/module-equipment";

import {
  ActionButton,
  AnimalHeader,
  AnimalStory,
  ComingUpSection,
  DetailChips,
  HeroEdit,
  HistorySection,
  WhatHappened,
  type TimelineRow,
} from "@/app/(admin)/_components/animal-page";
import type { AnimalNews } from "@/lib/animal-story";
import { useMutations } from "@/lib/local/mutations";
import type { LocalStoreName } from "@/lib/local/store";
import { useRecords, useStoresReady } from "@/lib/local/use-records";

import { formatDate, line, num } from "./equipment-format";
import { MachineForm } from "../../_components/machine-form";
import { useMachineRemoval } from "../../_components/machine-removal";
import {
  CheckForm,
  FuelForm,
  MeterForm,
  RepairForm,
  RuleForm,
  ServiceForm,
} from "./equipment-forms";
import { DetailsTab, FuelTab, MaintenanceTab, MetersTab, ServiceTab } from "./equipment-ledgers";
import { RecordsWait } from "@/app/_components/records-wait";
import { PhotoPanel } from "@/app/_components/photo-panel";
import { useShelf } from "@/lib/shelf";

/**
 * One machine (spec §5.6, §7's `/admin/equipment/[id]`).
 *
 * Four ledgers and a record. The meters are the ones that matter, because
 * everything else derives from them: a rule that triggers on hours cannot come
 * due until somebody writes down what the hour meter says, so a machine with
 * rules and no readings is a machine with no maintenance schedule at all. The
 * meter tab says so rather than showing an empty table.
 *
 * Cost of ownership is fuel plus service, per §6, and is deliberately *not*
 * the purchase price plus those. What a truck cost to buy is a fact about the
 * year you bought it; what it costs to run is the number that decides whether
 * to keep running it.
 *
 * This file is the frame, in the shape one animal's page has (look K5): the
 * name and the news in one navy block, the machine in a sentence or two, its
 * ledgers one tap away, three buttons for what happened, the service that is
 * coming, and one history of every reading, job and fill. The ledgers are
 * lists (`equipment-ledgers.tsx`) and every add and edit is a panel
 * (`equipment-forms.tsx`, and the fleet's own `machine-form.tsx` for the
 * machine itself, Delete included), so no form ever pushes the ledger it
 * writes to down the page.
 */

const LEDGERS = [
  { id: "meters", label: "Meters" },
  { id: "maintenance", label: "Maintenance" },
  { id: "service", label: "Service log" },
  { id: "fuel", label: "Fuel" },
  // The manual, the receipt, the title, the registration card (EQUIP-R2).
  { id: "papers", label: "Papers" },
  { id: "details", label: "Details" },
] as const;

/** Every table the page draws from, so it paints once with all of it (no jump as each read lands). */
const READS: readonly LocalStoreName[] = [
  "equipment",
  "meterReadings",
  "maintenanceRules",
  "maintenanceLogs",
  "fuelLogs",
];

/** A machine that is not in service, as the news says it. */
const STATUS_NEWS = { down: "Down", sold: "Sold", retired: "Retired" } as const;

/** Which side panel is open, and on what. One at a time, by construction. */
type Panel =
  | { readonly kind: "meter"; readonly editing?: MeterReading }
  | { readonly kind: "rule"; readonly editing?: MaintenanceRule }
  | {
      readonly kind: "service";
      readonly editing?: MaintenanceLog;
      /** Set by "Record this job" on a rule, read once by the form. */
      readonly prefill?: MaintenanceRule;
    }
  | { readonly kind: "fuel"; readonly editing?: FuelLog }
  | { readonly kind: "repair"; readonly editing?: MaintenanceLog; readonly fixing?: boolean }
  | { readonly kind: "check" }
  | { readonly kind: "machine" };

/** The hero: the hour meter if the machine has one, else the mileage. */
function meterHero(
  readings: readonly MeterReading[],
  hours: number | undefined,
  miles: number | undefined,
): { label: string; value: string; sub: string } | undefined {
  const kind = hours !== undefined ? "hours" : miles !== undefined ? "miles" : undefined;
  if (kind === undefined) return undefined;
  const latest = readings
    .filter((reading) => reading.kind === kind)
    .sort((left, right) => right.readOn.getTime() - left.readOn.getTime())[0];
  return {
    label: kind === "hours" ? "Hour meter" : "Odometer",
    value: `${num(kind === "hours" ? (hours ?? 0) : (miles ?? 0), 1)} ${kind === "hours" ? "h" : "mi"}`,
    sub: latest === undefined ? "Not read yet" : `Last read ${formatDate(latest.readOn)}`,
  };
}

/** One service rule's number: what is left, or how far past it is. */
function serviceLine(entry: MaintenanceDue, hours: number | undefined, miles: number | undefined) {
  if (entry.reason === "hours" && entry.dueAtHours !== undefined && hours !== undefined) {
    const diff = entry.dueAtHours - hours;
    return entry.overdue ? `Overdue by ${num(-diff, 1)} hours` : `${num(diff, 1)} hours to go`;
  }
  if (entry.reason === "miles" && entry.dueAtMiles !== undefined && miles !== undefined) {
    const diff = entry.dueAtMiles - miles;
    return entry.overdue ? `Overdue by ${num(-diff)} miles` : `${num(diff)} miles to go`;
  }
  if (entry.dueAt !== undefined) {
    return entry.overdue
      ? `Overdue since ${formatDate(entry.dueAt)}`
      : `Due ${formatDate(entry.dueAt)}`;
  }
  return undefined;
}

export function EquipmentScreen({
  equipmentId,
  propertyId,
  actorId,
}: {
  readonly equipmentId: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: fleet, loading } = useRecords<Equipment>("equipment", query);
  const { records: allReadings } = useRecords<MeterReading>("meterReadings", query);
  const { records: allRules } = useRecords<MaintenanceRule>("maintenanceRules", query);
  const { records: allLogs } = useRecords<MaintenanceLog>("maintenanceLogs", query);
  const { records: allFuel } = useRecords<FuelLog>("fuelLogs", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const ready = useStoresReady(READS, propertyId);

  const readingsApi = useMutations<MeterReading>(
    "meterReadings",
    "meterReadings",
    meterReadingSchema,
    propertyId,
    actorId,
  );
  const rulesApi = useMutations<MaintenanceRule>(
    "maintenanceRules",
    "maintenanceRules",
    maintenanceRuleSchema,
    propertyId,
    actorId,
  );
  const logsApi = useMutations<MaintenanceLog>(
    "maintenanceLogs",
    "maintenanceLogs",
    maintenanceLogSchema,
    propertyId,
    actorId,
  );
  const fuelApi = useMutations<FuelLog>("fuelLogs", "fuelLogs", fuelLogSchema, propertyId, actorId);
  const machineApi = useMutations<Equipment>(
    "equipment",
    "equipment",
    equipmentSchema,
    propertyId,
    actorId,
  );
  const shelf = useShelf(propertyId, actorId);
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const router = useRouter();

  const [panel, setPanel] = useState<Panel | undefined>();

  const machine = fleet.find((entry) => entry.id === equipmentId);

  const readings = useMemo(
    () => allReadings.filter((entry) => entry.equipmentId === equipmentId),
    [allReadings, equipmentId],
  );
  const rules = useMemo(
    () => allRules.filter((entry) => entry.equipmentId === equipmentId),
    [allRules, equipmentId],
  );
  const logs = useMemo(
    () => allLogs.filter((entry) => entry.equipmentId === equipmentId),
    [allLogs, equipmentId],
  );
  const fuel = useMemo(
    () => allFuel.filter((entry) => entry.equipmentId === equipmentId),
    [allFuel, equipmentId],
  );

  // Deleting the machine takes its ledgers with it — the same cascade as the
  // fleet's — and then there is no page left to be on, so it goes back there.
  const confirmRemoveMachine = useMachineRemoval({
    propertyId,
    actorId,
    ledgers: { readings, rules, logs, fuel },
    onRemoved: () => router.push("/admin/equipment"),
  });

  if (loading || !ready) return <RecordsWait />;

  if (machine === undefined) {
    return (
      <PageBody>
        <PageHeader title="We couldn't find that machine" />
        <EmptyState
          title="No machine here"
          detail="Nothing on this device has that id. It may have been deleted — deleted records are restorable from Trash for thirty days."
          action={
            <Link
              href="/admin/equipment"
              className="inline-flex min-h-target items-center text-action underline"
            >
              Back to the fleet
            </Link>
          }
        />
      </PageBody>
    );
  }

  const now = new Date();
  const hours = currentMeter(readings, machine.id, "hours");
  const miles = currentMeter(readings, machine.id, "miles");
  const due = maintenanceDue(rules, logs, readings, now);
  const overdue = due.filter((entry) => entry.overdue);
  const mpg = fuelEfficiency(fuel, machine.id);
  const running = costOfOwnership(machine.id, logs, fuel);

  const close = () => setPanel(undefined);

  /**
   * Delete from inside a panel. The panel closes first, so the confirmation is
   * the only dialog on screen rather than a second one stacked on the form.
   */
  function deleteFrom<T>(entry: T | undefined, run: (entry: T) => Promise<void>) {
    return entry === undefined
      ? undefined
      : () => {
          close();
          void run(entry);
        };
  }

  async function removeReading(reading: MeterReading) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${num(reading.value, 1)} ${reading.kind} on ${formatDate(reading.readOn)}`,
      entity: "meter reading",
      dependents: [{ entity: "Maintenance due", label: "recomputed", effect: "deleted" as const }],
      consequence:
        "The latest reading is what every hours or miles rule measures against. Deleting this one moves them back to the reading before it.",
    });
    if (!confirmed) return;

    await readingsApi.remove(reading.id, "Removed from the meter log");
    show({
      message: "Reading deleted",
      tone: "danger",
      action: { label: "Undo", onAct: () => void readingsApi.restoreRecord(reading.id) },
    });
  }

  async function removeRule(rule: MaintenanceRule) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: rule.task,
      entity: "maintenance rule",
      dependents: [],
      // The history is what the money and the resale conversation are made of.
      consequence:
        "The service already recorded against it stays. Only the rule that keeps asking goes.",
    });
    if (!confirmed) return;

    await rulesApi.remove(rule.id, "Removed from the maintenance rules");
    show({
      message: "Rule deleted",
      tone: "danger",
      action: { label: "Undo", onAct: () => void rulesApi.restoreRecord(rule.id) },
    });
  }

  async function removeLog(log: MaintenanceLog) {
    if (machine === undefined) return;
    // An open repair is what keeps the machine down. Deleting the last one
    // (a breakdown written by mistake) puts it back in service, and Undo with it.
    const openBefore = openRepairsOf(logs, machine.id);
    const change = statusAfterRepairs(
      machine,
      openBefore,
      openBefore.filter((other) => other.id !== log.id),
      false,
    );
    const lastOpen = change?.status === "in_service";
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${log.task} on ${formatDate(log.performedOn)}`,
      entity: log.kind === "repair" ? "repair" : log.kind === "check" ? "check" : "service entry",
      dependents: [
        { entity: "Cost of ownership", label: "recomputed", effect: "deleted" as const },
        ...(shelf.takenFor(log.id).length === 0
          ? []
          : [{ entity: "Parts from the shelf", label: "put back", effect: "deleted" as const }]),
        ...(log.ruleId === undefined
          ? []
          : [{ entity: "Next service due", label: "recomputed", effect: "deleted" as const }]),
      ],
      consequence: lastOpen
        ? `It is the only thing keeping ${machine.name} down, so ${machine.name} goes back in service.`
        : log.ruleId === undefined
          ? undefined
          : "Its rule measures the next interval from the most recent entry. Deleting this one moves that back to the entry before it.",
      action: "Delete",
    });
    if (!confirmed) return;

    const before = { status: machine.status, downReason: machine.downReason };
    const removed = await logsApi.remove(log.id, "Removed from the service log");
    if (!removed.ok) {
      show({ message: "Could not delete that entry. Nothing changed.", tone: "danger" });
      return;
    }
    if (change !== undefined) await machineApi.update(machine.id, change as Partial<Equipment>);
    // The parts it took go back on the shelf, and come off again on Undo.
    const { returned, failed } = await shelf.putBack(log.id, "Its service entry was deleted");
    show({
      message: [
        lastOpen ? `Entry deleted, ${machine.name} is back in service` : "Entry deleted",
        failed === 0
          ? undefined
          : "but its parts did not go back on the shelf, correct the count on Supplies",
      ]
        .filter(Boolean)
        .join(", "),
      tone: "danger",
      action: {
        label: "Undo",
        onAct: () => {
          void logsApi.restoreRecord(log.id);
          void shelf.restore(returned);
          if (change !== undefined)
            void machineApi.update(machine.id, before as Partial<Equipment>);
        },
      },
    });
  }

  async function removeFill(log: FuelLog) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${num(log.gallons, 1)} gal on ${formatDate(log.filledOn)}`,
      entity: "fuel entry",
      dependents: [
        { entity: "Cost of ownership", label: "recomputed", effect: "deleted" as const },
        { entity: "Miles per gallon", label: "recomputed", effect: "deleted" as const },
      ],
      action: "Delete",
    });
    if (!confirmed) return;

    await fuelApi.remove(log.id, "Removed from the fuel log");
    show({
      message: "Fill deleted",
      tone: "danger",
      action: { label: "Undo", onAct: () => void fuelApi.restoreRecord(log.id) },
    });
  }

  /**
   * "Record this job", from a rule that is due.
   *
   * Opens the service panel with the rule as its opening state, wherever the
   * button was — the overdue line, a rule's row, a rule's own panel — so it no
   * longer has to move you to the service tab to do it.
   */
  const record = (rule: MaintenanceRule) => setPanel({ kind: "service", prefill: rule });
  const recordFrom = (rule: MaintenanceRule | undefined) =>
    rule === undefined ? undefined : () => record(rule);

  const common = { machine, propertyId, actorId, onClose: close };

  // Repairs not yet fixed, newest first: "Fixed" closes the latest.
  const openRepairs = logs
    .filter((log) => log.kind === "repair" && log.fixedOn === undefined)
    .sort((left, right) => right.performedOn.getTime() - left.performedOn.getTime());
  const checklist = machine.checklist ?? [];
  const dealer = contacts.find((contact) => contact.id === machine.dealerId);
  const mechanic = contacts.find((contact) => contact.id === machine.mechanicId);
  const stands = zones.find((zone) => zone.id === machine.zoneId);

  /** An entry opens the form it was written with. */
  const openLog = (entry: MaintenanceLog) =>
    setPanel(
      entry.kind === "repair"
        ? { kind: "repair", editing: entry }
        : { kind: "service", editing: entry },
    );
  // Down with no breakdown written (set from the machine's form): fixed is
  // only the status, not a repair nobody recorded.
  const fix = () => {
    const open = openRepairs[0];
    if (open !== undefined) {
      setPanel({ kind: "repair", editing: open, fixing: true });
      return;
    }
    const before = { status: machine.status, downReason: machine.downReason };
    void machineApi
      .update(machine.id, { status: "in_service", downReason: undefined } as Partial<Equipment>)
      .then((moved) => {
        if (!moved.ok) {
          show({ message: "Could not put it back in service", tone: "danger" });
          return;
        }
        show({
          message: `${machine.name} is back in service`,
          tone: "success",
          action: {
            label: "Undo",
            onAct: () => void machineApi.update(machine.id, before as Partial<Equipment>),
          },
        });
      });
  };
  const hoursOrMiles = meterHero(readings, hours, miles);

  // The one thing to know first. In service is the normal state and says
  // nothing; anything else leads. Then service that is late, with how late;
  // then the meter that decides when the next service is.
  const late = overdue[0];
  const news: AnimalNews | undefined =
    machine.status !== "in_service"
      ? {
          text: STATUS_NEWS[machine.status],
          ...(machine.status === "down" && machine.downReason !== undefined
            ? { detail: machine.downReason }
            : {}),
          tone: machine.status === "down" ? "danger" : "plain",
        }
      : late !== undefined
        ? {
            text: `${late.rule.task} overdue`,
            detail: line(
              serviceLine(late, hours, miles)?.replace(/^Overdue /, ""),
              overdue.length > 1 ? `and ${overdue.length - 1} more` : undefined,
            ),
            tone: "danger",
          }
        : hoursOrMiles !== undefined
          ? {
              text: hoursOrMiles.value,
              detail: `${hoursOrMiles.label.toLowerCase()}, ${hoursOrMiles.sub.charAt(0).toLowerCase()}${hoursOrMiles.sub.slice(1)}`,
              tone: "plain",
            }
          : undefined;

  // The machine in a sentence or two: only what has been written down.
  const what = [machine.year, machine.make, machine.model].filter(Boolean).join(" ");
  const kind =
    machine.category === "handling"
      ? "handling gear"
      : `${machine.category === "implement" ? "an" : "a"} ${machine.category}`;
  const story = [
    what === "" ? `${kind.charAt(0).toUpperCase()}${kind.slice(1)}.` : `${what}, ${kind}.`,
    machine.vin === undefined || machine.vin === "" ? undefined : `Number ${machine.vin}.`,
    // The meter is the news on a quiet day; when something else leads, it is said here.
    hoursOrMiles === undefined || news?.text === hoursOrMiles.value
      ? undefined
      : `${hoursOrMiles.label} at ${hoursOrMiles.value}, ${hoursOrMiles.sub.charAt(0).toLowerCase()}${hoursOrMiles.sub.slice(1)}.`,
    running.cents > 0 ? `${formatMoney(running)} to run so far.` : undefined,
    mpg === undefined ? undefined : `${num(mpg, 1)} miles to the gallon.`,
    stands === undefined ? undefined : `Kept at ${stands.name}.`,
    mechanic === undefined ? undefined : `${mechanic.name} fixes it.`,
    dealer === undefined || dealer.id === mechanic?.id
      ? undefined
      : `Bought through ${dealer.name}.`,
  ].filter((sentence): sentence is string => sentence !== undefined);

  // Service with a date or a meter behind it, what is late first, each with
  // the way to record it. Recording the work resets the interval from the meter
  // entered with it, which is why a row opens the service panel and not the rule.
  // Nothing is coming for a machine that has been sold or retired.
  const gone = machine.status === "sold" || machine.status === "retired";
  const ahead: TimelineRow[] = (
    gone ? [] : [...overdue, ...due.filter((entry) => !entry.overdue)]
  ).map((entry) => ({
    key: entry.rule.id,
    date: entry.dueAt ?? now,
    title: entry.rule.task,
    line: serviceLine(entry, hours, miles) ?? "",
    chip: entry.overdue ? { tone: "danger", label: "Overdue" } : { tone: "action", label: "Due" },
    onSelect: () => record(entry.rule),
    selectLabel: `Record ${entry.rule.task}`,
  }));

  // Every reading, job and fill in one line, newest first; each opens its own form.
  const past: TimelineRow[] = [
    ...readings.map((entry): TimelineRow => ({
      key: `meter:${entry.id}`,
      date: entry.readOn,
      title: `${num(entry.value, 1)} ${entry.kind}`,
      line: line("Meter read", formatDate(entry.readOn)),
      notes: entry.notes,
      onSelect: () => setPanel({ kind: "meter", editing: entry }),
      selectLabel: `Edit the reading of ${formatDate(entry.readOn)}`,
    })),
    ...logs.map((entry): TimelineRow => ({
      key: `service:${entry.id}`,
      date: entry.performedOn,
      title: entry.kind === "repair" ? (entry.symptom ?? entry.task) : entry.task,
      line: line(
        entry.kind === "repair"
          ? entry.fixedOn === undefined
            ? "Broke down, not fixed yet"
            : `Broke down, fixed ${formatDate(entry.fixedOn)}`
          : entry.kind === "check"
            ? line("Checked", entry.doneBy === undefined ? undefined : `by ${entry.doneBy}`)
            : "Serviced",
        entry.kind === "repair" && entry.fixedOn !== undefined
          ? undefined
          : formatDate(entry.performedOn),
        entry.cost === undefined ? undefined : formatMoney(entry.cost),
      ),
      notes: entry.notes,
      onSelect: () => openLog(entry),
      selectLabel: `Edit ${entry.task}, ${formatDate(entry.performedOn)}`,
    })),
    ...fuel.map((entry): TimelineRow => ({
      key: `fuel:${entry.id}`,
      date: entry.filledOn,
      title: `${num(entry.gallons, 1)} gal of fuel`,
      line: line(
        "Fueled",
        formatDate(entry.filledOn),
        entry.cost === undefined ? undefined : formatMoney(entry.cost),
      ),
      notes: entry.notes,
      onSelect: () => setPanel({ kind: "fuel", editing: entry }),
      selectLabel: `Edit the fill of ${formatDate(entry.filledOn)}`,
    })),
  ].sort((left, right) => right.date.getTime() - left.date.getTime());

  return (
    <PageBody>
      <AnimalHeader
        badge={undefined}
        // A machine wears no tag and has no count: the name stands alone.
        mark={null}
        title={machine.name}
        facts=""
        news={news}
        share={story}
        action={<HeroEdit onClick={() => setPanel({ kind: "machine" })} />}
      />

      <AnimalStory sentences={story} />

      <DetailChips label="Its ledgers and details" views={LEDGERS}>
        {(active) =>
          active === "meters" ? (
            <MetersTab
              machine={machine}
              readings={readings}
              rules={rules}
              onAdd={() => setPanel({ kind: "meter" })}
              onEdit={(editing) => setPanel({ kind: "meter", editing })}
            />
          ) : active === "maintenance" ? (
            <MaintenanceTab
              rules={rules}
              due={due}
              readings={readings}
              onAdd={() => setPanel({ kind: "rule" })}
              onEdit={(editing) => setPanel({ kind: "rule", editing })}
              onRecord={record}
            />
          ) : active === "service" ? (
            <ServiceTab
              machine={machine}
              rules={rules}
              logs={logs}
              onAdd={() => setPanel({ kind: "service" })}
              onEdit={openLog}
            />
          ) : active === "fuel" ? (
            <FuelTab
              machine={machine}
              fuel={fuel}
              onAdd={() => setPanel({ kind: "fuel" })}
              onEdit={(editing) => setPanel({ kind: "fuel", editing })}
            />
          ) : active === "papers" ? (
            <PhotoPanel
              propertyId={propertyId}
              actorId={actorId}
              ownerEntity="Equipment"
              ownerId={machine.id}
              recordName={machine.name}
              title="Papers and photos"
            />
          ) : (
            <DetailsTab
              machine={machine}
              dealer={dealer}
              mechanic={mechanic}
              stands={stands}
              onEdit={() => setPanel({ kind: "machine" })}
            />
          )
        }
      </DetailChips>

      {/* What is late leads: the job is the likely thing to record. */}
      <WhatHappened subject="machine">
        {/* Down leads with the way back: fixed is the thing to say next. */}
        {machine.status === "down" ? (
          <ActionButton lead icon="service" onClick={fix}>
            Fixed
          </ActionButton>
        ) : null}
        {machine.status === "in_service" && checklist.length > 0 ? (
          <ActionButton icon="check" onClick={() => setPanel({ kind: "check" })}>
            Pre-use check
          </ActionButton>
        ) : null}
        {late === undefined || machine.status === "down" ? (
          <>
            <ActionButton
              lead={machine.status !== "down"}
              icon="meter"
              onClick={() => setPanel({ kind: "meter" })}
            >
              Meter read
            </ActionButton>
            <ActionButton icon="service" onClick={() => setPanel({ kind: "service" })}>
              Serviced
            </ActionButton>
          </>
        ) : (
          <>
            <ActionButton lead icon="service" onClick={() => record(late.rule)}>
              Serviced
            </ActionButton>
            <ActionButton icon="meter" onClick={() => setPanel({ kind: "meter" })}>
              Meter read
            </ActionButton>
          </>
        )}
        <ActionButton icon="fuel" onClick={() => setPanel({ kind: "fuel" })}>
          Fueled
        </ActionButton>
        {machine.status === "in_service" ? (
          <ActionButton icon="breakdown" onClick={() => setPanel({ kind: "repair" })}>
            Broke down
          </ActionButton>
        ) : null}
      </WhatHappened>

      <ComingUpSection rows={ahead} />

      <HistorySection rows={past} name={machine.name} />

      {panel?.kind === "meter" ? (
        <MeterForm
          key={panel.editing?.id ?? "new"}
          {...common}
          readings={readings}
          editing={panel.editing}
          onDelete={deleteFrom(panel.editing, removeReading)}
        />
      ) : panel?.kind === "rule" ? (
        <RuleForm
          key={panel.editing?.id ?? "new"}
          {...common}
          editing={panel.editing}
          onDelete={deleteFrom(panel.editing, removeRule)}
          onRecord={recordFrom(panel.editing)}
        />
      ) : panel?.kind === "service" ? (
        <ServiceForm
          key={panel.editing?.id ?? panel.prefill?.id ?? "new"}
          {...common}
          rules={rules}
          hours={hours}
          miles={miles}
          shelf={shelf}
          editing={panel.editing}
          prefill={panel.prefill}
          onDelete={deleteFrom(panel.editing, removeLog)}
        />
      ) : panel?.kind === "fuel" ? (
        <FuelForm
          key={panel.editing?.id ?? "new"}
          {...common}
          hours={hours}
          miles={miles}
          editing={panel.editing}
          onDelete={deleteFrom(panel.editing, removeFill)}
        />
      ) : panel?.kind === "repair" ? (
        <RepairForm
          key={panel.editing?.id ?? (panel.fixing === true ? "fixing" : "new")}
          {...common}
          logs={logs}
          contacts={contacts}
          editing={panel.editing}
          fixing={panel.fixing === true}
          onDelete={deleteFrom(panel.editing, removeLog)}
        />
      ) : panel?.kind === "check" ? (
        <CheckForm {...common} logs={logs} />
      ) : panel?.kind === "machine" ? (
        <MachineForm
          machine={machine}
          propertyId={propertyId}
          actorId={actorId}
          onClose={close}
          onDelete={() => {
            close();
            void confirmRemoveMachine(machine);
          }}
        />
      ) : null}
    </PageBody>
  );
}
