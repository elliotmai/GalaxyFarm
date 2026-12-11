import { describe, expect, it } from "vitest";

import {
  EMPTY_SCALE_STATE,
  dueScaleAlerts,
  markFilled,
  readScale,
  scaleAlerts,
  stepScale,
  theilSenKgPerDay,
  type ScaleState,
} from "../src/domain/tank-scale.js";
import {
  SIM_CALIBRATION,
  simulateScale,
  type SimEvent,
  type SimOptions,
} from "../src/domain/tank-scale-sim.js";

const HOUR = 3_600_000;
// 14 kg tank and 25 liters (20.2 kg) of nitrogen.
const FULL = 14 + 25 * 0.807;

function replay(options: Partial<SimOptions> & { events?: readonly SimEvent[] }) {
  const run = simulateScale({ startKg: FULL, days: 10, ...options });
  let state: ScaleState = EMPTY_SCALE_STATE;
  const seen: { kind: string; changeKg: number }[] = [];
  for (const point of run.points) {
    const result = stepScale(state, point, SIM_CALIBRATION);
    state = result.state;
    if (result.event !== undefined) seen.push(result.event);
  }
  const last = (run.points.at(-1) as { at: number }).at;
  return { state, run, seen, last };
}

describe("a quiet tank", () => {
  it("measures the evaporation rate and says how many days are left", () => {
    const { state, last } = replay({ days: 10, lossKgPerDay: 0.15 });
    const reading = readScale(state, SIM_CALIBRATION);

    expect(reading.rateMeasured).toBe(true);
    expect(reading.rateKgPerDay).toBeCloseTo(0.15, 1);
    // 20.2 kg at the start, about 18.7 left after ten days, minimum is 5.05 kg.
    expect(reading.ln2Kg).toBeGreaterThan(18);
    expect(reading.ln2Kg).toBeLessThan(19.2);
    expect(reading.daysLeft).toBeGreaterThan(80);
    expect(scaleAlerts("Semen tank 1", state, SIM_CALIBRATION, last)).toEqual([]);
  });

  it("falls back to an estimated rate until it has measured one", () => {
    const { state } = replay({ days: 1 });
    const reading = readScale(state, SIM_CALIBRATION);
    expect(reading.rateMeasured).toBe(false);
    expect(reading.rateKgPerDay).toBe(0.15);
  });
});

describe("handling is not a change in the tank", () => {
  it("ignores a lid lifted, a canister raised and a hand on the tank", () => {
    const { state, seen } = replay({
      days: 6,
      events: [
        { atHour: 30, kind: "lift", amount: 12 },
        { atHour: 52, kind: "hand", amount: 25 },
        { atHour: 70, kind: "lift", amount: 40 },
        { atHour: 90, kind: "hand", amount: 10 },
      ],
    });
    expect(seen).toEqual([]);
    const reading = readScale(state, SIM_CALIBRATION);
    expect(reading.rateKgPerDay).toBeCloseTo(0.15, 1);
    expect(reading.ln2Kg).toBeGreaterThan(19);
  });

  it("does not care about straws: a canister of canes in or out is grams", () => {
    // 200 straws is about 100 g, a hundredth of one day's tolerance.
    const { state, seen } = replay({
      days: 8,
      events: [{ atHour: 60, kind: "remove_canister", amount: 0.1 }],
    });
    expect(seen).toEqual([]);
    expect(readScale(state, SIM_CALIBRATION).rateKgPerDay).toBeCloseTo(0.15, 1);
  });
});

