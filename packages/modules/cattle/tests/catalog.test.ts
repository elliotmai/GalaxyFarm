import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import {
  catalogKey,
  catalogParentPatch,
  catalogRecord,
  planCatalogImport,
} from "../src/domain/catalog.js";
import type { ExternalAnimal } from "../src/domain/pedigree.js";
import { reviveRegistryAnimal, type RegistryAnimal } from "../src/ports/registry-graph.js";

/**
 * Bringing an animal across from the catalog (spec §5.2).
 *
 * The catalog is read-only and enormous; the ancestors on file are a few
 * dozen records somebody maintains by hand. What matters here is the seam: a
 * copy that duplicates a bull already on file forks his descendants across two
 * records, and a copy that overwrites a hand-corrected pedigree loses the
 * correction. Neither shows up on any screen afterwards.
 */

let sequence = 0;
const external = (over: Partial<ExternalAnimal> & { name: string }): ExternalAnimal =>
  ({
    id: `01ARZ3NDEKTSV4RRFFQ69G5F${String(sequence++).padStart(2, "A")}` as Ulid,
    propertyId: "01ARZ3NDEKTSV4RRFFQ69G5FAV" as Ulid,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    ...over,
  }) as ExternalAnimal;

const cataloged = (over: Partial<RegistryAnimal> & { name: string }): RegistryAnimal =>
  ({
    association: "Maine-Anjou",
    regNumber: "402303",
    ...over,
  }) as RegistryAnimal;

const montego = cataloged({
  name: "ZNT MONTEGO BAY 901W",
  regNumber: "402303",
  sex: "male",
  dob: new Date("2009-06-19T00:00:00Z"),
  tattoo: "ZNT901W",
  color: "Black",
  registrations: [
    { association: "Maine-Anjou", regNumber: "402303" },
    { association: "Chianina", regNumber: "359968" },
  ],
  sire: { association: "Chianina", regNumber: "364424" },
  dam: { association: "Maine-Anjou", regNumber: "378987" },
});

const above = [
  {
    ...cataloged({ name: "MONOPOLY", regNumber: "364424", association: "Chianina" }),
    position: "sire",
    generation: 1,
  },
  {
    ...cataloged({ name: "ZNT JENNA 707T", regNumber: "378987" }),
    position: "dam",
    generation: 1,
  },
  {
    ...cataloged({ name: "OLD GRANDSIRE", regNumber: "111111" }),
    position: "sire's sire",
    generation: 2,
  },
];

