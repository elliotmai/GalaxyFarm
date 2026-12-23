import {
  encodeUlid,
  livesInHouse,
  moveToZone,
  type Animal,
  type AnimalLabel,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import {
  withCalvesAtFoot,
  type CalvingRecord,
  type CattleProfile,
} from "@galaxy-farm/module-cattle";

/** How she is named in a message: her label, or the word for a cow nobody has named. */
export function namedOr(label: AnimalLabel, animal: Animal, fallback: string): string {
  return animal.ownership === "client" ||
    animal.name !== undefined ||
    animal.tagNumber !== undefined
    ? label(animal)
    : fallback;
}

/** What the writes need: the herd as it stands, and the two ways to write a placement. */
export interface MoveContext {
  readonly propertyId: Ulid;
  readonly animals: readonly Animal[];
  readonly profiles: readonly CattleProfile[];
  readonly calvings: readonly CalvingRecord[];
  readonly assignments: readonly ZoneAssignment[];
  readonly indoorZoneIds: ReadonlySet<Ulid>;
  readonly label: AnimalLabel;
  readonly placements: {
    readonly update: (id: Ulid, patch: Partial<ZoneAssignment>) => Promise<{ ok: boolean }>;
    readonly create: (record: ZoneAssignment) => Promise<{ ok: boolean }>;
  };
}

export interface MoveResult {
  readonly message: string;
  readonly tone: "success" | "info" | "danger";
}

/**
 * Move an animal, as two writes rather than one edit.
 *
 * The open assignment closes and a new one opens, which is what makes "where
 * was she in March" answerable. They are separate patches because a device
 * that syncs the close but not the open must not leave the animal nowhere.
 *
 * Moving a cow brings her unweaned calves (spec §6): they run with her until
 * weaning, so a cow dropped on a new pasture is the pair, not half of it.
 *
 * The one place a move is written, so the map and the Places plan cannot
 * disagree about what a move does.
 */
export async function moveAnimalToZone(
  context: MoveContext,
  animal: Animal,
  zone: Zone,
): Promise<MoveResult> {
  const { animals, profiles, calvings, assignments, indoorZoneIds, placements, propertyId } =
    context;
  const at = new Date();
  const party = withCalvesAtFoot([animal.id], {
    animals,
    profiles,
    calvings,
    assignments,
    indoorZoneIds,
    asOf: at,
  });

  let herMove: { opened: boolean; ok: boolean } = { opened: false, ok: true };
  let calvesMoved = 0;
  for (const member of party) {
    const { closed, opened } = moveToZone(
      assignments,
      {
        id: encodeUlid(at.getTime()) as Ulid,
        propertyId,
        createdAt: at,
        updatedAt: at,
        animalId: member.animalId,
        zoneId: zone.id,
        indoor: zone.indoor,
        at,
        // A pet is in one place at a time (calves at foot are never pets).
        onePlace: member.animalId === animal.id && livesInHouse(animal),
      },
      indoorZoneIds,
    );

    // Side by side: each close is its own record, and an animal holding a
    // stall and a pasture has two to close before the new one may open.
    await Promise.all(
      closed.map((entry) => placements.update(entry.id, { periodTo: entry.periodTo })),
    );

    const ok = opened === undefined ? true : (await placements.create(opened)).ok;
    if (member.withDamId === undefined) herMove = { opened: opened !== undefined, ok };
    else if (opened !== undefined && ok) calvesMoved += 1;
  }

  const withCalves =
    calvesMoved === 0 ? "" : calvesMoved === 1 ? ", with her calf" : `, with ${calvesMoved} calves`;

  if (!herMove.opened) {
    // Already there. Saying so is the honest answer to the gesture that was
    // made; writing a second identical assignment was the old behavior.
    return {
      message: `${namedOr(context.label, animal, "She")} is already in ${zone.name}${withCalves}`,
      tone: "info",
    };
  }
  return herMove.ok
    ? { message: `Moved to ${zone.name}${withCalves}`, tone: "success" }
    : { message: "That move would not save.", tone: "danger" };
}
