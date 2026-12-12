"use client";

import { useMemo } from "react";

import {
  labelerFor,
  type Animal,
  type Contact,
  type CrudError,
  type Ulid,
} from "@galaxy-farm/core";
import {
  buildGroupInvoiceLines,
  draftOrderLines,
  groupInvoiceSchema,
  lastStoragePeriod,
  semenInventorySchema,
  semenOrderSchema,
  unbilledStraws,
  type BreedingRecord,
  type GroupDropOff,
  type GroupInvoice,
  type HealthRecord,
  type InvoiceLine,
  type ProtocolStepLog,
  type SemenInventory,
  type SemenOrder,
  type SemenOrderLine,
} from "@galaxy-farm/module-cattle";

import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * Semen orders and the bills built from a group's records (Eli, 2026-12-05).
 *
 * Nothing here talks to QuickBooks. A draft is a record in GalaxyFarm; the
 * farm reads it, fixes it, and types it into QuickBooks by hand.
 */

/** What a Build tap is told when it lands before the records have. */
const STILL_LOADING: CrudError = {
  kind: "blocked",
  message: "The records are still loading. Try again in a moment.",
  blockedBy: [],
};

export interface OrderLineInput {
  readonly ownerContactId?: Ulid | undefined;
  readonly sireName: string;
  readonly straws: number;
  readonly pricePerStrawCents: number;
}

