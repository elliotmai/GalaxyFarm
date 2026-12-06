"use client";

import { useState } from "react";

import {
  Button,
  EmptyState,
  PageBody,
  PageHeader,
  Pill,
  Select,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  DEFAULT_RETENTION_DAYS,
  isPurgeable,
  restore as restoreTombstone,
  type Animal,
  type BaseRecord,
  type Contact,
  type OwnershipChange,
  type Ulid,
} from "@galaxy-farm/core";
import type { SaleRecord } from "@galaxy-farm/module-cattle";

import { useSyncEngine } from "@/app/_components/sync-provider";
import { planSaleRedo } from "@/lib/cattle-sale";
import { commitRecord } from "@/lib/local/commit";
import { LOCAL_STORES, type LocalStoreName } from "@/lib/local/store";
import { useRecords } from "@/lib/local/use-records";

/**
 * Trash (spec §4.5 clause 4).
 *
 * This screen is what makes every confirmation in the app honest. The answer
 * to "what if I misclick" is always "restore it", and that is only true if
 * there is somewhere to restore it from.
 *
 * Purge is the one action here that is not undoable, so it is owner-only and
 * Typed tier, and it is offered only for records already past the retention
 * window — purging something deleted this morning is almost always a mistake
 * being made twice.
 *
 * A row per record — its name, when and why, a chip only once it is past the
 * window — with Restore beside it, because restoring is the whole reason
 * anybody comes here and it should not be behind a second tap.
 */

/** What each kind of record is called. Every store, so no database name shows. */
const LABELS: Record<LocalStoreName, string> = {
  properties: "Properties",
  brandingConfigs: "Branding",
  waterSources: "Water sources",
  zones: "Zones",
  pastureCareLogs: "Pasture care",
  animals: "Animals",
  animalNotes: "Animal notes",
  ownershipChanges: "Ownership changes",
  cattleProfiles: "Cattle papers",
  externalAnimals: "Outside animals",
  breedingRecords: "Breedings",
  calvingRecords: "Calvings",
  weightRecords: "Weights",
  healthRecords: "Health records",
  heatRecords: "Heats",
  breedingGroups: "Breeding groups",
  groupDropOffs: "Drop-offs",
  protocolStepLogs: "Protocol steps",
  programEnrollments: "Program enrollments",
  trainingLogs: "Training notes",
  showEntries: "Show entries",
  medInventory: "Medicine",
  semenInventory: "Semen",
  semenOrders: "Semen orders",
  invoiceDrafts: "Invoice drafts",
  qbCustomerLinks: "QuickBooks links",
  herdHistoryEvents: "Herd history",
  historyReviewItems: "To-check items",
  qbImportRows: "QuickBooks import rows",
  syncProtocols: "Sync protocols",
  processingRecords: "Processing",
  acquisitionRecords: "Purchases of animals",
  saleRecords: "Sales",
  geneticGoals: "Breeding goals",
  plannedMatings: "Planned matings",
  zoneAssignments: "Zone assignments",
  fertilityTests: "Fertility tests",
  feedTypes: "Feeds",
  feedPurchases: "Feed purchases",
  feedConsumption: "Feed used",
  feedingPlans: "Feeding plans",
  flocks: "Flocks",
  flockAdjustments: "Headcount entries",
  eggLogs: "Egg collections",
  eggDispositions: "Egg dispositions",
  beds: "Beds",
  crops: "Crops",
  varieties: "Plants",
  seedInventory: "Seed",
  plantings: "Plantings",
  gardenCareLogs: "Garden care log",
  harvestLogs: "Harvests",
  preservationLogs: "Pantry",
  seasonPlans: "Season plans",
  plannedPlantings: "Planned plantings",
  equipment: "Equipment",
  meterReadings: "Meter readings",
  maintenanceRules: "Maintenance rules",
  maintenanceLogs: "Service log",
  fuelLogs: "Fuel log",
  supplyItems: "Supplies",
  supplyPurchases: "Supply purchases",
  supplyUsage: "Supply usage",
  durableAssignments: "Durable assignments",
  contacts: "Contacts",
  attachments: "Attachments",
  careGuides: "Care guides",
  guideSections: "Care guide sections",
  trips: "Trips",
  choreTemplates: "Chore templates",
  tasks: "Tasks",
  calendarEvents: "Calendar events",
  roadmapItems: "Roadmap items",
  purchaseCandidates: "Purchase candidates",
};

interface TrashRow {
  /**
   * `label` is here for the pantry, whose records have no name and no title.
   * A jar is identified by what is written on it, and "Untitled Pantry" is
   * not a row anybody can decide whether to restore.
   */
  readonly record: BaseRecord & {
    readonly name?: string;
    readonly title?: string;
    readonly label?: string;
  };
  readonly store: LocalStoreName;
}

