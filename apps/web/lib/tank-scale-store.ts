import { createHash, randomBytes } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { encodeUlid, type Ulid } from "@galaxy-farm/core";
import { tankScales, type Database } from "@galaxy-farm/infra-db";
import {
  EMPTY_SCALE_STATE,
  LN2_KG_PER_LITER,
  dryWeightKg,
  dueScaleAlerts,
  markFilled,
  rawToKg,
  readScale,
  scaleAlerts,
  semenTankName,
  stepScale,
  type AlertLedger,
  type ScaleAlert,
  type ScaleCalibration,
  type ScalePoint,
  type ScaleState,
} from "@galaxy-farm/module-cattle";

import { ntfySend, ntfyTopic } from "@/lib/ntfy";

/**
 * The scales under the semen tanks, on the server (migration 0068).
 *
 * An ESP32 posts a 5-minute median weight to `/api/scale/ingest` with its own
 * key. Everything else happens here, so a recalibration or a changed alert
 * rule never means reflashing a board: the device reports raw counts and
 * nothing more. The rules live in `packages/modules/cattle/src/domain/tank-scale.ts`.
 */

type Row = typeof tankScales.$inferSelect;

export const hashKey = (key: string): string => createHash("sha256").update(key).digest("hex");
export const newKey = (): string => `gfs_${randomBytes(24).toString("base64url")}`;

/** Settings and a first weight arrive fast until a scale is calibrated. */
export const SETUP_INTERVAL_S = 30;
export const NORMAL_INTERVAL_S = 300;

export function rowCalibration(row: Row): ScaleCalibration {
  return {
    zeroRaw: row.zeroRaw ?? undefined,
    countsPerKg: row.countsPerKg ?? undefined,
    fullTotalKg: row.fullTotalKg ?? undefined,
    dryKg: row.dryKg ?? undefined,
    capacityLiters: row.capacityLiters,
    minLn2Kg: row.minLn2Kg ?? undefined,
  };
}

function rowState(row: Row): ScaleState {
  const state = row.state as Partial<ScaleState> | null;
  return state === null || state === undefined || state.hourly === undefined
    ? EMPTY_SCALE_STATE
    : (state as ScaleState);
}

