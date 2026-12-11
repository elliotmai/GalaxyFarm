import { and, eq, gte, isNull } from "drizzle-orm";

import { canSignIn, dayKey, FALLBACK_FARM_NAME, type Ulid } from "@galaxy-farm/core";
import { bearerToken } from "@galaxy-farm/infra-auth";
import { eggLogs, repositoryFor, users, type Database } from "@galaxy-farm/infra-db";
import type { Flock } from "@galaxy-farm/module-poultry";

import { apiTokenDeviceId, authenticateApiToken, type ApiToken } from "@/lib/api-token-store";
import { collapseFeedingRounds, isFeedingRoundId } from "@/lib/feeding-rounds";
import {
  boardChores,
  boardProperty,
  boardSitter,
  resolveBoardChore,
  resolveTimeZone,
  tickKeys,
  todaySheet,
  wallClock,
  zonedNoon,
  type BoardResponse,
} from "@/lib/board-api";
import { database } from "@/lib/credential-store";
import { recordEggLog } from "@/lib/kiosk-store";
import { MAX_KIOSK_EGG_COUNT } from "@/lib/kiosk-limits";
import { verifyHivePass } from "@/lib/hive-pass";
import { sitterView, tickChore } from "@/lib/sitter-store";
import { propertyFor } from "@/lib/weather-service";

/**
 * The board API's reads and its one write, against Postgres (spec §4.3
 * "Connected apps").
 *
 * Reads go through `sitterView` — the narrow, guide-shaped read `/sitter`
 * already makes — rather than a new query: it is exactly the tables a board
 * needs (chores, plans, zones, the guide and its emergency and vet contacts)
 * and nothing about sales, breeding or the books. The write goes through
 * `tickChore`, the function the kiosk's own `setKioskChoreDone` calls, so it
 * lands through `applyPushAndMark`: field metadata, the sync audit, and the
 * change stamp every device's next pull checks.
 */

/** Who a Hive pass may act as: just what the board needs to know. */
export interface HiveBoardUser {
  readonly id: string;
  readonly propertyId: string;
  readonly role: string;
  readonly active: boolean;
  readonly hasPassword: boolean;
  readonly accessFrom?: Date | undefined;
  readonly accessTo?: Date | undefined;
}

/** The account with this email, if any — tombstones excluded. */
export async function hiveBoardUser(
  email: string,
  db: Database = database(),
): Promise<HiveBoardUser | undefined> {
  const [row] = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email.trim().toLowerCase()), isNull(users.deletedAt)))
    .limit(1);
  if (row === undefined) return undefined;
  return {
    id: row.id,
    propertyId: row.propertyId,
    role: row.role,
    active: row.active,
    hasPassword: row.passwordHash !== null && row.passwordHash !== "",
    ...(row.accessFrom === null ? {} : { accessFrom: row.accessFrom }),
    ...(row.accessTo === null ? {} : { accessTo: row.accessTo }),
  };
}

/**
 * May this person read the board and tick chores? Anyone who could sign in
 * and would see the kiosk's chores: owners and members, and a housesitter
 * inside their access window. Customers and kiosk accounts may not.
 */
export function hiveUserMayUseBoard(user: HiveBoardUser, now: Date): boolean {
  if (!canSignIn({ active: user.active, hasPassword: user.hasPassword }, now)) return false;
  if (user.role === "owner" || user.role === "member") return true;
  if (user.role !== "housesitter") return false;
  return (
    (user.accessFrom === undefined || user.accessFrom <= now) &&
    (user.accessTo === undefined || now <= user.accessTo)
  );
}

/**
 * The caller a request carries, or undefined.
 *
 *   `Authorization: Bearer <token>`  a connected-app token (`lookup`)
 *   `Authorization: Hive <pass>`     a person signed in to Hive, found by the
 *                                    confirmed email on the pass (`findUser`);
 *                                    or Hive's household screen (a household
 *                                    pass), on the farm an owner among the
 *                                    household's people owns
 *
 * Both are injectable so the check itself is testable without Postgres.
 */
export async function authorizeBoardRequest(
  header: string | null,
  now: Date,
  lookup: (token: string, now: Date) => Promise<ApiToken | undefined> = authenticateApiToken,
  findUser: (email: string) => Promise<HiveBoardUser | undefined> = hiveBoardUser,
): Promise<ApiToken | undefined> {
  const hive = /^Hive\s+(\S+)$/i.exec(header ?? "");
  if (hive !== null) {
    const claims = verifyHivePass(hive[1] ?? "", now);
    if (claims?.household !== undefined)
      return householdCaller(claims.household.members, now, findUser);
    if (claims === undefined || claims.email === null || !claims.email_verified) return undefined;
    const user = await findUser(claims.email);
    if (user === undefined || !hiveUserMayUseBoard(user, now)) return undefined;
    return {
      id: user.id as Ulid,
      propertyId: user.propertyId as Ulid,
      label: "Hive",
      createdAt: now,
      createdBy: user.id as Ulid,
      via: "hive",
      role: user.role,
    };
  }
  const token = bearerToken(header);
  if (token === undefined) return undefined;
  return lookup(token, now);
}

