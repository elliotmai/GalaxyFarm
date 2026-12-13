import { and, eq, inArray, lt } from "drizzle-orm";

import {
  dayKey,
  REMINDER_AUDIENCES,
  type Animal,
  type DueItem,
  type ReminderAudience,
  type Ulid,
  resolveWatchSettings,
} from "@galaxy-farm/core";
import { reminderSends, repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  ourBreedings,
  type BreedingRecord,
  type CalvingRecord,
  type HealthRecord,
  type MedInventory,
  type SemenInventory,
  type TankReading,
  type PregCheckPlan,
} from "@galaxy-farm/module-cattle";
import type {
  Equipment,
  MaintenanceLog,
  MaintenanceRule,
  MeterReading,
} from "@galaxy-farm/module-equipment";
import type { Flock } from "@galaxy-farm/module-poultry";

import { dueLine, farmDueList, tankRule, type DueSources } from "@/lib/due-list";
import { wallClock } from "@/lib/farm-time";
import { ntfySend, ntfyTopic, type NtfyMessage } from "@/lib/ntfy";

/**
 * The reminder job (X-R2, build step 1): the due list, said out loud.
 *
 * Run every hour by `netlify/functions/reminders.mts`. It builds the same due
 * list Today and the barn board draw, on the farm's own clock, and posts what
 * is worth a buzz to ntfy: one topic per kind of person (question 4).
 *
 * - A dated reminder goes out in the morning on its notice days (a week before
 *   service is due, 14, 7 and 1 days before a withdrawal ends), and once more
 *   if it turns up already late.
 * - An alert on the semen tank goes out the hour it is first seen, whatever
 *   the hour, and again each morning until a new reading clears it.
 *
 * `reminder_sends` is its memory. A notice is claimed there before it is sent
 * and released if the send fails, so two runs cannot both send it and a notice
 * that did not go out is tried again the next hour.
 *
 * shortcut: a run killed between the claim and the send keeps the claim, so
 * that one notice is not retried that day (an alert still returns the next
 * morning). Give the claim a sent mark if that is ever seen.
 */

/** Nothing dated buzzes a phone before this hour on the farm's clock. */
export const MORNING_HOUR = 6;

/**
 * How long a sent notice is remembered. A thing left late for longer than
 * this is said once more when its old notice is forgotten: about once a year.
 */
const KEEP_DAYS = 400;

export interface ReminderNotice {
  readonly audience: ReminderAudience;
  /** One entry per item, each with the key that records it as sent. */
  readonly entries: readonly { readonly item: DueItem; readonly key: string }[];
}

/**
 * Who is owed which notices right now.
 *
 * `sent` is every key already recorded for the farm. A key is
 * `<audience>|<item id>@<due day>|<day sent>`: the part before the last bar
 * names one occurrence of a reminder (this oil change, not last year's), and
 * the last part is the day it was said.
 */
export function reminderNotices(
  items: readonly DueItem[],
  sent: ReadonlySet<string>,
  now: Date,
  wall: (instant: Date) => Date = (instant) => instant,
): ReminderNotice[] {
  const wallNow = wall(now);
  const today = dayKey(wallNow);
  const morning = wallNow.getHours() >= MORNING_HOUR;
  const said = new Set([...sent].map((key) => key.slice(0, key.lastIndexOf("|"))));

  return REMINDER_AUDIENCES.flatMap((audience) => {
    const entries = items.flatMap((item) => {
      if (!item.audience.includes(audience)) return [];

      const occurrence = `${audience}|${item.id}@${dayKey(wall(item.dueOn))}`;
      const key = `${occurrence}|${today}`;
      if (sent.has(key)) return [];

      const first = !said.has(occurrence);
      const owed = item.urgent
        ? first || morning
        : morning && (item.remindToday || (item.late && first));
      return owed ? [{ item, key }] : [];
    });
    return entries.length === 0 ? [] : [{ audience, entries }];
  });
}

/** What the phone shows for one notice. Names animals and machines, never people. */
export function noticeMessage(notice: ReminderNotice, site: string | undefined): NtfyMessage {
  const items = notice.entries.map((entry) => entry.item);
  const alert = items.find((item) => item.urgent);
  const lead = alert ?? (items[0] as DueItem);
  const one = items.length === 1;

  return {
    title: one || alert !== undefined ? lead.title : `${items.length} things coming due`,
    body: one
      ? dueLine(lead) || "Open GalaxyFarm to see it."
      : items
          .map((item) => {
            const line = dueLine(item);
            return line === "" ? item.title : `${item.title}: ${line}`;
          })
          .join("\n"),
    tags: [alert === undefined ? "calendar" : "warning"],
    ...(alert === undefined ? {} : { urgent: true }),
    // Only the owner's link is one anybody can open; Dad's is his own.
    ...(site === undefined || notice.audience !== "owner" ? {} : { click: `${site}/admin` }),
  };
}

