import { projectedId, type CalendarEntry, type Ulid } from "@galaxy-farm/core";

import {
  lastService,
  latestReading,
  maintenanceDueOn,
  meterAtService,
  type Equipment,
  type MaintenanceLog,
  type MaintenanceRule,
  type MeterReading,
} from "./equipment.js";

/**
 * What the fleet puts on the unified calendar (spec §6, §5.6).
 *
 * §6 asks for "maintenance due (hours/miles/date)", and only one of those
 * three is a date. A rule that comes due at 250 hours has no calendar position
 * until a meter says it has arrived — projecting it at "now" would give it a
 * position that moves every time the page is drawn, and putting it nowhere
 * would leave an overdue engine off the one screen that lists what is owed.
 *
 * So a meter rule earns a row the moment it is overdue, on the day of the
 * reading that carried it past its interval. That is a stored date, it does
 * not move, and it is the honest answer to "when did this come due" — while a
 * meter rule that is not yet due stays on the equipment screen, where a number
 * rather than a date is the right way to say how far off it is.
 *
 * A machine's registration and insurance dates ride along (EQUIP-R13): each is
 * a row on the day it runs out, which is what lets the due list warn about it
 * a month ahead.
 */

const MAINTENANCE_RULES = "maintenanceRules";
const EQUIPMENT = "equipment";

export interface EquipmentCalendarInput {
  readonly equipment?: readonly Equipment[];
  readonly rules?: readonly MaintenanceRule[];
  readonly logs?: readonly MaintenanceLog[];
  readonly readings?: readonly MeterReading[];
}

/** Every equipment row, unordered — `projectEvents` sorts and windows them. */
export function equipmentCalendarEntries(input: EquipmentCalendarInput): CalendarEntry[] {
  const rules = input.rules ?? [];
  const logs = input.logs ?? [];
  const readings = input.readings ?? [];
  const names = new Map((input.equipment ?? []).map((machine) => [machine.id, machine.name]));
  // A machine that is sold or retired keeps its history and stops asking for
  // oil. Its rules are still on the record; they are simply not work any more.
  const retired = new Set(
    (input.equipment ?? [])
      .filter((machine) => machine.status === "sold" || machine.status === "retired")
      .map((machine) => machine.id),
  );

  const papers = (input.equipment ?? [])
    .filter((machine) => !retired.has(machine.id))
    .flatMap((machine) => [
      ...paperEntry(machine, "registration", machine.registrationExpiresOn),
      ...paperEntry(machine, "insurance", machine.insuranceExpiresOn),
    ]);

  const service = rules
    .filter((rule) => rule.active && !retired.has(rule.equipmentId))
    .flatMap((rule): CalendarEntry[] => {
      const at = dueOn(rule, logs, readings);
      if (at === undefined) return [];

      return [
        {
          id: projectedId("maintenance_due", MAINTENANCE_RULES, rule.id),
          kind: "maintenance_due" as const,
          module: "equipment" as const,
          title: `${names.get(rule.equipmentId) ?? "Equipment"} — ${rule.task}`,
          detail: describeInterval(rule),
          at,
          allDay: true,
          source: { entity: MAINTENANCE_RULES, id: rule.id },
        },
      ];
    });

  return [...service, ...papers];
}

function paperEntry(
  machine: Equipment,
  paper: "registration" | "insurance",
  expiresOn: Date | undefined,
): CalendarEntry[] {
  if (expiresOn === undefined) return [];

  return [
    {
      // One machine has two papers, so the paper is part of the row's identity.
      id: `${projectedId("paper_expiry", EQUIPMENT, machine.id)}:${paper}`,
      kind: "paper_expiry",
      module: "equipment",
      title: `${machine.name} — ${paper} runs out`,
      at: expiresOn,
      allDay: true,
      source: { entity: EQUIPMENT, id: machine.id },
    },
  ];
}

/**
 * The day this rule belongs on, or nothing.
 *
 * Whichever trigger comes up first (EQUIP-R7). The months date is the one that
 * names a day ahead of time, so a rule that has one always has a row. A meter
 * trigger has a day only once a reading has passed it, and when that day is
 * the earlier of the two the row moves there: an engine 10 hours over its
 * interval is owed now, whatever the date three weeks off says.
 */
function dueOn(
  rule: MaintenanceRule,
  logs: readonly MaintenanceLog[],
  readings: readonly MeterReading[],
): Date | undefined {
  const last = lastService(logs, rule.id);

  const days = [
    maintenanceDueOn(rule, last?.performedOn),
    meterOverdueOn(rule.equipmentId, "hours", rule.everyHours, last, readings),
    meterOverdueOn(rule.equipmentId, "miles", rule.everyMiles, last, readings),
  ].filter((day): day is Date => day !== undefined);

  return days.reduce<Date | undefined>(
    (first, day) => (first === undefined || day < first ? day : first),
    undefined,
  );
}

function meterOverdueOn(
  equipmentId: Ulid,
  kind: "hours" | "miles",
  interval: number | undefined,
  last: MaintenanceLog | undefined,
  readings: readonly MeterReading[],
): Date | undefined {
  if (interval === undefined) return undefined;

  const reading = latestReading(readings, equipmentId, kind);
  if (reading === undefined) return undefined;

  const target = meterAtService(last, kind, readings) + interval;
  if (reading.value < target) return undefined;

  // The first reading that was over, not the latest: the day it came due does
  // not move each time somebody reads the meter again.
  return readings
    .filter((each) => each.equipmentId === equipmentId && each.kind === kind)
    .filter((each) => each.value >= target)
    .reduce((first, each) => (each.readOn < first ? each.readOn : first), reading.readOn);
}

/** "Every 100 hours · every 6 months" — why this row is on this day. */
function describeInterval(rule: MaintenanceRule): string | undefined {
  const parts = [
    rule.everyHours === undefined ? undefined : `every ${rule.everyHours} hours`,
    rule.everyMiles === undefined ? undefined : `every ${rule.everyMiles} miles`,
    rule.everyMonths === undefined ? undefined : `every ${rule.everyMonths} months`,
  ].filter((part): part is string => part !== undefined);

  return parts.length === 0 ? undefined : parts.join(" · ");
}
