import { z } from "zod";

import {
  addDays,
  baseRecordSchema,
  projectedId,
  type BaseRecord,
  type CalendarEntry,
} from "@galaxy-farm/core";

import type { SemenInventory } from "./semen-inventory.js";

/**
 * The nitrogen in the semen tank (AI-R5, AI-R6, AI-R7).
 *
 * A tank that runs dry loses every straw in it, the farm's and the customers',
 * and nothing in it can be bought again from a bull that is dead. So the level
 * is a record: a dated depth off the dipstick, and whether there was frost on
 * the outside, which is how a tank that has lost its vacuum announces itself.
 *
 * The owner reads it about once a quarter and may fit a sensor later, so a
 * reading says where it came from and nothing here assumes a person typed it.
 */

export const TANK_READING_SOURCES = ["hand", "sensor"] as const;
export type TankReadingSource = (typeof TANK_READING_SOURCES)[number];

export interface TankReading extends BaseRecord {
  /**
   * The tank, as it is written on the straws kept in it.
   *
   * Unset on a farm with one tank nobody ever named, which is most of them.
   */
  readonly tank?: string | undefined;
  readonly readOn: Date;
  /** Depth of liquid nitrogen on the dipstick, in inches. */
  readonly inches: number;
  /** Frost or sweat on the outside of the tank. */
  readonly frost: boolean;
  readonly source: TankReadingSource;
  /** Who read it, when that is not whoever typed it in. */
  readonly readBy?: string | undefined;
  readonly notes?: string | undefined;
}

export const tankReadingSchema = baseRecordSchema.extend({
  tank: z.string().max(80).optional(),
  readOn: z.coerce.date(),
  inches: z
    .number({ invalid_type_error: "Enter the depth in inches, like 6.5" })
    .min(0, "The depth cannot be below zero")
    .max(60, "That is deeper than a semen tank. Enter the depth in inches"),
  frost: z.boolean(),
  source: z.enum(TANK_READING_SOURCES),
  readBy: z.string().max(80).optional(),
  notes: z.string().max(1000).optional(),
}) as unknown as z.ZodType<TankReading>;

/**
 * When to read the tank, and how low is too low.
 *
 * shortcut: one interval and one minimum for every tank on the place; give
 * each tank its own when the farm keeps two that differ.
 */
export interface TankRule {
  readonly checkEveryDays: number;
  /**
   * The maker's minimum depth for this tank, in inches.
   *
   * Unset until the owner enters it. No number is guessed: with none, a low
   * tank cannot be called low, and the tank screen says so.
   */
  readonly minimumInches?: number | undefined;
  /** True while `minimumInches` is the 6-inch default, before the maker's number is in. */
  readonly minimumIsDefault?: boolean | undefined;
  /** The maker's holding time for a full tank, in days, when it is on record. */
  readonly holdingDays?: number | undefined;
}

/**
 * One key for a tank however it was typed: "Gold", "gold " and "GOLD" are one
 * tank, and so are "Gold tank" and "Gold  tank".
 */
export function tankKey(tank: string | undefined): string {
  return (tank ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** "Semen tank", "Semen tank 2", "Gold semen tank": never mistaken for a water tank. */
export function semenTankName(tank: string | undefined): string {
  const name = (tank ?? "").trim();
  if (name === "") return "Semen tank";
  return /^\d+$/.test(name) ? `Semen tank ${name}` : `${name} semen tank`;
}

export type TankAlert = "frost" | "low" | "falling";

export interface TankState {
  /** As typed on the straws; unset for the one unnamed tank. */
  readonly tank?: string | undefined;
  readonly name: string;
  readonly latest?: TankReading | undefined;
  /** The reading before the latest, which is what a falling level is measured from. */
  readonly previous?: TankReading | undefined;
  /** Undefined only when the tank has never been read and holds nothing dated. */
  readonly nextCheckOn?: Date | undefined;
  readonly alert?: TankAlert | undefined;
  /** For a falling tank, about when it reaches the minimum. */
  readonly minimumOn?: Date | undefined;
  readonly straws: number;
  readonly sires: number;
  readonly canisters: readonly string[];
}

type StrawLine = Pick<
  SemenInventory,
  "tank" | "canister" | "strawsOnHand" | "sireName" | "createdAt"
>;

/**
 * Every tank that holds straws, and how it stands.
 *
 * A tank is whatever the straws say it is: there is no tank record, so the
 * list comes from the straw lines, and a reading belongs to the tank whose
 * name it carries. An empty tank is left out. Nothing in it can be lost.
 */
export function tankStates(
  readings: readonly TankReading[],
  straws: readonly StrawLine[],
  rule: TankRule,
): TankState[] {
  const byTank = new Map<string, StrawLine[]>();
  for (const line of straws) {
    if (line.strawsOnHand <= 0) continue;
    const key = tankKey(line.tank);
    byTank.set(key, [...(byTank.get(key) ?? []), line]);
  }

  return [...byTank.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, lines]) => {
      const tank = lines[0]?.tank?.trim() === "" ? undefined : lines[0]?.tank?.trim();
      const [latest, previous] = readings
        .filter((reading) => tankKey(reading.tank) === key)
        .sort(
          (left, right) =>
            right.readOn.getTime() - left.readOn.getTime() ||
            right.createdAt.getTime() - left.createdAt.getTime(),
        );

      // Never read: owed since the first straws went in, which is a stored
      // date and so does not move each time this runs.
      const since = lines.reduce(
        (first, line) => (line.createdAt < first ? line.createdAt : first),
        (lines[0] as StrawLine).createdAt,
      );
      const nextCheckOn =
        latest === undefined ? since : addDays(latest.readOn, rule.checkEveryDays);

      const minimumOn = fallsToMinimumOn(latest, previous, rule.minimumInches);
      const alert: TankAlert | undefined =
        latest === undefined
          ? undefined
          : latest.frost
            ? "frost"
            : rule.minimumInches !== undefined && latest.inches < rule.minimumInches
              ? "low"
              : minimumOn !== undefined && minimumOn < nextCheckOn
                ? "falling"
                : undefined;

      const canisters = [
        ...new Set(
          lines
            .map((line) => line.canister?.trim())
            .filter((canister): canister is string => canister !== undefined && canister !== ""),
        ),
      ].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));

      return {
        tank,
        name: semenTankName(tank),
        latest,
        previous,
        nextCheckOn,
        alert,
        minimumOn: alert === "falling" ? minimumOn : undefined,
        straws: lines.reduce((total, line) => total + line.strawsOnHand, 0),
        sires: new Set(lines.map((line) => line.sireName.trim().toLowerCase())).size,
        canisters,
      };
    });
}