/**
 * Hive's household screen: the farm of the first of the household's people
 * (owners first, as Hive sends them) who is an owner here and could sign in.
 * Acts as that owner, labeled as the screen, exactly as a person's pass
 * would; members, sitters and unknown emails don't make a farm the
 * household's.
 */
async function householdCaller(
  members: readonly string[],
  now: Date,
  findUser: (email: string) => Promise<HiveBoardUser | undefined>,
): Promise<ApiToken | undefined> {
  for (const email of members) {
    const user = await findUser(email);
    if (user === undefined || user.role !== "owner" || !hiveUserMayUseBoard(user, now)) continue;
    return {
      id: user.id as Ulid,
      propertyId: user.propertyId as Ulid,
      label: "Hive household screen",
      createdAt: now,
      createdBy: user.id as Ulid,
      via: "hive",
    };
  }
  return undefined;
}

export async function boardSnapshot(
  apiToken: ApiToken,
  now: Date,
  db: Database = database(),
): Promise<BoardResponse> {
  const [property, view] = await Promise.all([
    propertyFor(apiToken.propertyId, db),
    sitterView(apiToken.propertyId, db),
  ]);
  const timeZone = resolveTimeZone(property?.timezone);
  const sheet = todaySheet({ propertyId: apiToken.propertyId, ...view }, now, timeZone);

  return {
    property: boardProperty(property, process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME),
    date: sheet.date,
    chores: boardChores(sheet.entries, sheet.cattleKeys),
    sitter: boardSitter({ ...view, health: view.petHealth }, now),
  };
}

export type BoardTickOutcome =
  | { readonly kind: "ticked"; readonly done: boolean }
  | { readonly kind: "not_found" }
  | { readonly kind: "refused"; readonly reason: string };

/**
 * Tick a chore on today's sheet done or not done, as the kiosk does.
 *
 * Only a chore today's sheet shows can be ticked — the kiosk board has no
 * other day either — and the occurrence is resolved from the farm's own
 * records, never from anything the caller said about it. Attributed to the
 * token: `completedBy` is its id and the audit's device is `app:<id>`, the
 * way a kiosk's writes carry its device id rather than a person's.
 */
export async function tickBoardChore(
  apiToken: ApiToken,
  id: string,
  done: boolean,
  now: Date,
  db: Database = database(),
): Promise<BoardTickOutcome> {
  return tickSheetChore(
    {
      propertyId: apiToken.propertyId,
      actorId: apiToken.id,
      deviceId: apiTokenDeviceId(apiToken),
    },
    id,
    done,
    now,
    db,
  );
}

/**
 * The same tick for a caller that is not a connected app: the old hand's link
 * ticks the sitter's list through here while somebody is away (build step 1b).
 * The caller has already decided this person may tick; this decides only that
 * the chore is one today's sheet shows.
 */
export async function tickSheetChore(
  who: { readonly propertyId: Ulid; readonly actorId: Ulid; readonly deviceId: string },
  id: string,
  done: boolean,
  now: Date,
  db: Database = database(),
): Promise<BoardTickOutcome> {
  const [property, view] = await Promise.all([
    propertyFor(who.propertyId, db),
    sitterView(who.propertyId, db),
  ]);
  const timeZone = resolveTimeZone(property?.timezone);
  const sheet = todaySheet({ propertyId: who.propertyId, ...view }, now, timeZone);

  // A feeding round: every pen in it that is not already where it is asked
  // to be, each under its own trip id, as the kiosk's round tick does.
  if (isFeedingRoundId(id)) {
    const round = collapseFeedingRounds(sheet.entries, sheet.cattleKeys).rounds.get(id);
    if (round === undefined) return { kind: "not_found" };
    for (const stop of round.stops) {
      if ((stop.completedAt !== undefined) === done) continue;
      if (!done && stop.taskId === undefined) continue;
      const result = await tickChore(
        {
          propertyId: who.propertyId,
          actorId: who.actorId,
          ...tickKeys(stop),
          date: zonedNoon(sheet.date, timeZone),
          at: now,
          done,
          deviceId: who.deviceId,
        },
        db,
      );
      if (!result.ok) return { kind: "refused", reason: result.reason };
    }
    return { kind: "ticked", done };
  }

  const entry = resolveBoardChore(sheet, id);
  if (entry === undefined) return { kind: "not_found" };

  // An occurrence nobody has written down was never done; un-ticking it is
  // already true, and `tickChore` would call it an error.
  if (!done && entry.taskId === undefined) return { kind: "ticked", done: false };

  const result = await tickChore(
    {
      propertyId: who.propertyId,
      actorId: who.actorId,
      ...tickKeys(entry),
      date: zonedNoon(sheet.date, timeZone),
      at: now,
      done,
      deviceId: who.deviceId,
    },
    db,
  );

  return result.ok ? { kind: "ticked", done } : { kind: "refused", reason: result.reason };
}

