/**
 * Replay a tank on a scale through the real alert rules, with no hardware.
 *
 *   pnpm exec tsx tools/tank-scale/simulate.ts [scenario]
 *
 * Scenarios: quiet, handling, refill, running-low, leak, outage.
 * Prints one line per day (nitrogen, rate, days left) and every alert the rules
 * would send, so a threshold can be judged by looking at it.
 */
import {
  EMPTY_SCALE_STATE,
  SIM_CALIBRATION,
  dueScaleAlerts,
  readScale,
  scaleAlerts,
  simulateScale,
  stepScale,
  type AlertLedger,
  type ScaleState,
  type SimEvent,
} from "../../packages/modules/cattle/src/index.js";

const FULL = 14 + 25 * 0.807;

const SCENARIOS: Record<
  string,
  { about: string; startKg: number; days: number; loss: number; events: SimEvent[] }
> = {
  quiet: {
    about: "Two weeks of ordinary boil-off.",
    startKg: FULL,
    days: 14,
    loss: 0.15,
    events: [],
  },
  handling: {
    about:
      "Lid lifts, a canister held at the neck, a hand on the tank, 200 straws moved. None of it should count.",
    startKg: FULL,
    days: 10,
    loss: 0.15,
    events: [
      { atHour: 30, kind: "lift", amount: 12 },
      { atHour: 52, kind: "hand", amount: 25 },
      { atHour: 70, kind: "lift", amount: 40 },
      { atHour: 100, kind: "remove_canister", amount: 0.1 },
    ],
  },
  refill: {
    about: "Drifts down for four days, gets filled, drifts down again.",
    startKg: 14 + 9,
    days: 10,
    loss: 0.2,
    events: [{ atHour: 96, kind: "refill", amount: 11 }],
  },
  "running-low": {
    about: "A fast-evaporating tank heading for its minimum.",
    startKg: FULL,
    days: 34,
    loss: 0.5,
    events: [],
  },
  leak: {
    about: "Normal for five days, then the vacuum goes and it loses 2 kg a day.",
    startKg: FULL,
    days: 9,
    loss: 0.15,
    events: [{ atHour: 120, kind: "leak_on", amount: 2 }],
  },
  outage: {
    about: "WiFi down for 12 hours. The board batches its reports; one alert says it went quiet.",
    startKg: FULL,
    days: 4,
    loss: 0.15,
    events: [{ atHour: 40, kind: "silence", amount: 720 }],
  },
};

const name = process.argv[2] ?? "quiet";
const scenario = SCENARIOS[name];
if (scenario === undefined) {
  console.error(`Unknown scenario "${name}". Try: ${Object.keys(SCENARIOS).join(", ")}`);
  process.exit(1);
}

console.log(`${name}: ${scenario.about}\n`);
const run = simulateScale({
  startKg: scenario.startKg,
  days: scenario.days,
  lossKgPerDay: scenario.loss,
  events: scenario.events,
});
let state: ScaleState = EMPTY_SCALE_STATE;
let ledger: AlertLedger = {};
let lastDay = -1;
for (const [index, point] of run.points.entries()) {
  const previous = state;
  state = stepScale(state, point, SIM_CALIBRATION).state;
  const day = Math.floor((point.at - (run.points[0] as { at: number }).at) / 86_400_000);
  if (state.events.length > previous.events.length) {
    const event = state.events.at(-1);
    console.log(`  day ${day}: ${event?.kind} ${event?.changeKg.toFixed(1)} kg`);
  }
  // The offline rule needs the clock to run past the last report; the sim
  // checks it every report so a gap shows up at the first report after it.
  const alerts = scaleAlerts("Semen tank 1", state, SIM_CALIBRATION, point.at);
  const due = dueScaleAlerts(alerts, ledger, point.at);
  ledger = due.ledger;
  for (const alert of due.send) {
    console.log(`  day ${day}: ${alert.urgent ? "URGENT " : ""}${alert.title}. ${alert.body}`);
  }
  if (day !== lastDay && index % 288 === 0) {
    lastDay = day;
    const reading = readScale(state, SIM_CALIBRATION);
    console.log(
      `day ${String(day).padStart(2)}  nitrogen ${reading.ln2Kg?.toFixed(1)} kg  loss ${reading.rateKgPerDay.toFixed(2)} kg/day${reading.rateMeasured ? "" : " (est.)"}  days left ${reading.daysLeft}`,
    );
  }
}
