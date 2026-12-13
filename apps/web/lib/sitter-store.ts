import {
  diff,
  encodeUlid,
  isOnFarm,
  occurrenceId,
  occursOn,
  systemClock,
  taskFromTemplate,
  type Animal,
  type ChoreEntry,
  type ChoreTemplate,
  type ChoreWeather,
  type Contact,
  type FeedingPlan,
  type FieldValue,
  type Task,
  type Ulid,
  type WaterSource,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import type { CareGuide, GuideSection } from "@galaxy-farm/module-housesitting";
import type { HealthRecord } from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";
import type { Bed, Crop, Planting, Variety } from "@galaxy-farm/module-garden";
import { isPet } from "@galaxy-farm/module-pets";
import type { Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import { guideForSitter, guideIncludes, visibleToSitter } from "@/lib/care-guide-selection";
import { database } from "@/lib/credential-store";
import { eggChoresFor, isEggChoreKey } from "@/lib/egg-chores";
import { feedingChoresFor, feedingChoreText } from "@/lib/feeding-chores";
import { guideGarden, type GuideGarden } from "@/lib/guide-composition";
import { weatherSnapshot } from "@/lib/weather-service";
import { choreWeatherDay, isWeatherChoreKey, weatherChores, weatherJobs } from "@/lib/weather-jobs";
import { applyPushAndMark } from "@/lib/change-stamp";
import { fromWallClock, isTimeZone, wallClock } from "@/lib/farm-time";
import { varietyFacts } from "@/lib/garden";
import { propertyFor } from "@/lib/weather-service";

export { guideForSitter, guideIncludes, visibleToSitter };

/**
 * What a housesitter's browser is allowed to be given (spec §4.3, §5.10).
 *
 * `/sitter` is the one signed-in surface that does **not** read from the
 * device, and the reason is the same one that keeps `users` off devices: a
 * sync pull is scoped to a property, not to a capability, so a housesitter
 * running the sync engine would end up holding the whole farm in IndexedDB —
 * every sale price, every contact, every treatment — on a phone that goes home
 * with them at the end of the week. `care.read` is not `records.read`, and the
 * difference has to be real somewhere.
 *
 * So the reads happen here, on the server, per request, and they are narrow by
 * construction: seven tables out of thirty-five, two of them filtered further.
 * Nothing about sales, breeding, purchases, the medicine fridge or the roadmap
 * is fetched at all.
 *
 * The cost is that this surface needs signal, where the rest of the app does
 * not. That is the trade §5.10 already makes: the offline copy of the guide is
 * the printed one, which is why the PDF is first in its list of three outputs.
 */

export interface SitterView {
  /** The guide in use. More than one may exist; only a live one is served. */
  readonly guide: CareGuide | undefined;
  readonly sections: readonly GuideSection[];
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  readonly assignments: readonly ZoneAssignment[];
  /** Emergency and vet only — the rest of the CRM is none of their business. */
  readonly contacts: readonly Contact[];
  readonly templates: readonly ChoreTemplate[];
  readonly tasks: readonly Task[];
  readonly plans: readonly FeedingPlan[];
  readonly feeds: readonly FeedType[];
  /** The flocks and their headcount log, for the egg round. */
  readonly flocks: readonly Flock[];
  readonly flockAdjustments: readonly FlockAdjustment[];
  /** Pets only. A herd's treatment history is not care information. */
  readonly petHealth: readonly HealthRecord[];
  /**
   * The garden already composed (GARDEN-R17): bed names, crops and the note on
   * the garden, never the beds' or plantings' rows. Only read when the guide
   * has a Garden section.
   */
  readonly garden?: GuideGarden | undefined;
}

export const EMPTY_SITTER_VIEW: SitterView = {
  guide: undefined,
  sections: [],
  zones: [],
  animals: [],
  assignments: [],
  contacts: [],
  templates: [],
  tasks: [],
  plans: [],
  feeds: [],
  flocks: [],
  flockAdjustments: [],
  petHealth: [],
};

/** Everything the sitter surface renders, in one round trip's worth of reads. */
export async function sitterView(propertyId: Ulid, db: Database = database()): Promise<SitterView> {
  const query = { propertyId };

  const [
    guides,
    sections,
    zones,
    animals,
    assignments,
    contacts,
    templates,
    tasks,
    plans,
    feeds,
    flocks,
    flockAdjustments,
  ] = await Promise.all([
    repositoryFor<CareGuide>(db, "careGuides").list(query),
    repositoryFor<GuideSection>(db, "guideSections").list(query),
    repositoryFor<Zone>(db, "zones").list(query),
    repositoryFor<Animal>(db, "animals").list(query),
    repositoryFor<ZoneAssignment>(db, "zoneAssignments").list(query),
    repositoryFor<Contact>(db, "contacts").list(query),
    repositoryFor<ChoreTemplate>(db, "choreTemplates").list(query),
    repositoryFor<Task>(db, "tasks").list(query),
    repositoryFor<FeedingPlan>(db, "feedingPlans").list(query),
    repositoryFor<FeedType>(db, "feedTypes").list(query),
    repositoryFor<Flock>(db, "flocks").list(query),
    repositoryFor<FlockAdjustment>(db, "flockAdjustments").list(query),
  ]);

  const guide = guideForSitter(guides);
  const petIds = new Set(
    animals.filter((animal) => isPet(animal) && isOnFarm(animal)).map((a) => a.id),
  );

  // Read whole and narrowed here rather than left to the component: a filter
  // in the markup is one somebody removes while tidying, and this one is the
  // difference between a care guide and the farm's books.
  const petHealth =
    petIds.size === 0
      ? []
      : (await repositoryFor<HealthRecord>(db, "healthRecords").list(query)).filter((record) =>
          petIds.has(record.animalId),
        );

  const garden = guideIncludes(guide, "garden")
    ? await Promise.all([
        repositoryFor<Bed>(db, "beds").list(query),
        repositoryFor<Planting>(db, "plantings").list(query),
        repositoryFor<Variety>(db, "varieties").list(query),
        repositoryFor<Crop>(db, "crops").list(query),
      ]).then(([beds, plantings, varieties, crops]) =>
        guideGarden(beds, plantings, varieties, crops, zones),
      )
    : undefined;

  return {
    guide,
    garden,
    sections:
      guide === undefined
        ? []
        : sections
            .filter((section) => section.careGuideId === guide.id)
            .sort((left, right) => left.order - right.order),
    zones,
    animals,
    assignments,
    contacts: contacts.filter(visibleToSitter),
    templates,
    tasks,
    plans,
    feeds,
    flocks,
    flockAdjustments,
    petHealth,
  };
}

export interface TickInput {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** The stored row, when the chore already has one. */
  readonly taskId?: Ulid | undefined;
  /**
   * The template behind a chore nobody has touched yet.
   *
   * An id rather than the record: this arrives from a browser, and a template
   * handed over by the caller is a title, a zone and an animal the caller
   * chose. The row is read here and checked against the property.
   */
  readonly templateId?: Ulid | undefined;
  /**
   * The derived occurrence's own id, for a chore with no record of any kind
   * behind it — a feeding trip, which is a sum over however many plans landed
   * on it. An id rather than the entry for the same reason `templateId` is an
   * id: the occurrence is re-derived from the plans here, so the title, the
   * amounts and the day are the farm's answer rather than the browser's.
   */
  readonly sourceKey?: string | undefined;
  /** The day being ticked, which is not always today. */
  readonly date: Date;
  readonly at: Date;
  readonly done: boolean;
  /**
   * Whose write this is, for the sync audit log. Defaults to the housesitter
   * themselves; a kiosk passes its own paired device id, so a chore ticked
   * from an unattended barn screen is attributed to the screen rather than to
   * whichever family member happened to be standing in front of it.
   */
  readonly deviceId?: string | undefined;
  /**
   * The zone of the device the tick came from (`lib/request-time-zone.ts`).
   * When it is missing, the property's own zone is used.
   */
  readonly timeZone?: string | undefined;
}

export type TickOutcome =
  { readonly ok: true; readonly taskId: Ulid } | { readonly ok: false; readonly reason: string };

/**
 * A sitter ticking a chore off (spec §5.10, §4.3 `chores.complete`).
 *
 * The write goes through `applyPush` rather than straight at the repository,
 * which matters more than it looks: the push path is the one place that
 * records per-field write times and an audit entry. A row saved around it
 * would have no field metadata, so the next device to edit that task would win
 * or lose the merge by accident rather than by timestamp — and a chore
 * silently un-ticking itself on the owner's phone is exactly the class of bug
 * §4.2 is built to prevent.
 *
 * Everything an admin device would do afterwards happens by itself: the row is
 * in Postgres, so the next pull carries it to every screen on the farm.
 */
/**
 * The farm's timezone, or undefined when the property has none this runtime
 * can use — in which case the tick keeps the process's local time, as before.
 */
export async function farmTimeZone(db: Database, propertyId: Ulid): Promise<string | undefined> {
  const property = await propertyFor(propertyId, db);
  return isTimeZone(property?.timezone) ? property.timezone : undefined;
}

/**
 * `date` and `at` as the farm's clock reads them, plus the way back.
 *
 * Due times are worked out by the kernel's local-time arithmetic. On the farm's
 * own screens local is the farm; here it is the server's zone (UTC on Netlify),
 * where an evening chore's 8 pm deadline is 2 pm in Texas — so a ticked evening
 * chore came back on every screen as a midday one. Days and deadlines are
 * therefore worked out on the farm's wall clock and brought back to a real
 * instant before they are stored.
 */
function onFarmClock(timeZone: string | undefined, date: Date, at: Date) {
  if (timeZone === undefined) return { day: date, now: at, store: (d: Date) => d };
  return {
    day: wallClock(date, timeZone),
    now: wallClock(at, timeZone),
    store: (d: Date) => fromWallClock(d, timeZone),
  };
}

export async function tickChore(input: TickInput, db: Database = database()): Promise<TickOutcome> {
  const { propertyId, actorId, date, at, done } = input;

  const clock = systemClock();
  const ids = { next: () => encodeUlid(at.getTime()) };
  const deviceId = input.deviceId ?? `sitter:${actorId}`;

  /**
   * A projected occurrence has no row yet, and finishing it writes one
   * *already complete* rather than writing an empty one and updating it. One
   * patch instead of two, and no window in which a crash leaves a chore that
   * exists and was never done.
   */
  if (input.taskId === undefined) {
    if (input.sourceKey !== undefined) {
      return tickFeedingOccurrence(input, input.sourceKey, db);
    }
    if (input.templateId === undefined) {
      return { ok: false, reason: "That chore is not on today's list any more." };
    }
    const template = await repositoryFor<ChoreTemplate>(db, "choreTemplates").findById(
      input.templateId,
    );
    if (template === undefined || template.propertyId !== propertyId) {
      return { ok: false, reason: "That chore is not on this property." };
    }
    const timeZone = input.timeZone ?? (await farmTimeZone(db, propertyId));
    const farm = onFarmClock(timeZone, date, at);

    // The row this template's day already became, if it has one. A tick can
    // arrive twice (a barn screen sends one it kept with no signal until it is
    // answered), and a second row for one day is a chore that shows twice.
    const day = occurrenceId(template.id, farm.day);
    const claimed = (await repositoryFor<Task>(db, "tasks").list({ propertyId })).find(
      (task) =>
        task.templateId === template.id &&
        task.deletedAt === undefined &&
        occurrenceId(
          template.id,
          timeZone === undefined ? task.dueAt : wallClock(task.dueAt, timeZone),
        ) === day,
    );
    if (claimed !== undefined) return tickChore({ ...input, taskId: claimed.id }, db);

    if (!done) {
      // Nothing to un-tick: an occurrence with no row was never finished.
      return { ok: false, reason: "That chore had not been ticked." };
    }
    // The template has to actually fire on the day being ticked. Without this
    // the day is whatever the request said it was, and a chore could be
    // written onto a date the rule never produced.
    if (!occursOn(template, farm.day)) {
      return { ok: false, reason: "That chore is not on that day's list." };
    }

    const now = at;
    const fields = taskFromTemplate(template, farm.day);
    const record: Task = {
      id: encodeUlid(now.getTime()),
      propertyId,
      createdAt: now,
      updatedAt: now,
      ...fields,
      dueAt: farm.store(fields.dueAt),
      completedAt: now,
      completedBy: actorId,
    };

    const changes = diff({}, record as unknown as Record<string, FieldValue>, {
      at: now,
      deviceId,
    });

    const result = await applyPushAndMark(
      db,
      [
        {
          id: ids.next(),
          operation: "create",
          patch: { entity: "tasks", recordId: record.id, changes },
          queuedAt: now,
          deviceId,
          attempts: 0,
        },
      ],
      { propertyId, clock, ids },
    );

    return result.rejected.length === 0
      ? { ok: true, taskId: record.id }
      : { ok: false, reason: result.rejected[0]?.reason ?? "The farm refused that change." };
  }

  const existing = await repositoryFor<Task>(db, "tasks").findById(input.taskId);
  if (existing === undefined || existing.propertyId !== propertyId) {
    return { ok: false, reason: "That chore is not on this property." };
  }

  // Already done: the first tick's name and time stand. A tick can arrive
  // twice (a barn screen sends one it kept with no signal until it is
  // answered, and a lost answer is sent again), and the second one is not news.
  if (done && existing.completedAt !== undefined) return { ok: true, taskId: input.taskId };

  // Named explicitly, both ways. A patch carries the fields that changed, and
  // a key that is merely absent is not a change — dropping them would leave
  // the chore reading as done on every other device on the farm.
  const after = done
    ? { ...existing, completedAt: at, completedBy: actorId, updatedAt: at }
    : { ...existing, completedAt: undefined, completedBy: undefined, updatedAt: at };

  const changes = diff(
    existing as unknown as Record<string, FieldValue>,
    after as unknown as Record<string, FieldValue>,
    { at, deviceId },
  );

  if (changes.length === 0) return { ok: true, taskId: input.taskId };

  const result = await applyPushAndMark(
    db,
    [
      {
        id: ids.next(),
        operation: "update",
        patch: { entity: "tasks", recordId: input.taskId, changes },
        queuedAt: at,
        deviceId,
        attempts: 0,
      },
    ],
    { propertyId, clock, ids },
  );

  return result.rejected.length === 0
    ? { ok: true, taskId: input.taskId }
    : { ok: false, reason: result.rejected[0]?.reason ?? "The farm refused that change." };
}

/**
 * The weather's say in a sitter's day: its own chores, and what the forecast
 * shows for templates that wait on it. Never throws — a sitter with no
 * forecast gets the weather templates kept and no weather chores, the same
 * as an offline phone.
 */
export async function sitterWeather(
  propertyId: Ulid,
  date: Date,
  at: Date,
): Promise<{
  readonly derived: readonly ChoreEntry[];
  readonly weather: ReadonlySet<ChoreWeather> | undefined;
  readonly arrives: Partial<Record<ChoreWeather, Date>>;
}> {
  try {
    const snapshot = await weatherSnapshot(propertyId);
    return {
      derived: await weatherOccurrences(propertyId, date, at, database(), snapshot),
      ...choreWeatherDay(snapshot.forecast, snapshot.settings, date, snapshot.alerts),
    };
  } catch (error) {
    console.error("[sitter:weather]", error);
    return { derived: [], weather: undefined, arrives: {} };
  }
}

/** A day's feeding trips, rebuilt from the property's own plans. */
export async function feedingOccurrences(
  propertyId: Ulid,
  date: Date,
  at: Date,
  db: Database,
): Promise<ChoreEntry[]> {
  const [plans, zones, feeds] = await Promise.all([
    repositoryFor<FeedingPlan>(db, "feedingPlans").list({ propertyId }),
    repositoryFor<Zone>(db, "zones").list({ propertyId }),
    repositoryFor<FeedType>(db, "feedTypes").list({ propertyId }),
  ]);

  return feedingChoresFor(plans, feedingChoreText({ zones, feeds, propertyId }), date, at);
}

/**
 * A day's egg round, rebuilt from the flocks, so a tick is checked against
 * whether there were laying birds on the property that day.
 */
async function eggOccurrences(
  propertyId: Ulid,
  date: Date,
  at: Date,
  db: Database,
): Promise<ChoreEntry[]> {
  const [flocks, adjustments, zones] = await Promise.all([
    repositoryFor<Flock>(db, "flocks").list({ propertyId }),
    repositoryFor<FlockAdjustment>(db, "flockAdjustments").list({ propertyId }),
    repositoryFor<Zone>(db, "zones").list({ propertyId }),
  ]);

  return eggChoresFor({ flocks, adjustments, zones }, date, at);
}

/**
 * A day's weather chores — covers, ice, the garden — rebuilt from the same
 * forecast and records the screens read, so a tick from the barn is checked
 * against what the weather actually asked for that day.
 */
async function weatherOccurrences(
  propertyId: Ulid,
  date: Date,
  at: Date,
  db: Database,
  known?: Awaited<ReturnType<typeof weatherSnapshot>>,
): Promise<ChoreEntry[]> {
  const [snapshot, water, zones, plantings, varieties, crops] = await Promise.all([
    known ?? weatherSnapshot(propertyId),
    repositoryFor<WaterSource>(db, "waterSources").list({ propertyId }),
    repositoryFor<Zone>(db, "zones").list({ propertyId }),
    repositoryFor<Planting>(db, "plantings").list({ propertyId }),
    repositoryFor<Variety>(db, "varieties").list({ propertyId }),
    repositoryFor<Crop>(db, "crops").list({ propertyId }),
  ]);

  const jobs = weatherJobs({
    forecast: snapshot.forecast,
    settings: snapshot.settings,
    water,
    zones: zones.map((zone) => ({
      id: zone.id,
      name: zone.name,
      waterSourceIds: zone.waterSourceIds,
      active: zone.active,
    })),
    plantings,
    // The same rule the screens use, so a tick is checked against the same chore.
    tolerance: (planting) => varietyFacts(planting.varietyId, varieties, crops)?.frostTolerance,
    now: date,
  });
  return weatherChores(jobs, date, at);
}

/**
 * Ticking a feeding trip off (spec §2, §5.1).
 *
 * A feeding chore is derived, so there is no template to look up — the plans
 * are the record behind it. The occurrence is rebuilt here from the property's
 * own plans and matched by its derived id, which is what checks the day and
 * the trip at once: an id the plans do not produce on that date names nothing,
 * exactly as a template that does not fire on the day does.
 *
 * The row is written *already complete*, with `sourceKey` carrying the
 * occurrence's id so every device's day sheet drops the occurrence beside it.
 * If another screen got there first, the occurrence already has a row — this
 * tick belongs on that row, which also lets a stale screen un-tick it.
 */
async function tickFeedingOccurrence(
  input: TickInput,
  sourceKey: string,
  db: Database,
): Promise<TickOutcome> {
  const { propertyId, actorId, date, at, done } = input;
  const deviceId = input.deviceId ?? `sitter:${actorId}`;

  const tasks = await repositoryFor<Task>(db, "tasks").list({ propertyId });
  const claimed = tasks.find((task) => task.sourceKey === sourceKey);
  if (claimed !== undefined) {
    return tickChore({ ...input, taskId: claimed.id }, db);
  }

  if (!done) {
    // Nothing to un-tick: an occurrence with no row was never finished.
    return { ok: false, reason: "That chore had not been ticked." };
  }

  // Rebuilt on the farm's own clock (a tick from the barn at 11pm is that
  // day's), then matched by id: a weather chore against the weather's
  // occurrences, a feeding trip against the plans'.
  const farm = onFarmClock(input.timeZone ?? (await farmTimeZone(db, propertyId)), date, at);
  const entry = (
    isWeatherChoreKey(sourceKey)
      ? await weatherOccurrences(propertyId, farm.day, farm.now, db)
      : isEggChoreKey(sourceKey)
        ? await eggOccurrences(propertyId, farm.day, farm.now, db)
        : await feedingOccurrences(propertyId, farm.day, farm.now, db)
  ).find((occurrence) => occurrence.id === sourceKey);
  if (entry === undefined) {
    return { ok: false, reason: "That chore is not on that day's list." };
  }

  const record: Task = {
    id: encodeUlid(at.getTime()),
    propertyId,
    createdAt: at,
    updatedAt: at,
    sourceKey: entry.id,
    title: entry.title,
    ...(entry.detail === undefined ? {} : { detail: entry.detail }),
    dueAt: farm.store(entry.dueAt),
    ...(entry.zoneId === undefined ? {} : { zoneId: entry.zoneId }),
    ...(entry.animalId === undefined ? {} : { animalId: entry.animalId }),
    completedAt: at,
    completedBy: actorId,
  };

  const changes = diff({}, record as unknown as Record<string, FieldValue>, { at, deviceId });
  const result = await applyPushAndMark(
    db,
    [
      {
        id: encodeUlid(at.getTime()),
        operation: "create",
        patch: { entity: "tasks", recordId: record.id, changes },
        queuedAt: at,
        deviceId,
        attempts: 0,
      },
    ],
    { propertyId, clock: systemClock(), ids: { next: () => encodeUlid(at.getTime()) } },
  );

  return result.rejected.length === 0
    ? { ok: true, taskId: record.id }
    : { ok: false, reason: result.rejected[0]?.reason ?? "The farm refused that change." };
}
