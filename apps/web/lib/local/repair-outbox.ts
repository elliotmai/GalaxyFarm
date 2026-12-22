import type { OutboxEntry, OutboxStore } from "@galaxy-farm/core";

/**
 * Sale prospects first went out naming their records by type ("CattleSale",
 * "SaleLot") instead of by table, so the server answered 'Unknown entity' and
 * set every one aside (Eli, 2026-12-22: 305 set aside, 338 waiting). The names
 * are fixed at the source; this puts the entries already queued on a device
 * right, keeps their changes exactly as they were, and gives them a fresh run
 * at the server. Nothing is deleted, and it does nothing once they are right.
 */
const RENAMED: Readonly<Record<string, string>> = {
  CattleSale: "cattleSales",
  SaleLot: "saleLots",
};

export async function repairSaleEntries(outbox: OutboxStore): Promise<number> {
  const pending = await outbox.pending();
  const wrong = pending.filter((entry) => RENAMED[entry.patch.entity] !== undefined);
  for (const entry of wrong) {
    const fixed: OutboxEntry = {
      id: entry.id,
      operation: entry.operation,
      patch: { ...entry.patch, entity: RENAMED[entry.patch.entity] as string },
      queuedAt: entry.queuedAt,
      deviceId: entry.deviceId,
      attempts: 0,
    };
    // append is a put: the same id replaces the entry, in the same place in line.
    await outbox.append(fixed);
  }
  return wrong.length;
}
