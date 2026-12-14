import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { OutboxEntry, Ulid } from "@galaxy-farm/core";
import { healthRecords, type Database } from "@galaxy-farm/infra-db";

const { refuseWithdrawnDeliveries } = await import("../lib/delivery-guard.js");

/**
 * A packer delivery inside a withdrawal is refused on the server (the owner,
 * 2026-12-10: no override). The screens already refuse it; this is the case
 * where a stale device or a second tab posts the row anyway.
 */

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const COW = "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid;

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
  await db.insert(healthRecords).values({
    id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
    propertyId: PROPERTY,
    createdAt: new Date("2026-12-01"),
    updatedAt: new Date("2026-12-01"),
    animalId: COW,
    type: "treatment",
    date: new Date("2026-12-01T12:00:00Z"),
    product: "Nuflor",
    withdrawalDays: 38,
  });
}, 60_000);

afterAll(async () => {
  await client.close();
});

function delivery(id: string, animalId: string, deliveredOn: string): OutboxEntry {
  const at = new Date("2026-12-14T12:00:00Z");
  return {
    id,
    operation: "upsert",
    patch: {
      entity: "processingRecords",
      recordId: id as Ulid,
      changes: [
        { field: "animalId", value: animalId, at, deviceId: "d" },
        { field: "deliveredOn", value: new Date(deliveredOn), at, deviceId: "d" },
      ],
    },
  } as unknown as OutboxEntry;
}

describe("refuseWithdrawnDeliveries", () => {
  it("refuses a delivery while the withdrawal runs, naming the product and the day", async () => {
    const entry = delivery("01ARZ3NDEKTSV4RRFFQ69G5D01", COW, "2026-12-20T12:00:00Z");
    const { allowed, refused } = await refuseWithdrawnDeliveries(db, PROPERTY, [entry]);
    expect(allowed).toEqual([]);
    expect(refused).toHaveLength(1);
    expect(refused[0]?.reason).toMatch(/Nuflor.*Nothing overrides it/);
  });

  it("lets a delivery booked after the withdrawal clears through", async () => {
    const entry = delivery("01ARZ3NDEKTSV4RRFFQ69G5D02", COW, "2027-02-01T12:00:00Z");
    const { allowed, refused } = await refuseWithdrawnDeliveries(db, PROPERTY, [entry]);
    expect(allowed).toEqual([entry]);
    expect(refused).toEqual([]);
  });

  it("leaves every other entity alone", async () => {
    const other = { ...delivery("01ARZ3NDEKTSV4RRFFQ69G5D03", COW, "2026-12-20") } as OutboxEntry;
    (other.patch as { entity: string }).entity = "weightRecords";
    const { allowed } = await refuseWithdrawnDeliveries(db, PROPERTY, [other]);
    expect(allowed).toEqual([other]);
  });
});
