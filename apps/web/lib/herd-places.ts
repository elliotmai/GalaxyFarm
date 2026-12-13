import {
  isOnFarm,
  isOnProperty,
  type Animal,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";

/**
 * The herd by where it stands (look K3): one group per pen or pasture with
 * somebody in it, the loose ends after them.
 *
 * An animal is in one group, the one she is standing in outdoors. A barn or a
 * stall is hers only when she has no pen or pasture, the same pick the map
 * makes, so a cow never shows twice and the count of tags is the count of head.
 */

export const NO_PLACE = "No pen or pasture";
export const LEFT_THE_FARM = "Left the farm";

export interface PlaceGroup<A> {
  /** The zone's id, or "none" and "left" for the two loose ends. */
  readonly key: string;
  readonly zone?: Zone | undefined;
  readonly title: string;
  readonly animals: readonly A[];
}

/** Where each animal stands now: her outdoor place when she has one, else the barn or stall she is in. */
export function standingZones(
  zones: readonly Zone[],
  assignments: readonly ZoneAssignment[],
): Map<Ulid, Zone> {
  const byId = new Map(zones.map((zone) => [zone.id, zone] as const));
  const standing = new Map<Ulid, Zone>();
  for (const assignment of assignments) {
    if (assignment.periodTo !== undefined || assignment.deletedAt !== undefined) continue;
    const zone = byId.get(assignment.zoneId);
    if (zone === undefined) continue;
    const held = standing.get(assignment.animalId);
    if (held === undefined || (held.indoor && !zone.indoor)) {
      standing.set(assignment.animalId, zone);
    }
  }
  return standing;
}

/** A place by name, with its barn in front when the name alone would not say which: "Barn, Stall 3". */
export function placeTitle(zone: Zone, zones: readonly Zone[]): string {
  const parent =
    zone.parentZoneId === undefined
      ? undefined
      : zones.find((candidate) => candidate.id === zone.parentZoneId);
  if (parent === undefined || parent.type !== "barn") return zone.name;
  return zone.name.toLowerCase().includes(parent.name.toLowerCase())
    ? zone.name
    : `${parent.name}, ${zone.name}`;
}

/**
 * The animals in groups by place, each in the order they came in. Places on
 * the property first by name, then places off it, then whoever is on the farm
 * with no place recorded, then whoever has left.
 */
export function groupByPlace<A extends Pick<Animal, "id" | "status">>(
  animals: readonly A[],
  zones: readonly Zone[],
  assignments: readonly ZoneAssignment[],
): PlaceGroup<A>[] {
  const standing = standingZones(zones, assignments);
  const byZone = new Map<Ulid, A[]>();
  const loose: A[] = [];
  const gone: A[] = [];
  for (const animal of animals) {
    const zone = standing.get(animal.id);
    if (!isOnFarm(animal)) gone.push(animal);
    else if (zone === undefined) loose.push(animal);
    else byZone.set(zone.id, [...(byZone.get(zone.id) ?? []), animal]);
  }

  const groups: PlaceGroup<A>[] = zones
    .filter((zone) => byZone.has(zone.id))
    .sort(
      (left, right) =>
        Number(!isOnProperty(left)) - Number(!isOnProperty(right)) ||
        left.name.localeCompare(right.name, undefined, { numeric: true }),
    )
    .map((zone) => ({
      key: zone.id,
      zone,
      title: placeTitle(zone, zones),
      animals: byZone.get(zone.id) ?? [],
    }));
  if (loose.length > 0) groups.push({ key: "none", title: NO_PLACE, animals: loose });
  if (gone.length > 0) groups.push({ key: "left", title: LEFT_THE_FARM, animals: gone });
  return groups;
}
