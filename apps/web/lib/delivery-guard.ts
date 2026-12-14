import { and, eq, inArray, isNull } from "drizzle-orm";

import type { OutboxEntry, PushRejection, Ulid } from "@galaxy-farm/core";
import { deliveryRefusal, type HealthRecord } from "@galaxy-farm/module-cattle";
import { healthRecords, processingRecords, type Database } from "@galaxy-farm/infra-db";

/**
 * Packer deliveries inside a drug withdrawal, refused on the server.
 *
 * The owner's rule (2026-12-10) is that nothing overrides it, but the screens
 * were the only place it ran, and a delivery is an ordinary synced row: a
 * second tab, an older build or a device that queued the change offline could
 * still save one. This runs the same `deliveryRefusal` on a push, against the
 * health records the server holds, so the rule holds wherever the row came from.
 */
export async function refuseWithdrawnDeliveries(
  db: Database,
  propertyId: Ulid,
  entries: readonly OutboxEntry[],
): Promise<{ allowed: OutboxEntry[]; refused: PushRejection[] }> {
  const deliveries = entries.filter(
    (entry) => entry.patch.entity === "processingRecords" && entry.operation !== "purge",
  );
  if (deliveries.length === 0) return { allowed: [...entries], refused: [] };

  const valueOf = (entry: OutboxEntry, field: string): unknown =>
    entry.patch.changes.find((change) => change.field === field)?.value;

  // An edit may carry only the field that changed, so the rest comes from the row.
  const ids = deliveries.map((entry) => entry.patch.recordId);
  const existing = await db
    .select({
      id: processingRecords.id,
      animalId: processingRecords.animalId,
      deliveredOn: processingRecords.deliveredOn,
    })
    .from(processingRecords)
    .where(and(eq(processingRecords.propertyId, propertyId), inArray(processingRecords.id, ids)));
  const stored = new Map(existing.map((row) => [row.id, row]));

  const judged = deliveries.map((entry) => {
    const row = stored.get(entry.patch.recordId);
    const animalId = (valueOf(entry, "animalId") ?? row?.animalId) as string | undefined;
    const typed = valueOf(entry, "deliveredOn") ?? row?.deliveredOn;
    const deliveredOn =
      typed === undefined || typed === null ? undefined : new Date(typed as string);
    return { entry, animalId, deliveredOn };
  });

  const animalIds = [...new Set(judged.flatMap((one) => (one.animalId ? [one.animalId] : [])))];
  if (animalIds.length === 0) return { allowed: [...entries], refused: [] };

  const health = (await db
    .select()
    .from(healthRecords)
    .where(
      and(
        eq(healthRecords.propertyId, propertyId),
        inArray(healthRecords.animalId, animalIds),
        isNull(healthRecords.deletedAt),
      ),
    )) as unknown as HealthRecord[];

  const refused: PushRejection[] = [];
  const blocked = new Set<string>();
  for (const { entry, animalId, deliveredOn } of judged) {
    if (
      animalId === undefined ||
      deliveredOn === undefined ||
      Number.isNaN(deliveredOn.getTime())
    ) {
      continue;
    }
    const hold = deliveryRefusal(health, animalId as Ulid, deliveredOn);
    if (hold === undefined) continue;
    blocked.add(entry.id);
    refused.push({
      id: entry.id,
      reason: `A packer delivery is refused while ${hold.product ?? "a treatment"} is in withdrawal (clears ${hold.clearsOn.toISOString().slice(0, 10)}). Nothing overrides it.`,
    });
  }

  return { allowed: entries.filter((entry) => !blocked.has(entry.id)), refused };
}
