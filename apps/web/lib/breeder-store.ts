import { and, desc, eq, isNull } from "drizzle-orm";

import {
  diff,
  encodeUlid,
  startOfDay,
  systemClock,
  type Animal,
  type FeedingPlan,
  type FieldValue,
  type Task,
  type Ulid,
} from "@galaxy-farm/core";
import { hashDeviceToken, mintDeviceToken } from "@galaxy-farm/infra-auth";
import { breederLinks, repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  bredInGroup,
  breedingRecordSchema,
  carrying,
  currentGroup,
  groupCattle,
  heatRecordSchema,
  liveHeat,
  needsBred,
  phaseOf,
  type BreedingGroup,
  type BreedingRecord,
  type CalvingRecord,
  type GroupDropOff,
  type GroupFacts,
  type GroupPhase,
  type HeatRecord,
  type ProtocolStepLog,
} from "@galaxy-farm/module-cattle";

import { applyPushAndMark } from "@/lib/change-stamp";
import { database } from "@/lib/credential-store";
import { feedingOccurrences, tickChore } from "@/lib/sitter-store";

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
  readonly tag: string;
  readonly ours: boolean;
  /** Bred this round, or carrying from before: nothing to watch. */
  readonly done: boolean;
  readonly heat?: "standing" | "patch" | undefined;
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
    readonly standing: boolean;
    readonly firstSeen: Date;
    readonly breedBy: Date;
  }[];
  readonly watch: readonly string[];
  readonly cows: readonly BreederCow[];
  readonly feedings: readonly BreederFeeding[];
}

const tagOf = (cow: Pick<Animal, "tagNumber" | "name">) => cow.tagNumber ?? cow.name ?? "No tag";

async function groupFacts(
  propertyId: Ulid,
  now: Date,
  db: Database,
): Promise<{ group: BreedingGroup; facts: GroupFacts<Animal> } | undefined> {
  const groups = await repositoryFor<BreedingGroup>(db, "breedingGroups").list({ propertyId });
  const group = currentGroup(groups, now);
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
      dropOffs: dropOffs.filter((drop) => drop.groupId === group.id),
      animals,
      steps,
      heats,
      breedings,
      calvings,
    },
  };
}

export const EMPTY_BREEDER_VIEW: BreederView = { needsBred: [], watch: [], cows: [], feedings: [] };

export async function breederView(
  propertyId: Ulid,
  now: Date,
  db: Database = database(),
): Promise<BreederView> {
  const found = await groupFacts(propertyId, now, db);
  if (found === undefined) return EMPTY_BREEDER_VIEW;
  const { group, facts } = found;
  const { phase, day } = phaseOf(group, now);
  const { inHeat, watch } = needsBred(facts, now);

  const cows = groupCattle(facts).map((cow): BreederCow => {
    const heat = liveHeat(facts, cow.id, now);
    return {
      id: cow.id,
      tag: tagOf(cow),
      ours: cow.ownership !== "client",
      done: carrying(facts, cow.id) || bredInGroup(facts, cow.id, facts.breedings) !== undefined,
      heat: heat === undefined ? undefined : heat.standing ? "standing" : "patch",
    };
  });

  return {
    group: { name: group.name, startsOn: group.startsOn, phase, day },
    needsBred: inHeat.map(({ cow, heat, breedBy }) => ({
      id: cow.id,
      tag: tagOf(cow),
      standing: heat.standing,
      firstSeen: heat.first,
      breedBy,
    })),
    watch: watch.map(tagOf),
    cows,
    feedings: await groupFeedings(propertyId, group, now, db),
  };
}

/** Today's feeding trips in the group's pasture, from its feeding plan. */
async function groupFeedings(
  propertyId: Ulid,
  group: BreedingGroup,
  now: Date,
  db: Database,
): Promise<BreederFeeding[]> {
  if (group.feedingPlanId === undefined) return [];
  const plan = await repositoryFor<FeedingPlan>(db, "feedingPlans").findById(group.feedingPlanId);
  if (plan === undefined || plan.propertyId !== propertyId || plan.placeZoneId === undefined) {
    return [];
  }
  const [occurrences, tasks] = await Promise.all([
    feedingOccurrences(propertyId, startOfDay(now), now, db),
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
  const found = await groupFacts(propertyId, now, db);
  if (found === undefined) return undefined;
  return groupCattle(found.facts).some((cow) => cow.id === animalId) ? found.group : undefined;
}

async function create(
  db: Database,
  propertyId: Ulid,
  linkId: Ulid,
  entity: "heatRecords" | "breedingRecords",
  record: Record<string, unknown> & { id: Ulid },
  at: Date,
): Promise<BreederOutcome> {
  const changes = diff({}, record as unknown as Record<string, FieldValue>, {
    at,
    deviceId: `breeder:${linkId}`,
  });
  const result = await applyPushAndMark(
    db,
    [
      {
        id: encodeUlid(at.getTime()),
        operation: "create",
        patch: { entity, recordId: record.id, changes },
        queuedAt: at,
        deviceId: `breeder:${linkId}`,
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
    linkId: Ulid;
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
  return create(db, input.propertyId, input.linkId, "heatRecords", record, now);
}

export async function breederMarkBred(
  input: { propertyId: Ulid; linkId: Ulid; animalId: Ulid; at: Date },
  db: Database = database(),
): Promise<BreederOutcome> {
  const now = new Date();
  const group = await inGroup(input.propertyId, input.animalId, now, db);
  if (group === undefined) return { ok: false, reason: "That cow is not in the breeding group." };
  const record = {
    id: encodeUlid(now.getTime()),
    propertyId: input.propertyId,
    createdAt: now,
    updatedAt: now,
    damId: input.animalId,
    method: "AI",
    date: input.at,
    groupId: group.id,
  };
  if (!breedingRecordSchema.safeParse(record).success) {
    return { ok: false, reason: "That breeding could not be saved." };
  }
  return create(db, input.propertyId, input.linkId, "breedingRecords", record, now);
}

/** Tick, or un-tick, one of the group's feedings. */
export async function breederTickFeeding(
  input: { propertyId: Ulid; linkId: Ulid; key: string; done: boolean },
  db: Database = database(),
): Promise<BreederOutcome> {
  const now = new Date();
  const found = await groupFacts(input.propertyId, now, db);
  if (found === undefined) return { ok: false, reason: "There is no breeding group right now." };
  const feedings = await groupFeedings(input.propertyId, found.group, now, db);
  if (!feedings.some((feeding) => feeding.key === input.key)) {
    return { ok: false, reason: "That feeding is not on today's list." };
  }
  const outcome = await tickChore(
    {
      propertyId: input.propertyId,
      actorId: input.linkId,
      sourceKey: input.key,
      date: now,
      at: now,
      done: input.done,
      deviceId: `breeder:${input.linkId}`,
    },
    db,
  );
  return outcome.ok ? { ok: true, id: outcome.taskId } : outcome;
}