export function TrashScreen({
  propertyId,
  canPurge,
}: {
  readonly propertyId: Ulid;
  readonly canPurge: boolean;
}) {
  const [store, setStore] = useState<LocalStoreName>("animals");
  const { store: local, syncNow } = useSyncEngine();
  const { records, loading } = useRecords<BaseRecord>(store, {
    propertyId,
    includeDeleted: true,
  });

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const [busy, setBusy] = useState(false);

  // A sale coming back has to be checked against the animal, her changes of
  // owner and the buyer, so those are read here too (tombstones included).
  const { records: animals } = useRecords<Animal>("animals", { propertyId, includeDeleted: true });
  const { records: moves } = useRecords<OwnershipChange>("ownershipChanges", {
    propertyId,
    includeDeleted: true,
  });
  const { records: contacts } = useRecords<Contact>("contacts", {
    propertyId,
    includeDeleted: true,
  });
  const { records: liveSales } = useRecords<SaleRecord>("saleRecords", { propertyId });

  const deleted = records.filter((record) => record.deletedAt !== undefined);
  const now = new Date();

  const nameOf = (record: TrashRow["record"]) =>
    record.name ?? record.title ?? record.label ?? `Untitled ${LABELS[store]}`;

  /**
   * A sale comes back as the three facts it was recorded as: the sale, her
   * owner-change, and her status and owner. All three or none, checked first.
   */
  async function restoreSale(sale: SaleRecord) {
    if (local === undefined) return;
    const plan = planSaleRedo({
      sale,
      animal: animals.find((animal) => animal.id === sale.animalId),
      animals: animals.filter((animal) => animal.deletedAt === undefined),
      moves,
      sales: liveSales,
      contacts,
    });
    if (!plan.ok) {
      show({ message: plan.error, tone: "warning" });
      return;
    }
    setBusy(true);
    try {
      const saleBefore = await local.repository<SaleRecord>("saleRecords").findById(sale.id);
      const moveBefore = await local
        .repository<OwnershipChange>("ownershipChanges")
        .findById(plan.restoreMove.id);
      const animalBefore = await local.repository<Animal>("animals").findById(sale.animalId);
      if (saleBefore === undefined || moveBefore === undefined || animalBefore === undefined) {
        show({ message: "That sale is no longer on this device", tone: "warning" });
        return;
      }
      const at = new Date();
      await commitRecord(local, {
        store: "saleRecords",
        entity: "saleRecords",
        before: saleBefore,
        after: restoreTombstone(saleBefore, at),
        operation: "update",
      });
      await commitRecord(local, {
        store: "ownershipChanges",
        entity: "ownershipChanges",
        before: moveBefore,
        after: restoreTombstone(moveBefore, at),
        operation: "update",
      });
      await commitRecord(local, {
        store: "animals",
        entity: "animals",
        before: animalBefore,
        after: { ...animalBefore, ...plan.animal, updatedAt: at },
        operation: "update",
      });
      void syncNow();
      show({ message: "Sale restored" });
    } finally {
      setBusy(false);
    }
  }

  async function restore(row: TrashRow) {
    if (local === undefined) return;
    if (row.store === "saleRecords") {
      await restoreSale(row.record as SaleRecord);
      return;
    }
    setBusy(true);
    try {
      const before = await local.repository(row.store).findById(row.record.id);
      if (before === undefined) return;

      // Through the outbox like any other edit. Saving straight to the device
      // left the tombstone on the server and on every other screen.
      await commitRecord(local, {
        store: row.store,
        entity: row.store,
        before,
        after: restoreTombstone(before, new Date()),
        operation: "update",
      });
      void syncNow();
      show({ message: `${nameOf(row.record)} restored` });
    } finally {
      setBusy(false);
    }
  }

  async function purge(row: TrashRow) {
    const confirmed = await confirmDelete({
      tier: "typed",
      recordName: nameOf(row.record),
      entity: LABELS[row.store].toLowerCase(),
      dependents: [],
      action: "Purge",
      // The only place in the app where this sentence is true.
      consequence: "This cannot be undone. The record is removed permanently.",
    });

    if (!confirmed || local === undefined) return;

    await local.repository(row.store).purge(row.record.id);
    show({ message: `${nameOf(row.record)} purged`, tone: "danger" });
  }

  const rows = deleted.map((record) => ({ record, store }) as TrashRow);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Settings"
        title="Trash"
        subtitle={`Kept ${DEFAULT_RETENTION_DAYS} days, then purgeable${canPurge ? "" : " by the owner"}`}
      />

      <div className="max-w-xs">
        <Select
          label="Kind of record"
          options={LOCAL_STORES.map((name) => ({ value: name, label: LABELS[name] }))}
          value={store}
          onChange={(event) => setStore(event.target.value as LocalStoreName)}
        />
      </div>

      {loading ? (
        <p className="text-muted">Looking…</p>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Nothing deleted"
          detail={`No ${LABELS[store].toLowerCase()} have been deleted.`}
        />
      ) : (
        <ul
          aria-label={`Deleted ${LABELS[store]}`}
          className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
        >
          {rows.map((row) => {
            const purgeable = isPurgeable(row.record, now);
            return (
              <li key={row.record.id} className="flex items-center gap-3 py-2 pl-4 pr-2">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold text-ink">{nameOf(row.record)}</span>
                  <span className="truncate text-sm text-muted">
                    Deleted {row.record.deletedAt?.toLocaleDateString() ?? "—"}
                    {row.record.deletedReason === undefined ? "" : ` · ${row.record.deletedReason}`}
                  </span>
                </span>
                {purgeable ? <Pill tone="danger">Past {DEFAULT_RETENTION_DAYS} days</Pill> : null}
                <span className="flex shrink-0 gap-1">
                  <Button variant="ghost" busy={busy} onClick={() => void restore(row)}>
                    Restore
                  </Button>
                  {canPurge && purgeable ? (
                    <Button variant="ghost" onClick={() => void purge(row)}>
                      Purge
                    </Button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </PageBody>
  );
}
