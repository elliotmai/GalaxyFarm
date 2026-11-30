import {
  feedingChoreId,
  feedingTripsForDay,
  headsOf,
  isOnFarm,
  isTotal,
  TIMES_OF_DAY,
  type Animal,
  type FeedingPlan,
  type TimeOfDay,
  type Ulid,
} from "@galaxy-farm/core";
import { poundsIn, type FeedType } from "@galaxy-farm/module-feed";

/**
 * The breeding herd in ZNT, as one more feeding plan on this farm.
 *
 * ZNT keeps the client cows that come for a breeding group. They all live in
 * the pasture, and every adult head there gets five pounds of cubes a day. The
 * farm's own cattle are GalaxyFarm animals with plans of their own.
 *
 * So the herd becomes a plan here, built from ZNT's head count and never
 * stored: the pasture zone, the cubes, morning or evening, and five pounds a
 * head as a total. The kernel merges plans that land in the same zone at the
 * same time into one trip, which is exactly the rule wanted: when the farm's
 * cattle in the pasture are fed at the same time, one chore feeds everybody;
 * at a different time, two chores.
 *
 * Ticking that trip records the feeding in ZNT (`znt-store.ts`), which is
 * where the cubes are counted, so the bags on hand go down when the chore is
 * done, from either app.
 */

export const LBS_PER_HEAD = 5;
export const ZNT_PLAN_ID = "znt-herd" as Ulid;

export interface ZntLink {
  readonly zoneId: Ulid;
  readonly feedTypeId: Ulid;
  readonly timeOfDay: TimeOfDay;
}

export interface ZntHerd {
  readonly link?: ZntLink | undefined;
  /** Client cattle on the place for breeding (not ZNT's own). */
  readonly breedingHead: number;
  /** Bags of cubes on hand by ZNT's count. */
  readonly onHandBags: number;
  readonly readAt: string;
}

type Json = Record<string, unknown>;
interface Doc {
  readonly collection: string;
  readonly id: string;
  readonly data: Json;
}

const LBS_PER_BAG = 50;
const bagsOf = (amount: number, unit: unknown): number => {
  switch (unit) {
    case "bags":
      return amount;
    case "buckets":
      return amount / 2;
    case "scoops":
      return amount / 18;
    case "lbs":
    case "lb":
      return amount / LBS_PER_BAG;
    default:
      return amount;
  }
};

export function parseLink(value: unknown): ZntLink | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const { zoneId, feedTypeId, timeOfDay } = value as Json;
  if (typeof zoneId !== "string" || zoneId === "") return undefined;
  if (typeof feedTypeId !== "string" || feedTypeId === "") return undefined;
  if (!(TIMES_OF_DAY as readonly unknown[]).includes(timeOfDay)) return undefined;
  return {
    zoneId: zoneId as Ulid,
    feedTypeId: feedTypeId as Ulid,
    timeOfDay: timeOfDay as TimeOfDay,
  };
}

/** The herd as ZNT records it: client cattle still on the place, and the cubes. */
export function herdFromDocs(docs: readonly Doc[], readAt = new Date()): ZntHerd {
  const of = (collection: string) => docs.filter((doc) => doc.collection === collection);
  const resident = new Set(
    of("groups")
      .filter((g) => g.data["isZNTGroup"] === true)
      .map((g) => g.id),
  );
  const breedingHead = of("cattle").filter(
    ({ data }) =>
      data["archived"] !== true &&
      data["pickedUp"] !== true &&
      !resident.has(String(data["groupId"] ?? "")),
  ).length;
  const bought = of("purchases")
    .filter(({ data }) => data["type"] === "cubes")
    .reduce((sum, { data }) => sum + (Number(data["quantity"]) || 0), 0);
  const fed = of("cubesRecords").reduce(
    (sum, { data }) => sum + bagsOf(Number(data["amount"]) || 0, data["unit"]),
    0,
  );
  const settings = docs.find((doc) => doc.collection === "settings" && doc.id === "galaxyfarm");
  return {
    link: parseLink(settings?.data),
    breedingHead,
    onHandBags: Math.round((bought - fed) * 10) / 10,
    readAt: readAt.toISOString(),
  };
}

/** The herd as a plan for the day sheet, or nothing when there is no link or no cattle. */
export function zntHerdPlan(herd: ZntHerd | undefined, propertyId: Ulid): FeedingPlan | undefined {
  const link = herd?.link;
  if (herd === undefined || link === undefined || herd.breedingHead <= 0) return undefined;
  const epoch = new Date(0);
  return {
    id: ZNT_PLAN_ID,
    propertyId,
    createdAt: epoch,
    updatedAt: epoch,
    name: `Breeding cattle (${herd.breedingHead} head, from ZNT)`,
    species: "cattle",
    animalIds: [],
    flockIds: [],
    portion: "total",
    placeZoneId: link.zoneId,
    lines: [
      {
        feedTypeId: link.feedTypeId,
        amount: { amount: herd.breedingHead * LBS_PER_HEAD, unit: "lb" },
        frequency: "once_daily",
        timeOfDay: link.timeOfDay,
      },
    ],
    active: true,
  };
}

