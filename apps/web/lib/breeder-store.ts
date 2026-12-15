import { and, desc, eq, gt, isNull } from "drizzle-orm";

import {
  diff,
  encodeUlid,
  ownedName,
  systemClock,
  taggedOf,
  type Animal,
  type Contact,
  type FeedingPlan,
  type FieldValue,
  type TagColor,
  type TaggedAnimal,
  type Task,
  type Ulid,
} from "@galaxy-farm/core";
import { hashDeviceToken, mintDeviceToken } from "@galaxy-farm/infra-auth";
import { breederLinks, breedingRecords, repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  cowsStillHere,
  bredInGroup,
  breedingRecordSchema,
  currentGroup,
  groupCattle,
  heatRecordSchema,
  openHeat,
  needsBred,
  breedingBatches,
  phaseOf,
  type BreedingGroup,
  type BreedingRecord,
  type CalvingRecord,
  type GroupCowPlan,
  type GroupDropOff,
  type GroupFacts,
  type GroupPhase,
  type HeatRecord,
  type ProtocolStepLog,
  type SemenInventory,
  drawStraw,
  returnStraw,
  tankLocation,
} from "@galaxy-farm/module-cattle";

import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { ownerNamesOf } from "@/lib/cattle-names";
import { applyPushAndMark } from "@/lib/change-stamp";
import { database } from "@/lib/credential-store";
import { tombstoned, writeRecords } from "@/lib/server-write";
import { offWallClock, onWallClock, wallClock } from "@/lib/farm-time";
import { farmTimeZone, feedingOccurrences, tickChore } from "@/lib/sitter-store";

/**
 * The breeder's side of the breeding group (spec §5.2).
 *
 * He opens a link rather than signing in, and his phone holds nothing: like
 * the housesitter's view, every read is done here on the server and every
 * write goes through the push path, so the herd, breeding and calving screens
 * see it on their next pull. He can log a heat or a breeding for a cow in the
 * current group, and tick the group's feeding. Every write is checked against
 * the group here, whatever the browser sent.
 */

/* ------------------------------------------------------------------------
 * Links
 * ---------------------------------------------------------------------- */

export interface BreederLink {
  readonly id: Ulid;
  readonly name: string;
  readonly createdAt: Date;
  readonly lastSeenAt?: Date | undefined;
}

export async function listBreederLinks(
  propertyId: Ulid,
  db: Database = database(),
): Promise<BreederLink[]> {
  const rows = await db
    .select()
    .from(breederLinks)
    .where(
      and(
        eq(breederLinks.propertyId, propertyId),
        isNull(breederLinks.deletedAt),
        isNull(breederLinks.revokedAt),
      ),
    )
    .orderBy(desc(breederLinks.createdAt));
  return rows.map((row) => ({
    id: row.id as Ulid,
    name: row.name,
    createdAt: row.createdAt,
    ...(row.lastSeenAt === null ? {} : { lastSeenAt: row.lastSeenAt }),
  }));
}

/** A new link. The token is returned once, here, and only its hash is kept. */
export async function createBreederLink(
  propertyId: Ulid,
  name: string,
  now: Date,
  db: Database = database(),
): Promise<{ readonly id: Ulid; readonly token: string }> {
  const { token, tokenHash } = mintDeviceToken();
  const id = encodeUlid(now.getTime());
  await db.insert(breederLinks).values({
    id,
    propertyId,
    createdAt: now,
    updatedAt: now,
    name: name.trim() || "Breeder",
    tokenHash,
  });
  return { id, token };
}

export async function revokeBreederLink(
  propertyId: Ulid,
  id: Ulid,
  now: Date,
  db: Database = database(),
): Promise<void> {
  await db
    .update(breederLinks)
    .set({ revokedAt: now, updatedAt: now })
    .where(and(eq(breederLinks.id, id), eq(breederLinks.propertyId, propertyId)));
}

export interface AuthenticatedBreeder {
  readonly id: Ulid;
  readonly name: string;
  readonly propertyId: Ulid;
}

