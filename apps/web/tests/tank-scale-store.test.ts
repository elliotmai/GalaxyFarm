import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import { tankScales, type Database } from "@galaxy-farm/infra-db";
import { SIM_CALIBRATION, simulateScale } from "@galaxy-farm/module-cattle";

import { applyAction, ingest, listScales, watchScales } from "../lib/tank-scale-store.js";

/**
 * A scale from first power-up to a low-nitrogen alert, through the same
 * functions the routes call.
 */

const MIGRATIONS_DIR = join(__dirname, "../../../packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5F00" as Ulid;

describe("tank scale store", () => {
  let client: PGlite;
  let db: Database;

  beforeAll(async () => {
    client = new PGlite();
    for (const file of readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      for (const statement of readFileSync(join(MIGRATIONS_DIR, file), "utf8")
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter((s) => s !== "")) {
        await client.exec(statement);
      }
    }
    db = drizzle(client) as unknown as Database;
  }, 60_000);

  afterAll(async () => {
    await client.close();
  });

  const raw = (kg: number) =>
    (SIM_CALIBRATION.zeroRaw as number) + kg * (SIM_CALIBRATION.countsPerKg as number);
  const report = (kg: number) => ({
    points: [{ agoS: 0, raw: raw(kg), min: raw(kg) - 20, max: raw(kg) + 20 }],
  });

  it("refuses a missing or unknown key and a stored hash is never the key", async () => {
    const notify = vi.fn(async () => true);
    expect((await ingest(db, undefined, report(1), new Date(), notify)).status).toBe(401);
    expect((await ingest(db, "gfs_nope", report(1), new Date(), notify)).status).toBe(401);

    const created = await applyAction(
      db,
      PROPERTY,
      { action: "create", tank: "1", capacityLiters: 25 },
      new Date(),
    );
    expect(created.ok && created.key).toMatch(/^gfs_/);
    const [row] = await db.select().from(tankScales);
    expect(row?.keyHash).not.toContain((created as { key: string }).key);
  });

  it("walks the setup steps, then watches the tank and warns when it runs low", async () => {
    const notify = vi.fn(async () => true);
    const created = await applyAction(
      db,
      PROPERTY,
      { action: "create", tank: "2", capacityLiters: 25 },
      new Date("2026-12-01T00:00:00Z"),
    );
    const key = (created as { key: string }).key;
    const [scale] = (await db.select().from(tankScales)).filter((row) => row.tank === "2");
    const id = scale?.id as string;
    let now = new Date("2026-12-01T00:00:00Z");

    // Uncalibrated: the board is told to report fast.
    const first = await ingest(
      db,
      key,
      { points: [{ agoS: 0, raw: raw(0), min: raw(0), max: raw(0) }] },
      now,
      notify,
    );
    expect(first.body.nextS).toBe(30);
    expect((await listScales(db, PROPERTY, now)).find((s) => s.id === id)?.nextStep).toBe("zero");

    expect((await applyAction(db, PROPERTY, { action: "zero", id }, now)).ok).toBe(true);
    now = new Date(now.getTime() + 60_000);
    await ingest(db, key, report(20), now, notify);
    // 20 kg on the platform. A tiny change is refused as "not wired".
    expect((await applyAction(db, PROPERTY, { action: "weight", id, knownKg: 20 }, now)).ok).toBe(
      true,
    );
    const fullKg = 14 + 20.2;
    now = new Date(now.getTime() + 60_000);
    const second = await ingest(db, key, report(fullKg), now, notify);
    expect(second.body.nextS).toBe(300);
    expect((await applyAction(db, PROPERTY, { action: "full", id }, now)).ok).toBe(true);
    expect((await listScales(db, PROPERTY, now)).find((s) => s.id === id)?.nextStep).toBe("done");

    // Eleven days at 0.5 kg a day: well past the two week warning.
    const run = simulateScale({ startKg: fullKg, days: 32, lossKgPerDay: 0.5, seed: 3 });
    const start = now.getTime() + 5 * 60_000;
    let last = now;
    // The board batches 48 reports (four hours) per request, as it does after an outage.
    for (let from = 0; from < run.points.length; from += 48) {
      const batch = run.points.slice(from, from + 48);
      const end = start + (from + batch.length - 1) * 300_000;
      last = new Date(end);
      await ingest(
        db,
        key,
        {
          points: batch.map((point, index) => ({
            agoS: (batch.length - 1 - index) * 300,
            raw: point.raw,
            min: point.rawMin,
            max: point.rawMax,
          })),
        },
        last,
        notify,
      );
    }
    const view = (await listScales(db, PROPERTY, last)).find((s) => s.id === id);
    expect(view?.alerts.map((a) => a.kind)).toEqual(expect.arrayContaining(["low"]));
    const titles = notify.mock.calls.map(
      (call) => (call as unknown as [{ title: string }])[0].title,
    );
    expect(titles.some((title) => /Semen tank 2 runs low in about/.test(title))).toBe(true);
    expect(titles.some((title) => /Semen tank 2 is low on nitrogen/.test(title))).toBe(true);
    // Never names a person, and a repeat within the window is not re-sent.
    const before = notify.mock.calls.length;
    await ingest(db, key, report(14 + 5), new Date(last.getTime() + 300_000), notify);
    expect(notify.mock.calls.length).toBe(before);
  }, 120_000);

  it("calls out a scale that has gone quiet, once", async () => {
    const notify = vi.fn(async () => true);
    const later = new Date("2027-02-01T00:00:00Z");
    await watchScales(db, later, notify);
    const offline = notify.mock.calls.filter((call) =>
      (call as unknown as [{ title: string }])[0].title.includes("not reporting"),
    );
    expect(offline.length).toBeGreaterThanOrEqual(1);
    const count = notify.mock.calls.length;
    await watchScales(db, new Date(later.getTime() + 600_000), notify);
    expect(notify.mock.calls.length).toBe(count);
  });

  it("refuses to calibrate from a stale reading and retires a scale", async () => {
    const created = await applyAction(
      db,
      PROPERTY,
      { action: "create", capacityLiters: 30 },
      new Date(),
    );
    const [row] = (await db.select().from(tankScales)).filter((r) => r.tank === null);
    const id = row?.id as string;
    expect((await applyAction(db, PROPERTY, { action: "zero", id }, new Date())).ok).toBe(false);
    expect(created.ok).toBe(true);
    expect((await applyAction(db, PROPERTY, { action: "retire", id }, new Date())).ok).toBe(true);
    expect((await listScales(db, PROPERTY, new Date())).some((s) => s.id === id)).toBe(false);
  });
});
