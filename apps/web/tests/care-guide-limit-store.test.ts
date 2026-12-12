import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type { CareGuide } from "@galaxy-farm/module-housesitting";

import { guideSpendingLimit } from "../lib/guide-composition.js";

/**
 * The sitter's emergency limit against real Postgres (PETS-R26). What only a
 * database can say: the column exists after the migrations, the amount comes
 * back as it was saved, and a guide saved without one says nothing about
 * money again.
 */

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const GUIDE = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const MADE = new Date("2026-12-12T12:00:00Z");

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

describe("a care guide's emergency limit in the database", () => {
  const guide: CareGuide = {
    id: GUIDE,
    propertyId: PROPERTY,
    createdAt: MADE,
    updatedAt: MADE,
    title: "While we are away",
    includes: ["pets"],
    active: true,
  };

  it("keeps the amount, and drops it when the guide is saved without one", async () => {
    const guides = repositoryFor<CareGuide>(db, "careGuides");

    await guides.save({ ...guide, emergencyLimit: { cents: 50000 } });
    const kept = await guides.findById(GUIDE);
    expect(kept?.emergencyLimit).toEqual({ cents: 50000 });
    expect(guideSpendingLimit(kept)).toMatch(/up to \$500 /);

    await guides.save({ ...guide, emergencyLimit: undefined });
    const cleared = await guides.findById(GUIDE);
    expect(cleared?.emergencyLimit).toBeUndefined();
    expect(guideSpendingLimit(cleared)).toBeUndefined();
  });
});
