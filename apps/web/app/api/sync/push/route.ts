import { NextResponse } from "next/server";

import {
  can,
  canWriteEntity,
  capabilityToWrite,
  encodeUlid,
  systemClock,
  type OutboxEntry,
  type PushRejection,
  type Ulid,
} from "@galaxy-farm/core";

import { syncErrorResponse } from "@/lib/api-errors";
import { currentActor } from "@/lib/auth";
import { database } from "@/lib/credential-store";
import { findDevice } from "@/lib/device-store";
import { kioskBoardFor } from "@/lib/kiosk-boards";
import { reviveOutboxEntries } from "@/lib/sync-payload";
import { applyPushAndMark } from "@/lib/change-stamp";
import { refuseWithdrawnDeliveries } from "@/lib/delivery-guard";
import { refuseHeldEggSales } from "@/lib/egg-sale-guard";
import { photoKeysToPurge, removePurgedPhotos } from "@/lib/photos/purge-objects";
import { fileStorage } from "@/lib/storage";

/**
 * /api/sync/push — a device's queued work, applied and merged (spec §4.2).
 *
 * The property comes from the session and never from the payload. A device may
 * only write into the property it is signed in to, and `propertyId` is a
 * reserved patch field precisely so a body cannot argue otherwise.
 *
 * **Capability is checked per entity, here.** Being allowed to sync is not the
 * same as being allowed to write everything a device holds: this is a POST
 * endpoint, and §4.3 is explicit that hiding the screen that would have
 * produced a patch prevents nobody from posting one. Most entities need
 * `records.write`, which every member has; a few need their own capability,
 * and `ENTITY_WRITE_CAPABILITY` in the kernel is the list.
 */

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const actor = await currentActor();
  if (actor === undefined) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  // §4.3: housesitters, customers and breeders do not push. Their few writes
  // go through use cases that check their own capability. A paired barn
  // screen does (the owner, 2026-12-14: it records everything a person can),
  // unless it is locked to one board: a lock is a device setting the role
  // cannot see, and that board's writes have their own server actions. A
  // screen that cannot be looked up is refused rather than let through.
  if (actor.role !== "owner" && actor.role !== "member" && actor.role !== "kiosk") {
    return NextResponse.json({ error: "Not permitted to sync" }, { status: 403 });
  }
  if (actor.role === "kiosk" && !(await unlockedScreen(actor.deviceId))) {
    return NextResponse.json(
      { error: "This screen is locked to one board, so it records only that board" },
      { status: 403 },
    );
  }

  let entries: readonly OutboxEntry[];
  try {
    entries = reviveOutboxEntries(await request.json());
  } catch (error) {
    // A malformed body is the client's problem to fix, not something to retry.
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Malformed payload" },
      { status: 400 },
    );
  }

  // Refused rather than dropped, and refused *before* anything is merged. The
  // device's outbox counts a rejection against the entry and sets it aside
  // after a few, which is what puts it in the sync panel's stuck count instead
  // of retrying a write that will never be allowed until the day somebody's
  // role changes. The reason names the capability, because the ordinary cause
  // of this is a role that changed after the work was queued, not an attack.
  const now = new Date();
  const permitted: OutboxEntry[] = [];
  const refused: PushRejection[] = [];

  for (const entry of entries) {
    // "Delete for good" is owner-only (§4.5 clause 4), whoever may write the record.
    if (entry.operation === "purge" && !can(actor, "records.purge", now)) {
      refused.push({
        id: entry.id,
        reason: "Deleting for good needs records.purge, which only the owner has.",
      });
    } else if (canWriteEntity(actor, entry.patch.entity, now)) {
      permitted.push(entry);
    } else {
      refused.push({
        id: entry.id,
        reason: `Writing ${entry.patch.entity} needs ${capabilityToWrite(entry.patch.entity)}, which this account does not have.`,
      });
    }
  }

  try {
    // The packer-delivery rule has no override, so it is judged here too and
    // not only on the screens that normally write the row.
    const judged = await refuseWithdrawnDeliveries(database(), actor.propertyId, permitted);
    permitted.splice(0, permitted.length, ...judged.allowed);
    refused.push(...judged.refused);
    // An egg sale in a medicine hold needs its reason, wherever the row came from.
    const eggs = await refuseHeldEggSales(database(), actor.propertyId, permitted);
    permitted.splice(0, permitted.length, ...eggs.allowed);
    refused.push(...eggs.refused);
    const photoKeys = await photoKeysToPurge(database(), actor.propertyId, permitted);
    const result = await applyPushAndMark(database(), permitted, {
      propertyId: actor.propertyId,
      clock: systemClock(),
      ids: { next: () => encodeUlid(Date.now()) },
    });
    // crud-guard: allow-unconfirmed — server side of a delete-for-good the owner already confirmed on the device
    await removePurgedPhotos(fileStorage(), photoKeys, permitted, result.accepted);

    return NextResponse.json({ ...result, rejected: [...refused, ...result.rejected] });
  } catch (error) {
    // A push that fails silently is the expensive one: the outbox keeps the
    // work, but nobody is told it is not leaving the device.
    return syncErrorResponse(error, "push");
  }
}

/** A paired screen that is still there and not locked to one board. */
async function unlockedScreen(deviceId: string | undefined): Promise<boolean> {
  if (deviceId === undefined) return false;
  try {
    const device = await findDevice(deviceId as Ulid);
    return device !== undefined && kioskBoardFor(device.lockedToBoard) === undefined;
  } catch {
    return false;
  }
}
