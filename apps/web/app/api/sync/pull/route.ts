import { NextResponse } from "next/server";

import { can, type Ulid } from "@galaxy-farm/core";
import { pullSince, retryOnDroppedConnection, syncedEntities } from "@galaxy-farm/infra-db";

import { syncErrorResponse } from "@/lib/api-errors";
import { currentActor } from "@/lib/auth";
import { currentStamp, SETTLE_MS, stampSettled } from "@/lib/change-stamp";
import { database } from "@/lib/credential-store";
import { isDeviceLive } from "@/lib/device-store";
import { reviveCursors } from "@/lib/sync-payload";

/**
 * /api/sync/pull — everything changed since the device's cursor (spec §4.2).
 *
 * Scoped to the session's property, tombstones included. A deletion travels as
 * a record: one that simply stopped appearing would live on forever on the
 * device that missed the pull.
 *
 * A device that sends back the change stamp it last caught up to, and finds it
 * unchanged, is told "nothing new" without a database query — see
 * `lib/change-stamp.ts`. That is what lets Neon scale to zero between the
 * farm's actual edits instead of being woken every minute by every screen.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await currentActor();
  if (actor === undefined) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  // A pull is scoped to a property, not to a capability, so it is for the
  // roles that may read the whole record. A customer's device holds only their
  // own animals and a housesitter reads the care guide from the server
  // (lib/sitter-store.ts): both get nothing here rather than everything, and a
  // housesitter's stops with their window.
  if (!can(actor, "records.read", new Date())) {
    return NextResponse.json({ pages: [] });
  }

  let body: {
    cursors: ReturnType<typeof reviveCursors>;
    entities?: readonly string[];
    stamp?: string;
  };
  try {
    const raw = (await request.json()) as Record<string, unknown>;
    body = {
      cursors: reviveCursors(raw["cursors"]),
      ...(Array.isArray(raw["entities"]) ? { entities: raw["entities"] as string[] } : {}),
      ...(typeof raw["stamp"] === "string" ? { stamp: raw["stamp"] } : {}),
    };
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Malformed payload" },
      { status: 400 },
    );
  }

  // Read before the query, never after: a write that commits once this has
  // been read changes the stamp, so the device's next check pulls it.
  const stamp = await currentStamp(actor.propertyId);
  if (stamp !== undefined && body.stamp === stamp) {
    return NextResponse.json({ pages: [], stamp, unchanged: true });
  }

  try {
    // A revoked screen has to stop pulling within one sync interval, not merely
    // fail to sign in again whenever its JWT next expires — sessions here are
    // stateless (spec §4.3), so this is the live check that makes "revoke a
    // kiosk device" (§4.5) actually take effect promptly rather than eventually.
    if (actor.role === "kiosk") {
      const live =
        actor.deviceId !== undefined &&
        (await isDeviceLive(actor.deviceId as Ulid, actor.propertyId));
      if (!live)
        return NextResponse.json({ error: "This screen has been unpaired" }, { status: 401 });
    }

    // Inside the try along with the pull itself: this is a database query
    // too, and outside it a dropped connection escaped as a bare 500 with no
    // body — the "responded 500" a barn screen showed after sitting idle.
    const now = Date.now();
    const pages = await retryOnDroppedConnection(() =>
      pullSince(database(), {
        propertyId: actor.propertyId,
        cursors: body.cursors,
        settledBefore: new Date(now - SETTLE_MS),
        // An unrecognized entity is skipped rather than refused, so a device on
        // an older build still syncs everything else it knows about.
        entities: body.entities ?? syncedEntities(),
      }),
    );

    const settled = stamp !== undefined && stampSettled(stamp, now);
    return NextResponse.json({ pages, ...(settled ? { stamp } : {}) });
  } catch (error) {
    // Never a bare 500. A device whose sync is failing keeps working from its
    // local store, so nobody finds out unless the response says so.
    return syncErrorResponse(error, "pull");
  }
}
