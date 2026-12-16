import { ancestorsOf, type Ulid, type Zone, type ZoneType } from "@galaxy-farm/core";
import { centroid, toWorld } from "@galaxy-farm/ui";

/**
 * The farm map, simplified into a bento (Eli, 2026-12-16).
 *
 * An animal's page used to carry a thumbnail of the plan drawn to scale, and
 * at that size a pen was a speck. The bento keeps what a glance needs, which
 * is roughly where her place sits among the others, and drops the rest: every
 * place on the map becomes a tile, the tiles go in rows from north to south
 * and west to east inside a row, and a bigger place gets a wider tile.
 *
 * Only places drawn on the map are tiles, because only those have a where.
 * Areas are left off (they hold the pens and pastures, which are drawn
 * themselves), and so is anything inside a barn: it is in the barn's tile.
 */

/** What stands on the ground and gets a tile of its own. */
const TILE_TYPES: ReadonlySet<ZoneType> = new Set<ZoneType>([
  "pasture",
  "pen",
  "barn",
  "coop",
  "garden_area",
  "working_facility",
]);

export interface BentoTile {
  readonly id: Ulid;
  readonly name: string;
  readonly type: ZoneType;
  /** How much of its row it takes, against the others: 0.6 to 3. */
  readonly weight: number;
  /** The tile she is in. */
  readonly here: boolean;
}

export interface BentoRow {
  readonly tiles: readonly BentoTile[];
  /** How tall the row is against the others: 0.75 to 1.6. */
  readonly weight: number;
}

export interface PlaceBento {
  /** North first, in as few rows as a wide screen needs. */
  readonly rows: readonly BentoRow[];
  /**
   * The same tiles at most four to a row, for a phone: six across a phone
   * leaves every tile too narrow to carry its name.
   */
  readonly narrowRows: readonly BentoRow[];
  /** Her tile: her place, or the barn her stall is in. */
  readonly hereId: Ulid;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** A polygon's area on the flat world map: only ever compared, so the unit does not matter. */
function flatArea(ring: readonly { readonly lat: number; readonly lng: number }[]): number {
  const points = ring.map(toWorld);
  let twice = 0;
  for (let index = 0; index < points.length; index += 1) {
    const here = points[index];
    const next = points[(index + 1) % points.length];
    if (here === undefined || next === undefined) continue;
    twice += here.x * next.y - next.x * here.y;
  }
  return Math.abs(twice) / 2;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** How many rows on a wide screen: one for a handful of places, up to four for a big farm. */
export function rowsFor(count: number): number {
  return clamp(Math.round(Math.sqrt(count / 2.5)), 1, 4);
}

/** How many rows on a phone: four tiles to a row, and never more than five rows. */
export function narrowRowsFor(count: number): number {
  return clamp(Math.ceil(count / 4), 1, 5);
}

/**
 * The bento with `placeId` picked out, or undefined when there is nothing to
 * show: her place is not on the map (or she has none), or the map has only
 * the one place on it.
 */
export function placeBento(
  zones: readonly Zone[],
  placeId: Ulid | undefined,
): PlaceBento | undefined {
  if (placeId === undefined) return undefined;
  const byId = new Map(zones.map((zone) => [zone.id, zone]));

  const isTile = (zone: Zone) =>
    zone.active &&
    TILE_TYPES.has(zone.type) &&
    (zone.boundary?.length ?? 0) >= 3 &&
    // A pen made up inside a barn is in the barn's tile.
    (zone.parentZoneId === undefined || byId.get(zone.parentZoneId)?.type !== "barn");

  const placed = zones.filter(isTile).flatMap((zone) => {
    const middle = centroid(zone.boundary ?? []);
    if (middle === undefined) return [];
    return [{ zone, at: toWorld(middle), area: flatArea(zone.boundary ?? []) }];
  });
  if (placed.length < 2) return undefined;

  const here = [byId.get(placeId), ...ancestorsOf(zones, placeId)].find(
    (zone) => zone !== undefined && placed.some((tile) => tile.zone.id === zone.id),
  );
  if (here === undefined) return undefined;

  // Wider for bigger, but by the square root: a forty-acre pasture beside a
  // calf pen would otherwise leave the pen a sliver.
  const typical = median(placed.map((tile) => tile.area)) || 1;
  const weightOf = (area: number) => clamp(Math.sqrt(area / typical), 0.6, 3);

  // North to south (world y grows southward), cut into rows of near-equal size.
  const northFirst = [...placed].sort((left, right) => left.at.y - right.at.y);
  const cut = (count: number): BentoRow[] => {
    const rows: BentoRow[] = [];
    for (let row = 0; row < count; row += 1) {
      const from = Math.round((row * northFirst.length) / count);
      const to = Math.round(((row + 1) * northFirst.length) / count);
      const tiles = northFirst
        .slice(from, to)
        .sort((left, right) => left.at.x - right.at.x)
        .map((tile): BentoTile => ({
          id: tile.zone.id,
          name: tile.zone.name,
          type: tile.zone.type,
          weight: weightOf(tile.area),
          here: tile.zone.id === here.id,
        }));
      if (tiles.length === 0) continue;
      const mean = tiles.reduce((sum, tile) => sum + tile.weight, 0) / tiles.length;
      rows.push({ tiles, weight: clamp(mean, 0.75, 1.6) });
    }
    return rows;
  };

  return {
    rows: cut(rowsFor(northFirst.length)),
    narrowRows: cut(narrowRowsFor(northFirst.length)),
    hereId: here.id,
  };
}