describe("planning a copy", () => {
  it("puts the animal first and works outwards a generation at a time", () => {
    // Not cosmetic: a record cannot point at a parent that has not been
    // written, and pedigree order means every parent exists by the time its
    // calf is created.
    const plan = planCatalogImport(montego, above, []);

    expect(plan.rows.map((row) => row.animal.name)).toEqual([
      "ZNT MONTEGO BAY 901W",
      "MONOPOLY",
      "ZNT JENNA 707T",
      "OLD GRANDSIRE",
    ]);
    expect(plan.rows[0]?.generation).toBe(0);
  });

  it("offers a linebred bull once, at his nearest slot", () => {
    // A bull who is both the sire and the dam's sire is one animal. Offered
    // twice, he is created twice, and half this farm's pedigree hangs off each.
    const twice = [
      ...above,
      {
        ...cataloged({ name: "MONOPOLY", regNumber: "364424", association: "Chianina" }),
        position: "dam's sire",
        generation: 2,
      },
    ];

    const plan = planCatalogImport(montego, twice, []);

    const monopoly = plan.rows.filter((row) => row.animal.regNumber === "364424");
    expect(monopoly).toHaveLength(1);
    expect(monopoly[0]?.position).toBe("sire");
  });

  it("keeps one animal per slot when the catalog names two", () => {
    // The same cow entered in two herdbooks and never joined up. Both come
    // back as the dam; creating both leaves a record nothing points at.
    const doubled = [
      ...above,
      {
        ...cataloged({ name: "ZNT JENNA  707T", regNumber: "9001", association: "Chianina" }),
        position: "dam",
        generation: 1,
      },
    ];

    const plan = planCatalogImport(montego, doubled, []);

    expect(plan.rows.filter((row) => row.position === "dam")).toHaveLength(1);
    expect(plan.rows.find((row) => row.position === "dam")?.aliases).toEqual([
      catalogKey("Chianina", "9001"),
    ]);
  });

  it("recognizes an animal already on file by registry and number", () => {
    const onFile = external({
      name: "ZNT JENNA 707T",
      regNumber: "378987",
      association: "Maine-Anjou",
    });

    const plan = planCatalogImport(montego, above, [onFile]);
    const jenna = plan.rows.find((row) => row.animal.regNumber === "378987");

    expect(jenna?.match?.confidence).toBe("certain");
    expect(jenna?.match?.existingId).toBe(onFile.id);
    expect(plan.known).toBe(1);
  });

  it("recognizes one filed under a registry's old initials", () => {
    // Records written before registries were named by breed are still on file
    // on any device that has not synced, and a bull matched as new because of
    // it is a bull created twice.
    const onFile = external({
      name: "ZNT JENNA 707T",
      regNumber: "378987",
      association: "AMAA",
    });

    const plan = planCatalogImport(montego, above, [onFile]);

    expect(plan.rows.find((row) => row.animal.regNumber === "378987")?.match?.confidence).toBe(
      "certain",
    );
  });

  it("proposes rather than assumes a match on name and birthday", () => {
    // A different registry's number for what looks like the same animal. It
    // usually is; a wrong merge is worse than a duplicate, so a person ticks it.
    const onFile = external({
      name: "ZNT MONTEGO BAY 901W",
      regNumber: "999999",
      association: "Shorthorn",
      dob: new Date("2009-06-19T00:00:00Z"),
    });

    const plan = planCatalogImport(montego, [], [onFile]);

    expect(plan.rows[0]?.match?.confidence).toBe("strong");
    expect(plan.rows[0]?.match?.addsRegistration).toEqual({
      association: "Maine-Anjou",
      regNumber: "402303",
    });
  });

  it("does not match on a shared name alone", () => {
    const plan = planCatalogImport(montego, [], [external({ name: "ZNT MONTEGO BAY 901W" })]);

    expect(plan.rows[0]?.match).toBeUndefined();
  });
});

describe("the record it would write", () => {
  it("carries every registry the animal is papered in", () => {
    const plan = planCatalogImport(montego, [], []);
    const record = catalogRecord(plan.rows[0] as never);

    expect(record.registrations).toEqual([
      { association: "Maine-Anjou", regNumber: "402303" },
      { association: "Chianina", regNumber: "359968" },
    ]);
  });

  it("falls back to the number it was found under", () => {
    const plan = planCatalogImport(cataloged({ name: "PLAIN", regNumber: "1" }), [], []);
    const record = catalogRecord(plan.rows[0] as never);

    expect(record.registrations).toEqual([{ association: "Maine-Anjou", regNumber: "1" }]);
  });

  it("keeps no more papers than a record holds, its own number first", () => {
    const many = Array.from({ length: 12 }, (_, n) => ({
      association: "Angus",
      regNumber: String(1000 + n),
    }));
    const plan = planCatalogImport(
      cataloged({ name: "FAMOUS", association: "Angus", regNumber: "1011", registrations: many }),
      [],
      [],
    );
    const record = catalogRecord(plan.rows[0] as never);

    expect(record.registrations).toHaveLength(8);
    expect(record.registrations?.[0]).toEqual({ association: "Angus", regNumber: "1011" });
  });

  it("says where it came from and which slot it filled", () => {
    const plan = planCatalogImport(montego, above, []);
    const sire = plan.rows.find((row) => row.position === "sire");

    expect(catalogRecord(sire as never).notes).toBe("From the Chianina catalog · sire");
  });
});

