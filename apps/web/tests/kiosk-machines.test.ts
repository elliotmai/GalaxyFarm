import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Actor, Ulid } from "@galaxy-farm/core";
import { kioskDevices, repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type { Equipment, FuelLog, MeterReading } from "@galaxy-farm/module-equipment";

import { logMachineForKiosk } from "../lib/kiosk-store.js";

/**
 * Fill-ups and meter readings from the barn tablet (the owner, 2026-12-10: "a
 * meter reading by whoever fills up"), against real Postgres.
 */

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const NOW = new Date("2026-06-15T12:00:00Z");
const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5G${String(n).padStart(2, "0")}` as Ulid;
const TRUCK = id(1);
const TRACTOR = id(2);

let client: PGlite;
let db: Database;

const kiosk: Actor = { id: id(90), role: "kiosk", propertyId: PROPERTY, deviceId: id(90) };

const saveMachine = (recordId: Ulid, overrides: Partial<Equipment>) =>
  repositoryFor<Equipment>(db, "equipment").save({
    id: recordId,
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    name: "F-250",
    category: "vehicle",
    status: "in_service",
    photoKeys: [],
    ...overrides,
  } as Equipment);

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

beforeEach(async () => {
  await client.exec(
    "truncate table equipment, fuel_logs, meter_readings, kiosk_devices, sync_field_meta, sync_audit",
  );
  await db.insert(kioskDevices).values({
    id: id(90),
    propertyId: PROPERTY,
    createdAt: NOW,
    updatedAt: NOW,
    name: "Barn TV",
    tokenHash: "test-hash",
    pairingCode: null,
    pairingExpiresAt: null,
    pairedAt: NOW,
  });
  await saveMachine(TRUCK, {});
  await saveMachine(TRACTOR, { name: "John Deere 5075", category: "implement" });
});

const fuel = () => repositoryFor<FuelLog>(db, "fuelLogs").list({ propertyId: PROPERTY });
const meters = () =>
  repositoryFor<MeterReading>(db, "meterReadings").list({ propertyId: PROPERTY });

describe("logMachineForKiosk", () => {
  it("saves a fill-up with the odometer on the fill and as a reading", async () => {
    const outcome = await logMachineForKiosk(
      kiosk,
      { equipmentId: TRUCK, gallons: 18.4, meter: 85_240, fuelId: id(10), meterId: id(11) },
      NOW,
      db,
    );
    expect(outcome).toEqual({ ok: true });
    expect(await fuel()).toMatchObject([{ equipmentId: TRUCK, gallons: 18.4, miles: 85_240 }]);
    expect(await meters()).toMatchObject([{ equipmentId: TRUCK, kind: "miles", value: 85_240 }]);
  });

  it("reads a tractor on hours, and saves a meter reading on its own", async () => {
    await logMachineForKiosk(kiosk, { equipmentId: TRACTOR, meter: 412.7 }, NOW, db);
    expect(await fuel()).toEqual([]);
    expect(await meters()).toMatchObject([{ kind: "hours", value: 412.7 }]);
  });

  it("is one fill-up when the same tap arrives twice", async () => {
    const input = { equipmentId: TRUCK, gallons: 10, fuelId: id(12) };
    await logMachineForKiosk(kiosk, input, NOW, db);
    await logMachineForKiosk(kiosk, input, NOW, db);
    expect(await fuel()).toHaveLength(1);
  });

  it("refuses a meter below the last reading, unless it was kept and sent late", async () => {
    await logMachineForKiosk(kiosk, { equipmentId: TRUCK, meter: 1000, meterId: id(13) }, NOW, db);
    const low = await logMachineForKiosk(kiosk, { equipmentId: TRUCK, meter: 900 }, NOW, db);
    expect(low).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/below the last reading/),
    });
    const late = await logMachineForKiosk(
      kiosk,
      { equipmentId: TRUCK, meter: 900, meterId: id(14), late: true },
      NOW,
      db,
    );
    expect(late).toEqual({ ok: true });
  });

  it("refuses nothing typed, a silly number and a screen without equipment.log", async () => {
    expect(await logMachineForKiosk(kiosk, { equipmentId: TRUCK }, NOW, db)).toMatchObject({
      ok: false,
    });
    expect(
      await logMachineForKiosk(kiosk, { equipmentId: TRUCK, gallons: 5000 }, NOW, db),
    ).toMatchObject({ ok: false });
    const sitter: Actor = {
      id: id(91),
      role: "housesitter",
      propertyId: PROPERTY,
      accessWindow: { from: new Date("2026-01-01"), to: new Date("2027-01-01") },
    };
    expect(
      await logMachineForKiosk(sitter, { equipmentId: TRUCK, gallons: 5 }, NOW, db),
    ).toMatchObject({ ok: false, reason: "This screen cannot log machines." });
    expect(await fuel()).toEqual([]);
  });
});
