/**
 * The scale under a semen tank: how a stream of weights becomes "the tank has
 * about 19 days of nitrogen left".
 *
 * A load cell under each tank reports a weight every few minutes. Liquid
 * nitrogen weighs about 0.8 kg a liter, a tank holds 20 to 30 kg of it, and it
 * boils off at a tenth of a kilo a day or so. Straws and canes weigh grams, so
 * the straw count never needs to be "accounted for" here: a hundred straws
 * moved in or out is a few dozen grams, far below what the scale can resolve
 * and far below one day's evaporation. What does disturb the number is
 * handling, not inventory: a lid lifted, a canister raised to the neck, a hand
 * resting on the tank, a refill.
 *
 * Everything below is pure and takes the clock as an argument, so a simulator
 * can replay weeks of weights in a test (`tests/tank-scale.test.ts`).
 *
 * The state is small and lives in one JSON column, so every report of a new
 * weight costs one read and one write however long the scale has been running.
 */

import { z } from "zod";

/** Liters to kilograms for liquid nitrogen at the boil. */
export const LN2_KG_PER_LITER = 0.807;

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

/** How the numbers are judged. Defaults suit a 20 to 35 liter semen tank. */
export const SCALE_TUNING = {
  /** A swing inside one report this wide means somebody is handling the tank. */
  handlingSpreadKg: 0.25,
  /** A lasting change this big is a refill (up) or a loss (down), not boil-off. */
  stepKg: 0.8,
  /** A step must hold this many calm reports in a row to count. */
  confirmPoints: 3,
  /** A step that has not held after this long is dropped: it was handling. */
  stepGiveUpMs: 2 * HOUR,
  /** Calm reports kept to smooth the baseline. */
  recentPoints: 12,
  /** Hourly averages kept, which is two weeks. */
  hourlyKept: 24 * 14,
  /** Hours of calm data needed before the measured rate is trusted. */
  minRateSpanHours: 36,
  minRateHours: 24,
  /** Used until a rate has been measured. A static semen tank is about this. */
  assumedRateKgPerDay: 0.15,
  /** Alert when this many days of nitrogen remain above the minimum. */
  warnDays: 14,
  urgentDays: 7,
  /** Nothing heard for this long and the scale is called offline. */
  offlineMs: 45 * MINUTE,
  /** Fast loss: the last day's rate against the long-run rate. */
  fastLossFactor: 3,
  fastLossFloorKgPerDay: 0.5,
  fastLossWindowHours: 24,
  /** How often an alert already sent is said again while it still holds. */
  repeatUrgentMs: 12 * HOUR,
  repeatWarnMs: 24 * HOUR,
} as const;

export interface ScaleCalibration {
  /** Raw counts with nothing on the platform. */
  readonly zeroRaw?: number | undefined;
  /** Raw counts per kilogram, from a known weight. */
  readonly countsPerKg?: number | undefined;
  /** What the tank, the nitrogen and everything in it weighed when last full. */
  readonly fullTotalKg?: number | undefined;
  /** What the tank weighs with no nitrogen, if known from its label. */
  readonly dryKg?: number | undefined;
  readonly capacityLiters: number;
  /** Alert when the nitrogen left is this low. Defaults to a quarter of capacity. */
  readonly minLn2Kg?: number | undefined;
}

/** One report from the scale: a 5-minute median plus how far it swung. */
export interface ScalePoint {
  readonly at: number;
  readonly raw: number;
  readonly rawMin: number;
  readonly rawMax: number;
}

interface CalmPoint {
  readonly at: number;
  readonly kg: number;
}

export interface ScaleEvent {
  readonly at: number;
  readonly kind: "refill" | "drop" | "marked_filled";
  /** Positive for a refill, negative for a drop. */
  readonly changeKg: number;
}

interface PendingStep {
  readonly since: number;
  readonly fromKg: number;
  kg: number;
  calm: number;
}

