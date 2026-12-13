import {
  encodeUlid,
  isOnFarm,
  ownedName,
  type Contact,
  type FeedingPlan,
  type Ulid,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  animalsUnderWithdrawal,
  formatInches,
  tankContents,
  tankKey,
  tankReadingSchema,
  tankStates,
  type TankAlert,
  type TankReading,
} from "@galaxy-farm/module-cattle";
import {
  feedConsumptionSchema,
  type FeedConsumption,
  type FeedPurchase,
  type FeedType,
} from "@galaxy-farm/module-feed";
import { awayWindow, currentTrip, type Trip } from "@galaxy-farm/module-housesitting";
import type { Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import {
  boardChores,
  onWallClock,
  resolveTimeZone,
  todaySheet,
  wallClock,
  type BoardChore,
} from "@/lib/board-api";
import { tickSheetChore } from "@/lib/board-store";
import { ownerNamesOf } from "@/lib/cattle-names";
import { database } from "@/lib/credential-store";
import { dueLine, farmDueList, tankRule } from "@/lib/due-list";
import { feedShelf, type FeedShelfLine } from "@/lib/feed-shelf";
import { loadDueSources } from "@/lib/reminder-job";
import { tombstoned, writeRecords } from "@/lib/server-write";
import { sitterView } from "@/lib/sitter-store";
import { propertyFor } from "@/lib/weather-service";

/**
 * The old hand's Simple view (design requirements 2026-12-10, section 1 and
 * build step 1b): the three jobs he does here beside the breeding itself.
 * Feed on the shelf with a count, the sitter's list while somebody is away,
 * the tank's level, and the rows his notices are about.
 *
 * Read on the server each time, like the rest of his page, so his phone holds
 * none of the farm. Every write is checked here against the farm's own
 * records, whatever the browser sent.
 */

export interface SimpleDue {
  readonly id: string;
  readonly title: string;
  readonly line: string;
  readonly urgent: boolean;
  /** About the semen tank: the row offers the reading that answers it. */
  readonly tank: boolean;
}

/** An animal that cannot be sold or hauled yet, and until when. */
export interface SimpleHold {
  readonly animalId: Ulid;
  readonly label: string;
  readonly clearsOn: Date;
  readonly product?: string | undefined;
}

export interface SimpleTank {
  /** `tankKey` of its name: what a reading is filed under. */
  readonly key: string;
  readonly name: string;
  /** "6.5 in", from the last reading; unset when it has never been read. */
  readonly level?: string | undefined;
  readonly readOn?: Date | undefined;
  readonly alert?: TankAlert | undefined;
  /** "42 straws from 5 sires, in canisters 1 and 2". */
  readonly contents: string;
}

export interface SimpleSitter {
  /** Who is gone, as the trip says it. */
  readonly away: string;
  readonly backOn: Date;
  readonly chores: readonly BoardChore[];
}

export interface SimpleView {
  readonly feed: readonly FeedShelfLine[];
  readonly due: readonly SimpleDue[];
  readonly holds: readonly SimpleHold[];
  readonly tanks: readonly SimpleTank[];
  /** Set only while somebody is away today. */
  readonly sitter?: SimpleSitter | undefined;
}

export const EMPTY_SIMPLE_VIEW: SimpleView = { feed: [], due: [], holds: [], tanks: [] };

/** The trip somebody is away on today, by the farm's own calendar. */
function awayTrip(trips: readonly Trip[], now: Date, timeZone: string): Trip | undefined {
  const wallNow = wallClock(now, timeZone);
  const trip = currentTrip(onWallClock(trips, timeZone), wallNow);
  if (trip === undefined || awayWindow(trip, wallNow).status !== "away") return undefined;
  // The stored row, with its real instants, for the browser to show.
  return trips.find((candidate) => candidate.id === trip.id);
}

/** What the shelf reads of the sitter's book, when the rest of it is not wanted. */
async function shelfBook(propertyId: Ulid, db: Database) {
  const query = { propertyId };
  const [feeds, plans, flocks, flockAdjustments] = await Promise.all([
    repositoryFor<FeedType>(db, "feedTypes").list(query),
    repositoryFor<FeedingPlan>(db, "feedingPlans").list(query),
    repositoryFor<Flock>(db, "flocks").list(query),
    repositoryFor<FlockAdjustment>(db, "flockAdjustments").list(query),
  ]);
  return { feeds, plans, flocks, flockAdjustments, view: undefined };
}

export async function simpleView(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<SimpleView> {
  const query = { propertyId };
  const property = await propertyFor(propertyId, db);
  const timeZone = resolveTimeZone(property?.timezone);
  const watchSettings = property?.watchSettings;

  const [sources, purchases, consumption, trips, contacts] = await Promise.all([
    loadDueSources(db, propertyId, watchSettings),
    repositoryFor<FeedPurchase>(db, "feedPurchases").list(query),
    repositoryFor<FeedConsumption>(db, "feedConsumption").list(query),
    repositoryFor<Trip>(db, "trips").list(query),
    repositoryFor<Contact>(db, "contacts").list(query),
  ]);
  const animals = sources.animals ?? [];

  // The sitter's whole book is a dozen reads on the one connection this page
  // shares with the breeding board, so it is opened only while somebody is
  // away. Any other day the shelf needs four tables of it.
  const trip = awayTrip(trips, now, timeZone);
  const book =
    trip === undefined
      ? await shelfBook(propertyId, db)
      : await sitterView(propertyId, db).then((view) => ({ ...view, view }));

  const holds = animalsUnderWithdrawal(sources.health ?? [], now).flatMap((hold): SimpleHold[] => {
    const animal = animals.find((candidate) => candidate.id === hold.animalId);
    // One that has left the place is not his to hold back.
    if (animal === undefined || !isOnFarm(animal)) return [];
    const owner = contacts.find((contact) => contact.id === animal.ownerId);
    return [
      {
        animalId: animal.id,
        label: ownedName(animal, owner === undefined ? undefined : ownerNamesOf(owner)),
        clearsOn: hold.clearsOn,
        ...(hold.product === undefined ? {} : { product: hold.product }),
      },
    ];
  });

  // His rows only: what `DUE_RULES` sends to the breeder's ntfy topic, so a
  // notice on his phone has a row to land on.
  const due = farmDueList(sources, now, { wall: (instant) => wallClock(instant, timeZone) })
    .filter((item) => item.audience.includes("breeder"))
    .map((item) => ({
      id: item.id,
      title: item.title,
      line: dueLine(item),
      urgent: item.urgent,
      tank: item.kind === "tank_check" || item.kind === "tank_alert",
    }));

  const tanks = tankStates(
    sources.tankReadings ?? [],
    sources.semen ?? [],
    tankRule(watchSettings),
  ).map((state): SimpleTank => ({
    key: tankKey(state.tank),
    name: state.name,
    ...(state.latest === undefined
      ? {}
      : { level: formatInches(state.latest.inches), readOn: state.latest.readOn }),
    ...(state.alert === undefined ? {} : { alert: state.alert }),
    contents: tankContents(state),
  }));

  const sheet =
    book.view === undefined ? undefined : todaySheet({ propertyId, ...book.view }, now, timeZone);

  return {
    feed: feedShelf({
      feeds: book.feeds,
      purchases,
      consumption,
      plans: book.plans,
      animals,
      flocks: book.flocks,
      flockAdjustments: book.flockAdjustments,
      now,
    }),
    due,
    holds,
    tanks,
    ...(trip === undefined || sheet === undefined
      ? {}
      : {
          sitter: {
            away: trip.whoIsAway,
            backOn: trip.endDate,
            chores: boardChores(sheet.entries, sheet.cattleKeys),
          },
        }),
  };
}

/* ------------------------------------------------------------------------
 * What he writes
 * ---------------------------------------------------------------------- */

export type SimpleOutcome =
  { readonly ok: true; readonly id?: Ulid } | { readonly ok: false; readonly reason: string };

interface Writer {
  readonly propertyId: Ulid;
  readonly deviceId: string;
}

const COUNT_NOTE = "Counted on the simple view";

/** No shed here holds more of anything than this; a slip of the thumb does. */
export const MAX_FEED_COUNT = 100_000;

/**
 * A count of one feed: what is on the shelf right now.
 *
 * A count replaces everything before it (`onHand` in the feed module), so a
 * wrong one is put right by counting again. Zero is a real count.
 */
export async function countFeed(
  input: Writer & { readonly feedTypeId: Ulid; readonly quantity: number },
  now: Date,
  db: Database = database(),
): Promise<SimpleOutcome> {
  if (!Number.isFinite(input.quantity) || input.quantity < 0) {
    return { ok: false, reason: "Enter how many are there now, zero or more, like 12." };
  }
  if (input.quantity > MAX_FEED_COUNT) {
    return {
      ok: false,
      reason: "That is more than a shelf holds. Check the number and enter it again.",
    };
  }
  const feed = await repositoryFor<FeedType>(db, "feedTypes").findById(input.feedTypeId);
  if (
    feed === undefined ||
    feed.propertyId !== input.propertyId ||
    feed.deletedAt !== undefined ||
    !feed.active
  ) {
    return { ok: false, reason: "That feed is not on the shelf any more." };
  }
  const record = {
    id: encodeUlid(now.getTime()),
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    feedTypeId: feed.id,
    quantity: Math.round(input.quantity * 10) / 10,
    kind: "correction" as const,
    usedOn: now,
    notes: COUNT_NOTE,
  };
  if (!feedConsumptionSchema.safeParse(record).success) {
    return { ok: false, reason: "That count could not be saved. Enter it again." };
  }
  const outcome = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [{ entity: "feedConsumption", operation: "create", recordId: record.id, after: record }],
    now,
  );
  return outcome.ok ? { ok: true, id: record.id } : { ok: false, reason: outcome.error };
}

/**
 * A reading off the tank's dipstick, for a tank that holds straws.
 *
 * The tank is found from the straws, as the tank screen finds it, so a reading
 * cannot be filed under a tank that does not exist.
 */
export async function readTank(
  input: Writer & {
    readonly tank: string;
    readonly inches: number;
    readonly frost: boolean;
    readonly readBy?: string | undefined;
  },
  now: Date,
  db: Database = database(),
): Promise<SimpleOutcome> {
  const property = await propertyFor(input.propertyId, db);
  const sources = await loadDueSources(db, input.propertyId, property?.watchSettings);
  const state = tankStates(
    sources.tankReadings ?? [],
    sources.semen ?? [],
    tankRule(property?.watchSettings),
  ).find((candidate) => tankKey(candidate.tank) === input.tank);
  if (state === undefined) return { ok: false, reason: "That tank holds no straws now." };

  const record = {
    id: encodeUlid(now.getTime()),
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    ...(state.tank === undefined ? {} : { tank: state.tank }),
    readOn: now,
    inches: input.inches,
    frost: input.frost,
    source: "hand" as const,
    ...(input.readBy === undefined ? {} : { readBy: input.readBy.slice(0, 80) }),
  };
  const parsed = tankReadingSchema.safeParse(record);
  if (!parsed.success) {
    return {
      ok: false,
      reason: parsed.error.issues[0]?.message ?? "Enter the depth in inches, like 6.5",
    };
  }
  const outcome = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [{ entity: "tankReadings", operation: "create", recordId: record.id, after: record }],
    now,
  );
  return outcome.ok ? { ok: true, id: record.id } : { ok: false, reason: outcome.error };
}

