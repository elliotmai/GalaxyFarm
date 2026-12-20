import type { Animal, Ulid } from "@galaxy-farm/core";
import { isPet } from "@galaxy-farm/module-pets";

/**
 * The bit of the URL that names an animal: her id, and nothing else.
 *
 * Names and tags are never used to build an address (Eli, 2026-12-05): they
 * repeat across owners, get corrected, and collide with section routes. The
 * word slugs below survive only so that an address saved before that still
 * opens the right page, which then moves to the id.
 */

/** What a slug is allowed to contain: lowercase, digits, and single dashes. */
export function slugify(value: string): string {
  return (
    value
      .normalize("NFKD")
      // Strip accents rather than percent-encoding them into an unreadable URL.
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  );
}

export interface Sluggable {
  readonly id: Ulid;
  readonly tagNumber?: string | undefined;
  readonly name?: string | undefined;
  readonly ownership?: Animal["ownership"] | undefined;
}

/**
 * The end of a customer's cow's address: four characters of her id.
 *
 * Every owner numbers their own cattle, so "52" is Haney 52, Waller 52 and our
 * own 52 at once (Eli, 2026-12-01). A bare tag sent every one of them to the
 * oldest cow with that number, so opening a customer's cow could show, and
 * edit, somebody else's. Our own cattle keep the bare tag.
 */
function herdSuffix(animal: Sluggable): string {
  return animal.ownership === "client" ? `-${animal.id.slice(-4).toLowerCase()}` : "";
}

/**
 * The address an animal had before addresses were ids: tag, then
 * registration, then name. Only for reading old links; never build one.
 */
function legacySlug(
  animal: Sluggable,
  registrationNumber?: string,
  reserved: ReadonlySet<string> = NOTHING_RESERVED,
): string {
  const candidates = [animal.tagNumber, registrationNumber, animal.name];
  for (const candidate of candidates) {
    if (candidate === undefined) continue;
    const slug = slugify(candidate);
    if (slug === "") continue;
    // A horse called "Herd" would be `/admin/horses/herd`, which is the herd
    // list: Next serves a fixed segment before a dynamic one, so the page for
    // her would never be reached. Such a name keeps its word and gains one.
    const suffix = herdSuffix(animal);
    if (suffix !== "") return `${slug}${suffix}`;
    return reserved.has(slug) ? `${slug}-${RESERVED_SUFFIX}` : slug;
  }

  return animal.id.toLowerCase();
}

const NOTHING_RESERVED: ReadonlySet<string> = new Set();

/** What a slug that collides with a section route gets on the end. */
const RESERVED_SUFFIX = "animal";

export interface SlugResolution<T> {
  readonly animal: T;
  /** True when the URL used a slug this animal no longer answers to. */
  readonly stale: boolean;
}

/**
 * Find the animal a URL segment refers to.
 *
 * The id is the address. Anything else is an old link: its former slug, then
 * its tag, name or registration, reported as stale so the page moves to the id.
 *
 * Ambiguity in an old link resolves to the earliest-created match.
 */
export function resolveAnimalSlug<T extends Sluggable>(
  segment: string,
  animals: readonly T[],
  registrationFor: (animal: T) => string | undefined = () => undefined,
  reserved: ReadonlySet<string> = NOTHING_RESERVED,
): SlugResolution<T> | undefined {
  const raw = decodeURIComponent(segment);
  const wanted = slugify(raw);
  if (wanted === "") return undefined;

  const byCreation = [...animals].sort((left, right) => left.id.localeCompare(right.id));

  const byId = byCreation.find((animal) => animal.id.toLowerCase() === wanted);
  if (byId !== undefined) return { animal: byId, stale: raw !== byId.id };

  const matches = (value: string | undefined) => value !== undefined && slugify(value) === wanted;
  const old =
    byCreation.find((animal) => legacySlug(animal, registrationFor(animal), reserved) === wanted) ??
    byCreation.find((animal) => matches(animal.tagNumber)) ??
    byCreation.find((animal) => matches(animal.name)) ??
    byCreation.find((animal) => matches(registrationFor(animal)));
  return old === undefined ? undefined : { animal: old, stale: true };
}

/** Where a cow lives, for a link: `/admin/cattle/<id>`. */
export function animalHref(animal: Pick<Animal, "id">): string {
  return `/admin/cattle/${animal.id}`;
}

/**
 * The fixed routes beside each species' record pages (spec §7).
 *
 * A record page is `/admin/<species>/<slug>`, and its section's own views sit
 * at the same depth. Next resolves a fixed segment first, so a horse whose slug
 * were `pens` would open the pens board instead of her page. These are the
 * words a slug must step around; `tests/animal-slug.test.ts` checks them
 * against the folders on disk, so a new view cannot be added without them.
 *
 * Cattle steps around its own views the same way. Only a cow whose slug *was*
 * one of these words moves — and her old address opened the view instead of
 * her, so no bookmark that worked stops working.
 */
export const CATTLE_SECTION_SEGMENTS: ReadonlySet<string> = new Set([
  "ancestors",
  "breeding",
  "calving",
  "candidates",
  "catalog",
  "feed",
  "pens",
  "group",
  "prospects",
  "health",
  "invoices",
  "risks",
  "roadmap",
  "sales",
  "supplies",
  "weights",
]);

export const HORSE_SECTION_SEGMENTS: ReadonlySet<string> = new Set([
  "pens",
  "feeding",
  "breeding",
  "roadmap",
  "candidates",
]);

/** The species pages under `/admin/pets/` — a dog called "Cats" steps around one. */
export const PET_SECTION_SEGMENTS: ReadonlySet<string> = new Set(["cats", "dogs", "reptiles"]);

/** Where a dog or a cat lives, for a link: `/admin/pets/<id>`. */
export function petHref(animal: Pick<Animal, "id">): string {
  return `/admin/pets/${animal.id}`;
}

/** Where a horse lives, for a link: `/admin/horses/<id>`. */
export function horseHref(animal: Pick<Animal, "id">): string {
  return `/admin/horses/${animal.id}`;
}

/** Narrowing helper for the display name, so a card never renders "undefined". */
/**
 * An animal's own page, whatever she is: the same address the Animals list
 * opens. A bird kept by name goes to the flocks, since which flock is hers
 * needs her placement.
 */
export function animalPage(animal: Animal): string {
  if (animal.species === "cattle") return animalHref(animal);
  if (animal.species === "horse") return horseHref(animal);
  if (isPet(animal)) return petHref(animal);
  return "/admin/chickens/flock";
}

export function animalTitle(animal: Pick<Animal, "name" | "tagNumber">): string {
  if (animal.name !== undefined && animal.name !== "") return animal.name;
  if (animal.tagNumber !== undefined && animal.tagNumber !== "") return `Tag ${animal.tagNumber}`;
  return "Unnamed";
}
