import {
  isOnFarm,
  occupantsOf,
  type Animal,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import { penAssignments } from "@galaxy-farm/module-pets";
import type { StatusKind } from "@galaxy-farm/ui";

import type { FeedRoomTime } from "@/lib/feed-room";

/**
 * The one line a kiosk board tile shows on the picker (`KioskHome`), derived
 * from this device's own store so the picker answers "is there anything to do?"
 * before a tap. Pure, so the rules are pinned by a test rather than by a screen.
 */
export interface BoardStatus {
  readonly kind: StatusKind;
  readonly text: string;
}

/**
 * The Pen Board's tile line: how many active pens hold an animal today. Pens
 * hold stock only (`penAssignments`), and an animal that has left the farm is
 * not counted, the same rules the board itself uses.
 */
export function penStatus({
  zones,
  assignments,
  animals,
  now,
}: {
  readonly zones: readonly Zone[];
  readonly assignments: readonly ZoneAssignment[];
  readonly animals: readonly Animal[];
  readonly now: Date;
}): BoardStatus | undefined {
  const active = zones.filter((zone) => zone.active);
  if (active.length === 0) return undefined;
  const placements = penAssignments(assignments, animals);
  const byId = new Map<Ulid, Animal>(animals.map((animal) => [animal.id, animal]));
  const occupied = active.filter((zone) =>
    occupantsOf(placements, zone.id, now).some((id) => {
      const animal = byId.get(id);
      return animal !== undefined && isOnFarm(animal);
    }),
  ).length;
  return { kind: "info", text: `${occupied} of ${active.length} pens in use` };
}

/**
 * The Feed Room's tile line: the feeding stops still to do today, the same
 * count the board's own header gives. Nothing when no plan feeds today.
 */
export function feedStatus(times: readonly FeedRoomTime[]): BoardStatus | undefined {
  const stops = times.flatMap((time) => time.stops);
  if (stops.length === 0) return undefined;
  const left = stops.filter((stop) => !stop.done).length;
  return left === 0
    ? { kind: "done", text: "Everyone is fed" }
    : { kind: "due", text: `${left} of ${stops.length} to feed` };
}