/** The egg count's screen, for a board: the coops and what each has given today. */
export interface BoardEggs {
  /** Today, `YYYY-MM-DD` in the farm's timezone. */
  readonly date: string;
  /** Active flocks, by name. A farm with one never has to pick. */
  readonly flocks: readonly {
    readonly id: string;
    readonly name: string;
    readonly today: number;
  }[];
  /** Every egg logged today, whichever coop (or none) it was logged against. */
  readonly today: number;
  /** The most one collection may log, the kiosk's own limit. */
  readonly max: number;
}

/**
 * Egg Quick-Entry's read, for a connected app: what `/kiosk/eggs` shows
 * before anything is counted, in the farm's day rather than the server's.
 *
 * Only the last two days of logs are read; the farm's "today" is inside them
 * whatever the server's timezone.
 */
export async function boardEggs(
  apiToken: ApiToken,
  now: Date,
  db: Database = database(),
): Promise<BoardEggs> {
  const since = new Date(now.getTime() - 48 * 60 * 60 * 1000);
  const [property, flocks, logs] = await Promise.all([
    propertyFor(apiToken.propertyId, db),
    repositoryFor<Flock>(db, "flocks").list({ propertyId: apiToken.propertyId }),
    db
      .select({ flockId: eggLogs.flockId, collectedOn: eggLogs.collectedOn, total: eggLogs.total })
      .from(eggLogs)
      .where(
        and(
          eq(eggLogs.propertyId, apiToken.propertyId),
          isNull(eggLogs.deletedAt),
          gte(eggLogs.collectedOn, since),
        ),
      ),
  ]);
  const timeZone = resolveTimeZone(property?.timezone);
  const date = dayKey(wallClock(now, timeZone));
  const todays = logs.filter((log) => dayKey(wallClock(log.collectedOn, timeZone)) === date);
  const sum = (rows: typeof todays) => rows.reduce((total, log) => total + log.total, 0);

  return {
    date,
    flocks: flocks
      .filter((flock) => flock.active)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((flock) => ({
        id: flock.id,
        name: flock.name,
        today: sum(todays.filter((log) => log.flockId === flock.id)),
      })),
    today: sum(todays),
    max: MAX_KIOSK_EGG_COUNT,
  };
}

export type BoardEggOutcome =
  | { readonly kind: "logged"; readonly eggs: BoardEggs }
  | { readonly kind: "refused"; readonly reason: string };

/**
 * One collection logged from a connected app: Egg Quick-Entry's own write
 * (`recordEggLog`, through `applyPushAndMark`), attributed to the token as
 * device `app:<id>` (or `hive:<id>`) the way a tick is.
 *
 * The coop must be one of this farm's active flocks; with none named and
 * exactly one active, that one, as the kiosk picks it.
 */
export async function logBoardEggs(
  apiToken: ApiToken,
  input: { readonly count: number; readonly flockId?: string | undefined },
  now: Date,
  db: Database = database(),
): Promise<BoardEggOutcome> {
  const before = await boardEggs(apiToken, now, db);
  let flockId = input.flockId;
  if (flockId !== undefined && !before.flocks.some((flock) => flock.id === flockId)) {
    return { kind: "refused", reason: "That coop isn’t on this farm." };
  }
  if (flockId === undefined && before.flocks.length === 1) flockId = before.flocks[0]?.id;

  const result = await recordEggLog(
    apiToken.propertyId,
    apiTokenDeviceId(apiToken),
    { count: input.count, ...(flockId === undefined ? {} : { flockId: flockId as Ulid }) },
    now,
    db,
  );
  if (!result.ok) return { kind: "refused", reason: result.reason };
  return { kind: "logged", eggs: await boardEggs(apiToken, now, db) };
}
