import { and, eq, inArray, isNull } from "drizzle-orm";

import type { OutboxEntry, PushRejection, Ulid } from "@galaxy-farm/core";
import { eggDispositions, flocks, type Database } from "@galaxy-farm/infra-db";
import { eggHoldOn, type FlockMedicine } from "@galaxy-farm/module-poultry";

/**
 * Eggs sold or given away during a flock's medicine hold, checked on the server.
 *
 * The rule (X-R11, POULTRY-R12) is one override, with a reason kept on the
 * entry. The eggs screen asks for it, but an egg entry is an ordinary synced
 * row, so a stale tab or an older build could post a sale with no reason. This
 * refuses a sale or gift dated inside a medicine hold that carries no reason.
 *
 * Medicine holds only. A medicated-feed hold depends on the feeding plans and
 * on which flock is laying, which the screen works out from thirty days of
 * collections; the screen still checks those, and the server does not guess.
 * Eggs kept for the kitchen are only warned about, as on the screen.
 */
export async function refuseHeldEggSales(
  db: Database,
  propertyId: Ulid,
  entries: readonly OutboxEntry[],
): Promise<{ allowed: OutboxEntry[]; refused: PushRejection[] }> {
  const candidates = entries.filter(
    (entry) => entry.patch.entity === "eggDispositions" && entry.operation !== "purge",
  );
  if (candidates.length === 0) return { allowed: [...entries], refused: [] };

  const valueOf = (entry: OutboxEntry, field: string): unknown =>
    entry.patch.changes.find((change) => change.field === field)?.value;
  const has = (entry: OutboxEntry, field: string): boolean =>
    entry.patch.changes.some((change) => change.field === field);

  // An edit may carry only the field that changed, so the rest comes from the row.
  const ids = candidates.map((entry) => entry.patch.recordId);
  const existing = await db
    .select({
      id: eggDispositions.id,
      kind: eggDispositions.kind,
      disposedOn: eggDispositions.disposedOn,
      holdReason: eggDispositions.holdReason,
      deletedAt: eggDispositions.deletedAt,
    })
    .from(eggDispositions)
    .where(and(eq(eggDispositions.propertyId, propertyId), inArray(eggDispositions.id, ids)));
  const stored = new Map(existing.map((row) => [row.id, row]));

  const judged = candidates.flatMap((entry) => {
    const row = stored.get(entry.patch.recordId);
    const deleted = has(entry, "deletedAt") ? valueOf(entry, "deletedAt") : row?.deletedAt;
    if (deleted !== undefined && deleted !== null) return [];
    const kind = (has(entry, "kind") ? valueOf(entry, "kind") : row?.kind) as string | undefined;
    if (kind !== "sold" && kind !== "given") return [];
    const reason = has(entry, "holdReason") ? valueOf(entry, "holdReason") : row?.holdReason;
    if (typeof reason === "string" && reason.trim() !== "") return [];
    const typed = has(entry, "disposedOn") ? valueOf(entry, "disposedOn") : row?.disposedOn;
    if (typed === undefined || typed === null) return [];
    const on = new Date(typed as string);
    if (Number.isNaN(on.getTime())) return [];
    return [{ entry, on }];
  });
  if (judged.length === 0) return { allowed: [...entries], refused: [] };

  const held = (
    await db
      .select({
        id: flocks.id,
        name: flocks.name,
        medicines: flocks.medicines,
      })
      .from(flocks)
      .where(
        and(eq(flocks.propertyId, propertyId), eq(flocks.active, true), isNull(flocks.deletedAt)),
      )
  ).map((flock) => ({
    id: flock.id as Ulid,
    name: flock.name,
    medicines: (flock.medicines ?? []).map(
      (medicine) =>
        ({ ...medicine, givenOn: new Date(medicine["givenOn"] as string) }) as FlockMedicine,
    ),
  }));

  const refused: PushRejection[] = [];
  const blocked = new Set<string>();
  for (const { entry, on } of judged) {
    const hold = held.map((flock) => eggHoldOn(flock, [], [], on)).find((one) => one !== undefined);
    if (hold === undefined) continue;
    blocked.add(entry.id);
    const clears =
      hold.clearsOn === undefined ? "" : ` (clears ${hold.clearsOn.toISOString().slice(0, 10)})`;
    refused.push({
      id: entry.id,
      reason: `${hold.flockName}'s eggs are held for ${hold.product ?? "a medicine"}${clears}. Say why these eggs can go to sell or give them away.`,
    });
  }

  return { allowed: entries.filter((entry) => !blocked.has(entry.id)), refused };
}