/**
 * About when a falling tank reaches its minimum, from its last two readings.
 *
 * A straight line through two points, which is all two readings can say. It is
 * only worth a warning when that day comes before the next check, and the
 * caller makes that comparison.
 */
function fallsToMinimumOn(
  latest: TankReading | undefined,
  previous: TankReading | undefined,
  minimumInches: number | undefined,
): Date | undefined {
  if (latest === undefined || previous === undefined || minimumInches === undefined) {
    return undefined;
  }

  const days = (latest.readOn.getTime() - previous.readOn.getTime()) / 86_400_000;
  const fell = previous.inches - latest.inches;
  // Topped up, level, or two readings on one day: no rate to speak of.
  if (days < 1 || fell <= 0) return undefined;

  const left = latest.inches - minimumInches;
  return addDays(latest.readOn, Math.floor(left / (fell / days)));
}

const TANK_READINGS = "tankReadings";
const SEMEN_INVENTORY = "semenInventory";

/** "6.5 in": a depth as it is read off the stick. */
export function formatInches(inches: number): string {
  return `${Number(inches.toFixed(2))} in`;
}

/** "42 straws from 5 sires, in canisters 1, 2 and 3": what stands to be lost. */
export function tankContents(state: Pick<TankState, "straws" | "sires" | "canisters">): string {
  const count = `${state.straws} straw${state.straws === 1 ? "" : "s"}`;
  const sires = `${state.sires} sire${state.sires === 1 ? "" : "s"}`;
  if (state.canisters.length === 0) return `${count} from ${sires}`;

  const list =
    state.canisters.length === 1
      ? `canister ${state.canisters[0] as string}`
      : `canisters ${state.canisters.slice(0, -1).join(", ")} and ${state.canisters.at(-1) as string}`;
  return `${count} from ${sires}, in ${list}`;
}

export interface TankCalendarInput {
  readonly readings?: readonly TankReading[];
  readonly straws?: ReadonlyArray<StrawLine & Pick<SemenInventory, "id">>;
  readonly rule: TankRule;
}

/**
 * What the tank puts on the calendar: the day it is next read, and an alert
 * while its last reading says the straws are at risk.
 *
 * The alert names the tank and what is in it, and for frost or a falling
 * level says to move the straws and which canisters (AI-R6, AI-R7). A newer
 * reading that looks sound takes it away, which is the only way it leaves.
 */
export function semenTankEntries(input: TankCalendarInput): CalendarEntry[] {
  const straws = input.straws ?? [];
  const entries: CalendarEntry[] = [];

  for (const state of tankStates(input.readings ?? [], straws, input.rule)) {
    const firstLine = straws.find(
      (line) => line.strawsOnHand > 0 && tankKey(line.tank) === tankKey(state.tank),
    );
    // Where a tap on the row lands: the reading it is dated from, or the
    // straws for a tank nobody has read yet.
    const source =
      state.latest !== undefined
        ? { entity: TANK_READINGS, id: state.latest.id }
        : firstLine === undefined
          ? undefined
          : { entity: SEMEN_INVENTORY, id: firstLine.id };
    if (source === undefined) continue;

    if (state.nextCheckOn !== undefined) {
      entries.push({
        // Keyed by the tank, not the reading, so the row keeps its identity
        // from one reading to the next. The tank with no name has the empty
        // key, which no named tank can share.
        id: `tank_check:semenTank:${tankKey(state.tank)}`,
        kind: "tank_check",
        module: "cattle",
        title: `${state.name} — read the nitrogen level`,
        detail:
          state.latest === undefined
            ? "No reading on record"
            : `${formatInches(state.latest.inches)} at the last reading`,
        at: state.nextCheckOn,
        allDay: true,
        source,
      });
    }

    if (state.alert === undefined || state.latest === undefined) continue;

    const contents = tankContents(state);
    const depth = formatInches(state.latest.inches);
    const wording =
      state.alert === "frost"
        ? {
            title: `${state.name} — frost on the outside. Move the straws`,
            detail: contents,
            at: state.latest.readOn,
          }
        : state.alert === "low"
          ? {
              title: `${state.name} is low: ${depth}. Fill it or move the straws`,
              detail: `The minimum is ${formatInches(input.rule.minimumInches as number)}. ${contents}`,
              at: state.latest.readOn,
            }
          : {
              title: `${state.name} is falling. Fill it, or move the straws`,
              detail: `${formatInches((state.previous as TankReading).inches)} down to ${depth}. ${contents}`,
              at: state.minimumOn as Date,
            };

    entries.push({
      id: projectedId("tank_alert", TANK_READINGS, state.latest.id),
      kind: "tank_alert",
      module: "cattle",
      ...wording,
      allDay: true,
      source: { entity: TANK_READINGS, id: state.latest.id },
    });
  }

  return entries;
}
