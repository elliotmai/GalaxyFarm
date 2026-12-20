import type { BaseRecord } from "@galaxy-farm/core";

import { allTables } from "../schema/index.js";
import { PostgresRepository, type Database, type RecordTable } from "./postgres-repository.js";

export * from "./postgres-repository.js";

/**
 * What `ListQuery.search` looks at, per table.
 *
 * Kept in one list rather than at each call site because "search finds nothing"
 * is a bug nobody reports — they assume the record is not there and enter it
 * again. A table missing from this map fails a test, so the choice has to be
 * made deliberately, including the choice that a table has nothing worth
 * searching.
 *
 * The two sync bookkeeping tables are absent on purpose: `syncAudit` is
 * append-only and on the §4.5 exception list, and `syncFieldMeta` holds
 * per-field write times. Neither is a `Repository`.
 *
 * `users` and `kioskDevices` **are** here — they are administered through the
 * app like anything else — but they never sync to a device. See
 * `NOT_SYNCED` in `../sync/entities.ts`.
 */
export const SEARCHABLE_FIELDS = {
  properties: ["name", "address"],
  brandingConfigs: ["farmName", "businessName", "tagline"],
  waterSources: ["name", "notes"],
  zones: ["name", "customInstructions"],
  pastureCareLogs: ["product", "notes"],
  animals: [
    "name",
    "callName",
    "tagSays",
    "registeredName",
    "tagNumber",
    "secondTag",
    "color",
    "marks",
    "breed",
    "notes",
  ],
  animalNotes: ["body"],
  // A move between herds is found through the animal.
  ownershipChanges: ["notes"],
  cattleProfiles: ["color", "markings"],
  externalAnimals: ["name", "regNumber"],
  breedingRecords: ["sireName", "notes", "embryoCode"],
  calvingRecords: ["notes", "assistDetail"],
  flushRecords: ["sireName", "doneBy", "notes"],
  healthRecords: ["product", "lotNumber", "notes", "administeredBy"],
  // A heat is found through its cow and its date, never by typing.
  heatRecords: ["notes", "observedBy"],
  breedingGroups: ["name", "notes"],
  // A drop-off is found through its owner and its cows.
  groupDropOffs: ["notes"],
  // A step is found through its cow and its group, never by typing.
  protocolStepLogs: [],
  // A calf on the program is found through her animal; notes and shows by
  // what was written.
  programEnrollments: ["ownerNotes"],
  trainingLogs: ["activity", "notes"],
  showEntries: ["showName", "location", "result"],
  medInventory: ["product", "lotNumber", "storageLocation", "notes"],
  semenInventory: ["sireName", "tank", "canister", "cane", "source", "notes"],
  // A reading is found through its tank, never by typing a depth.
  tankReadings: ["tank", "readBy", "notes"],
  // An order is found through its date and the bulls on it.
  semenOrders: ["vendor", "notes"],
  // A draft is found through its owner, never by typing.
  invoiceDrafts: ["quickbooksNumber", "notes"],
  qbCustomerLinks: ["qbDisplayName"],
  herdHistoryEvents: ["sourceText", "note", "qbDocNumber"],
  historyReviewItems: ["summary"],
  qbImportRows: ["entity"],
  syncProtocols: ["name", "detail"],
  processingRecords: ["notes"],
  acquisitionRecords: ["notes", "transportNotes"],
  saleRecords: ["notes", "transportNotes"],
  geneticGoals: ["trait", "rationale"],
  plannedMatings: ["damCriteria", "targetSeason", "rationale"],
  // A weight is found through its animal. Searching "800" across every weight
  // on the property returns a list nobody can act on.
  weightRecords: ["notes"],
  // Assignments are found through the animal or the zone, never by typing.
  zoneAssignments: [],
  feedTypes: ["name", "notes"],
  fertilityTests: ["vet", "notes"],
  feedPurchases: ["notes", "storedAt"],
  feedConsumption: ["notes"],
  feedingPlans: ["name", "specialNotes"],
  flocks: ["name", "breedMix", "notes"],
  // An adjustment is found through its flock and its date. What is worth
  // typing at is the note saying what got into the run.
  flockAdjustments: ["notes"],
  eggLogs: ["notes"],
  eggDispositions: ["notes"],
  meatBatches: ["name", "breed", "source", "notes"],
  // A serial number is what somebody has in their hand at a parts counter, so
  // it is searchable alongside the name the machine is never remembered by.
  equipment: ["name", "make", "model", "vin", "notes"],
  // A reading is found through its machine, never by typing a number that
  // several machines have passed through.
  meterReadings: ["notes"],
  maintenanceRules: ["task", "parts"],
  maintenanceLogs: ["task", "parts", "notes"],
  fuelLogs: ["notes"],
  supplyItems: ["name", "storageLocation", "notes"],
  supplyPurchases: ["notes"],
  supplyUsage: ["notes"],
  // Assignments are found through the item, the animal or the zone.
  durableAssignments: ["notes"],
  beds: ["name", "soilNotes"],
  crops: ["name", "family", "notes"],
  varieties: ["name", "source", "notes"],
  // Found through its variety. What is worth typing at is where the packet
  // came from and what last year's germination test said.
  seedInventory: ["source", "germinationNotes"],
  plantings: ["notes"],
  gardenCareLogs: ["product", "rate", "notes"],
  harvestLogs: ["notes"],
  // The label is the whole point of a pantry search: somebody is standing in
  // front of a shelf reading jars.
  preservationLogs: ["label", "storageLocation", "lot", "notes"],
  seasonPlans: ["name", "notes"],
  plannedPlantings: ["notes", "abandonedReason"],
  contacts: ["name", "company", "address", "notes"],
  attachments: ["filename", "caption"],
  careGuides: ["title", "intro"],
  guideSections: ["title", "bodyMarkdown"],
  // Not the legs: they are inside a jsonb field, and this searches text
  // columns. Nobody looks a trip up by flight number anyway — they look it up
  // by where it went or who was away.
  trips: ["name", "destination", "whoIsAway", "notes"],
  choreTemplates: ["title", "detail"],
  tasks: ["title", "detail"],
  calendarEvents: ["title", "detail"],
  roadmapItems: ["title", "detail"],
  purchaseCandidates: ["title", "location", "notes"],
  cattleSales: ["name", "venue", "seller", "notes"],
  saleLots: ["lotNumber", "name", "registration", "tattoo", "sire", "dam", "notes"],
  users: ["email", "name"],
  kioskDevices: ["name"],
  breederLinks: ["name"],
} as const satisfies Partial<Record<keyof typeof allTables, readonly string[]>>;

export type RepositoryName = keyof typeof SEARCHABLE_FIELDS;

/**
 * A repository for one table, with its searchable fields already applied.
 *
 * The entity type is supplied by the caller — the schema states the storage and
 * the kernel states the domain type, and this is the one place they meet.
 */
export function repositoryFor<T extends BaseRecord>(
  db: Database,
  name: RepositoryName,
): PostgresRepository<T> {
  return new PostgresRepository<T>(
    db,
    allTables[name] as RecordTable,
    SEARCHABLE_FIELDS[name] as readonly (keyof T & string)[],
  );
}
