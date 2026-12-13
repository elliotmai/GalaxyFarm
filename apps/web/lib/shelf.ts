"use client";

import { useMemo } from "react";

import type { Ulid } from "@galaxy-farm/core";
import {
  stockByItem,
  supplyUsageSchema,
  usageRefusal,
  type SupplyCategory,
  type SupplyItem,
  type SupplyPurchase,
  type SupplyUsage,
} from "@galaxy-farm/module-supplies";

import { unitLabel } from "@/app/(admin)/admin/supplies/_components/supplies-format";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * The one shelf, as the work that draws on it sees it (build step 16; EQUIP-R9,
 * R10, GARDEN-R7).
 *
 * A service takes engine parts off it; a garden entry takes a spray or a
 * fertilizer. Each take is a use of the item, written against the entry it
 * went into (`recordId`), so the shelf's count, its reorder line and the
 * entry agree, and deleting the entry puts the stock back.
 */

/** One line of what an entry took: an item, and how much. */
export interface ShelfTake {
  readonly itemId: string;
  readonly quantity: string;
}

export function useShelf(propertyId: Ulid, actorId: Ulid) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: items } = useRecords<SupplyItem>("supplyItems", query);
  const { records: purchases } = useRecords<SupplyPurchase>("supplyPurchases", query);
  const { records: usage } = useRecords<SupplyUsage>("supplyUsage", query);
  const api = useMutations<SupplyUsage>(
    "supplyUsage",
    "supplyUsage",
    supplyUsageSchema,
    propertyId,
    actorId,
  );

  const onHand = useMemo(() => stockByItem(items, purchases, usage), [items, purchases, usage]);

  /** Consumables, the given categories first (or only them), each with what is on hand in its label. */
  function options(first: readonly SupplyCategory[], { only = false }: { only?: boolean } = {}) {
    const rank = (item: SupplyItem) => {
      const at = first.indexOf(item.category);
      return at === -1 ? first.length : at;
    };
    return items
      .filter((item) => item.kind === "consumable" && (!only || first.includes(item.category)))
      .sort((left, right) => rank(left) - rank(right) || left.name.localeCompare(right.name))
      .map((item) => ({
        value: item.id,
        label: [
          item.name,
          item.partNumber === undefined ? undefined : `part ${item.partNumber}`,
          `${onHand.get(item.id) ?? 0} ${unitLabel(item.unit)} on hand`,
        ]
          .filter(Boolean)
          .join(", "),
      }));
  }

  /** What an entry already took, for its form to show. */
  const takenFor = (recordId: Ulid | undefined) =>
    recordId === undefined ? [] : usage.filter((entry) => entry.recordId === recordId);

  /** Why these takes cannot be written, said for the first that is wrong; undefined when all can. */
  function refusal(takes: readonly ShelfTake[]): string | undefined {
    const asked = new Map<string, number>();
    for (const take of takes) {
      if (take.itemId === "") return "Pick the item for each part, or remove the empty line.";
      const quantity = Number(take.quantity);
      if (take.quantity.trim() === "" || !Number.isFinite(quantity) || quantity <= 0)
        return "Say how many of each part, more than none.";
      asked.set(take.itemId, (asked.get(take.itemId) ?? 0) + quantity);
    }
    for (const [itemId, quantity] of asked) {
      const item = items.find((entry) => entry.id === itemId);
      const short = usageRefusal(onHand.get(itemId as Ulid) ?? 0, quantity);
      if (item !== undefined && short !== undefined)
        return `Only ${Math.max(0, short.available)} ${unitLabel(item.unit)} of ${item.name} on the shelf. Record the purchase on Supplies first.`;
    }
    return undefined;
  }

  /** Writes the takes against an entry. Returns the ids written and, by name, what did not save. */
  async function take(
    takes: readonly ShelfTake[],
    recordId: Ulid,
    usedOn: Date,
    note: string,
  ): Promise<{ readonly written: Ulid[]; readonly failed: string[] }> {
    const written: Ulid[] = [];
    const failed: string[] = [];
    for (const line of takes) {
      const result = await api.create({
        supplyItemId: line.itemId as Ulid,
        quantity: Number(line.quantity),
        usedOn,
        notes: note,
        recordId,
      } as never);
      if (result.ok) written.push(result.value.id);
      else {
        const item = items.find((entry) => entry.id === line.itemId);
        failed.push(`${item?.name ?? "an item"} ×${line.quantity}`);
      }
    }
    return { written, failed };
  }

  /** Puts back what an entry took, when the entry is deleted: the ids put back (for Undo) and how many would not go. */
  async function putBack(
    recordId: Ulid,
    reason: string,
  ): Promise<{ readonly returned: Ulid[]; readonly failed: number }> {
    const returned: Ulid[] = [];
    let failed = 0;
    for (const entry of takenFor(recordId)) {
      // crud-guard: allow-unconfirmed — follows the confirmed delete of the entry it went into
      const result = await api.remove(entry.id, reason);
      if (result.ok) returned.push(entry.id);
      else failed += 1;
    }
    return { returned, failed };
  }

  async function restore(ids: readonly Ulid[]) {
    for (const id of ids) await api.restoreRecord(id);
  }

  return { items, onHand, options, takenFor, refusal, take, putBack, restore };
}

export type Shelf = ReturnType<typeof useShelf>;

/** "Oil filter ×2, Grease ×1": what an entry took, said in a line. */
export function takenLine(shelf: Pick<Shelf, "items">, taken: readonly SupplyUsage[]): string {
  return taken
    .map((entry) => {
      const item = shelf.items.find((candidate) => candidate.id === entry.supplyItemId);
      return `${item?.name ?? "a deleted item"} ×${entry.quantity}`;
    })
    .join(", ");
}