export const ingestSchema = z.object({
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

export type Notifier = (alert: ScaleAlert) => Promise<boolean>;

/** Alerts go to the owner's phone. Names the tank, never a person. */
export function ownerNotifier(
  env: Readonly<Record<string, string | undefined>> = process.env,
  fetcher: typeof fetch = fetch,
): Notifier {
  return async (alert) => {
    const topic = ntfyTopic("owner", env);
    if (topic === undefined) return false;
    const site = env["URL"]?.replace(/\/$/, "");
    return ntfySend(
      topic,
      {
        title: alert.title,
        body: alert.body,
        tags: [alert.urgent ? "rotating_light" : "warning"],
        urgent: alert.urgent,
        ...(site === undefined ? {} : { click: `${site}/admin/cattle/supplies` }),
      },
      fetcher,
    );
  };
}

/** Send what is due and return the ledger to keep. A failed send is tried again next time. */
async function deliver(
  row: Row,
  state: ScaleState,
  now: number,
  notify: Notifier,
): Promise<AlertLedger> {
  const alerts = scaleAlerts(semenTankName(row.tank ?? undefined), state, rowCalibration(row), now);
  const due = dueScaleAlerts(alerts, row.alertLedger as AlertLedger, now);
  const kept: Partial<Record<string, number>> = { ...due.ledger };
  for (const alert of due.send) {
    if (!(await notify(alert))) delete kept[alert.kind];
  }
  return kept as AlertLedger;
}

export interface IngestResult {
  readonly status: 200 | 400 | 401;
  readonly body: { readonly ok: boolean; readonly nextS?: number; readonly error?: string };
}

export async function ingest(
  db: Database,
  key: string | undefined,
  payload: unknown,
  now: Date,
  notify: Notifier,
): Promise<IngestResult> {
  if (key === undefined || key === "") {
    return { status: 401, body: { ok: false, error: "no key" } };
  }
  const [row] = await db
    .select()
    .from(tankScales)
    .where(and(eq(tankScales.keyHash, hashKey(key)), isNull(tankScales.retiredAt)))
    .limit(1);
  if (row === undefined) return { status: 401, body: { ok: false, error: "unknown key" } };

  const parsed = ingestSchema.safeParse(payload);
  if (!parsed.success) return { status: 400, body: { ok: false, error: "bad report" } };

  const calibration = rowCalibration(row);
  const points: ScalePoint[] = parsed.data.points
    .map((point) => ({
      at: now.getTime() - point.agoS * 1000,
      raw: point.raw,
      rawMin: Math.min(point.min, point.max),
      rawMax: Math.max(point.min, point.max),
    }))
    .sort((left, right) => left.at - right.at);

  let state = rowState(row);
  for (const point of points) state = stepScale(state, point, calibration).state;

  const ledger = await deliver(row, state, now.getTime(), notify);
  await db
    .update(tankScales)
    .set({ state, alertLedger: ledger, lastSeenAt: now })
    .where(eq(tankScales.id, row.id));

  return {
    status: 200,
    body: {
      ok: true,
      nextS: rawToKg(0, calibration) === undefined ? SETUP_INTERVAL_S : NORMAL_INTERVAL_S,
    },
  };
}

/**
 * The silent-scale check, run hourly with the reminders. A scale that has
 * stopped reporting cannot raise anything itself.
 */
export async function watchScales(db: Database, now: Date, notify: Notifier): Promise<number> {
  const rows = await db.select().from(tankScales).where(isNull(tankScales.retiredAt));
  let sent = 0;
  for (const row of rows) {
    const before = row.alertLedger as AlertLedger;
    const ledger = await deliver(row, rowState(row), now.getTime(), notify);
    if (JSON.stringify(ledger) !== JSON.stringify(before)) {
      sent += Object.keys(ledger).length - Object.keys(before).length;
      await db.update(tankScales).set({ alertLedger: ledger }).where(eq(tankScales.id, row.id));
    }
  }
  return Math.max(0, sent);
}

export interface ScaleView {
  readonly id: string;
  readonly tank: string | null;
  readonly name: string;
  readonly capacityLiters: number;
  readonly lastSeenAt: string | null;
  readonly lastRaw: number | null;
  readonly calibrated: boolean;
  /** What the setup steps still need, in order. */
  readonly nextStep: "zero" | "weight" | "full" | "done";
  readonly totalKg: number | null;
  readonly ln2Kg: number | null;
  readonly percentFull: number | null;
  readonly rateKgPerDay: number;
  readonly rateMeasured: boolean;
  readonly daysLeft: number | null;
  readonly minLn2Kg: number | null;
  readonly dryKg: number | null;
  readonly lastRefillAt: string | null;
  readonly online: boolean;
  readonly alerts: readonly ScaleAlert[];
  /** Nitrogen left per hour for the last week, in kg, for the chart. */
  readonly series: readonly { readonly at: number; readonly ln2Kg: number }[];
  readonly events: readonly {
    readonly at: number;
    readonly kind: string;
    readonly changeKg: number;
  }[];
}

export function scaleView(row: Row, now: Date): ScaleView {
  const calibration = rowCalibration(row);
  const state = rowState(row);
  const reading = readScale(state, calibration);
  const dry = dryWeightKg(calibration);
  const nextStep =
    calibration.zeroRaw === undefined
      ? "zero"
      : calibration.countsPerKg === undefined
        ? "weight"
        : dry === undefined
          ? "full"
          : "done";
  const weekAgo = now.getTime() - 7 * 86_400_000;
  return {
    id: row.id,
    tank: row.tank,
    name: semenTankName(row.tank ?? undefined),
    capacityLiters: row.capacityLiters,
    lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
    lastRaw: state.lastRaw ?? null,
    calibrated: reading.calibrated,
    nextStep,
    totalKg: reading.totalKg ?? null,
    ln2Kg: reading.ln2Kg ?? null,
    percentFull: reading.percentFull ?? null,
    rateKgPerDay: reading.rateKgPerDay,
    rateMeasured: reading.rateMeasured,
    daysLeft: reading.daysLeft ?? null,
    minLn2Kg: reading.minLn2Kg ?? null,
    dryKg: dry ?? null,
    lastRefillAt:
      reading.lastRefillAt === undefined ? null : new Date(reading.lastRefillAt).toISOString(),
    online: state.lastPointAt !== undefined && now.getTime() - state.lastPointAt < 45 * 60_000,
    alerts: scaleAlerts(semenTankName(row.tank ?? undefined), state, calibration, now.getTime()),
    series:
      dry === undefined
        ? []
        : state.hourly
            .filter((point) => point.at >= weekAgo)
            .map((point) => ({ at: point.at, ln2Kg: Number((point.kg - dry).toFixed(2)) })),
    events: state.events.map((event) => ({ ...event })),
  };
}

export async function listScales(db: Database, propertyId: Ulid, now: Date): Promise<ScaleView[]> {
  const rows = await db
    .select()
    .from(tankScales)
    .where(and(eq(tankScales.propertyId, propertyId), isNull(tankScales.retiredAt)));
  return rows
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((row) => scaleView(row, now));
}

export const actionSchema = z.discriminatedUnion("action", [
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

export type ScaleAction = z.infer<typeof actionSchema>;

export type ActionResult =
  | { readonly ok: true; readonly key?: string; readonly scale?: ScaleView }
  | { readonly ok: false; readonly error: string };

/** A weight reported in the last few minutes, so a calibration button never uses a stale one. */
function freshRaw(state: ScaleState, now: Date): number | undefined {
  if (state.lastRaw === undefined || state.lastPointAt === undefined) return undefined;
  return now.getTime() - state.lastPointAt <= 6 * 60_000 ? state.lastRaw : undefined;
}

export async function applyAction(
  db: Database,
  propertyId: Ulid,
  action: ScaleAction,
  now: Date,
): Promise<ActionResult> {
  if (action.action === "create") {
    const key = newKey();
    const id = encodeUlid(now.getTime());
    await db.insert(tankScales).values({
      id,
      propertyId,
      tank: action.tank === undefined || action.tank === "" ? null : action.tank,
      keyHash: hashKey(key),
      capacityLiters: action.capacityLiters,
      state: EMPTY_SCALE_STATE,
      alertLedger: {},
      createdAt: now,
    });
    return { ok: true, key };
  }

  const [row] = await db
    .select()
    .from(tankScales)
    .where(
      and(
        eq(tankScales.id, action.id),
        eq(tankScales.propertyId, propertyId),
        isNull(tankScales.retiredAt),
      ),
    )
    .limit(1);
  if (row === undefined) return { ok: false, error: "That scale is not on this farm." };

  const state = rowState(row);
  const save = async (patch: Partial<typeof tankScales.$inferInsert>) => {
    await db.update(tankScales).set(patch).where(eq(tankScales.id, row.id));
    const [fresh] = await db.select().from(tankScales).where(eq(tankScales.id, row.id)).limit(1);
    return { ok: true as const, scale: scaleView(fresh as Row, now) };
  };
  // Changing the calibration changes what every old weight meant, so the
  // running picture starts again; only the last raw reading is kept.
  const restart: ScaleState = {
    ...EMPTY_SCALE_STATE,
    lastRaw: state.lastRaw,
    lastPointAt: state.lastPointAt,
  };

  switch (action.action) {
    case "zero": {
      const raw = freshRaw(state, now);
      if (raw === undefined) {
        return { ok: false, error: "The scale has not reported in the last few minutes." };
      }
      return save({
        zeroRaw: raw,
        countsPerKg: null,
        fullTotalKg: null,
        state: restart,
        alertLedger: {},
      });
    }
    case "weight": {
      const raw = freshRaw(state, now);
      if (raw === undefined) {
        return { ok: false, error: "The scale has not reported in the last few minutes." };
      }
      if (row.zeroRaw === null) return { ok: false, error: "Set zero first." };
      const counts = (raw - row.zeroRaw) / action.knownKg;
      if (!Number.isFinite(counts) || Math.abs(counts) < 100) {
        return {
          ok: false,
          error:
            "That weight barely moved the reading. Is the load cell wired and under the weight?",
        };
      }
      return save({ countsPerKg: counts, fullTotalKg: null, state: restart, alertLedger: {} });
    }
    case "full": {
      const raw = freshRaw(state, now);
      const kg = raw === undefined ? undefined : rawToKg(raw, rowCalibration(row));
      if (kg === undefined) {
        return { ok: false, error: "Finish zero and known-weight first, and wait for a report." };
      }
      const dry = row.dryKg ?? kg - row.capacityLiters * LN2_KG_PER_LITER;
      return save({ fullTotalKg: kg, dryKg: dry, state: restart, alertLedger: {} });
    }
    case "filled":
      return save({ state: markFilled(state, now.getTime()), alertLedger: {} });
    case "settings":
      return save({
        ...(action.capacityLiters === undefined ? {} : { capacityLiters: action.capacityLiters }),
        ...(action.dryKg === undefined ? {} : { dryKg: action.dryKg }),
        ...(action.minLn2Kg === undefined ? {} : { minLn2Kg: action.minLn2Kg }),
      });
    case "retire":
      await db.update(tankScales).set({ retiredAt: now }).where(eq(tankScales.id, row.id));
      return { ok: true };
  }
}