/** Everything the due list reads, straight from the database. */
export async function loadDueSources(
  db: Database,
  propertyId: Ulid,
  watchSettings: unknown,
): Promise<DueSources> {
  const query = { propertyId };
  const [
    animals,
    everyBreeding,
    calvings,
    health,
    meds,
    equipment,
    maintenanceRules,
    maintenanceLogs,
    meterReadings,
    tankReadings,
    semen,
    flocks,
  ] = await Promise.all([
    repositoryFor<Animal>(db, "animals").list(query),
    repositoryFor<BreedingRecord>(db, "breedingRecords").list(query),
    repositoryFor<CalvingRecord>(db, "calvingRecords").list(query),
    repositoryFor<HealthRecord>(db, "healthRecords").list(query),
    repositoryFor<MedInventory>(db, "medInventory").list(query),
    repositoryFor<Equipment>(db, "equipment").list(query),
    repositoryFor<MaintenanceRule>(db, "maintenanceRules").list(query),
    repositoryFor<MaintenanceLog>(db, "maintenanceLogs").list(query),
    repositoryFor<MeterReading>(db, "meterReadings").list(query),
    repositoryFor<TankReading>(db, "tankReadings").list(query),
    repositoryFor<SemenInventory>(db, "semenInventory").list(query),
    repositoryFor<Flock>(db, "flocks").list(query),
  ]);

  return {
    propertyId,
    animals,
    breedings: ourBreedings(everyBreeding, animals),
    calvings,
    health,
    meds,
    equipment,
    maintenanceRules,
    maintenanceLogs,
    meterReadings,
    tankReadings,
    semen,
    flocks,
    tankRule: tankRule(watchSettings),
    pregCheck: pregCheckPlan(watchSettings),
  };
}

/** The farm's check method and days, as Settings holds them. */
function pregCheckPlan(watchSettings: unknown): PregCheckPlan {
  const settings = resolveWatchSettings(watchSettings);
  return { method: settings.pregCheckMethod, days: settings.pregCheckDays };
}

export interface ReminderRun {
  readonly propertyId: string;
  /** How many rows are on the due list. */
  readonly due: number;
  /** How many reminders went to each kind of person. */
  readonly sent: Partial<Record<ReminderAudience, number>>;
  readonly notes: readonly string[];
}

/** One farm, one run: build the list, send what is owed, remember what went. */
export async function runReminders(
  db: Database,
  property: {
    readonly id: Ulid;
    readonly timeZone: string;
    readonly watchSettings: unknown;
  },
  now: Date,
  env: Readonly<Record<string, string | undefined>> = process.env,
  fetcher: typeof fetch = fetch,
): Promise<ReminderRun> {
  const wall = (instant: Date) => wallClock(instant, property.timeZone);
  const sources = await loadDueSources(db, property.id, property.watchSettings);
  const items = farmDueList(sources, now, { wall });

  await db
    // crud-guard: allow-unconfirmed — the job's own send log, past the age it can matter
    .delete(reminderSends)
    .where(
      and(
        eq(reminderSends.propertyId, property.id),
        lt(reminderSends.sentAt, new Date(now.getTime() - KEEP_DAYS * 86_400_000)),
      ),
    );
  const remembered = await db
    .select({ key: reminderSends.key })
    .from(reminderSends)
    .where(eq(reminderSends.propertyId, property.id));

  const site = env["GALAXYFARM_PUBLIC_URL"]?.trim().replace(/\/$/, "") || undefined;
  const sent: Partial<Record<ReminderAudience, number>> = {};
  const notes: string[] = [];

  for (const notice of reminderNotices(
    items,
    new Set(remembered.map((row) => row.key)),
    now,
    wall,
  )) {
    const topic = ntfyTopic(notice.audience, env);
    if (topic === undefined) {
      // Not claimed, so it goes out once a topic is set.
      notes.push(`No ntfy topic is set for the ${notice.audience}`);
      continue;
    }

    // Claim first: a key another run already holds is not ours to send.
    const claimed = await db
      .insert(reminderSends)
      .values(
        notice.entries.map((entry) => ({ propertyId: property.id, key: entry.key, sentAt: now })),
      )
      .onConflictDoNothing()
      .returning({ key: reminderSends.key });
    const mine = new Set(claimed.map((row) => row.key));
    const entries = notice.entries.filter((entry) => mine.has(entry.key));
    if (entries.length === 0) continue;

    const delivered = await ntfySend(topic, noticeMessage({ ...notice, entries }, site), fetcher);
    if (delivered) {
      sent[notice.audience] = entries.length;
      continue;
    }

    // crud-guard: allow-unconfirmed — releases this run's own claim so the notice is retried
    await db.delete(reminderSends).where(
      and(
        eq(reminderSends.propertyId, property.id),
        inArray(
          reminderSends.key,
          entries.map((entry) => entry.key),
        ),
      ),
    );
    notes.push(`ntfy did not take the ${notice.audience}'s notice; it is tried again next run`);
  }

  return { propertyId: property.id, due: items.length, sent, notes };
}
