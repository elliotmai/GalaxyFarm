import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Ulid, Zone } from "@galaxy-farm/core";

import { WhereBlock } from "../app/(admin)/_components/animal-page.js";
import { narrowRowsFor, placeBento, rowsFor } from "../lib/place-bento.js";

/**
 * The farm map on an animal's page, as a bento (Eli, 2026-12-16): a tile per
 * place on the map, north at the top, west on the left, bigger places wider,
 * and her place filled in.
 */

const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5Z${String(n).padStart(2, "0")}` as Ulid;

/** A square place of `size` degrees with its north-west corner at lat, lng. */
function place(
  n: number,
  name: string,
  lat: number,
  lng: number,
  size = 0.001,
  extra: Partial<Zone> = {},
): Zone {
  return {
    id: id(n),
    name,
    type: "pasture",
    indoor: false,
    active: true,
    resting: false,
    baselineSafetyLevel: 1,
    waterSourceIds: [],
    boundary: [
      { lat, lng },
      { lat, lng: lng + size },
      { lat: lat - size, lng: lng + size },
      { lat: lat - size, lng },
    ],
    ...extra,
  } as unknown as Zone;
}

const FARM = [
  place(1, "North West", 40.01, -96.01),
  place(2, "North East", 40.01, -96.0, 0.003),
  place(3, "South West", 40.0, -96.01),
  place(4, "South East", 40.0, -96.0),
  place(5, "Pen 1", 40.0, -96.005, 0.0003, { type: "pen" }),
  place(6, "Main Barn", 40.005, -96.005, 0.0005, { type: "barn", indoor: true }),
  {
    ...place(7, "Stall 2", 0, 0),
    type: "stall",
    boundary: undefined,
    parentZoneId: id(6),
  } as unknown as Zone,
  place(8, "North End", 40.02, -96.02, 0.05, { type: "area" }),
  place(9, "Randy's", 41, -97, 0.001, { type: "off_site" }),
  { ...place(10, "Not drawn", 0, 0), boundary: undefined } as unknown as Zone,
];

const names = (bento: ReturnType<typeof placeBento>) =>
  bento?.rows.map((row) => row.tiles.map((tile) => tile.name));

describe("placeBento", () => {
  it("lays the drawn places out north to south, west to east", () => {
    const bento = placeBento(FARM, id(1));
    expect(names(bento)).toEqual([
      ["North West", "Main Barn", "North East"],
      ["South West", "Pen 1", "South East"],
    ]);
  });

  it("leaves off areas, off-site places, stalls and places with no outline", () => {
    const all = names(placeBento(FARM, id(1)))?.flat() ?? [];
    expect(all).not.toContain("North End");
    expect(all).not.toContain("Randy's");
    expect(all).not.toContain("Stall 2");
    expect(all).not.toContain("Not drawn");
  });

  it("makes a bigger place wider, but never a sliver of a pen", () => {
    const tiles = placeBento(FARM, id(1))?.rows.flatMap((row) => row.tiles) ?? [];
    const weight = (name: string) => tiles.find((tile) => tile.name === name)?.weight ?? 0;
    expect(weight("North East")).toBeGreaterThan(weight("North West"));
    expect(weight("Pen 1")).toBeGreaterThanOrEqual(0.6);
  });

  it("picks out the barn for a cow in one of its stalls", () => {
    const bento = placeBento(FARM, id(7));
    expect(bento?.hereId).toBe(id(6));
    const here = bento?.rows.flatMap((row) => row.tiles).filter((tile) => tile.here);
    expect(here?.map((tile) => tile.name)).toEqual(["Main Barn"]);
  });

  it("shows nothing for no place, a place off the map, or a map of one", () => {
    expect(placeBento(FARM, undefined)).toBeUndefined();
    expect(placeBento(FARM, id(10))).toBeUndefined();
    expect(placeBento(FARM, id(9))).toBeUndefined();
    expect(placeBento([place(1, "Only", 40, -96)], id(1))).toBeUndefined();
  });

  it("uses more rows for a bigger farm", () => {
    expect(rowsFor(4)).toBe(1);
    expect(rowsFor(10)).toBe(2);
    expect(rowsFor(25)).toBe(3);
    expect(rowsFor(80)).toBe(4);
  });

  it("puts at most four to a row on a phone", () => {
    expect(narrowRowsFor(4)).toBe(1);
    expect(narrowRowsFor(12)).toBe(3);
    expect(narrowRowsFor(80)).toBe(5);
    const narrow = placeBento(FARM, id(1))?.narrowRows.map((row) =>
      row.tiles.map((tile) => tile.name),
    );
    expect(narrow).toEqual([
      ["North West", "Main Barn", "North East"],
      ["South West", "Pen 1", "South East"],
    ]);
  });
});

describe("the where block", () => {
  it("draws the bento under her place, linked to the farm map", () => {
    const { container } = render(
      <WhereBlock
        they={{ subject: "She", object: "her", possessive: "Her" }}
        zones={FARM}
        zone={FARM[3]}
        label="South East"
        now={new Date("2026-12-16")}
        moveHref="/admin/log?kind=move"
      />,
    );
    const where = container.querySelector("[data-animal-where]") as HTMLElement;
    const map = within(where).getByRole("link", { name: "Show where she is on the farm map" });
    expect(map.getAttribute("href")).toBe(`/admin/farm#place=${id(4)}`);
    expect(map.querySelector("[data-here]")?.textContent).toBe("South East");
    // One layout for a phone and one for a wide screen, each with every place.
    const layouts = map.querySelectorAll("[data-place-bento]");
    expect(layouts).toHaveLength(2);
    for (const layout of layouts)
      expect(layout.querySelectorAll("[data-bento-tile]")).toHaveLength(6);
  });

  it("draws no bento for a pet in the house", () => {
    const { container } = render(
      <WhereBlock
        they={{ subject: "He", object: "him", possessive: "His" }}
        zones={FARM}
        zone={undefined}
        label=""
        now={new Date("2026-12-16")}
        noneLabel="The house"
      />,
    );
    expect(container.querySelector("[data-place-bento]")).toBeNull();
  });
});
