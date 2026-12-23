import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Property, Ulid } from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";

import {
  HALF_DOZEN_OPTIONS,
  MAX_HALF_DOZENS,
  dozensLabel,
  eggOrderProblem,
  eggsLabel,
} from "../lib/egg-orders.js";

/**
 * Egg orders (public /eggs page + the farm's list): the wording, the checks,
 * and what a database says about taking, changing and closing an order.
 */

const told = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock("@/lib/farm-notice", () => ({ tellTheFarm: (...args: unknown[]) => told(...args) }));

const {
  placeEggOrder,
  listEggOrders,
  editEggOrder,
  setEggOrderStatus,
  eggPriceCents,
  setEggPriceCents,
  PUBLIC_ORDERS_PER_HOUR,
} = await import("../lib/egg-order-store.js");

const MIGRATIONS_DIR = join(process.cwd(), "packages/infrastructure/db/migrations");
const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const MADE = new Date("2026-11-01T12:00:00Z");
const NOW = new Date("2026-12-20T18:00:00Z");

describe("egg order wording and checks", () => {
  it("says counts in dozens", () => {
    expect(dozensLabel(1)).toBe("Half dozen");
    expect(dozensLabel(2)).toBe("1 dozen");
    expect(dozensLabel(3)).toBe("1½ dozen");
    expect(eggsLabel(4)).toBe("2 dozen (24 eggs)");
    expect(HALF_DOZEN_OPTIONS).toHaveLength(MAX_HALF_DOZENS);
  });

  it("needs a name, a city and a count in range", () => {
    const good = { name: "Dana Reed", city: "Decatur", halfDozens: 2 };
    expect(eggOrderProblem(good)).toBeUndefined();
    expect(eggOrderProblem({ ...good, name: " " })).toMatch(/name/i);
    expect(eggOrderProblem({ ...good, city: "" })).toMatch(/city/i);
    expect(eggOrderProblem({ ...good, halfDozens: 0 })).toMatch(/how many/i);
    expect(eggOrderProblem({ ...good, halfDozens: 1.5 })).toMatch(/how many/i);
    expect(eggOrderProblem({ ...good, halfDozens: MAX_HALF_DOZENS + 1 })).toMatch(/how many/i);
  });
});

