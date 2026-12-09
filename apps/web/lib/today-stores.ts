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
] as const satisfies readonly LocalStoreName[];
