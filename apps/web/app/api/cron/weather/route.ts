import { and, eq, inArray, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";

import {
  coverAlert,
  faucetAlert,
  localDay,
  localHour,
  displayName,
  isWithinLead,
  WATCH_SIGNALS,
  type Animal,
  type Forecast,
  type Property,
  type WaterSource,
  type Zone,
  type Ulid,
  type WatchSettings,
} from "@galaxy-farm/core";
import { allTables, repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  calvingWatch,
  ourBreedings,
  describeWatch,
  type BreedingRecord,
  type CalvingRecord,
  type CalvingWatchCard,
} from "@galaxy-farm/module-cattle";
import type { Crop, PlannedPlanting, Variety } from "@galaxy-farm/module-garden";

import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { markChanged } from "@/lib/change-stamp";
import { cronAuthorized } from "@/lib/cron-auth";
import { database } from "@/lib/credential-store";
import {
  frostAlerts,
  gardenDigests,
  plantingWindowAlerts,
  type GardenAlert,
} from "@/lib/garden-watch";
import { sendFreezeAlert } from "@/lib/freeze-notify";
import { hiveConfig } from "@/lib/hive-notify";
import { alertNotifier, noChannelReason } from "@/lib/notifier";
import { preferenceRouter } from "@/lib/notification-prefs";
import { ntfySend, ntfyTopic } from "@/lib/ntfy";
import { farmTimeZone } from "@/lib/sitter-store";
import { listUsers } from "@/lib/user-store";
import { weatherSnapshot } from "@/lib/weather-service";

/**
 * /api/cron/weather — the scheduled poll (spec §6).
 *
 * Runs on a schedule, reads the forecast for each property's coordinates, and
 * projects it — plus the garden's season plan — onto the calendar. Calendar
 * events rather than a push straight to a phone, deliberately: an event syncs
 * to every device (§4.2) and is there when somebody looks, whereas a
 * notification that arrives while a person is moving cattle is a notification
 * they will never see again.
 *
 * The garden also notifies, because a planting window is the one thing here
 * that is useless found late — a calendar entry read on Sunday about a window
 * that opened on Tuesday is a fortnight of the season already gone. Whether
 * that arrives as mail, as a push notification, or as both is the notifier's
 * business and not this route's (§6).
 *
 * **Idempotent by construction.** The poll runs on a schedule nobody controls
 * to the minute and may run twice; each watch produces an event keyed to the
 * cow and the day, so a second run in the same day updates rather than adds. A
 * calendar with four copies of the same 2am warning is a calendar people stop
 * reading.
 *
 * Authorization is a shared secret in a header rather than a session: the
 * caller is a scheduler, not a person. With no secret configured the route
 * refuses rather than running open — a cron endpoint that anybody can trigger
 * is a way to spend somebody else's API quota.
 */

export const dynamic = "force-dynamic";

/**
 * The calendar entry one watch card produces.
 *
 * The id is derived from the breeding record and the date rather than random,
 * which is the whole of the idempotency: the same cow on the same day is the
 * same event, whether this is the first poll of the day or the fourth.
 */
function watchEventId(card: CalvingWatchCard, day: string): string {
  return `watch-${card.breedingRecordId}-${day}`;
}

/** What one property's garden produced this run. */
interface GardenResult {
  readonly written: number;
  /** Messages handed to the notifier — one per recipient per trigger. */
  readonly notified: number;
  readonly note?: string;
}

/**
 * The garden's half of the poll (spec §5.5, §6).
 *
 * Two triggers with different dependencies, which is why they are gathered
 * here and not in the calving loop below. A planting window comes out of the
 * season plan and needs no forecast at all — a property whose coordinates have
 * never been entered still has to be told to start its tomatoes — while a
 * frost warning obviously does. So the forecast is optional here, and only the
 * frost half is skipped when there is none.
 *
 * Both reach the calendar, and anything the calendar has not seen before also
 * reaches whoever asked to hear about it. Keying the event on what the alert is *about* is what
 * makes that safe: on the second poll of the day the row already exists, so
 * nothing is new, so no second email goes out.
 *
 * **These rows are what the unified calendar should read** (#31). They are
 * ordinary `CalendarEvent`s written the same way the calving watch writes its
 * own, under keys `windowKey` and `frostKey` mint — not a second projection
 * path built alongside the first. A calendar that re-derived planting windows
 * from `plannedPlantings` itself would draw every window twice, once from each
 * source, and the two would disagree the moment a plan was realized between
 * polls.
 */
async function runGardenWatch(
  db: Database,
  property: Property,
  forecast: Forecast | undefined,
  settings: WatchSettings,
  now: Date,
): Promise<GardenResult> {
  const propertyId = property.id;

  const planned = (await db
    .select()
    .from(allTables.plannedPlantings)
    .where(
      and(
        eq(allTables.plannedPlantings.propertyId, propertyId),
        isNull(allTables.plannedPlantings.deletedAt),
      ),
    )) as unknown as PlannedPlanting[];

  const varieties = (await db
    .select()
    .from(allTables.varieties)
    .where(
      and(eq(allTables.varieties.propertyId, propertyId), isNull(allTables.varieties.deletedAt)),
    )) as unknown as Variety[];

  const crops = (await db
    .select()
    .from(allTables.crops)
    .where(
      and(eq(allTables.crops.propertyId, propertyId), isNull(allTables.crops.deletedAt)),
    )) as unknown as Crop[];

  const alerts: GardenAlert[] = [
    ...plantingWindowAlerts(planned, varieties, crops, now),
    ...(forecast === undefined
      ? []
      : frostAlerts(forecast.daily, property.growingZone, settings, property)),
  ];

  if (alerts.length === 0) return { written: 0, notified: 0 };

  // Which of these the calendar has already seen. Asked before the upsert,
  // because after it the answer is always "all of them".
  const existing = await db
    .select({ id: allTables.calendarEvents.id })
    .from(allTables.calendarEvents)
    .where(
      inArray(
        allTables.calendarEvents.id,
        alerts.map((alert) => alert.key),
      ),
    );
  const seen = new Set(existing.map((row) => row.id));

  for (const alert of alerts) {
    const row = {
      id: alert.key,
      propertyId,
      createdAt: now,
      updatedAt: now,
      title: alert.title,
      detail: alert.detail,
      at: alert.at,
      allDay: true,
    };

    await db
      .insert(allTables.calendarEvents)
      .values(row as never)
      .onConflictDoUpdate({
        target: allTables.calendarEvents.id,
        set: { title: row.title, detail: row.detail, at: row.at, updatedAt: now },
      });
  }

  const digests = gardenDigests(alerts.filter((alert) => !seen.has(alert.key)));
  if (digests.length === 0) return { written: alerts.length, notified: 0 };

  // A frost warning also goes to the owner's ntfy topic (GARDEN-R5): it has to
  // reach somebody who does not read email, and it does not wait on the email
  // and push channels below being set up.
  const frost = digests.find((digest) => digest.trigger === "frost_warning");
  const ownerTopic = ntfyTopic("owner");
  if (frost !== undefined && ownerTopic !== undefined) {
    await ntfySend(ownerTopic, { title: frost.subject, body: frost.body, tags: ["snowflake"] });
  }

  const send = alertNotifier();
  if (send === undefined) {
    // §6 treats an unreachable third party as something to report and skip.
    // The calendar entries are written either way, which is the half that
    // syncs to every device.
    return {
      written: alerts.length,
      notified: 0,
      note: noChannelReason() ?? "No notification channel is configured",
    };
  }

  // Owners and members. A housesitter is not being told about next February's
  // tomatoes, and a customer never sees the garden at all (§4.3).
  const recipients = (await listUsers(propertyId, now, db))
    .filter((managed) => managed.state === "active")
    .filter((managed) => managed.user.role === "owner" || managed.user.role === "member")
    .map((managed) => managed.user.email);

  let notified = 0;
  for (const to of recipients) {
    for (const digest of digests) {
      try {
        // The trigger rides along so the notifier can honor §6's per-trigger
        // preferences. Which channels that turns into is not this route's
        // business — that is the whole point of the port.
        await send.send({
          to,
          subject: digest.subject,
          body: digest.body,
          trigger: digest.trigger,
        });
        notified += 1;
      } catch (error) {
        // One bad address must not cost the others their mail, and it must not
        // take the calving watch down with it either.
        console.error("Garden digest failed", to, digest.trigger, error);
      }
    }
  }

  return { written: alerts.length, notified };
}

/** Local hours the two freeze alerts may go out: faucets for the evening, covers from midday. */
const FAUCET_HOURS = { from: 16, to: 22 } as const;
const COVER_FROM_HOUR = 11;

/**
 * Freeze alerts to the phone (Eli, 2026-12-23).
 *
 * Faucets: dripped whenever it is forecast to freeze or below tonight; sent
 * in the evening so there is time to act before bed. Tank covers: only for a
 * hard or prolonged freeze, only for tanks whose cover is not already on,
 * sent from midday so there is daylight to do it. Each is keyed to the farm's
 * day in the calendar, which doubles as the de-duplication: later polls the
 * same day update the row and send nothing.
 */
async function runFreezeWatch(
  db: Database,
  propertyId: Ulid,
  forecast: Forecast,
  settings: WatchSettings,
  timeZone: string,
  now: Date,
): Promise<number> {
  const hour = localHour(now, timeZone);
  const day = localDay(now, timeZone);
  const alerts: { key: string; title: string; detail: string }[] = [];

  const faucets = faucetAlert(forecast.hourly, now, timeZone, settings);
  if (faucets !== undefined && hour >= FAUCET_HOURS.from && hour < FAUCET_HOURS.to) {
    const low = Math.round(faucets.lowF);
    alerts.push({
      key: `freeze-faucets-${propertyId}-${day}`,
      title: `Freeze tonight — low ${low}°: drip faucets, heat lamps on`,
      detail: `Forecast to reach ${low}°F overnight (at or below ${settings.faucetDripF}°F). Before bed: drip the faucets and turn on the heat lamps in the well house and the water heater closet.`,
    });
  }

  if (hour >= COVER_FROM_HOUR) {
    const [water, zones] = await Promise.all([
      repositoryFor<WaterSource>(db, "waterSources").list({ propertyId }),
      repositoryFor<Zone>(db, "zones").list({ propertyId }),
    ]);
    const covers = coverAlert(
      forecast.hourly,
      water,
      zones.map((zone) => ({
        id: zone.id,
        name: zone.name,
        waterSourceIds: zone.waterSourceIds,
        active: zone.active,
      })),
      now,
      settings,
    );
    if (covers !== undefined) {
      const names = covers.targets.map((target) => target.waterSource.name).join(", ");
      const why =
        covers.kind === "hard"
          ? `hard freeze, low ${Math.round(covers.lowF)}°`
          : `prolonged freeze, ${covers.hours} hours at or below 32°`;
      alerts.push({
        key: `freeze-covers-${propertyId}-${localDay(covers.from, timeZone)}`,
        title: `Cover the tanks before dark — ${why}`,
        detail: `Cover is off on: ${names}. Expect a ${why}.`,
      });
    }
  }

  if (alerts.length === 0) return 0;

  const existing = await db
    .select({ id: allTables.calendarEvents.id })
    .from(allTables.calendarEvents)
    .where(
      inArray(
        allTables.calendarEvents.id,
        alerts.map((alert) => alert.key),
      ),
    );
  const seen = new Set(existing.map((row) => row.id));

  for (const alert of alerts) {
    const row = {
      id: alert.key,
      propertyId,
      createdAt: now,
      updatedAt: now,
      title: alert.title,
      detail: alert.detail,
      at: now,
      allDay: true,
    };
    await db
      .insert(allTables.calendarEvents)
      .values(row as never)
      .onConflictDoUpdate({
        target: allTables.calendarEvents.id,
        set: { title: row.title, detail: row.detail, updatedAt: now },
      });
  }

  const fresh = alerts.filter((alert) => !seen.has(alert.key));
  if (fresh.length === 0) return alerts.length;

  const recipients = (await listUsers(propertyId, now, db))
    .filter((managed) => managed.state === "active")
    .filter((managed) => managed.user.role === "owner" || managed.user.role === "member")
    .map((managed) => managed.user.email);
  const route = preferenceRouter(db);
  for (const alert of fresh) {
    await sendFreezeAlert(recipients, alert, {
      hive: hiveConfig(),
      ownerTopic: ntfyTopic("owner"),
      allowed: async (message) => (await route(message)).includes("push"),
    });
  }
  return alerts.length;
}

export async function POST(request: Request) {
  // The site's own scheduled function calls this (`netlify/functions/weather.mts`)
  // with the key every cron route shares; `CRON_SECRET` still works when set.
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const db = database();
  const now = new Date();

  const properties = await db
    .select()
    .from(allTables.properties)
    .where(isNull(allTables.properties.deletedAt));

  const summary: {
    propertyId: string;
    watched: number;
    written: number;
    garden: GardenResult;
    note?: string;
  }[] = [];

  for (const property of properties) {
    const propertyId = property.id as Ulid;
    // The farm's own calendar day, not UTC's. An evening run in Texas is
    // already tomorrow in UTC, so keying on the UTC day wrote a second
    // calving-watch event for the same cow on the same local day.
    const timeZone = (await farmTimeZone(db, propertyId)) ?? DEFAULT_TIMEZONE;
    const day = now.toLocaleDateString("en-CA", { timeZone });
    const snapshot = await weatherSnapshot(propertyId);
    const settings = snapshot.settings;

    // Before the forecast check, deliberately: the season plan's windows are a
    // calendar fact, not a weather one, and a property without coordinates
    // still has tomatoes to start.
    const garden = await runGardenWatch(
      db,
      property as unknown as Property,
      snapshot.forecast,
      settings,
      now,
    );
    // Garden alerts land as calendar events, which every device pulls.
    if (garden.written > 0) await markChanged(propertyId);

    if (snapshot.forecast === undefined) {
      // §6's last acceptance criterion, on the server side: an unreachable
      // forecast is reported and skipped, never retried into a rate limit.
      summary.push({
        propertyId,
        watched: 0,
        written: 0,
        garden,
        note: snapshot.unavailable ?? "No forecast",
      });
      continue;
    }

    const freezeWritten = await runFreezeWatch(
      db,
      propertyId,
      snapshot.forecast,
      settings,
      timeZone,
      now,
    ).catch((error: unknown) => {
      console.error("Freeze watch failed", error);
      return 0;
    });
    if (freezeWritten > 0) await markChanged(propertyId);

    const breedings = (await db
      .select()
      .from(allTables.breedingRecords)
      .where(
        and(
          eq(allTables.breedingRecords.propertyId, propertyId),
          isNull(allTables.breedingRecords.deletedAt),
        ),
      )) as unknown as BreedingRecord[];

    // What has already happened. A cow that calved on Tuesday is not somebody
    // to wake up for on Wednesday, and until this was read the alert went out
    // anyway — every night until her window closed.
    const calvings = (await db
      .select()
      .from(allTables.calvingRecords)
      .where(
        and(
          eq(allTables.calvingRecords.propertyId, propertyId),
          isNull(allTables.calvingRecords.deletedAt),
        ),
      )) as unknown as CalvingRecord[];

    const animals = (await db
      .select()
      .from(allTables.animals)
      .where(
        and(eq(allTables.animals.propertyId, propertyId), isNull(allTables.animals.deletedAt)),
      )) as unknown as Animal[];

    const byId = new Map(animals.map((animal) => [animal.id, animal]));

    const cards = calvingWatch(ourBreedings(breedings, animals), calvings, snapshot.forecast, now, {
      defaultGestationDays: settings.gestationDays,
      windowDays: settings.calvingWindowDays,
      calfChillF: settings.calfChillF,
      pressureFallHpa: settings.pressureFallHpa,
      fullMoonDays: settings.fullMoonDays,
    });

    let written = 0;

    for (const card of cards) {
      // Per-trigger opt-out and lead time, per §6. A signal switched off never
      // reaches the calendar, and one outside its lead is not news yet.
      const due = card.signals.filter(
        (signal) =>
          WATCH_SIGNALS.includes(signal.signal) &&
          isWithinLead(settings, signal.signal, signal.at, now),
      );

      const dam = byId.get(card.damId);
      const name = dam === undefined ? "A cow" : displayName(dam);
      const id = watchEventId(card, day);

      const row = {
        id,
        propertyId,
        createdAt: now,
        updatedAt: now,
        title:
          due.length === 0
            ? `${name} — day ${card.dayOfGestation}`
            : `Calving watch: ${name}, day ${card.dayOfGestation}`,
        detail: describeWatch({ ...card, signals: due }, name),
        at: now,
        allDay: true,
        animalId: card.damId,
      };

      // Upsert on the derived id. Two polls in one day update one row.
      await db
        .insert(allTables.calendarEvents)
        .values(row as never)
        .onConflictDoUpdate({
          target: allTables.calendarEvents.id,
          set: { title: row.title, detail: row.detail, updatedAt: now },
        });

      written += 1;
    }

    if (written > 0) await markChanged(propertyId);
    summary.push({ propertyId, watched: cards.length, written, garden });
  }

  return NextResponse.json({ ranAt: now.toISOString(), properties: summary });
}

/**
 * GET runs the same poll.
 *
 * Some schedulers only issue GETs. The secret is still required, so this is
 * not a weaker door.
 */
export async function GET(request: Request) {
  return POST(request);
}
