import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { OutboxEntry, Ulid } from "@galaxy-farm/core";
import { flocks, type Database } from "@galaxy-farm/infra-db";

const { refuseHeldEggSales } = await import("../lib/egg-sale-guard.js");

/**
 * An egg sale or gift inside a flock's medicine hold needs its reason (X-R11),
 * checked on the server too, for a stale tab that posts one without.
 */

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const FLOCK = "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid;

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
  await db.insert(flocks).values({
    id: FLOCK,
    propertyId: PROPERTY,
    createdAt: new Date("2026-12-01"),
    updatedAt: new Date("2026-12-01"),
    name: "Main layers",
    species: "chicken",
    openingCount: 12,
    active: true,
    medicines: [
      {
        id: "01ARZ3NDEKTSV4RRFFQ69G5M01",
        givenOn: "2026-12-10T12:00:00.000Z",
        product: "Wormer",
        eggWithdrawalDays: 14,
      },
    ],
  });
}, 60_000);

afterAll(async () => {
  await client.close();
});

function eggs(id: string, kind: string, disposedOn: string, holdReason?: string): OutboxEntry {
  const at = new Date("2026-12-14T12:00:00Z");
  return {
    id,
    operation: "upsert",
    patch: {
      entity: "eggDispositions",
      recordId: id as Ulid,
      changes: [
        { field: "kind", value: kind, at, deviceId: "d" },
        { field: "quantity", value: 6, at, deviceId: "d" },
        { field: "disposedOn", value: new Date(disposedOn), at, deviceId: "d" },
        ...(holdReason === undefined
          ? []
          : [{ field: "holdReason", value: holdReason, at, deviceId: "d" }]),
      ],
    },
  } as unknown as OutboxEntry;
}

describe("refuseHeldEggSales", () => {
  it("refuses a sale in the hold with no reason, naming the flock and the medicine", async () => {
    const entry = eggs("01ARZ3NDEKTSV4RRFFQ69G5E01", "sold", "2026-12-15T12:00:00Z");
    const { allowed, refused } = await refuseHeldEggSales(db, PROPERTY, [entry]);
    expect(allowed).toEqual([]);
    expect(refused[0]?.reason).toMatch(/Main layers.*Wormer/);
  });

  it("lets the sale through with the owner's reason", async () => {
    const entry = eggs("01ARZ3NDEKTSV4RRFFQ69G5E02", "sold", "2026-12-15T12:00:00Z", "Lab tested");
    const { allowed, refused } = await refuseHeldEggSales(db, PROPERTY, [entry]);
    expect(allowed).toEqual([entry]);
    expect(refused).toEqual([]);
  });

  it("leaves eggs kept for the kitchen and eggs after the hold alone", async () => {
    const kept = eggs("01ARZ3NDEKTSV4RRFFQ69G5E03", "kept", "2026-12-15T12:00:00Z");
    const later = eggs("01ARZ3NDEKTSV4RRFFQ69G5E04", "given", "2027-01-10T12:00:00Z");
    const { allowed, refused } = await refuseHeldEggSales(db, PROPERTY, [kept, later]);
    expect(allowed).toEqual([kept, later]);
    expect(refused).toEqual([]);
  });
});
