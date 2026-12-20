"use client";

import { useEffect, useState } from "react";

import {
  Button,
  EmptyState,
  PageBody,
  PageHeader,
  StatusChip,
  Tabs,
  useConfirmDelete,
  useToast,
  useHashTab,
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
import {
  deliveryRefusal,
  type HealthRecord,
  type ProcessingRecord,
  type SaleRecord,
} from "@galaxy-farm/module-cattle";

import { useSyncEngine } from "@/app/_components/sync-provider";
import { planSaleRedo } from "@/lib/cattle-sale";
import { commitRecord, purgeRecord } from "@/lib/local/commit";
import { LOCAL_STORES, type LocalStoreName } from "@/lib/local/store";
import { isBackupRow, trashDay, trashTitle } from "@/lib/trash-title";
import { useLegacyBare } from "@/lib/use-hash-state";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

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
  tankReadings: "Nitrogen readings",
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
  flushRecords: "Flushes",
  feedTypes: "Feeds",
  feedPurchases: "Feed purchases",
  feedConsumption: "Feed used",
  feedingPlans: "Feeding plans",
  flocks: "Flocks",
  flockAdjustments: "Headcount entries",
  eggLogs: "Egg collections",
  eggDispositions: "Egg dispositions",
  meatBatches: "Meat-bird batches",
  cattleSales: "Sales we are going to",
  saleLots: "Sale lots",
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

/**
 * The switch at the top: everything deleted on this device, or one kind. The
 * page opens on Everything, newest first, because what somebody comes here for
 * is the thing they deleted a moment ago, whatever kind it was.
 */
type TrashScope = "everything" | "animals" | "health" | "birds" | "sales" | "chores";

const SCOPES: readonly { readonly id: TrashScope; readonly label: string }[] = [
  { id: "everything", label: "Everything" },
  { id: "animals", label: "Animals" },
  { id: "health", label: "Health" },
  { id: "birds", label: "Flocks and eggs" },
  { id: "sales", label: "Sales" },
  { id: "chores", label: "Chores" },
];

const SCOPE_STORES: Readonly<Record<TrashScope, readonly LocalStoreName[]>> = {
  everything: LOCAL_STORES,
  animals: ["animals"],
  health: ["healthRecords"],
  birds: ["flocks", "flockAdjustments", "eggLogs", "eggDispositions", "meatBatches"],
  sales: ["saleRecords", "acquisitionRecords", "processingRecords", "cattleSales", "saleLots"],
  chores: ["tasks", "choreTemplates"],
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
  // The scope is one keyed part (`scope=birds`), and this hook is its only
  // writer: the Tabs strip below is drawn from it and leaves the address alone.
  // A bare `#birds` from an earlier build is carried over on arrival.
  const scopeIds: readonly TrashScope[] = SCOPES.map((item) => item.id);
  useLegacyBare("scope", scopeIds, "everything");
  const [scope, setScope] = useHashTab<TrashScope>("scope", scopeIds, "everything");
  const { store: local, syncNow } = useSyncEngine();
  // The deleted rows of every store in the chosen scope, read live: each store
  // reports on its own, and the list is the sum of what has reported so far.
  const [found, setFound] = useState<readonly TrashRow[]>([]);
  const [looking, setLooking] = useState(true);
  useEffect(() => {
    if (local === undefined) return;
    const stores = SCOPE_STORES[scope];
    const perStore = new Map<LocalStoreName, readonly TrashRow[]>();
    setLooking(true);
    const stops = stores.map((name) =>
      local
        .repository<BaseRecord>(name)
        .observe({ propertyId, includeDeleted: true }, (records) => {
          perStore.set(
            name,
            records
              // Rows a data fix merged away are not anybody's misclick: restoring
              // one brings a duplicate back, so they stay off this page.
              .filter((record) => record.deletedAt !== undefined && !isBackupRow(record))
              .map((record) => ({ record, store: name }) as TrashRow),
          );
          setFound([...perStore.values()].flat());
          if (perStore.size === stores.length) setLooking(false);
        }),
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [local, propertyId, scope]);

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

  const now = new Date();

  const nameOf = (record: TrashRow["record"], kind: LocalStoreName): string => {
    // Most records have no name of their own: they are called by what they are
    // and the animal they are about ("Vaccination for Andromeda, Dec 10").
    const about = record as { animalId?: string; damId?: string };
    const animalId = about.animalId ?? about.damId;
    const animal = animalId === undefined ? undefined : animals.find((a) => a.id === animalId);
    return trashTitle(record, kind, LABELS[kind], animal?.name ?? animal?.tagNumber, now);
  };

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

      // A delivery to the processor comes back under the rule a new one is
      // held to (CATTLE-R6): a treatment written down since it was deleted can
      // put that day inside a withdrawal, and nothing overrides that.
      if (row.store === "processingRecords") {
        const delivery = before as unknown as ProcessingRecord;
        const health = await local.repository<HealthRecord>("healthRecords").list({ propertyId });
        const refusal = deliveryRefusal(health, delivery.animalId, delivery.deliveredOn);
        if (refusal !== undefined) {
          show({
            message: `Not restored. She was under withdrawal until ${refusal.clearsOn.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })} on that delivery day.`,
            tone: "danger",
          });
          return;
        }
      }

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
      show({ message: `${nameOf(row.record, row.store)} restored` });
    } finally {
      setBusy(false);
    }
  }

  async function purge(row: TrashRow) {
    const confirmed = await confirmDelete({
      tier: "typed",
      recordName: nameOf(row.record, row.store),
      entity: LABELS[row.store].toLowerCase(),
      dependents: [],
      action: "Delete for good",
      // The only place in the app where this sentence is true.
      consequence: "This cannot be undone. The record is removed permanently.",
    });

    if (!confirmed || local === undefined) return;

    // Gone here now, and from the farm and every other device once it syncs.
    await purgeRecord(local, row.store, row.record.id);
    show({ message: `${nameOf(row.record, row.store)} deleted for good`, tone: "danger" });
  }

  const rows = [...found].sort(
    (left, right) =>
      (right.record.deletedAt?.getTime() ?? 0) - (left.record.deletedAt?.getTime() ?? 0),
  );
  const scopeLabel = SCOPES.find((item) => item.id === scope)?.label ?? "Everything";

  return (
    <PageBody>
      <PageHeader
        eyebrow="Settings"
        title="Trash"
        subtitle={`Kept ${DEFAULT_RETENTION_DAYS} days, then purgeable${canPurge ? "" : " by the owner"}`}
      />

      <Tabs
        tabs={SCOPES.map((item) => ({ id: item.id, label: item.label }))}
        activeTab={scope}
        onTabChange={(id) => setScope(id as TrashScope)}
        label="What to show"
        hashKey="scope"
        syncHash={false}
      >
        {() =>
          looking && rows.length === 0 ? (
            <RecordsWait />
          ) : rows.length === 0 ? (
            <div className="pt-density">
              <EmptyState
                title="Nothing deleted"
                detail={
                  scope === "everything"
                    ? "Nothing on this device has been deleted."
                    : `No ${scopeLabel.toLowerCase()} have been deleted. Deleted something else? Try Everything.`
                }
              />
            </div>
          ) : (
            <ul
              aria-label={`Deleted, ${scopeLabel}`}
              className="mt-density flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
            >
              {rows.map((row) => {
                const purgeable = isPurgeable(row.record, now);
                return (
                  <li
                    key={`${row.store}:${row.record.id}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2 pl-4 pr-2"
                  >
                    <span className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                      <span className="truncate font-semibold text-ink">
                        {nameOf(row.record, row.store)}
                      </span>
                      <span className="truncate text-sm text-muted">
                        {scope === "everything" ? `${LABELS[row.store]} · ` : ""}
                        Deleted{" "}
                        {row.record.deletedAt === undefined
                          ? "—"
                          : trashDay(row.record.deletedAt, now)}
                        {row.record.deletedReason === undefined
                          ? ""
                          : ` · ${row.record.deletedReason}`}
                      </span>
                    </span>
                    {purgeable ? (
                      <StatusChip kind="neutral" label={`Past ${DEFAULT_RETENTION_DAYS} days`} />
                    ) : null}
                    <span className="flex shrink-0 gap-1">
                      <Button variant="ghost" busy={busy} onClick={() => void restore(row)}>
                        Restore
                      </Button>
                      {canPurge && purgeable ? (
                        <Button variant="ghost" onClick={() => void purge(row)}>
                          Delete for good
                        </Button>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )
        }
      </Tabs>
    </PageBody>
  );
}