describe("egg orders in Postgres", () => {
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

  beforeEach(async () => {
    told.mockClear();
    await client.exec("truncate table properties, egg_orders, egg_settings");
    await repositoryFor<Property>(db, "properties").save({
      id: PROPERTY,
      propertyId: PROPERTY,
      createdAt: MADE,
      updatedAt: MADE,
      name: "Home place",
      timezone: "America/Chicago",
      latitude: 33.05,
      longitude: -97.44,
    } as Property);
  });

  it("takes a web order and tells the farm, but not the breeder", async () => {
    const result = await placeEggOrder(
      {
        name: " Dana Reed ",
        city: "Decatur",
        phone: " 940-555-0123 ",
        halfDozens: 3,
        comments: "  Cartons ok  ",
      },
      "web",
      NOW,
      undefined,
      db,
    );
    expect(result.ok).toBe(true);
    const orders = await listEggOrders(PROPERTY, db);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      name: "Dana Reed",
      city: "Decatur",
      halfDozens: 3,
      phone: "940-555-0123",
      comments: "Cartons ok",
      source: "web",
      status: "new",
    });
    expect(told).toHaveBeenCalledTimes(1);
    const args = told.mock.calls[0]!;
    expect(args[0]).toBe(PROPERTY);
    expect(String(args[1])).toContain("1½ dozen");
    expect(args[5]).toEqual({ breeder: false });
  });

  it("keeps the price from the day an order was placed, and never takes one from the web", async () => {
    expect(await eggPriceCents(PROPERTY, db)).toBe(0);
    await setEggPriceCents(PROPERTY, 500, NOW, db);
    // A browser cannot name its own price.
    await placeEggOrder(
      { name: "Dana Reed", city: "Decatur", phone: "9405550123", halfDozens: 2, priceCents: 1 },
      "web",
      NOW,
      undefined,
      db,
    );
    // The farm can, and starts from the setting when it does not.
    await placeEggOrder(
      { name: "Walk-in", city: "Rhome", halfDozens: 1, priceCents: 400 },
      "manual",
      NOW,
      PROPERTY,
      db,
    );
    await placeEggOrder(
      { name: "Phone call", city: "Rhome", halfDozens: 1 },
      "manual",
      NOW,
      PROPERTY,
      db,
    );
    await setEggPriceCents(PROPERTY, 0, NOW, db);
    const prices = (await listEggOrders(PROPERTY, db)).map((o) => [o.name, o.priceCents]);
    expect(prices).toEqual(
      expect.arrayContaining([
        ["Dana Reed", 500],
        ["Walk-in", 400],
        ["Phone call", 500],
      ]),
    );
    expect(await eggPriceCents(PROPERTY, db)).toBe(0);
  });

  it("does not tell anybody about an order the farm typed in", async () => {
    const result = await placeEggOrder(
      { name: "Walk-in", city: "Rhome", halfDozens: 1 },
      "manual",
      NOW,
      PROPERTY,
      db,
    );
    expect(result.ok).toBe(true);
    expect(told).not.toHaveBeenCalled();
  });

  it("refuses a bad order and an order with no farm", async () => {
    expect(
      await placeEggOrder({ name: "", city: "X", halfDozens: 2 }, "web", NOW, undefined, db),
    ).toMatchObject({ ok: false, reason: "invalid" });
    await client.exec("truncate table properties");
    expect(
      await placeEggOrder(
        { name: "Dana", city: "Decatur", phone: "9405550123", halfDozens: 2 },
        "web",
        NOW,
        undefined,
        db,
      ),
    ).toMatchObject({ ok: false, reason: "no_farm" });
  });

  it("needs a phone number from the web, and checks it", async () => {
    const base = { name: "Dana", city: "Decatur", halfDozens: 2 };
    expect(await placeEggOrder(base, "web", NOW, undefined, db)).toMatchObject({
      ok: false,
      reason: "invalid",
    });
    expect(await placeEggOrder({ ...base, phone: "12" }, "web", NOW, undefined, db)).toMatchObject({
      ok: false,
      reason: "invalid",
    });
    // The farm may type one in without a number.
    expect((await placeEggOrder(base, "manual", NOW, PROPERTY, db)).ok).toBe(true);
  });

  it("stops a flood of web orders in an hour", async () => {
    for (let i = 0; i < PUBLIC_ORDERS_PER_HOUR; i++) {
      const made = await placeEggOrder(
        { name: `Person ${i}`, city: "Decatur", phone: "9405550123", halfDozens: 1 },
        "web",
        new Date(NOW.getTime() + i),
        undefined,
        db,
      );
      expect(made.ok).toBe(true);
    }
    expect(
      await placeEggOrder(
        { name: "One more", city: "Decatur", phone: "9405550123", halfDozens: 1 },
        "web",
        NOW,
        undefined,
        db,
      ),
    ).toMatchObject({ ok: false, reason: "busy" });
    // The farm can still type one in.
    expect(
      (
        await placeEggOrder(
          { name: "One more", city: "Decatur", halfDozens: 1 },
          "manual",
          NOW,
          PROPERTY,
          db,
        )
      ).ok,
    ).toBe(true);
  });

  it("edits, fills, reopens and cancels, and keeps every row", async () => {
    const made = await placeEggOrder(
      { name: "Dana", city: "Decatur", halfDozens: 2 },
      "manual",
      NOW,
      PROPERTY,
      db,
    );
    const id = (made as { order: { id: string } }).order.id;
    expect(
      await editEggOrder(
        PROPERTY,
        id,
        { name: "Dana R", city: "Bridgeport", halfDozens: 4 },
        NOW,
        db,
      ),
    ).toEqual({ ok: true });
    expect(await setEggOrderStatus(PROPERTY, id, "filled", NOW, db, "DISP1")).toEqual({
      released: undefined,
    });
    let [order] = await listEggOrders(PROPERTY, db);
    expect(order).toMatchObject({
      name: "Dana R",
      city: "Bridgeport",
      halfDozens: 4,
      status: "filled",
    });
    expect(order!.filledAt).toEqual(NOW);
    expect(order!.dispositionId).toBe("DISP1");
    // Putting it back lets go of the egg entry so the caller can undo it.
    expect(await setEggOrderStatus(PROPERTY, id, "new", NOW, db)).toEqual({ released: "DISP1" });
    [order] = await listEggOrders(PROPERTY, db);
    expect(order!.filledAt).toBeUndefined();
    expect(order!.dispositionId).toBeUndefined();
    await setEggOrderStatus(PROPERTY, id, "cancelled", NOW, db);
    expect(await listEggOrders(PROPERTY, db)).toHaveLength(1);
    // Another farm's order is out of reach.
    expect(
      await setEggOrderStatus("01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid, id, "filled", NOW, db),
    ).toBe(false);
    expect(
      await editEggOrder(
        PROPERTY,
        "nope",
        { name: "Dana", city: "Decatur", halfDozens: 1 },
        NOW,
        db,
      ),
    ).toMatchObject({ ok: false });
  });
});

describe("egg phone numbers", () => {
  it("reads, shows and links a number", async () => {
    const { phoneLooksRight, phoneLabel, smsHref, telHref } = await import("../lib/egg-orders.js");
    expect(phoneLooksRight("(940) 555-0123")).toBe(true);
    expect(phoneLooksRight("1-940-555-0123")).toBe(true);
    expect(phoneLooksRight("+44 20 7946 0958")).toBe(true);
    expect(phoneLooksRight("555-0123")).toBe(false);
    expect(phoneLooksRight("call me")).toBe(false);
    expect(phoneLabel("940.555.0123")).toBe("(940) 555-0123");
    expect(smsHref("(940) 555-0123")).toBe("sms:9405550123");
    expect(smsHref("+44 20 7946 0958")).toBe("sms:+442079460958");
    expect(telHref("940-555-0123")).toBe("tel:9405550123");
  });
});

describe("egg money", () => {
  it("reads typed prices and says them as dollars", async () => {
    const { centsFromText, dollars, orderTotalCents } = await import("../lib/egg-orders.js");
    expect(centsFromText("")).toBe(0);
    expect(centsFromText("$5")).toBe(500);
    expect(centsFromText("4.5")).toBe(450);
    expect(centsFromText("4.505")).toBeUndefined();
    expect(centsFromText("five")).toBeUndefined();
    expect(centsFromText("1000")).toBeUndefined();
    expect(dollars(450)).toBe("$4.50");
    expect(orderTotalCents(3, 500)).toBe(1500);
  });
});