export function useInvoicing(propertyId: Ulid, actorId: Ulid) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const orders = useRecords<SemenOrder>("semenOrders", query);
  const drafts = useRecords<GroupInvoice>("invoiceDrafts", query);
  const straws = useRecords<SemenInventory>("semenInventory", query);
  const steps = useRecords<ProtocolStepLog>("protocolStepLogs", query);
  const breedings = useRecords<BreedingRecord>("breedingRecords", query);
  const health = useRecords<HealthRecord>("healthRecords", query);

  // A draft is built from the straws, the ticks, the breedings and the health
  // log too, so none of them may still be loading when one is built.
  const loading =
    orders.loading ||
    drafts.loading ||
    straws.loading ||
    steps.loading ||
    breedings.loading ||
    health.loading;

  const orderApi = useMutations<SemenOrder>(
    "semenOrders",
    "semenOrders",
    semenOrderSchema,
    propertyId,
    actorId,
  );
  const draftApi = useMutations<GroupInvoice>(
    "invoiceDrafts",
    "invoiceDrafts",
    groupInvoiceSchema,
    propertyId,
    actorId,
  );
  const strawApi = useMutations<SemenInventory>(
    "semenInventory",
    "semenInventory",
    semenInventorySchema,
    propertyId,
    actorId,
  );

  /** The draft already made for a drop-off, so a second tap opens it. */
  function draftFor(dropOffId: Ulid): GroupInvoice | undefined {
    return drafts.records.find((draft) => draft.dropOffId === dropOffId);
  }

  /** Record a shipment and put its straws in the tank. */
  async function recordOrder(input: {
    readonly orderedOn: Date;
    readonly vendor: string;
    readonly shippingCents: number;
    readonly lines: readonly OrderLineInput[];
    readonly notes?: string | undefined;
  }) {
    const lines: SemenOrderLine[] = [];
    for (const line of input.lines) {
      const sireName = line.sireName.trim();
      const existing = straws.records.find(
        (row) =>
          row.deletedAt === undefined &&
          row.ownerContactId === line.ownerContactId &&
          row.sireName.trim().toLowerCase() === sireName.toLowerCase(),
      );
      let semenInventoryId = existing?.id;
      if (existing !== undefined) {
        await strawApi.update(existing.id, {
          strawsOnHand: existing.strawsOnHand + line.straws,
          pricePerStraw: { cents: line.pricePerStrawCents },
          purchasedOn: input.orderedOn,
        } as Partial<SemenInventory>);
      } else {
        const made = await strawApi.create({
          sireName,
          strawsOnHand: line.straws,
          source: input.vendor,
          pricePerStraw: { cents: line.pricePerStrawCents },
          purchasedOn: input.orderedOn,
          ...(line.ownerContactId === undefined ? {} : { ownerContactId: line.ownerContactId }),
        } as never);
        semenInventoryId = made.ok ? made.value.id : undefined;
      }
      lines.push({
        sireName,
        straws: line.straws,
        pricePerStrawCents: line.pricePerStrawCents,
        ...(line.ownerContactId === undefined ? {} : { ownerContactId: line.ownerContactId }),
        ...(semenInventoryId === undefined ? {} : { semenInventoryId }),
      });
    }
    return orderApi.create({
      orderedOn: input.orderedOn,
      vendor: input.vendor,
      shippingCents: input.shippingCents,
      lines,
      ...(input.notes === undefined || input.notes.trim() === "" ? {} : { notes: input.notes }),
    } as never);
  }

  /** Mark (or free) the order lines a draft bills. */
  async function markBilled(refs: readonly { orderId: Ulid; orderLine: number }[], by?: string) {
    const byOrder = new Map<Ulid, number[]>();
    for (const ref of refs)
      byOrder.set(ref.orderId, [...(byOrder.get(ref.orderId) ?? []), ref.orderLine]);
    for (const [orderId, indexes] of byOrder) {
      const order = orders.records.find((candidate) => candidate.id === orderId);
      if (order === undefined) continue;
      const lines = order.lines.map((line, index) => {
        if (!indexes.includes(index)) return line;
        const { billedOn: _gone, ...rest } = line;
        return by === undefined ? rest : { ...rest, billedOn: by };
      });
      await orderApi.update(orderId, { lines } as Partial<SemenOrder>);
    }
  }

  /** Build the bill for one owner's drop-off from what the group already knows. */
  async function buildDraft(input: {
    readonly drop: GroupDropOff;
    readonly animals: readonly Animal[];
    readonly contacts: readonly Contact[];
  }) {
    // Built early, a draft is short of lines and is kept, so every caller is
    // turned away here, not only the ones that remember to wait.
    if (loading) return { ok: false as const, error: STILL_LOADING };
    const { drop } = input;
    const asOf = new Date();
    const semen = unbilledStraws(orders.records, drop.ownerId);
    const owned = straws.records
      .filter((row) => row.deletedAt === undefined && row.ownerContactId === drop.ownerId)
      .reduce((total, row) => total + row.strawsOnHand, 0);
    const period = lastStoragePeriod(asOf);

    const label = labelerFor(input.contacts);
    const lines: InvoiceLine[] = buildGroupInvoiceLines({
      dropOff: drop,
      cows: input.animals
        .filter((animal) => drop.animalIds.includes(animal.id))
        .map((animal) => ({ id: animal.id, label: label(animal, { headed: true }) })),
      steps: steps.records,
      breedings: breedings.records,
      health: health.records,
      semen,
      storage: owned > 0 ? { straws: owned, from: period.from, to: period.to } : undefined,
      asOf,
    });

    const made = await draftApi.create({
      ownerId: drop.ownerId,
      groupId: drop.groupId,
      dropOffId: drop.id,
      invoiceDate: asOf,
      lines,
      status: "draft",
    } as never);
    if (made.ok) await markBilled(draftOrderLines({ lines }), made.value.id);
    return made;
  }

  async function discard(draft: GroupInvoice) {
    await markBilled(draftOrderLines(draft));
    // crud-guard: allow-unconfirmed — the Invoices screen confirms before calling discard.
    return draftApi.remove(draft.id, "Invoice draft removed");
  }

  return {
    orders: orders.records,
    drafts: drafts.records,
    straws: straws.records,
    loading,
    orderApi,
    draftApi,
    draftFor,
    recordOrder,
    buildDraft,
    discard,
  };
}