/** The farm's plans with the ZNT herd added, when there is one. */
export function withZntHerd(
  plans: readonly FeedingPlan[],
  herd: ZntHerd | undefined,
  propertyId: Ulid | undefined,
): readonly FeedingPlan[] {
  if (herd === undefined) return plans;
  const plan = zntHerdPlan(herd, propertyId ?? plans[0]?.propertyId ?? ("" as Ulid));
  return plan === undefined ? plans : [...plans, plan];
}

/** Is this chore key the linked trip (the pasture, at the linked time), on any day? */
export function isLinkedTripKey(key: string | undefined, link: ZntLink): boolean {
  return key !== undefined && key.startsWith(`feeding:zone:${link.zoneId}:${link.timeOfDay}:`);
}

export const zntFeedingId = (choreKey: string): string => `gf-${choreKey}`;

/**
 * Pounds of the linked feed that went out on one trip: ZNT's herd plus any of
 * the farm's own plans feeding the same cubes in the same place at the same
 * time. Lines in a measure that cannot become pounds are left out.
 */
export function tripPounds(input: {
  readonly plans: readonly FeedingPlan[];
  readonly herd: ZntHerd;
  readonly feeds: readonly FeedType[];
  readonly animals: readonly Pick<Animal, "id" | "status">[];
  readonly date: Date;
}): { lbs: number; head: number } | undefined {
  const link = input.herd.link;
  if (link === undefined) return undefined;
  const all = withZntHerd(input.plans, input.herd, undefined);
  const trip = feedingTripsForDay(all, input.date).find(
    (candidate) =>
      feedingChoreId(candidate, input.date) ===
      feedingChoreId(
        { place: { kind: "zone", zoneId: link.zoneId }, timeOfDay: link.timeOfDay },
        input.date,
      ),
  );
  if (trip === undefined) return undefined;
  const feed = input.feeds.find((candidate) => candidate.id === link.feedTypeId);
  const onFarm = new Set(
    input.animals.filter((animal) => isOnFarm(animal)).map((animal) => animal.id),
  );

  let lbs = 0;
  let head = 0;
  const counted = new Set<Ulid>();
  for (const { plan, line } of trip.lines) {
    if (line.feedTypeId !== link.feedTypeId) continue;
    const heads = plan.id === ZNT_PLAN_ID ? input.herd.breedingHead : headsOf(plan, onFarm);
    if (!counted.has(plan.id)) {
      counted.add(plan.id);
      head += heads;
    }
    const perFeeding = line.amount.amount * (isTotal(plan) ? 1 : heads);
    const pounds =
      line.amount.unit === "lb"
        ? perFeeding
        : feed === undefined
          ? undefined
          : poundsIn(feed, perFeeding, line.amount.unit);
    if (pounds !== undefined) lbs += pounds;
  }
  return { lbs: Math.round(lbs * 10) / 10, head };
}

/* ------------------------------------------------------------------------
 * The browser's copy: what the last /api/znt said for this property, so the
 * day sheet shows the herd's chore offline and before the fetch returns.
 * Screens read it with `useZntHerd` (`use-znt-herd.ts`), which re-renders
 * them when a new copy arrives. The server never uses this copy.
 * ---------------------------------------------------------------------- */

const STORAGE_KEY = "galaxyfarm.znt-herd";
interface Copy {
  readonly propertyId: string;
  readonly herd: ZntHerd | undefined;
}
let copy: Copy | undefined;
let loaded = false;
const listeners = new Set<() => void>();

function load(): Copy | undefined {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed = raw === null ? undefined : (JSON.parse(raw) as Partial<Copy>);
      copy =
        typeof parsed?.propertyId === "string"
          ? { propertyId: parsed.propertyId, herd: parsed.herd }
          : undefined;
    } catch {
      copy = undefined;
    }
  }
  return copy;
}

/** The last herd this browser heard about for this property, if any. */
export function cachedZntHerd(propertyId: string | undefined): ZntHerd | undefined {
  const current = load();
  return propertyId !== undefined && current?.propertyId === propertyId ? current.herd : undefined;
}

export function rememberZntHerd(propertyId: string, herd: ZntHerd | undefined): void {
  copy = { propertyId, herd };
  loaded = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
    } catch {
      // Private mode: this visit only.
    }
  }
  for (const listener of listeners) listener();
}

export function subscribeZntHerd(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    // crud-guard: allow-unconfirmed — drops an in-memory listener, nothing persisted.
    listeners.delete(listener);
  };
}