export interface ScaleState {
  /** Total weight, tank and all, that the tank is "at" right now. */
  readonly baselineKg?: number | undefined;
  readonly lastPointAt?: number | undefined;
  /** Raw counts of the last report, for the calibration buttons. */
  readonly lastRaw?: number | undefined;
  readonly recent: readonly CalmPoint[];
  readonly pending?: PendingStep | undefined;
  /** Hourly means of calm weights. Only the stretch since the last step counts toward a rate. */
  readonly hourly: readonly CalmPoint[];
  /** Index into `hourly` where the current stretch starts. */
  readonly stretchFrom: number;
  readonly events: readonly ScaleEvent[];
  /** The last time calm data arrived. */
  readonly lastCalmAt?: number | undefined;
}

export const EMPTY_SCALE_STATE: ScaleState = {
  recent: [],
  hourly: [],
  stretchFrom: 0,
  events: [],
};

export function rawToKg(raw: number, calibration: ScaleCalibration): number | undefined {
  const { zeroRaw, countsPerKg } = calibration;
  if (zeroRaw === undefined || countsPerKg === undefined || countsPerKg === 0) return undefined;
  return (raw - zeroRaw) / countsPerKg;
}

export function isCalibrated(calibration: ScaleCalibration): boolean {
  return rawToKg(0, calibration) !== undefined;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

/** Slope in kg per day, robust to outliers: the median of every pairwise slope. */
export function theilSenKgPerDay(points: readonly CalmPoint[]): number | undefined {
  if (points.length < 2) return undefined;
  const slopes: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const a = points[i] as CalmPoint;
      const b = points[j] as CalmPoint;
      if (b.at - a.at < HOUR) continue;
      slopes.push(((b.kg - a.kg) / (b.at - a.at)) * DAY);
    }
  }
  return slopes.length === 0 ? undefined : median(slopes);
}

function addHourly(hourly: readonly CalmPoint[], point: CalmPoint, stretchFrom: number) {
  const hour = Math.floor(point.at / HOUR) * HOUR;
  const last = hourly.at(-1);
  let next: CalmPoint[];
  if (last !== undefined && last.at === hour) {
    // A running mean is enough: calm points are close together by definition.
    next = [...hourly.slice(0, -1), { at: hour, kg: (last.kg + point.kg) / 2 }];
  } else {
    next = [...hourly, { at: hour, kg: point.kg }];
  }
  const overflow = Math.max(0, next.length - SCALE_TUNING.hourlyKept);
  return { hourly: next.slice(overflow), stretchFrom: Math.max(0, stretchFrom - overflow) };
}

export interface StepResult {
  readonly state: ScaleState;
  /** Set when this report confirmed something worth telling. */
  readonly event?: ScaleEvent | undefined;
}

/**
 * Take one report. Returns the new state; never throws on a bad point, it
 * returns the state unchanged so a glitch cannot wedge the scale.
 */
