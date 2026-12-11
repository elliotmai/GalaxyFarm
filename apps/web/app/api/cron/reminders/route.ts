import { isNull } from "drizzle-orm";
import { NextResponse } from "next/server";

import type { Ulid } from "@galaxy-farm/core";
import { allTables } from "@galaxy-farm/infra-db";

import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { cronAuthorized } from "@/lib/cron-auth";
import { database } from "@/lib/credential-store";
import { isTimeZone } from "@/lib/farm-time";
import { runReminders, type ReminderRun } from "@/lib/reminder-job";
import { ownerNotifier, watchScales } from "@/lib/tank-scale-store";

/**
 * /api/cron/reminders: the due list, sent to phones (`lib/reminder-job.ts`).
 * Called every hour by the site's own scheduled function
 * (`netlify/functions/reminders.mts`).
 *
 * One farm failing does not stop the next: its error is in the summary, and
 * the hour after tries it again.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const db = database();
  const now = new Date();
  const properties = await db
    .select({
      id: allTables.properties.id,
      timezone: allTables.properties.timezone,
      watchSettings: allTables.properties.watchSettings,
    })
    .from(allTables.properties)
    .where(isNull(allTables.properties.deletedAt));

  const summary: (ReminderRun | { propertyId: string; error: string })[] = [];
  for (const property of properties) {
    try {
      summary.push(
        await runReminders(
          db,
          {
            id: property.id as Ulid,
            timeZone: isTimeZone(property.timezone) ? property.timezone : DEFAULT_TIMEZONE,
            watchSettings: property.watchSettings,
          },
          now,
        ),
      );
    } catch (error) {
      console.error("[reminders]", property.id, error);
      summary.push({ propertyId: property.id, error: "This farm's reminders did not run" });
    }
  }

  // A scale that has gone quiet cannot raise anything itself.
  try {
    await watchScales(db, now, ownerNotifier());
  } catch (error) {
    console.error("[scales:watch]", error);
  }

  return NextResponse.json({ ranAt: now.toISOString(), properties: summary });
}

export function GET(request: Request) {
  return POST(request);
}
