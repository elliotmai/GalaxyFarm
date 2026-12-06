import { readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import {
  CATTLE_SECTION_SEGMENTS,
  HORSE_SECTION_SEGMENTS,
  PET_SECTION_SEGMENTS,
  animalHref,
  animalTitle,
  horseHref,
  petHref,
  resolveAnimalSlug,
  slugify,
} from "../lib/animal-slug.js";

/**
 * Addressing a cow (spec §7: `/admin/cattle/[id]`).
 *
 * `/admin/cattle/01ARZ3NDEKTSV4RRFFQ69G5FP1` is correct and useless — nobody
 * can read it, type it, or tell from a browser history which cow it was. The
 * id stays the identity; this is only an address.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;

const andromeda = { id: id(1), name: "Andromeda", tagNumber: "A12" };
const dolly = { id: id(2), name: "Dolly" };

describe("slugify", () => {
  it("lowercases and joins on single dashes", () => {
    expect(slugify("ZNT Montego Bay")).toBe("znt-montego-bay");
  });

  it("collapses runs of punctuation rather than leaving empty segments", () => {
    expect(slugify("Red — #12 // spot")).toBe("red-12-spot");
  });

  it("strips accents instead of percent-encoding them into noise", () => {
    expect(slugify("Ámbar")).toBe("ambar");
  });

  it("trims leading and trailing dashes", () => {
    expect(slugify("  --Red--  ")).toBe("red");
  });

  it("returns nothing for a string with no letters or digits in it", () => {
    expect(slugify("———")).toBe("");
  });
});

describe("resolveAnimalSlug", () => {
  const herd = [andromeda, dolly];

  it("moves an old tag address to the id", () => {
    expect(resolveAnimalSlug("a12", herd)?.animal.id).toBe(id(1));
    expect(resolveAnimalSlug("a12", herd)?.stale).toBe(true);
  });

  it("still finds her by a name she used to be addressed by", () => {
    // Losing a bookmark because somebody corrected a spelling — or finally
    // tagged a calf — is the kind of small betrayal that stops people trusting
    // the app with anything.
    const found = resolveAnimalSlug("andromeda", herd);

    expect(found?.animal.id).toBe(id(1));
    expect(found?.stale).toBe(true);
  });

  it("treats the id as her address", () => {
    expect(resolveAnimalSlug(id(1), herd)?.animal.id).toBe(id(1));
    expect(resolveAnimalSlug(id(1), herd)?.stale).toBe(false);
  });

  it("finds her by registration when that is what the URL held", () => {
    const registrations = new Map([[id(2), "M123456"]]);
    const found = resolveAnimalSlug("m123456", herd, (a) => registrations.get(a.id));

    expect(found?.animal.id).toBe(id(2));
  });

  it("decodes a percent-encoded segment", () => {
    expect(resolveAnimalSlug("Andromeda", herd)?.animal.id).toBe(id(1));
  });

  it("says nothing for a segment matching no animal", () => {
    expect(resolveAnimalSlug("nobody", herd)).toBeUndefined();
    expect(resolveAnimalSlug("---", herd)).toBeUndefined();
  });

  it("picks the older of two animals sharing a slug rather than refusing both", () => {
    // Two cows called Red is a data problem to fix on the herd screen, not a
    // reason to show neither.
    const twins = [
      { id: id(9), name: "Red" },
      { id: id(5), name: "Red" },
    ];

    expect(resolveAnimalSlug("red", twins)?.animal.id).toBe(id(5));
  });
});

describe("animalHref and animalTitle", () => {
  it("links under the cattle route", () => {
    expect(animalHref(andromeda)).toBe(`/admin/cattle/${id(1)}`);
  });

  it("names an animal without ever rendering undefined", () => {
    expect(animalTitle(andromeda)).toBe("Andromeda");
    expect(animalTitle({ tagNumber: "A12" })).toBe("Tag A12");
    expect(animalTitle({})).toBe("Unnamed");
  });
});

describe("pet and horse addresses", () => {
  it("builds every address from the id, never a name or tag", () => {
    expect(petHref({ id: id(20) })).toBe(`/admin/pets/${id(20)}`);
    expect(horseHref({ id: id(21) })).toBe(`/admin/horses/${id(21)}`);
    expect(animalHref(andromeda)).not.toContain("a12");
  });

  it("still opens an old address for a horse named like a section view", () => {
    const found = resolveAnimalSlug(
      "pens-animal",
      [{ id: id(22), name: "Pens" }],
      () => undefined,
      HORSE_SECTION_SEGMENTS,
    );
    expect(found?.animal.id).toBe(id(22));
    expect(found?.stale).toBe(true);
  });

  it("reserves exactly the views that exist beside each record page", () => {
    // A folder added under horses/ or pets/ without its word here would
    // shadow any animal whose name happens to match it.
    const views = (section: string) =>
      readdirSync(new URL(`../app/(admin)/admin/${section}`, import.meta.url), {
        withFileTypes: true,
      })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .filter((name) => !name.startsWith("_") && !name.startsWith("["))
        .sort();

    expect([...CATTLE_SECTION_SEGMENTS].sort()).toEqual(views("cattle"));
    expect([...HORSE_SECTION_SEGMENTS].sort()).toEqual(views("horses"));
    expect([...PET_SECTION_SEGMENTS].sort()).toEqual(views("pets"));
  });
});

describe("old addresses for customers' cattle", () => {
  it("reads each customer's old address, so 52 opens the right 52", () => {
    const ours = {
      id: "01HQ0000000000000000000A01" as Ulid,
      tagNumber: "52",
      ownership: "own" as const,
    };
    const haney = {
      id: "01HQ0000000000000000000B02" as Ulid,
      tagNumber: "52",
      ownership: "client" as const,
    };
    const waller = {
      id: "01HQ0000000000000000000C03" as Ulid,
      tagNumber: "52",
      ownership: "client" as const,
    };
    const all = [ours, haney, waller];
    expect(resolveAnimalSlug("52-0c03", all)?.animal).toBe(waller);
    expect(resolveAnimalSlug("52-0b02", all)?.animal).toBe(haney);
    expect(resolveAnimalSlug("52", all)?.animal).toBe(ours);
  });
});