export function stepScale(
  state: ScaleState,
  point: ScalePoint,
  calibration: ScaleCalibration,
): StepResult {
  if (state.lastPointAt !== undefined && point.at <= state.lastPointAt) return { state };
  if (![point.raw, point.rawMin, point.rawMax].every(Number.isFinite)) return { state };

  const withRaw: ScaleState = { ...state, lastPointAt: point.at, lastRaw: point.raw };
  const kg = rawToKg(point.raw, calibration);
  const spreadKg =
    rawToKg(point.rawMax, calibration) !== undefined
      ? Math.abs(
          (rawToKg(point.rawMax, calibration) as number) -
            (rawToKg(point.rawMin, calibration) as number),
        )
      : 0;
  if (kg === undefined || !Number.isFinite(kg)) return { state: withRaw };
  // Nothing sensible weighs less than nothing, or more than a tonne.
  if (kg < -5 || kg > 1000) return { state: withRaw };
  // Handling: the weight swung within the report. Not used for anything, but
  // a step already under way is kept alive so a hand on the tank does not cancel it.
  if (spreadKg > SCALE_TUNING.handlingSpreadKg) return { state: withRaw };

  const calm: CalmPoint = { at: point.at, kg };
  const recent = [...state.recent, calm].slice(-SCALE_TUNING.recentPoints);
  const smoothed = median(recent.slice(-5).map((entry) => entry.kg));
  let base: ScaleState = { ...withRaw, recent, lastCalmAt: point.at };

  // First calm weight after setup: that is the baseline.
  if (state.baselineKg === undefined) {
    const added = addHourly(base.hourly, calm, base.stretchFrom);
    return { state: { ...base, baselineKg: kg, ...added } };
  }

  const delta = kg - state.baselineKg;
  const pending = state.pending;

  if (pending === undefined) {
    if (Math.abs(delta) < SCALE_TUNING.stepKg) {
      // Ordinary boil-off and noise: follow it slowly.
      const added = addHourly(base.hourly, calm, base.stretchFrom);
      return { state: { ...base, baselineKg: smoothed, ...added } };
    }
    return {
      state: {
        ...base,
        pending: { since: point.at, fromKg: state.baselineKg, kg, calm: 1 },
      },
    };
  }

  // A step is being watched.
  if (Math.abs(kg - pending.fromKg) < SCALE_TUNING.stepKg / 2) {
    // Back where it was: a lid, a hand, a canister raised and lowered.
    const added = addHourly(base.hourly, calm, base.stretchFrom);
    return { state: { ...base, baselineKg: smoothed, pending: undefined, ...added } };
  }
  if (point.at - pending.since > SCALE_TUNING.stepGiveUpMs) {
    base = { ...base, pending: undefined };
    return { state: base };
  }
  if (Math.abs(kg - pending.kg) > SCALE_TUNING.stepKg / 2) {
    // Still moving (pouring, or somebody leaning): restart the count here.
    return { state: { ...base, pending: { ...pending, kg, calm: 1 } } };
  }
  const held = { ...pending, kg: (pending.kg + kg) / 2, calm: pending.calm + 1 };
  if (held.calm < SCALE_TUNING.confirmPoints) return { state: { ...base, pending: held } };

  // Confirmed. Everything measured before it was a different level.
  const changeKg = held.kg - held.fromKg;
  const event: ScaleEvent = { at: held.since, kind: changeKg > 0 ? "refill" : "drop", changeKg };
  const added = addHourly(base.hourly, { at: point.at, kg: held.kg }, base.hourly.length);
  return {
    state: {
      ...base,
      baselineKg: held.kg,
      pending: undefined,
      ...added,
      stretchFrom: added.hourly.length - 1,
      events: [...state.events, event].slice(-10),
    },
    event,
  };
}

/** The person says the tank was just filled: start a fresh stretch from now. */
export function markFilled(state: ScaleState, now: number): ScaleState {
  const last = state.recent.at(-1);
  const kg = last?.kg ?? state.baselineKg;
  if (kg === undefined) return state;
  const change = state.baselineKg === undefined ? 0 : kg - state.baselineKg;
  const alreadySeen = state.events.some(
    (event) => event.kind !== "drop" && now - event.at < 2 * HOUR,
  );
  const hourly = [...state.hourly, { at: Math.floor(now / HOUR) * HOUR, kg }];
  return {
    ...state,
    baselineKg: kg,
    pending: undefined,
    hourly,
    stretchFrom: hourly.length - 1,
    events: alreadySeen
      ? state.events
      : [...state.events, { at: now, kind: "marked_filled" as const, changeKg: change }].slice(-10),
  };
}

export interface ScaleReading {
  readonly calibrated: boolean;
  readonly totalKg?: number | undefined;
  /** Nitrogen left, in kg, if the tank's empty weight is known. */
  readonly ln2Kg?: number | undefined;
  readonly percentFull?: number | undefined;
  /** Kilograms lost per day, measured since the last refill, else assumed. */
  readonly rateKgPerDay: number;
  readonly rateMeasured: boolean;
  /** The last 24 hours' rate, when there is enough data. */
  readonly recentRateKgPerDay?: number | undefined;
  readonly minLn2Kg?: number | undefined;
  /** Whole days until the nitrogen reaches the minimum. */
  readonly daysLeft?: number | undefined;
  readonly lastRefillAt?: number | undefined;
}

export function dryWeightKg(calibration: ScaleCalibration): number | undefined {
  if (calibration.dryKg !== undefined) return calibration.dryKg;
  if (calibration.fullTotalKg === undefined) return undefined;
  return calibration.fullTotalKg - calibration.capacityLiters * LN2_KG_PER_LITER;
}