/** How long a count or a reading entered here can be taken back here. */
const TAKE_BACK_MS = 10 * 60_000;

/**
 * The Undo behind a count (decision 99): only a count this view wrote, and
 * only for a few minutes. After that the Feed screen is where it is changed.
 */
export async function takeBackCount(
  input: Writer & { readonly id: Ulid },
  now: Date,
  db: Database = database(),
): Promise<SimpleOutcome> {
  const count = await repositoryFor<FeedConsumption>(db, "feedConsumption").findById(input.id);
  if (
    count === undefined ||
    count.propertyId !== input.propertyId ||
    count.notes !== COUNT_NOTE ||
    now.getTime() - new Date(count.usedOn).getTime() > TAKE_BACK_MS
  ) {
    return { ok: false, reason: "That count can only be changed on the Feed screen now." };
  }
  // Already taken back (a second tap): the same answer as the first.
  if (count.deletedAt !== undefined) return { ok: true, id: count.id };
  const outcome = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [
      {
        entity: "feedConsumption",
        operation: "delete",
        recordId: count.id,
        before: count,
        after: tombstoned(count, input.deviceId, "Taken back on the simple view", now),
      },
    ],
    now,
  );
  return outcome.ok ? { ok: true, id: count.id } : { ok: false, reason: outcome.error };
}