describe("joining the copies up", () => {
  it("points at the records this import created", () => {
    const plan = planCatalogImport(montego, above, []);
    const ids = new Map<string, Ulid>([
      [catalogKey("Chianina", "364424"), "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid],
      [catalogKey("Maine-Anjou", "378987"), "01ARZ3NDEKTSV4RRFFQ69G5FB2" as Ulid],
    ]);

    expect(catalogParentPatch(plan.rows[0] as never, ids)).toEqual({
      sire: { kind: "external", id: "01ARZ3NDEKTSV4RRFFQ69G5FB1" },
      dam: { kind: "external", id: "01ARZ3NDEKTSV4RRFFQ69G5FB2" },
    });
  });

  it("leaves out a parent that was not brought across", () => {
    // A reference to an id that was never created breaks the pedigree walk
    // everywhere it is followed. "No sire on file" is at least true.
    const plan = planCatalogImport(montego, above, []);
    const ids = new Map<string, Ulid>([
      [catalogKey("Maine-Anjou", "378987"), "01ARZ3NDEKTSV4RRFFQ69G5FB2" as Ulid],
    ]);

    expect(catalogParentPatch(plan.rows[0] as never, ids)).toEqual({
      dam: { kind: "external", id: "01ARZ3NDEKTSV4RRFFQ69G5FB2" },
    });
  });

  it("never overwrites a parent somebody already put there", () => {
    // The pedigree corrected by hand is worth more than the crawl, and this is
    // the field somebody corrects.
    const plan = planCatalogImport(montego, above, []);
    const ids = new Map<string, Ulid>([
      [catalogKey("Chianina", "364424"), "01ARZ3NDEKTSV4RRFFQ69G5FB1" as Ulid],
      [catalogKey("Maine-Anjou", "378987"), "01ARZ3NDEKTSV4RRFFQ69G5FB2" as Ulid],
    ]);

    const patch = catalogParentPatch(plan.rows[0] as never, ids, {
      sire: { kind: "external", id: "01ARZ3NDEKTSV4RRFFQ69G5FZZ" as Ulid },
    });

    expect(patch).toEqual({ dam: { kind: "external", id: "01ARZ3NDEKTSV4RRFFQ69G5FB2" } });
  });

  it("asks for no write at all when there is nothing to join", () => {
    const plan = planCatalogImport(cataloged({ name: "PLAIN", regNumber: "1" }), [], []);

    expect(catalogParentPatch(plan.rows[0] as never, new Map())).toBeUndefined();
  });
});

/**
 * The trip over the wire (spec §5.2).
 *
 * The catalog is the one screen that reads from a server rather than from
 * the copy on the device, so its records go through JSON — and JSON has no
 * date. What comes out the far side is a string wearing the type of a `Date`:
 * it type-checks everywhere, and the first thing to call a date method on it
 * throws.
 */
describe("an animal that has been through JSON", () => {
  /** Exactly what `fetch` hands back: `JSON.stringify` and straight back in. */
  const overTheWire = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  it("turns its dates back into dates", () => {
    const sent = overTheWire(montego);
    expect(typeof (sent as { dob: unknown }).dob).toBe("string");

    const back = reviveRegistryAnimal(sent);

    expect(back.dob).toBeInstanceOf(Date);
    expect(back.dob?.toISOString()).toBe("2009-06-19T00:00:00.000Z");
  });

  it("leaves a real date alone", () => {
    expect(reviveRegistryAnimal(montego).dob).toEqual(montego.dob);
  });

  it("drops a date it cannot read rather than keeping an invalid one", () => {
    // An Invalid Date passes `instanceof Date` and fails later, somewhere with
    // no clue about where it came from.
    const back = reviveRegistryAnimal({ ...montego, dob: "not a date" as unknown as Date });

    expect(back.dob).toBeUndefined();
  });

  it("plans an import from a record that came over the wire", () => {
    // The bug this is here for: planning reads the birthday to tell one animal
    // from another, and a string cannot answer that. The whole screen failed
    // to open, on every animal with a date on it.
    const plan = planCatalogImport(overTheWire(montego), overTheWire(above), []);

    expect(plan.rows).toHaveLength(1 + above.length);
    expect(plan.rows[0]?.animal.name).toBe("ZNT MONTEGO BAY 901W");
  });

  it("still matches on birthday when nobody revived it", () => {
    // Belt to the braces above. A caller that forgets should get a match that
    // works, not a screen that will not open.
    const onFile = external({
      name: "ZNT MONTEGO BAY 901W",
      regNumber: "999999",
      association: "Shorthorn",
      dob: new Date("2009-06-19T00:00:00Z"),
    });

    const plan = planCatalogImport(overTheWire(montego), [], [onFile]);

    expect(plan.rows[0]?.match?.existingId).toBe(onFile.id);
  });
});