export function readScale(state: ScaleState, calibration: ScaleCalibration): ScaleReading {
  const calibrated = isCalibrated(calibration);
  const stretch = state.hourly.slice(state.stretchFrom);
  const span =
    stretch.length < 2
      ? 0
      : ((stretch.at(-1) as CalmPoint).at - (stretch[0] as CalmPoint).at) / HOUR;
  const slope =
    stretch.length >= SCALE_TUNING.minRateHours && span >= SCALE_TUNING.minRateSpanHours
      ? theilSenKgPerDay(stretch)
      : undefined;
  // Losing weight is a negative slope. A rising line is a top-off we did not see.
  const measured = slope !== undefined && slope < 0 ? -slope : undefined;
  const rateKgPerDay = measured ?? SCALE_TUNING.assumedRateKgPerDay;

  const recentSlice = stretch.slice(-SCALE_TUNING.fastLossWindowHours);
  const recentSpan =
    recentSlice.length < 2
      ? 0
      : ((recentSlice.at(-1) as CalmPoint).at - (recentSlice[0] as CalmPoint).at) / HOUR;
  const recentSlope =
    recentSlice.length >= 18 && recentSpan >= 18 ? theilSenKgPerDay(recentSlice) : undefined;

  const dry = dryWeightKg(calibration);
  const totalKg = calibrated ? state.baselineKg : undefined;
  const ln2Kg = totalKg !== undefined && dry !== undefined ? totalKg - dry : undefined;
  const capacityKg = calibration.capacityLiters * LN2_KG_PER_LITER;
  const minLn2Kg = calibration.minLn2Kg ?? capacityKg * 0.25;
  const daysLeft =
    ln2Kg === undefined ? undefined : Math.max(0, Math.floor((ln2Kg - minLn2Kg) / rateKgPerDay));

  return {
    calibrated,
    totalKg,
    ln2Kg,
    percentFull:
      ln2Kg === undefined ? undefined : Math.max(0, Math.min(100, (ln2Kg / capacityKg) * 100)),
    rateKgPerDay,
    rateMeasured: measured !== undefined,
    recentRateKgPerDay: recentSlope === undefined ? undefined : Math.max(0, -recentSlope),
    minLn2Kg: dry === undefined ? undefined : minLn2Kg,
    daysLeft,
    lastRefillAt: [...state.events].reverse().find((event) => event.kind !== "drop")?.at,
  };
}

export type ScaleAlertKind = "low" | "runs_low" | "fast_loss" | "drop" | "offline";

export interface ScaleAlert {
  readonly kind: ScaleAlertKind;
  readonly title: string;
  readonly body: string;
  readonly urgent: boolean;
}

function kgText(kg: number): string {
  return `${kg.toFixed(1)} kg`;
}

function daysText(days: number): string {
  return days === 0 ? "less than a day" : days === 1 ? "about 1 day" : `about ${days} days`;
}

/**
 * What is wrong right now, from the state alone. `name` is "Semen tank 2" and
 * never a person's name: ntfy.sh is a public server.
 */
