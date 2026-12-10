import { isOnFarm, openAssignments, type Animal, type ZoneAssignment } from "@galaxy-farm/core";
import type { Flock } from "@galaxy-farm/module-poultry";

import { slugify } from "@/lib/animal-slug";

/**
 * A flock's address is its id (spec §7 `/admin/chickens/flock/[id]`). Names
 * are never used to build one (Eli, 2026-12-05); an address saved from before
 * that still resolves by name and is reported stale, so the page moves.
 */

const BASE = "/admin/chickens/flock";

type Named = Pick<Flock, "id" | "name">;

/** Where a flock's own page is, for a link. */
export function flockHref(flock: Pick<Flock, "id">): string {
  return `${BASE}/${flock.id}`;
}

export interface FlockResolution<T> {
  readonly flock: T;
  /** True when the URL was anything but the flock's id. */
  readonly stale: boolean;
}

/** Find the flock a URL segment refers to: its id, or an old name address. */
export function resolveFlockSlug<T extends Named>(
  segment: string,
  flocks: readonly T[],
): FlockResolution<T> | undefined {
  const raw = decodeURIComponent(segment);
  const wanted = raw.toLowerCase();
  if (wanted === "") return undefined;

  const byId = flocks.find((flock) => flock.id.toLowerCase() === wanted);
  if (byId !== undefined) return { flock: byId, stale: raw !== byId.id };

  const byName = [...flocks]
    .sort((left, right) => left.id.localeCompare(right.id))
    .find((flock) => slugify(flock.name) === slugify(wanted));
  return byName === undefined ? undefined : { flock: byName, stale: true };
}

/** A bird kept as its own `Animal` record — a named hen, a rooster. */
export function isBird(animal: Pick<Animal, "species">): boolean {
  return animal.species === "chicken" || animal.species === "quail";
}

/**
 * The flock a named bird belongs to: the one kept in the coop she stands in.
 *
 * There is no `flockId` on an animal — §5.4 keeps birds as flocks, and a bird
 * with a record of her own is the exception — so the coop is the link. Only an
 * active flock of the same species claims her, and the earliest wins if two
 * share a coop.
 */
export function flockOfBird<T extends Flock>(
  bird: Pick<Animal, "id" | "species">,
  flocks: readonly T[],
  assignments: readonly ZoneAssignment[],
): T | undefined {
  const zones = new Set(openAssignments(assignments, bird.id).map((entry) => entry.zoneId));
  return [...flocks]
    .sort((left, right) => left.id.localeCompare(right.id))
    .find(
      (flock) =>
        flock.active &&
        flock.species === bird.species &&
        flock.zoneId !== undefined &&
        zones.has(flock.zoneId),
    );
}

/** A named bird's link: her flock's page, or the flock list when she has none. */
export function birdHref(
  bird: Pick<Animal, "id" | "species">,
  flocks: readonly Flock[],
  assignments: readonly ZoneAssignment[],
): string {
  const flock = flockOfBird(bird, flocks, assignments);
  return flock === undefined ? BASE : flockHref(flock);
}

/** The named birds standing in a flock's coop, for its page. */
export function birdsOfFlock<A extends Animal>(
  flock: Flock,
  flocks: readonly Flock[],
  animals: readonly A[],
  assignments: readonly ZoneAssignment[],
): A[] {
  return animals.filter(
    (animal) =>
      isBird(animal) &&
      isOnFarm(animal) &&
      flockOfBird(animal, flocks, assignments)?.id === flock.id,
  );
}
