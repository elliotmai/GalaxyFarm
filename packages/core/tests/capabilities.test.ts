import { describe, expect, it } from "vitest";

import {
  CAPABILITIES,
  ENTITY_WRITE_CAPABILITY,
  ROLES,
  can,
  canSeeRecord,
  canWriteEntity,
  capabilitiesOf,
  capabilityToWrite,
  isWithinAccessWindow,
  requireCapability,
  type Actor,
  type Role,
} from "../src/auth/capabilities.js";
import type { Ulid } from "../src/types/ids.js";

/**
 * Who may do what (spec §4.3).
 *
 * The rule these tests exist to hold is that a permission is a function of the
 * actor, not of which button happens to be rendered. A hidden button is not a
 * check — the route is still there and the API is still there.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const OTHER_PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP2" as Ulid;
const ANIMAL = "01ARZ3NDEKTSV4RRFFQ69G5FA1" as Ulid;
const OTHER_ANIMAL = "01ARZ3NDEKTSV4RRFFQ69G5FA2" as Ulid;

const NOW = new Date("2026-11-15T12:00:00Z");

const actor = (role: Role, overrides: Partial<Actor> = {}): Actor => ({
  id: "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid,
  role,
  propertyId: PROPERTY,
  ...overrides,
});

describe("the grant table", () => {
  it("gives the owner everything", () => {
    expect([...capabilitiesOf("owner")].sort()).toEqual([...CAPABILITIES].sort());
  });

  it("withholds the irreversible, gatekeeping and naming powers from members", () => {
    // Purge is the one action §4.5 makes unrecoverable; two of the others
    // decide who else gets in; branding renames the farm to everyone it deals
    // with. Both of the people using this app day to day are owners, so
    // `member` costs nothing today and matters the first time someone is hired.
    for (const capability of [
      "records.purge",
      "users.manage",
      "devices.manage",
      "billing.manage",
      "branding.manage",
    ] as const) {
      expect(can(actor("member"), capability, NOW), capability).toBe(false);
    }
    expect(can(actor("member"), "records.write", NOW)).toBe(true);
    // Settings and branding are deliberately not the same permission: a member
    // tunes thresholds while doing the job, and does not rename the farm.
    expect(can(actor("member"), "settings.manage", NOW)).toBe(true);
  });

  it("gives a customer nothing but their own records", () => {
    expect(capabilitiesOf("customer")).toEqual(["records.read.own"]);
    expect(can(actor("customer"), "records.read", NOW)).toBe(false);
    expect(can(actor("customer"), "records.write", NOW)).toBe(false);
  });

  it("lets a housesitter tick off chores and read nothing else", () => {
    expect(can(actor("housesitter"), "chores.complete", NOW)).toBe(true);
    expect(can(actor("housesitter"), "care.read", NOW)).toBe(true);
    expect(can(actor("housesitter"), "records.write", NOW)).toBe(false);
    expect(can(actor("housesitter"), "records.read", NOW)).toBe(false);
  });

  it("lets a kiosk record everything, and decide nothing about who gets in", () => {
    // The owner, 2026-12-14: the unlocked barn screen records everything a
    // person can, deletes included. Not purge, people, devices, money,
    // branding, linked apps or settings.
    const kiosk = actor("kiosk", { deviceId: "barn-01" });

    expect(can(kiosk, "eggs.log", NOW)).toBe(true);
    expect(can(kiosk, "animals.move", NOW)).toBe(true);
    expect(can(kiosk, "breeding.log", NOW)).toBe(true);
    expect(can(kiosk, "equipment.log", NOW)).toBe(true);
    expect(can(kiosk, "records.write", NOW)).toBe(true);
    expect(can(kiosk, "records.delete", NOW)).toBe(true);
    for (const kept of [
      "records.purge",
      "users.manage",
      "devices.manage",
      "billing.manage",
      "branding.manage",
      "integrations.manage",
      "settings.manage",
    ] as const) {
      expect(can(kiosk, kept, NOW)).toBe(false);
    }
  });

  it("keeps a locked screen to its board's own taps", () => {
    const locked = actor("kiosk", { deviceId: "office-01", boardLocked: true });

    expect(can(locked, "breeding.log", NOW)).toBe(true);
    expect(can(locked, "eggs.log", NOW)).toBe(true);
    expect(can(locked, "records.read", NOW)).toBe(true);
    expect(can(locked, "records.write", NOW)).toBe(false);
    expect(can(locked, "records.delete", NOW)).toBe(false);
  });

  it("leaves the farm's own settings row to settings.manage", () => {
    const kiosk = actor("kiosk", { deviceId: "barn-01" });
    expect(canWriteEntity(kiosk, "properties", NOW)).toBe(false);
    expect(canWriteEntity(kiosk, "animals", NOW)).toBe(true);
    expect(canWriteEntity(actor("member"), "properties", NOW)).toBe(true);
  });

  it("grants no capability nobody declared", () => {
    // A typo in a grant would otherwise be a silently-missing permission.
    for (const role of ROLES) {
      for (const capability of capabilitiesOf(role)) {
        expect(CAPABILITIES).toContain(capability);
      }
    }
  });

  it("lets nobody but the owner purge", () => {
    // §4.5 clause 4: purge is separate, owner-only, and Typed-tier.
    for (const role of ROLES) {
      expect(can(actor(role), "records.purge", NOW), role).toBe(role === "owner");
    }
  });

  it("lets nobody but the owner rename the farm", () => {
    for (const role of ROLES) {
      expect(can(actor(role), "branding.manage", NOW), role).toBe(role === "owner");
    }
  });
});

describe("writing an entity", () => {
  it("asks for records.write by default", () => {
    expect(capabilityToWrite("animals")).toBe("records.write");
    expect(canWriteEntity(actor("member"), "animals", NOW)).toBe(true);
  });

  it("asks for branding.manage on the farm's name", () => {
    expect(capabilityToWrite("brandingConfigs")).toBe("branding.manage");
    expect(canWriteEntity(actor("owner"), "brandingConfigs", NOW)).toBe(true);
    // The one that matters. A member can reach the push endpoint — they are
    // allowed to sync — so hiding the Branding tab protects nothing on its own.
    expect(canWriteEntity(actor("member"), "brandingConfigs", NOW)).toBe(false);
  });

  it("names only capabilities that exist", () => {
    // A typo in the table is a silently *widened* permission rather than a
    // compile error, because the lookup would simply miss and fall through to
    // `records.write`.
    for (const capability of Object.values(ENTITY_WRITE_CAPABILITY)) {
      expect(CAPABILITIES).toContain(capability);
    }
  });

  it("refuses an entity write to a housesitter whose window has closed", () => {
    // The window is checked before the grant table, so an expired sitter is
    // refused everything — including the entities that need nothing special.
    const lapsed = actor("housesitter", {
      accessWindow: { from: new Date("2026-11-01"), to: new Date("2026-11-08") },
    });

    expect(canWriteEntity(lapsed, "animals", NOW)).toBe(false);
  });
});

describe("the housesitter's window", () => {
  const window = { from: new Date("2026-11-10T00:00:00Z"), to: new Date("2026-11-20T00:00:00Z") };
  const sitter = actor("housesitter", { accessWindow: window });

  it("lets them in while they are watching the place", () => {
    expect(can(sitter, "care.read", NOW)).toBe(true);
  });

  it("shuts the door when the arrangement ends", () => {
    // Access that quietly outlives the week is the kind of thing nobody
    // notices until it matters.
    const after = new Date("2026-11-21T00:00:00Z");

    expect(isWithinAccessWindow(sitter, after)).toBe(false);
    expect(can(sitter, "care.read", after)).toBe(false);
    expect(can(sitter, "chores.complete", after)).toBe(false);
  });

  it("keeps it shut before the window opens", () => {
    expect(can(sitter, "care.read", new Date("2026-11-01T00:00:00Z"))).toBe(false);
  });

  it("includes both ends of the window", () => {
    expect(isWithinAccessWindow(sitter, window.from)).toBe(true);
    expect(isWithinAccessWindow(sitter, window.to)).toBe(true);
  });

  it("leaves roles without a window alone", () => {
    expect(isWithinAccessWindow(actor("owner"), NOW)).toBe(true);
  });
});

describe("requireCapability", () => {
  it("runs the work and returns its value when allowed", () => {
    const result = requireCapability(actor("owner"), "records.write", NOW, () => "saved");

    expect(result).toEqual({ ok: true, value: "saved" });
  });

  it("refuses with the capability that was missing, not a bare no", () => {
    // The error names what was needed, so a log line is actionable and the UI
    // can say something better than "not allowed".
    const result = requireCapability(actor("housesitter"), "records.write", NOW, () => "saved");

    expect(result).toEqual({
      ok: false,
      error: { kind: "forbidden", capability: "records.write" },
    });
  });

  it("does not run the work at all when refused", () => {
    // Refusing after the fact would leave the side effect behind.
    let ran = false;
    requireCapability(actor("customer"), "records.delete", NOW, () => {
      ran = true;
    });

    expect(ran).toBe(false);
  });
});

describe("canSeeRecord", () => {
  const record = { id: ANIMAL, propertyId: PROPERTY };

  it("scopes everyone to their own property first", () => {
    // §5 puts propertyId on every record so a second location is a filter
    // rather than a migration. This is that filter, and it applies to the
    // owner too.
    expect(canSeeRecord(actor("owner"), { id: ANIMAL, propertyId: OTHER_PROPERTY }, NOW)).toBe(
      false,
    );
  });

  it("shows a customer their own animal and no one else's", () => {
    // The difference between records.read and records.read.own is the whole
    // boarding business's privacy.
    const customer = actor("customer", { ownedAnimalIds: [ANIMAL] });

    expect(canSeeRecord(customer, record, NOW)).toBe(true);
    expect(canSeeRecord(customer, { id: OTHER_ANIMAL, propertyId: PROPERTY }, NOW)).toBe(false);
  });

  it("shows a customer nothing when they own nothing yet", () => {
    expect(canSeeRecord(actor("customer"), record, NOW)).toBe(false);
  });

  it("lets a member see any record on the property", () => {
    expect(canSeeRecord(actor("member"), record, NOW)).toBe(true);
  });

  it("shows a housesitter no records at all", () => {
    // They get the care guide, which is derived and scoped, not the roster.
    expect(canSeeRecord(actor("housesitter"), record, NOW)).toBe(false);
  });

  it("stops showing records the moment a window lapses", () => {
    const kiosk = actor("kiosk", {
      accessWindow: { from: new Date("2026-01-01"), to: new Date("2026-02-01") },
    });

    expect(canSeeRecord(kiosk, record, NOW)).toBe(false);
  });
});
