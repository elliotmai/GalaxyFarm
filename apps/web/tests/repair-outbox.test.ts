import { describe, expect, it } from "vitest";

import type { OutboxEntry, OutboxStore, Ulid } from "@galaxy-farm/core";

import { repairSaleEntries } from "../lib/local/repair-outbox";

function entry(id: string, entity: string, attempts: number): OutboxEntry {
  const at = new Date("2026-12-21T12:00:00Z");
  return {
    id: id as Ulid,
    operation: "update",
    patch: {
      entity,
      recordId: "01ARZ3NDEKTSV4RRFFQ69G5L01" as Ulid,
      changes: [{ field: "name", value: "Lot", at, deviceId: "d" }],
    },
    queuedAt: at,
    deviceId: "d",
    attempts,
    lastError: 'Unknown entity "SaleLot"',
  };
}

describe("repairSaleEntries", () => {
  it("renames the wrongly named entries, revives them, and leaves the rest", async () => {
    const rows = new Map<string, OutboxEntry>(
      [entry("a", "SaleLot", 5), entry("b", "CattleSale", 0), entry("c", "animals", 2)].map((e) => [
        e.id,
        e,
      ]),
    );
    const outbox = {
      pending: async () => [...rows.values()],
      append: async (e: OutboxEntry) => void rows.set(e.id, e),
    } as unknown as OutboxStore;

    expect(await repairSaleEntries(outbox)).toBe(2);
    expect(rows.get("a")?.patch.entity).toBe("saleLots");
    expect(rows.get("a")?.attempts).toBe(0);
    expect(rows.get("a")?.patch.changes).toHaveLength(1);
    expect(rows.get("b")?.patch.entity).toBe("cattleSales");
    expect(rows.get("c")?.attempts).toBe(2);
    expect(await repairSaleEntries(outbox)).toBe(0);
  });
});
