import type { LocalStoreName } from "@/lib/local/store";

/**
 * Every store the Today screen reads from the device, through its own hooks
 * and its cards' (chores, calving and weaning watch, the breeding group, the
 * weather's jobs). Kept beside the screen; `tests/today-stores.test.ts` reads
 * those files and fails if one of them starts reading a store missing here.
 */
export const TODAY_STORES = [
  "zones",
  "animals",
  "zoneAssignments",
  "calvingRecords",
  "cattleProfiles",
  "properties",
  "tasks",
  "choreTemplates",
  "feedingPlans",
  "feedTypes",
  // Hay on "Needs you" is read from the same ledger the feed screen uses.
  "feedPurchases",
  "feedConsumption",
  "flocks",
  "flockAdjustments",
  // A batch of meat birds puts its days on the week (lib/use-calendar-sources.ts).
  "meatBatches",
  "waterSources",
  "plantings",
  "varieties",
  "crops",
  "breedingGroups",
  "groupDropOffs",
  "protocolStepLogs",
  "heatRecords",
  "breedingRecords",
  "contacts",
  "semenInventory",
  // The "Needs you" list shows medicine that is expired or running low.
  "medInventory",
  // And what is coming due: shots and withdrawals, service and papers on the
  // machines, the nitrogen in the semen tank (lib/use-due-list.ts).
  "healthRecords",
  "equipment",
  "maintenanceRules",
  "maintenanceLogs",
  "meterReadings",
  "tankReadings",
  // The week across the top and under the jobs is the calendar's own reads
  // (lib/use-calendar-sources.ts).
  "calendarEvents",
  "syncProtocols",
  "purchaseCandidates",
  "plannedPlantings",
  // The show string: a shown animal is owed an official eartag at any age.
  "programEnrollments",
  // Her shows: one in another state is checked against her papers.
  "showEntries",
] as const satisfies readonly LocalStoreName[];