export function scaleAlerts(
  name: string,
  state: ScaleState,
  calibration: ScaleCalibration,
  now: number,
): ScaleAlert[] {
  const alerts: ScaleAlert[] = [];
  const reading = readScale(state, calibration);

  if (state.lastPointAt !== undefined && now - state.lastPointAt > SCALE_TUNING.offlineMs) {
    const minutes = Math.round((now - state.lastPointAt) / MINUTE);
    alerts.push({
      kind: "offline",
      title: `${name} scale is not reporting`,
      body: `Nothing heard for ${minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`}. Check power and WiFi.`,
      urgent: false,
    });
  }

  if (!reading.calibrated || reading.ln2Kg === undefined || reading.daysLeft === undefined) {
    return alerts;
  }

  const belowMinimum = reading.minLn2Kg !== undefined && reading.ln2Kg <= reading.minLn2Kg;
  if (belowMinimum) {
    alerts.push({
      kind: "low",
      title: `${name} is low on nitrogen`,
      body: `About ${kgText(reading.ln2Kg)} left, at or under the minimum. Fill it now or move the straws.`,
      urgent: true,
    });
  } else if (reading.daysLeft <= SCALE_TUNING.warnDays) {
    alerts.push({
      kind: "runs_low",
      title: `${name} runs low in ${daysText(reading.daysLeft)}`,
      body: `${kgText(reading.ln2Kg)} of nitrogen, losing ${reading.rateKgPerDay.toFixed(2)} kg a day${reading.rateMeasured ? "" : " (estimated)"}.`,
      urgent: reading.daysLeft <= SCALE_TUNING.urgentDays,
    });
  }

  const recent = reading.recentRateKgPerDay;
  if (
    recent !== undefined &&
    recent > SCALE_TUNING.fastLossFloorKgPerDay &&
    recent > reading.rateKgPerDay * SCALE_TUNING.fastLossFactor
  ) {
    alerts.push({
      kind: "fast_loss",
      title: `${name} is losing nitrogen fast`,
      body: `${recent.toFixed(2)} kg a day over the last day, against ${reading.rateKgPerDay.toFixed(2)} normally. Check for frost; the vacuum may be failing.`,
      urgent: true,
    });
  }

  const drop = state.events.at(-1);
  if (
    drop !== undefined &&
    drop.kind === "drop" &&
    now - drop.at < 6 * HOUR &&
    -drop.changeKg >= 1.5
  ) {
    alerts.push({
      kind: "drop",
      title: `${name} suddenly weighs ${kgText(-drop.changeKg)} less`,
      body: "That is more than evaporation. A spill, a canister taken out, or the tank was moved.",
      urgent: false,
    });
  }

  return alerts;
}

/** When each kind of alert was last sent. Kinds that cleared are dropped. */
export type AlertLedger = Readonly<Partial<Record<ScaleAlertKind, number>>>;

/**
 * Which of the current alerts to send now, and the ledger to keep. An alert is
 * sent when first seen, and again after a while if it still holds. One that
 * has cleared is forgotten after a day, so it speaks up again if it returns.
 */
export function dueScaleAlerts(
  alerts: readonly ScaleAlert[],
  ledger: AlertLedger,
  now: number,
): { readonly send: ScaleAlert[]; readonly ledger: AlertLedger } {
  const next: Partial<Record<ScaleAlertKind, number>> = {};
  const send: ScaleAlert[] = [];
  for (const alert of alerts) {
    const sentAt = ledger[alert.kind];
    const every = alert.urgent ? SCALE_TUNING.repeatUrgentMs : SCALE_TUNING.repeatWarnMs;
    if (sentAt === undefined || now - sentAt >= every) {
      send.push(alert);
      next[alert.kind] = now;
    } else {
      next[alert.kind] = sentAt;
    }
  }
  // One that has cleared is remembered for a day: a reading that hovers on a
  // threshold must not send the same notice every few minutes.
  for (const [kind, sentAt] of Object.entries(ledger) as [ScaleAlertKind, number][]) {
    if (next[kind] === undefined && now - sentAt < SCALE_TUNING.repeatWarnMs) next[kind] = sentAt;
  }
  return { send, ledger: next };
}

/** What a scale's board posts. One report per reporting window. */
export const scaleIngestSchema = z.object({
  points: z
    .array(
      z.object({
        /** Seconds before this request that the report was taken: the board has no clock to trust. */
        agoS: z.number().min(0).max(86_400),
        raw: z.number().finite(),
        min: z.number().finite(),
        max: z.number().finite(),
      }),
    )
    .min(1)
    .max(48),
  fw: z.string().max(40).optional(),
  rssi: z.number().optional(),
});

/** What the Tanks screen asks the server to do to a scale. */
export const scaleActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    tank: z.string().trim().max(80).optional(),
    capacityLiters: z.number().min(5).max(120),
  }),
  z.object({ action: z.literal("zero"), id: z.string() }),
  z.object({ action: z.literal("weight"), id: z.string(), knownKg: z.number().min(1).max(500) }),
  z.object({ action: z.literal("full"), id: z.string() }),
  z.object({ action: z.literal("filled"), id: z.string() }),
  z.object({
    action: z.literal("settings"),
    id: z.string(),
    capacityLiters: z.number().min(5).max(120).optional(),
    dryKg: z.number().min(1).max(200).nullable().optional(),
    minLn2Kg: z.number().min(0).max(100).nullable().optional(),
  }),
  z.object({ action: z.literal("retire"), id: z.string() }),
]);

export type ScaleAction = z.infer<typeof scaleActionSchema>;