/**
 * The Undo behind a tank reading: only one read by hand, typed in a few
 * minutes ago. The window runs from when it was typed, not from the time it
 * says it was read, which the tank screen sets to noon of a chosen day.
 */
export async function takeBackReading(
  input: Writer & { readonly id: Ulid },
  now: Date,
  db: Database = database(),
): Promise<SimpleOutcome> {
  const reading = await repositoryFor<TankReading>(db, "tankReadings").findById(input.id);
  if (
    reading === undefined ||
    reading.propertyId !== input.propertyId ||
    reading.source !== "hand" ||
    now.getTime() - new Date(reading.createdAt).getTime() > TAKE_BACK_MS
  ) {
    return { ok: false, reason: "That reading can only be changed on the tank screen now." };
  }
  if (reading.deletedAt !== undefined) return { ok: true, id: reading.id };
  const outcome = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [
      {
        entity: "tankReadings",
        operation: "delete",
        recordId: reading.id,
        before: reading,
        after: tombstoned(reading, input.deviceId, "Taken back on the simple view", now),
      },
    ],
    now,
  );
  return outcome.ok ? { ok: true, id: reading.id } : { ok: false, reason: outcome.error };
}

/**
 * Tick a chore on the sitter's list, only while somebody is away.
 *
 * His link is for the breeding; the house list is lent to it for the days he
 * is housesitting, and a trip on the books is what says he is.
 */
export async function tickSitterChore(
  input: Writer & { readonly actorId: Ulid; readonly id: string; readonly done: boolean },
  now: Date,
  db: Database = database(),
): Promise<SimpleOutcome> {
  const property = await propertyFor(input.propertyId, db);
  const trips = await repositoryFor<Trip>(db, "trips").list({ propertyId: input.propertyId });
  if (awayTrip(trips, now, resolveTimeZone(property?.timezone)) === undefined) {
    return {
      ok: false,
      reason: "Nobody is away today, so the house list is closed. It opens the day a trip starts.",
    };
  }
  const outcome = await tickSheetChore(
    { propertyId: input.propertyId, actorId: input.actorId, deviceId: input.deviceId },
    input.id,
    input.done,
    now,
    db,
  );
  if (outcome.kind === "ticked") return { ok: true };
  return {
    ok: false,
    reason: outcome.kind === "not_found" ? "That job is not on today's list." : outcome.reason,
  };
}
