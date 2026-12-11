import type { ScaleCalibration, ScalePoint } from "./tank-scale.js";

/**
 * A tank on a scale, played forward in time, for tests and for trying the
 * alert rules before any hardware exists (`tools/tank-scale/simulate.ts`).
 *
 * The truth is a weight that falls by evaporation and jumps on a refill. On
 * top of it the sim adds what a real scale does: noise, a lid lifted for a few
 * minutes, a hand resting on the tank, a canister raised to the neck and put
 * back, and reports that never arrive.
 */

export const SIM_CALIBRATION: ScaleCalibration = {
  zeroRaw: 8_000,
  countsPerKg: 21_000,
  // 25 liters of nitrogen is 20.2 kg, and the tank itself 14 kg.
  dryKg: 14,
  capacityLiters: 25,
};

export interface SimEvent {
  /** Hours from the start. */
  readonly atHour: number;
  readonly kind: "refill" | "lift" | "hand" | "leak_on" | "remove_canister" | "silence";
  /** Kilograms for a refill, minutes for a lift, hand or silence. */
  readonly amount?: number;
}

export interface SimOptions {
  readonly startKg: number;
  readonly days: number;
  readonly lossKgPerDay?: number;
  readonly noiseKg?: number;
  readonly events?: readonly SimEvent[];
  readonly seed?: number;
  readonly everyMinutes?: number;
  readonly calibration?: ScaleCalibration;
}

/** Small deterministic generator, so a failing scenario can be replayed. */
function random(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0xffff_ffff;
  };
}

export interface SimRun {
  readonly points: readonly ScalePoint[];
  /** The true total weight at each report, for checking the answer. */
  readonly truth: readonly number[];
}

export function simulateScale(options: SimOptions): SimRun {
  const calibration = options.calibration ?? SIM_CALIBRATION;
  const rand = random(options.seed ?? 7);
  const noise = () => (rand() + rand() + rand() - 1.5) * (options.noiseKg ?? 0.02);
  const step = (options.everyMinutes ?? 5) * 60_000;
  const start = Date.UTC(2026, 11, 1, 0, 0, 0);
  const events = [...(options.events ?? [])].sort((a, b) => a.atHour - b.atHour);
  const toRaw = (kg: number) =>
    (calibration.zeroRaw as number) + kg * (calibration.countsPerKg as number);

  let weight = options.startKg;
  let loss = options.lossKgPerDay ?? 0.15;
  const points: ScalePoint[] = [];
  const truth: number[] = [];
  let next = 0;

  for (let t = 0; t <= options.days * 86_400_000; t += step) {
    const hour = t / 3_600_000;
    weight -= (loss / 86_400_000) * step;

    let offset = 0;
    let swing = 0;
    let silent = false;
    while (next < events.length && (events[next] as SimEvent).atHour <= hour) {
      const event = events[next] as SimEvent;
      if (event.kind === "refill") weight += event.amount ?? 8;
      if (event.kind === "leak_on") loss = event.amount ?? 1.5;
      if (event.kind === "remove_canister") weight -= event.amount ?? 0.4;
      next += 1;
    }
    for (const event of events) {
      const minutes = event.amount ?? 5;
      const inside = hour >= event.atHour && hour < event.atHour + minutes / 60;
      if (!inside) continue;
      // A raised canister is lighter on the scale for as long as it is held;
      // a hand resting on the lid is heavier. Both swing within the report.
      if (event.kind === "lift") {
        offset -= 0.6;
        swing = 0.5;
      }
      if (event.kind === "hand") {
        offset += 2.5;
        swing = 1.2;
      }
      if (event.kind === "silence") silent = true;
    }
    if (silent) continue;

    const read = weight + offset + noise();
    points.push({
      at: start + t,
      raw: toRaw(read),
      rawMin: toRaw(read - swing / 2),
      rawMax: toRaw(read + swing / 2),
    });
    truth.push(weight);
  }
  return { points, truth };
}