export async function authenticateBreeder(
  token: string,
  now: Date,
  db: Database = database(),
): Promise<AuthenticatedBreeder | undefined> {
  if (token === "") return undefined;
  const [row] = await db
    .select()
    .from(breederLinks)
    .where(
      and(
        eq(breederLinks.tokenHash, hashDeviceToken(token)),
        isNull(breederLinks.deletedAt),
        isNull(breederLinks.revokedAt),
      ),
    )
    .limit(1);
  if (row === undefined) return undefined;
  await db.update(breederLinks).set({ lastSeenAt: now }).where(eq(breederLinks.id, row.id));
  return { id: row.id as Ulid, name: row.name, propertyId: row.propertyId as Ulid };
}

/** Whether a signed-in breeder's link still stands: a revoked one ends now. */
export async function breederLinkLive(
  propertyId: Ulid,
  id: string,
  db: Database = database(),
): Promise<boolean> {
  const [row] = await db
    .select({ id: breederLinks.id })
    .from(breederLinks)
    .where(
      and(
        eq(breederLinks.id, id),
        eq(breederLinks.propertyId, propertyId),
        isNull(breederLinks.deletedAt),
        isNull(breederLinks.revokedAt),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/* ------------------------------------------------------------------------
 * What he sees
 * ---------------------------------------------------------------------- */

export interface BreederCow {
  readonly id: Ulid;
  /** What is on her ear tag (her name when she has no tag). */
  readonly tag: string;
  /** Name and tag, for words: "Andromeda 6001A". */
  readonly label: string;
  readonly tagColor?: TagColor | undefined;
  readonly secondTag?: string | undefined;
  readonly secondTagColor?: TagColor | undefined;
  /** What her tile is drawn from: her coat, her tags, and how she is called (decision 80). */
  readonly tile: TaggedAnimal;
  readonly ours: boolean;
  /** "Ours", or the owner's name: the bunch she stands in. */
  readonly owner?: string | undefined;
  /** Bred in this group: nothing to watch. */
  readonly done: boolean;
  readonly heat?: "standing" | "patch" | undefined;
  /** The sire the owner picked for her, if any. */
  readonly sire?: string | undefined;
  /** Her owner, a contact; unset for ours. Picks whose straws she can have. */
  readonly ownerId?: Ulid | undefined;
  /** The straw planned for her, when it is in our tank. */
  readonly strawId?: Ulid | undefined;
}

/** A cane in the tank he can breed from: ours, or the cow's owner's. */
export interface BreederStraw {
  readonly id: Ulid;
  readonly sireName: string;
  readonly strawsOnHand: number;
  readonly where?: string | undefined;
  /** A customer's straws; unset for ours. */
  readonly ownerId?: Ulid | undefined;
}

/** A breeding day at an owner's own farm: where, when, and their cows. */
export interface BreederVisit {
  readonly id: Ulid;
  readonly owner: string;
  readonly site?: string | undefined;
  readonly on: Date;
  readonly cows: readonly BreederCow[];
}

export interface BreederFeeding {
  readonly key: string;
  readonly title: string;
  readonly detail?: string | undefined;
  readonly done: boolean;
}

export interface BreederView {
  readonly group?:
    | {
        readonly name: string;
        readonly startsOn: Date;
        readonly phase: GroupPhase;
        readonly day: number;
      }
    | undefined;
  readonly needsBred: readonly {
    readonly id: Ulid;
    readonly tag: string;
    readonly label: string;
    /** Whose she is, for the board's "who needs bred" list: "Ours" or the owner's name. */
    readonly owner: string;
    readonly tile: TaggedAnimal;
    readonly standing: boolean;
    readonly firstSeen: Date;
    readonly breedBy: Date;
    /**
     * Her breeding batch: the fewest breeding times that catch every cow in
     * heat (`breedingBatches`). Cows with the same `batchAt` are bred together.
     */
    readonly batchAt: Date;
    /** Her window has already closed: breed her now. */
    readonly late: boolean;
  }[];
  readonly watch: readonly string[];
  readonly cows: readonly BreederCow[];
  readonly visits: readonly BreederVisit[];
  readonly feedings: readonly BreederFeeding[];
  /** What is in the tank, to pick a bull from. */
  readonly tank: readonly BreederStraw[];
}

const tagOf = (cow: Pick<Animal, "tagNumber" | "name">) => cow.tagNumber ?? cow.name ?? "No tag";
/**
 * How a cow is said: ours "Andromeda 6001A", a customer's by the name picked
 * for her, or her tag color and number, "Green 75" (Eli, 2026-12-03).
 */
const labelOf = (cow: Animal, contacts: readonly Contact[]) =>
  ownedName(
    cow,
    cow.ownerId === undefined
      ? undefined
      : (() => {
          const owner = contacts.find((contact) => contact.id === cow.ownerId);
          return owner === undefined ? undefined : ownerNamesOf(owner);
        })(),
  );

/**
 * The farm's clock. The group's days, a heat's twelve hours and today's
 * feeding are all reckoned in the farm's own time, as the owner's screens
 * reckon them in the browser; this runs on a server in UTC, where "today"
 * turns over at six in the evening in Texas.
 */
async function farmClock(propertyId: Ulid, db: Database) {
  const timeZone = (await farmTimeZone(db, propertyId)) ?? DEFAULT_TIMEZONE;
  return {
    timeZone,
    on: <T>(value: T) => onWallClock(value, timeZone),
    off: <T>(value: T) => offWallClock(value, timeZone),
    now: (instant: Date) => wallClock(instant, timeZone),
  };
}

type FarmClock = Awaited<ReturnType<typeof farmClock>>;

/** The current group and its facts, every date on the farm's wall clock. */
async function groupFacts(
  propertyId: Ulid,
  wallNow: Date,
  clock: FarmClock,
  db: Database,
): Promise<{ group: BreedingGroup; facts: GroupFacts<Animal> } | undefined> {
  const groups = clock.on(
    await repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId }),
  );
  const allDrops = clock.on(
    await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
  );
  const group = currentGroup(groups, wallNow, allDrops);
  if (group === undefined) return undefined;
  const [dropOffs, animals, steps, heats, breedings, calvings] = await Promise.all([
    repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId }),
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    repositoryFor<ProtocolStepLog>(db, "protocolStepLogs").list({ propertyId }),
    repositoryFor<HeatRecord>(db, "heatRecords").list({ propertyId }),
    repositoryFor<BreedingRecord>(db, "breedingRecords").list({ propertyId }),
    repositoryFor<CalvingRecord>(db, "calvingRecords").list({ propertyId }),
  ]);
  return {
    group,
    facts: {
      group,
      dropOffs: clock.on(dropOffs.filter((drop) => drop.groupId === group.id)),
      animals,
      steps: clock.on(steps),
      heats: clock.on(heats),
      breedings: clock.on(breedings),
      calvings: clock.on(calvings),
    },
  };
}

