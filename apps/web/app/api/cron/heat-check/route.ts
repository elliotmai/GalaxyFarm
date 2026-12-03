import { eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";

import { compositeNotifier, type Ulid } from "@galaxy-farm/core";
import { allTables } from "@galaxy-farm/infra-db";

import { currentGroupFacts } from "@/lib/breeder-store";
import { markChanged } from "@/lib/change-stamp";
import { cronAuthorized } from "@/lib/cron-auth";
import { database } from "@/lib/credential-store";
import { fromWallClock } from "@/lib/farm-time";
import { heatCheckDue } from "@/lib/heat-check";
import { preferenceRouter } from "@/lib/notification-prefs";
import { pushNotifier } from "@/lib/notifier";
import { listUsers } from "@/lib/user-store";

/**
 * /api/cron/heat-check: the heat-check reminders after Lutalyse
 * (`lib/heat-check.ts`). Called every fifteen minutes by the site's own
 * scheduled function (`netlify/functions/heat-check.mts`).
 *
 * Each reminder is also a calendar entry keyed on the group and the slot.
 * That key is what keeps a second run from buzzing the phone twice: a slot
 * the calendar already has has already been sent.
 *
 * Phone only, never email: three emails a day for four days is noise. The
 * person's own setting for "Sync protocol step today" still applies, so
 * anybody can switch these off in Settings, Notifications.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ error: "Not authorized" }, { status: 401 });
  }

  const db = database();
  const now = new Date();
  const properties = await db
    .select({ id: allTables.properties.id })
    .from(allTables.properties)
    .where(isNull(allTables.properties.deletedAt));

  const push = pushNotifier(process.env, db);
  const send = push === undefined ? undefined : compositeNotifier({ push }, preferenceRouter(db));

  const summary: { propertyId: string; reminder?: string; sent: number; note?: string }[] = [];
  for (const { id } of properties) {
    const propertyId = id as Ulid;
    const found = await currentGroupFacts(propertyId, now, db);
    const due =
      found === undefined ? undefined : heatCheckDue(found.group, found.facts, found.wallNow);
    if (found === undefined || due === undefined) {
      summary.push({ propertyId, sent: 0 });
      continue;
    }

    // Asked before the write, because after it the answer is always yes.
    const seen = await db
      .select({ id: allTables.calendarEvents.id })
      .from(allTables.calendarEvents)
      .where(eq(allTables.calendarEvents.id, due.key));
    if (seen.length > 0) {
      summary.push({ propertyId, reminder: due.key, sent: 0, note: "Already sent" });
      continue;
    }

    await db
      .insert(allTables.calendarEvents)
      .values({
        id: due.key,
        propertyId,
        createdAt: now,
        updatedAt: now,
        title: due.title,
        detail: due.body,
        at: fromWallClock(due.at, found.timeZone),
        allDay: false,
      } as never)
      .onConflictDoNothing();
    await markChanged(propertyId);

    if (send === undefined) {
      summary.push({ propertyId, reminder: due.key, sent: 0, note: "No phone channel" });
      continue;
    }
    const recipients = (await listUsers(propertyId, now, db))
      .filter((managed) => managed.state === "active")
      .filter((managed) => managed.user.role === "owner" || managed.user.role === "member");
    let sent = 0;
    for (const managed of recipients) {
      try {
        await send.send({
          to: managed.user.email,
          subject: due.title,
          body: due.body,
          trigger: "sync_protocol_step_today",
        });
        sent += 1;
      } catch (error) {
        console.error("[heat-check]", error);
      }
    }
    summary.push({ propertyId, reminder: due.key, sent });
  }

  return NextResponse.json({ ranAt: now.toISOString(), properties: summary });
}

export async function GET(request: Request) {
  return POST(request);
}
