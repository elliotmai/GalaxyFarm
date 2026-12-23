import type { HourlyWeather } from "../ports/weather.js";
import {
  coversToFit,
  freezeCheckTargets,
  type FreezeCheckTarget,
  type WaterSource,
  type ZoneWaterRef,
} from "../entities/water-source.js";

/**
 * The two phone alerts a freeze produces (Eli, 2026-12-23).
 *
 * Faucets: drip them any time the forecast reaches freezing or below
 * tonight. Tank covers: only for a hard freeze or a prolonged one, and only
 * for tanks whose cover is not already on. Both are pure functions over the
 * hourly forecast; the cron route owns timing, de-duplication and sending.
 */

export interface FreezeAlertSettings {
  readonly faucetDripF: number;
  readonly hardFreezeF: number;
  readonly prolongedFreezeHours: number;
}

const HOUR_MS = 3_600_000;
/** Below this a freeze is "freezing" for the prolonged test; the faucet threshold is separate. */
const FREEZING_F = 32;

/** The hour of day (0-23) at `at` on the farm's own clock. */
export function localHour(at: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone })
    .formatToParts(at)
    .find((part) => part.type === "hour")?.value;
  return Number(hour) % 24;
}

/** The farm's calendar day, as yyyy-mm-dd. */
export function localDay(at: Date, timeZone: string): string {
  return at.toLocaleDateString("en-CA", { timeZone });
}

export interface FaucetAlert {
  readonly lowF: number;
  /** When the temperature first reaches the threshold. */
  readonly from: Date;
}

/**
 * Will it freeze between now and eight tomorrow morning?
 *
 * "Tonight" is the stretch a faucet can burst in, so the window runs from now
 * to 8 AM local, however late in the day it is asked.
 */
export function faucetAlert(
  hourly: readonly HourlyWeather[],
  now: Date,
  timeZone: string,
  settings: Pick<FreezeAlertSettings, "faucetDripF">,
): FaucetAlert | undefined {
  const sorted = [...hourly].sort((a, b) => a.at.getTime() - b.at.getTime());
  const end = new Date(now.getTime() + 24 * HOUR_MS);
  let lowF: number | undefined;
  let from: Date | undefined;
  for (const hour of sorted) {
    if (hour.at.getTime() < now.getTime() - HOUR_MS || hour.at.getTime() > end.getTime()) continue;
    // Stop at 8 AM local on the morning after (the first 8 AM that is still ahead).
    if (hour.at.getTime() > now.getTime() && localHour(hour.at, timeZone) === 8) break;
    if (hour.temperatureF <= settings.faucetDripF) {
      from ??= hour.at;
      if (lowF === undefined || hour.temperatureF < lowF) lowF = hour.temperatureF;
    }
  }
  return lowF === undefined || from === undefined ? undefined : { lowF, from };
}

export interface CoverAlert {
  readonly kind: "hard" | "prolonged";
  readonly lowF: number;
  /** When the freeze that needs the covers starts. */
  readonly from: Date;
  /** Hours at or below freezing in a row, from `from`. */
  readonly hours: number;
  readonly targets: readonly FreezeCheckTarget[];
}

/**
 * Tanks to cover before a hard or prolonged freeze starting in the next 36 hours.
 *
 * Hard: any hour at or below `hardFreezeF`. Prolonged: a run of at least
 * `prolongedFreezeHours` hours in a row at or below 32 °F. A plain overnight
 * freeze that thaws by morning is neither, and raises nothing. Tanks whose
 * cover is on, or that have no cover, are left out.
 */
export function coverAlert(
  hourly: readonly HourlyWeather[],
  waterSources: readonly WaterSource[],
  zones: readonly ZoneWaterRef[],
  now: Date,
  settings: Pick<FreezeAlertSettings, "hardFreezeF" | "prolongedFreezeHours">,
): CoverAlert | undefined {
  const targets = coversToFit(freezeCheckTargets(waterSources, zones));
  if (targets.length === 0) return undefined;

  const sorted = [...hourly]
    .filter((hour) => hour.at.getTime() >= now.getTime() - HOUR_MS)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const horizon = now.getTime() + 36 * HOUR_MS;

  let hardAt: HourlyWeather | undefined;
  let lowF = Infinity;
  let run: { start: Date; hours: number; lowF: number } | undefined;
  let prolonged: { start: Date; hours: number; lowF: number } | undefined;

  for (const hour of sorted) {
    if (hour.temperatureF <= FREEZING_F) {
      run =
        run === undefined
          ? { start: hour.at, hours: 1, lowF: hour.temperatureF }
          : { ...run, hours: run.hours + 1, lowF: Math.min(run.lowF, hour.temperatureF) };
      if (
        run.hours >= settings.prolongedFreezeHours &&
        run.start.getTime() <= horizon &&
        prolonged === undefined
      ) {
        prolonged = run;
      }
    } else {
      run = undefined;
    }
    if (hour.at.getTime() <= horizon && hour.temperatureF <= settings.hardFreezeF) {
      hardAt ??= hour;
      lowF = Math.min(lowF, hour.temperatureF);
    }
  }

  if (hardAt !== undefined) {
    const hours = prolonged?.hours ?? 0;
    return { kind: "hard", lowF, from: hardAt.at, hours, targets };
  }
  if (prolonged !== undefined) {
    return {
      kind: "prolonged",
      lowF: prolonged.lowF,
      from: prolonged.start,
      hours: prolonged.hours,
      targets,
    };
  }
  return undefined;
}