describe("a refill", () => {
  it("is noticed, rebaselines, and the rate is measured again from the new level", () => {
    const { state, seen } = replay({
      startKg: 14 + 8,
      days: 9,
      events: [{ atHour: 96, kind: "refill", amount: 12 }],
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.kind).toBe("refill");
    expect(seen[0]?.changeKg).toBeGreaterThan(11);
    expect(seen[0]?.changeKg).toBeLessThan(13);

    const reading = readScale(state, SIM_CALIBRATION);
    expect(reading.ln2Kg).toBeGreaterThan(18);
    expect(reading.rateKgPerDay).toBeCloseTo(0.15, 1);
    expect(reading.lastRefillAt).toBeDefined();
  });

  it("is not read as a slow loss across the jump", () => {
    const { state } = replay({
      startKg: 14 + 6,
      days: 12,
      events: [{ atHour: 120, kind: "refill", amount: 14 }],
    });
    const rate = readScale(state, SIM_CALIBRATION).rateKgPerDay;
    expect(rate).toBeGreaterThan(0.1);
    expect(rate).toBeLessThan(0.2);
  });

  it("can be told by hand when it is too small to notice", () => {
    const { state, last } = replay({ days: 3 });
    const filled = markFilled(state, last);
    expect(filled.stretchFrom).toBe(filled.hourly.length - 1);
    expect(filled.events.at(-1)?.kind).toBe("marked_filled");
    // Pressing it twice does not stack events.
    expect(markFilled(filled, last + 1000).events).toHaveLength(filled.events.length);
  });
});

describe("running low", () => {
  it("warns two weeks ahead and turns urgent in the last week", () => {
    // 6.5 kg above the minimum at 0.5 kg a day is 13 days.
    const run = simulateScale({
      startKg: 14 + 5.05 + 6.5,
      days: 6,
      lossKgPerDay: 0.5,
    });
    let state: ScaleState = EMPTY_SCALE_STATE;
    const firstSeen: Record<string, number> = {};
    for (const point of run.points) {
      state = stepScale(state, point, SIM_CALIBRATION).state;
      for (const alert of scaleAlerts("Semen tank 2", state, SIM_CALIBRATION, point.at)) {
        firstSeen[`${alert.kind}${alert.urgent ? "!" : ""}`] ??=
          (point.at - run.points[0]!.at) / 86_400_000;
      }
    }
    expect(firstSeen["runs_low"]).toBeDefined();
    expect(firstSeen["runs_low"]).toBeLessThan(2.5);
    expect(firstSeen["runs_low!"]).toBeGreaterThan(3);
    const alert = scaleAlerts("Semen tank 2", state, SIM_CALIBRATION, run.points.at(-1)!.at)[0];
    expect(alert?.title).toMatch(/^Semen tank 2 runs low in about \d+ day/);
  });

  it("calls the tank low once the nitrogen is at the minimum", () => {
    const { state, last } = replay({ startKg: 14 + 4.9, days: 2 });
    const alerts = scaleAlerts("Semen tank 1", state, SIM_CALIBRATION, last);
    expect(alerts.map((alert) => alert.kind)).toContain("low");
    expect(alerts.find((alert) => alert.kind === "low")?.urgent).toBe(true);
  });
});

describe("trouble", () => {
  it("catches a tank that suddenly loses nitrogen fast", () => {
    const { state, last } = replay({
      days: 8,
      events: [{ atHour: 5 * 24, kind: "leak_on", amount: 2 }],
    });
    const alerts = scaleAlerts("Semen tank 1", state, SIM_CALIBRATION, last);
    expect(alerts.map((alert) => alert.kind)).toContain("fast_loss");
  });

  it("says when a scale has gone quiet", () => {
    const { state, last } = replay({ days: 2 });
    expect(scaleAlerts("Semen tank 1", state, SIM_CALIBRATION, last + 10 * 60_000)).toEqual([]);
    const alerts = scaleAlerts("Semen tank 1", state, SIM_CALIBRATION, last + 2 * HOUR);
    expect(alerts.map((alert) => alert.kind)).toEqual(["offline"]);
  });

  it("tolerates reports that never arrive", () => {
    const { state } = replay({
      days: 6,
      events: [{ atHour: 40, kind: "silence", amount: 300 }],
    });
    expect(readScale(state, SIM_CALIBRATION).rateKgPerDay).toBeCloseTo(0.15, 1);
  });

  it("ignores garbage and out-of-order reports", () => {
    const { state, run } = replay({ days: 1 });
    const point = run.points.at(-1)!;
    expect(stepScale(state, { ...point, raw: Number.NaN }, SIM_CALIBRATION).state).toBe(state);
    expect(stepScale(state, { ...point, at: point.at - 1000 }, SIM_CALIBRATION).state).toBe(state);
    const crazy = stepScale(
      state,
      { ...point, at: point.at + 300_000, raw: 9e9, rawMin: 9e9, rawMax: 9e9 },
      SIM_CALIBRATION,
    ).state;
    expect(crazy.baselineKg).toBe(state.baselineKg);
  });

  it("does nothing with weights until the scale is calibrated", () => {
    const result = stepScale(
      EMPTY_SCALE_STATE,
      { at: 1000, raw: 123_456, rawMin: 123_450, rawMax: 123_460 },
      { capacityLiters: 25 },
    );
    expect(result.state.lastRaw).toBe(123_456);
    expect(result.state.baselineKg).toBeUndefined();
  });
});

describe("alerts are not repeated", () => {
  it("sends once, repeats an urgent one after twelve hours, and forgets a cleared one", () => {
    const alert = { kind: "low", title: "t", body: "b", urgent: true } as const;
    const first = dueScaleAlerts([alert], {}, 0);
    expect(first.send).toHaveLength(1);
    expect(dueScaleAlerts([alert], first.ledger, 6 * HOUR).send).toHaveLength(0);
    expect(dueScaleAlerts([alert], first.ledger, 13 * HOUR).send).toHaveLength(1);
    // Cleared, it is held for a day so a reading on the line does not chatter.
    expect(dueScaleAlerts([], first.ledger, 14 * HOUR).ledger).toEqual({ low: 0 });
    expect(
      dueScaleAlerts([alert], dueScaleAlerts([], first.ledger, 14 * HOUR).ledger, 15 * HOUR).send,
    ).toHaveLength(1);
    expect(dueScaleAlerts([], first.ledger, 25 * HOUR).ledger).toEqual({});
  });
});

describe("rate arithmetic", () => {
  it("takes the median slope, so one wild hour does not move it", () => {
    const points = Array.from({ length: 48 }, (_, hour) => ({
      at: hour * HOUR,
      kg: 30 - (hour / 24) * 0.2 + (hour === 20 ? 3 : 0),
    }));
    expect(theilSenKgPerDay(points)).toBeCloseTo(-0.2, 2);
  });
});