/**
 * The current group and its facts on the farm's wall clock, with the farm's
 * zone and "now" on that clock: for server jobs that reason about the group,
 * like the heat-check reminders.
 */
export async function currentGroupFacts(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<
  { group: BreedingGroup; facts: GroupFacts<Animal>; wallNow: Date; timeZone: string } | undefined
> {
  const clock = await farmClock(propertyId, db);
  const wallNow = clock.now(now);
  const found = await groupFacts(propertyId, wallNow, clock, db);
  return found === undefined ? undefined : { ...found, wallNow, timeZone: clock.timeZone };
}

export const EMPTY_BREEDER_VIEW: BreederView = {
  needsBred: [],
  watch: [],
  cows: [],
  visits: [],
  feedings: [],
  tank: [],
};

/** Her plan for this group: on her drop-off, or on the group for ours. */
function planIn(
  facts: GroupFacts<Animal>,
  group: BreedingGroup,
  animalId: Ulid,
): GroupCowPlan | undefined {
  for (const drop of facts.dropOffs as readonly GroupDropOff[]) {
    const plan = drop.cows?.find((entry) => entry.animalId === animalId);
    if (plan !== undefined) return plan;
  }
  return group.cows?.find((entry) => entry.animalId === animalId);
}

/** The sire picked for a cow, if any. */
function sireOf(
  facts: GroupFacts<Animal>,
  group: BreedingGroup,
  animalId: Ulid,
): string | undefined {
  return planIn(facts, group, animalId)?.sireName;
}

/** Breeding days at owners' farms still to do in this group. */
function openVisits(facts: GroupFacts<Animal>): GroupDropOff[] {
  return (facts.dropOffs as readonly GroupDropOff[]).filter(
    (drop) => drop.service === "on_site" && drop.pickedUpOn === undefined,
  );
}

export async function breederView(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<BreederView> {
  const clock = await farmClock(propertyId, db);
  const wallNow = clock.now(now);
  const found = await groupFacts(propertyId, wallNow, clock, db);
  if (found === undefined) return EMPTY_BREEDER_VIEW;
  const { group, facts } = found;
  const { phase, day } = phaseOf(group, wallNow);
  const { inHeat, watch } = needsBred(facts, wallNow);

  const contacts = await repositoryFor<Contact>(db, "contacts").list({ propertyId });
  const cows = groupCattle(facts).map((cow): BreederCow => {
    // A cow bred this round is not standing any more, whatever she was seen doing.
    const heat = openHeat(facts, cow.id, wallNow);
    return {
      id: cow.id,
      tag: tagOf(cow),
      label: labelOf(cow, contacts),
      tagColor: cow.tagColor,
      secondTag: cow.secondTag,
      secondTagColor: cow.secondTagColor,
      tile: taggedOf(cow),
      ours: cow.ownership !== "client",
      owner:
        cow.ownership !== "client"
          ? "Ours"
          : (contacts.find((contact) => contact.id === cow.ownerId)?.name ?? "Owner not recorded"),
      done: bredInGroup(facts, cow.id, facts.breedings) !== undefined,
      heat: heat === undefined ? undefined : heat.standing ? "standing" : "patch",
      sire: sireOf(facts, group, cow.id),
      ...(cow.ownership === "client" && cow.ownerId !== undefined ? { ownerId: cow.ownerId } : {}),
      ...(planIn(facts, group, cow.id)?.semenInventoryId === undefined
        ? {}
        : { strawId: planIn(facts, group, cow.id)?.semenInventoryId }),
    };
  });
  const straws = await repositoryFor<SemenInventory>(db, "semenInventory").list({ propertyId });
  const tank = straws
    .filter((straw) => straw.strawsOnHand > 0)
    .map((straw): BreederStraw => ({
      id: straw.id,
      sireName: straw.sireName,
      strawsOnHand: straw.strawsOnHand,
      where: tankLocation(straw),
      ...(straw.ownerContactId === undefined ? {} : { ownerId: straw.ownerContactId }),
    }))
    .sort((a, b) => a.sireName.localeCompare(b.sireName));
  const visits = openVisits(facts).map((drop): BreederVisit => ({
    id: drop.id,
    owner: contacts.find((contact) => contact.id === drop.ownerId)?.name ?? "Owner",
    site: drop.site,
    on: clock.off(drop.breedingOn ?? drop.droppedOffOn),
    cows: facts.animals
      .filter((animal) => cowsStillHere(drop).includes(animal.id) && animal.sex === "female")
      .map((cow) => ({
        id: cow.id,
        tag: tagOf(cow),
        label: labelOf(cow, contacts),
        tile: taggedOf(cow),
        ours: false,
        done: bredInGroup(facts, cow.id, facts.breedings) !== undefined,
        sire: sireOf(facts, group, cow.id),
        ownerId: drop.ownerId,
        ...(planIn(facts, group, cow.id)?.semenInventoryId === undefined
          ? {}
          : { strawId: planIn(facts, group, cow.id)?.semenInventoryId }),
      })),
  }));

  return {
    group: { name: group.name, startsOn: clock.off(group.startsOn), phase, day },
    // Back to real instants for the browser, which shows them in its own zone.
    needsBred: breedingBatches(inHeat, wallNow).flatMap((batch) =>
      batch.cows.map(({ cow, heat, breedBy }) => ({
        id: cow.id,
        tag: tagOf(cow),
        label: labelOf(cow, contacts),
        owner:
          cow.ownership !== "client"
            ? "Ours"
            : (contacts.find((contact) => contact.id === cow.ownerId)?.name ??
              "Owner not recorded"),
        tile: taggedOf(cow),
        standing: heat.standing,
        firstSeen: clock.off(heat.first),
        breedBy: clock.off(breedBy),
        batchAt: clock.off(batch.at),
        late: batch.late,
      })),
    ),
    watch: watch.map(tagOf),
    cows,
    visits,
    feedings: await groupFeedings(propertyId, group, wallNow, db),
    tank,
  };
}

/**
 * Today's feeding trips in the group's pasture, from its feeding plan. Built
 * exactly as a tick rebuilds them (the day and the time both the farm's wall
 * clock now), so the key shown is the key a tick finds.
 */
async function groupFeedings(
  propertyId: Ulid,
  group: BreedingGroup,
  wallNow: Date,
  db: Database,
): Promise<BreederFeeding[]> {
  if (group.feedingPlanId === undefined) return [];
  const plan = await repositoryFor<FeedingPlan>(db, "feedingPlans").findById(group.feedingPlanId);
  if (plan === undefined || plan.propertyId !== propertyId || plan.placeZoneId === undefined) {
    return [];
  }
  const [occurrences, tasks] = await Promise.all([
    feedingOccurrences(propertyId, wallNow, wallNow, db),
    repositoryFor<Task>(db, "tasks").list({ propertyId }),
  ]);
  const ticked = new Set(
    tasks
      .filter((task) => task.completedAt !== undefined && task.sourceKey !== undefined)
      .map((task) => task.sourceKey),
  );
  return occurrences
    .filter((entry) => entry.zoneId === plan.placeZoneId)
    .map((entry) => ({
      key: entry.id,
      title: entry.title,
      ...(entry.detail === undefined ? {} : { detail: entry.detail }),
      done: entry.completedAt !== undefined || ticked.has(entry.id),
    }));
}

/* ------------------------------------------------------------------------
 * What he writes
 * ---------------------------------------------------------------------- */

export type BreederOutcome =
  { readonly ok: true; readonly id: Ulid } | { readonly ok: false; readonly reason: string };

async function inGroup(propertyId: Ulid, animalId: Ulid, now: Date, db: Database) {
  const clock = await farmClock(propertyId, db);
  const found = await groupFacts(propertyId, clock.now(now), clock, db);
  if (found === undefined) return undefined;
  // Cows bred at their owner's farm are never on this one, so they are in
  // the group by their drop-off instead.
  const here = groupCattle(found.facts).some((cow) => cow.id === animalId);
  const away = openVisits(found.facts).some((drop) => cowsStillHere(drop).includes(animalId));
  return here || away ? found.group : undefined;
}

async function create(
  db: Database,
  propertyId: Ulid,
  deviceId: string,
  entity: "heatRecords" | "breedingRecords",
  record: Record<string, unknown> & { id: Ulid },
  at: Date,
): Promise<BreederOutcome> {
  const changes = diff({}, record as unknown as Record<string, FieldValue>, {
    at,
    deviceId,
  });
  const result = await applyPushAndMark(
    db,
    [
      {
        id: encodeUlid(at.getTime()),
        operation: "create",
        patch: { entity, recordId: record.id, changes },
        queuedAt: at,
        deviceId,
        attempts: 0,
      },
    ],
    { propertyId, clock: systemClock(), ids: { next: () => encodeUlid(at.getTime()) } },
  );
  return result.rejected.length === 0
    ? { ok: true, id: record.id }
    : { ok: false, reason: result.rejected[0]?.reason ?? "The farm refused that change." };
}

export async function breederLogHeat(
  input: {
    propertyId: Ulid;
    /** Stamped on the write for the audit log: `breeder:<link>`, or the person. */
    deviceId: string;
    animalId: Ulid;
    observedAt: Date;
    standing: boolean;
  },
  db: Database = database(),
): Promise<BreederOutcome> {
  const now = new Date();
  if ((await inGroup(input.propertyId, input.animalId, now, db)) === undefined) {
    return { ok: false, reason: "That cow is not in the breeding group." };
  }
  const record = {
    id: encodeUlid(now.getTime()),
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    animalId: input.animalId,
    observedAt: input.observedAt,
    intensity: input.standing ? "standing" : "strong",
    observedBy: input.standing ? "Seen standing" : "Heat patch rubbed",
  };
  if (!heatRecordSchema.safeParse(record).success) {
    return { ok: false, reason: "That heat could not be saved." };
  }
  return create(db, input.propertyId, input.deviceId, "heatRecords", record, now);
}

/** How long a heat or a breeding he logged can be taken back from his page. */
const UNDO_MS = 10 * 60_000;

/**
 * Take back a heat just logged: the Undo on his confirmation. Only a heat on a
 * cow in the running group, and only for a few minutes, so the link cannot be
 * used to clear the group's heat history.
 */
export async function breederUndoHeat(
  input: { propertyId: Ulid; deviceId: string; by: string; heatId: Ulid },
  db: Database = database(),
): Promise<BreederOutcome> {
  const now = new Date();
  const heat = await repositoryFor<HeatRecord>(db, "heatRecords").findById(input.heatId);
  if (heat === undefined || heat.propertyId !== input.propertyId) {
    return { ok: false, reason: "That heat is not on file." };
  }
  // Already taken back (a second tap): the same answer as the first.
  if (heat.deletedAt !== undefined) return { ok: true, id: heat.id };
  if (now.getTime() - new Date(heat.createdAt).getTime() > UNDO_MS) {
    return { ok: false, reason: "Too late to take that back here. Ask Eli to fix it." };
  }
  if ((await inGroup(input.propertyId, heat.animalId, now, db)) === undefined) {
    return { ok: false, reason: "That cow is not in the breeding group." };
  }
  const saved = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [
      {
        entity: "heatRecords",
        operation: "delete",
        recordId: heat.id,
        before: heat,
        after: tombstoned(heat, input.by, "Undone", now),
      },
    ],
    now,
  );
  return saved.ok ? { ok: true, id: heat.id } : { ok: false, reason: saved.error };
}

/** How long a second "Bred" on the same cow counts as the same tap. */
const REPEAT_BRED_MS = 5 * 60_000;

export async function breederMarkBred(
  input: {
    propertyId: Ulid;
    deviceId: string;
    animalId: Ulid;
    at: Date;
    /** The cane he bred her from, when he picked one on the day. */
    strawId?: Ulid | undefined;
    /** Anything he typed, which is optional. */
    note?: string | undefined;
  },
  db: Database = database(),
  // `drew`: a straw came off the tank's count, which is what Undo puts back.
): Promise<BreederOutcome & { readonly drew?: boolean }> {
  const now = new Date();
  const group = await inGroup(input.propertyId, input.animalId, now, db);
  if (group === undefined) return { ok: false, reason: "That cow is not in the breeding group." };
  const plan = await planFor(input.propertyId, group, input.animalId, db);
  const picked =
    input.strawId === undefined
      ? undefined
      : await strawFor(input.propertyId, input.animalId, input.strawId, db);
  if (input.strawId !== undefined && picked === undefined) {
    return { ok: false, reason: "That bull is not in the tank for her." };
  }
  // A second tap, or a retry after the answer got lost on a weak barn signal,
  // must not record her twice or take a second straw off the count. A breeding
  // on her in this group in the last few minutes is the same breeding.
  const [recent] = await db
    .select({ id: breedingRecords.id, semenInventoryId: breedingRecords.semenInventoryId })
    .from(breedingRecords)
    .where(
      and(
        eq(breedingRecords.propertyId, input.propertyId),
        eq(breedingRecords.damId, input.animalId),
        eq(breedingRecords.groupId, group.id),
        isNull(breedingRecords.deletedAt),
        gt(breedingRecords.createdAt, new Date(now.getTime() - REPEAT_BRED_MS)),
      ),
    )
    .orderBy(desc(breedingRecords.createdAt))
    .limit(1);
  if (recent !== undefined) {
    return { ok: true, id: recent.id as Ulid, drew: recent.semenInventoryId !== null };
  }

  const strawId = picked?.id ?? plan?.semenInventoryId;
  const sireName = picked?.sireName ?? plan?.sireName;
  const note = input.note?.trim().slice(0, 500);
  const record = {
    id: encodeUlid(now.getTime()),
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    damId: input.animalId,
    method: "AI",
    date: input.at,
    groupId: group.id,
    // The bull he picked on the day, or the one planned for her.
    ...(sireName === undefined ? {} : { sireName }),
    ...(strawId === undefined ? {} : { semenInventoryId: strawId }),
    ...(note === undefined || note === "" ? {} : { notes: note }),
  };
  if (!breedingRecordSchema.safeParse(record).success) {
    return { ok: false, reason: "That breeding could not be saved." };
  }
  const result = await create(db, input.propertyId, input.deviceId, "breedingRecords", record, now);
  if (!result.ok) return result;
  // A straw in our tank comes off the count, whoever owns it.
  const drew =
    strawId !== undefined &&
    (await drawPlannedStraw(input.propertyId, input.deviceId, strawId, now, db));
  return { ...result, drew };
}

/**
 * Take back a breeding just marked: the Undo on his confirmation (decision
 * 99). Only a breeding on a cow in the running group, and only for a few
 * minutes, as with a heat. `drew` is whether marking it took a straw off the
 * count: that straw goes back on, and never a straw that was not drawn.
 */
export async function breederUndoBred(
  input: { propertyId: Ulid; deviceId: string; by: string; breedingId: Ulid; drew: boolean },
  db: Database = database(),
): Promise<BreederOutcome> {
  const now = new Date();
  const bred = await repositoryFor<BreedingRecord>(db, "breedingRecords").findById(
    input.breedingId,
  );
  if (bred === undefined || bred.propertyId !== input.propertyId) {
    return { ok: false, reason: "That breeding is not on file." };
  }
  // Already taken back (a second tap): the same answer as the first, and no second straw.
  if (bred.deletedAt !== undefined) return { ok: true, id: bred.id };
  if (now.getTime() - new Date(bred.createdAt).getTime() > UNDO_MS) {
    return { ok: false, reason: "Too late to take that back here. Ask Eli to fix it." };
  }
  if ((await inGroup(input.propertyId, bred.damId, now, db)) === undefined) {
    return { ok: false, reason: "That cow is not in the breeding group." };
  }
  const kept =
    input.drew && bred.semenInventoryId !== undefined
      ? await repositoryFor<SemenInventory>(db, "semenInventory").findById(bred.semenInventoryId)
      : undefined;
  // `drew` is the caller's word. A straw drawn for this breeding was last
  // changed when she was marked or since, so one untouched since before then
  // was never drawn and does not go back on.
  const straw =
    kept !== undefined && new Date(kept.updatedAt).getTime() >= new Date(bred.createdAt).getTime()
      ? kept
      : undefined;
  const saved = await writeRecords(
    db,
    input.propertyId,
    input.deviceId,
    [
      {
        entity: "breedingRecords",
        operation: "delete",
        recordId: bred.id,
        before: bred,
        after: tombstoned(bred, input.by, "Undone", now),
      },
      ...(straw === undefined || straw.propertyId !== input.propertyId
        ? []
        : [
            {
              entity: "semenInventory" as const,
              operation: "update" as const,
              recordId: straw.id,
              before: straw,
              after: returnStraw(straw, now),
            },
          ]),
    ],
    now,
  );
  return saved.ok ? { ok: true, id: bred.id } : { ok: false, reason: saved.error };
}

/**
 * A cane she can be bred from: in our tank, with straws left, and either ours
 * or her own owner's. One customer's semen never goes in another's cow.
 */
async function strawFor(
  propertyId: Ulid,
  animalId: Ulid,
  strawId: Ulid,
  db: Database,
): Promise<SemenInventory | undefined> {
  const [straw, cow] = await Promise.all([
    repositoryFor<SemenInventory>(db, "semenInventory").findById(strawId),
    repositoryFor<Animal>(db, "animals").findById(animalId),
  ]);
  if (straw === undefined || straw.propertyId !== propertyId || straw.deletedAt !== undefined) {
    return undefined;
  }
  if (straw.ownerContactId === undefined) return straw;
  return cow?.ownership === "client" && cow.ownerId === straw.ownerContactId ? straw : undefined;
}

/** Her plan for this group: on her drop-off, or on the group for ours. */
async function planFor(propertyId: Ulid, group: BreedingGroup, animalId: Ulid, db: Database) {
  const drops = await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({ propertyId });
  for (const drop of drops) {
    if (drop.groupId !== group.id || drop.pickedUpOn !== undefined) continue;
    const plan = drop.cows?.find((entry) => entry.animalId === animalId);
    if (plan !== undefined) return plan;
  }
  return group.cows?.find((entry) => entry.animalId === animalId);
}

/**
 * Plan her bull ahead of breeding day, or take the plan off. A customer's cow
 * keeps her plan on her drop-off, where the Customers screen set it; ours
 * keep theirs on the group.
 */
export async function breederPlanBull(
  input: { propertyId: Ulid; deviceId: string; animalId: Ulid; strawId?: Ulid | undefined },
  db: Database = database(),
): Promise<BreederOutcome> {
  const now = new Date();
  const group = await inGroup(input.propertyId, input.animalId, now, db);
  if (group === undefined) return { ok: false, reason: "That cow is not in the breeding group." };
  const straw =
    input.strawId === undefined
      ? undefined
      : await strawFor(input.propertyId, input.animalId, input.strawId, db);
  if (input.strawId !== undefined && straw === undefined) {
    return { ok: false, reason: "That bull is not in the tank for her." };
  }
  const plan = (old: GroupCowPlan | undefined): GroupCowPlan => {
    const {
      sireName: _sire,
      semenInventoryId: _straw,
      semenSource: _source,
      ...rest
    } = old ?? {
      animalId: input.animalId,
    };
    return straw === undefined
      ? { ...rest, animalId: input.animalId }
      : {
          ...rest,
          animalId: input.animalId,
          sireName: straw.sireName,
          semenInventoryId: straw.id,
          semenSource: straw.ownerContactId === undefined ? "stock" : "owner",
        };
  };

  const drops = await repositoryFor<GroupDropOff>(db, "groupDropOffs").list({
    propertyId: input.propertyId,
  });
  const drop = drops.find(
    (entry) =>
      entry.groupId === group.id &&
      entry.pickedUpOn === undefined &&
      cowsStillHere(entry).includes(input.animalId),
  );
  const write =
    drop !== undefined
      ? {
          entity: "groupDropOffs" as const,
          operation: "update" as const,
          recordId: drop.id,
          before: drop,
          after: {
            ...drop,
            cows: [
              ...(drop.cows ?? []).filter((entry) => entry.animalId !== input.animalId),
              plan(drop.cows?.find((entry) => entry.animalId === input.animalId)),
            ],
          },
        }
      : {
          entity: "breedingGroups" as const,
          operation: "update" as const,
          recordId: group.id,
          before: group,
          after: {
            ...group,
            cows: [
              ...(group.cows ?? []).filter((entry) => entry.animalId !== input.animalId),
              plan(group.cows?.find((entry) => entry.animalId === input.animalId)),
            ],
          },
        };
  const outcome = await writeRecords(db, input.propertyId, input.deviceId, [write], now);
  return outcome.ok ? { ok: true, id: input.animalId } : { ok: false, reason: outcome.error };
}

/**
 * A straw from our tank comes off the count (§5.2). Never blocks the
 * breeding: an empty count is a tank to recount, not a service to lose.
 */
async function drawPlannedStraw(
  propertyId: Ulid,
  deviceId: string,
  strawId: Ulid,
  now: Date,
  db: Database,
): Promise<boolean> {
  const straw = await repositoryFor<SemenInventory>(db, "semenInventory").findById(strawId);
  if (straw === undefined || straw.propertyId !== propertyId) return false;
  const drawn = drawStraw(straw, now);
  if (!drawn.ok) return false;
  const saved = await writeRecords(
    db,
    propertyId,
    deviceId,
    [
      {
        entity: "semenInventory",
        operation: "update",
        recordId: straw.id,
        before: straw,
        after: drawn.item,
      },
    ],
    now,
  );
  return saved.ok;
}

/** Tick, or un-tick, one of the group's feedings. */
export async function breederTickFeeding(
  input: { propertyId: Ulid; actorId: Ulid; deviceId: string; key: string; done: boolean },
  db: Database = database(),
): Promise<BreederOutcome> {
  const now = new Date();
  const clock = await farmClock(input.propertyId, db);
  const wallNow = clock.now(now);
  const found = await groupFacts(input.propertyId, wallNow, clock, db);
  if (found === undefined) return { ok: false, reason: "There is no breeding group right now." };
  const feedings = await groupFeedings(input.propertyId, found.group, wallNow, db);
  if (!feedings.some((feeding) => feeding.key === input.key)) {
    return { ok: false, reason: "That feeding is not on today's list." };
  }
  const outcome = await tickChore(
    {
      propertyId: input.propertyId,
      actorId: input.actorId,
      sourceKey: input.key,
      date: now,
      at: now,
      done: input.done,
      deviceId: input.deviceId,
      timeZone: clock.timeZone,
    },
    db,
  );
  return outcome.ok ? { ok: true, id: outcome.taskId } : outcome;
}
