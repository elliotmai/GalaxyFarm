import { sql } from "drizzle-orm";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// Extensionless on purpose: drizzle-kit loads this file through a CommonJS
// bundler that does not resolve the ".js" specifier the rest of the
// workspace uses. `moduleResolution: "Bundler"` accepts both.
import { baseColumns, baseIndexes } from "./columns";

/**
 * The Postgres schema (spec §5).
 *
 * Plain Postgres, no extensions, no provider-specific types — that is what
 * makes §10's move to a box in the barn a `pg_dump | pg_restore` rather than a
 * rewrite. Drizzle generates ordinary SQL that any Postgres 14+ will accept.
 *
 * Two conventions worth stating once:
 *
 * - **Enums are `text`, not Postgres `enum` types.** Adding a value to a
 *   Postgres enum is a migration with a lock; adding one to a Zod union is a
 *   deploy. The schema of record for what is valid is the Zod schema in the
 *   kernel (§4.5 clause 2), and duplicating it here as a database constraint
 *   would give two sources of truth that drift.
 * - **Arrays are columns, not join tables.** The sync engine patches *fields*
 *   (§4.2). `water_source_ids` as a `text[]` is one field and syncs naturally;
 *   the same relationship as a join table has no representation in a
 *   field-level patch at all.
 * - **A column key is the entity's field name, exactly.** The repository maps
 *   the two by identity, so `budget_estimate_cents` against a `budgetEstimate`
 *   field is not a naming preference — it is a value that never arrives.
 *   `tests/schema-conformance.test.ts` fails the build on any mismatch.
 *
 * Money is `jsonb` holding the domain's `{ cents }` rather than an integer
 * column, for that last reason: `Money` is an object, and the alternative is a
 * per-field codec on every one of the forty-odd money fields §5 asks for —
 * forty chances to forget one. Whole cents either way, so nothing drifts; a
 * report that wants to aggregate reads `(col->>'cents')::int`.
 */

export const properties = pgTable(
  "properties",
  {
    ...baseColumns,
    name: text("name").notNull(),
    address: text("address"),
    timezone: text("timezone").notNull(),
    growingZone: text("growing_zone"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    offlineImageryKey: text("offline_imagery_key"),
    /** Per-property renaming of the five safety levels (§5.1). */
    safetyLevelLabels: jsonb("safety_level_labels").$type<Record<string, string>>(),
    /** §6 thresholds, per-trigger opt-out and lead time. Merged over defaults. */
    watchSettings: jsonb("watch_settings").$type<Record<string, unknown>>(),
    /**
     * The ground the cached aerial covers — an image without one cannot be
     * placed. Declared last because it was added last: the column order here
     * mirrors the migrations, which is what a database three migrations behind
     * reports its missing columns in.
     */
    offlineImageryBounds: jsonb("offline_imagery_bounds").$type<{
      south: number;
      west: number;
      north: number;
      east: number;
    }>(),
    /** The farm's own frost dates, "MM-DD", over the zone's (0043). Last, as added. */
    lastFrost: text("last_frost"),
    firstFrost: text("first_frost"),
    /** The farm's own state and its vet's list of papers for leaving it (0071). */
    state: text("state"),
    travelPapers: jsonb("travel_papers").$type<string[]>(),
  },
  baseIndexes("properties"),
);

export const brandingConfigs = pgTable(
  "branding_configs",
  {
    ...baseColumns,
    farmName: text("farm_name").notNull(),
    businessName: text("business_name"),
    tagline: text("tagline"),
    logoKey: text("logo_key"),
    /** The landing page's own words, editable in settings (see resolveLandingText in core). */
    landingRegion: text("landing_region"),
    landingHeadline: text("landing_headline"),
    landingSummary: text("landing_summary"),
    landingLocation: text("landing_location"),
  },
  baseIndexes("branding_configs"),
);

export const waterSources = pgTable(
  "water_sources",
  {
    ...baseColumns,
    name: text("name").notNull(),
    type: text("type").notNull(),
    hasHeater: boolean("has_heater").notNull(),
    /** `none | off | on` — the mitigation actually used here (§5.1, §6). */
    cover: text("cover").notNull().default("none"),
    /** False while a seasonal tank is stowed — raises no freeze chore (§6). */
    active: boolean("active").notNull(),
    notes: text("notes"),
  },
  baseIndexes("water_sources"),
);

export const zones = pgTable(
  "zones",
  {
    ...baseColumns,
    name: text("name").notNull(),
    type: text("type").notNull(),
    /** The area or barn this sits in. Null is a zone that is its own group. */
    parentZoneId: text("parent_zone_id"),
    indoor: boolean("indoor").notNull(),
    capacity: integer("capacity"),
    /** Real lat/lng, so pens render over Google or cached NAIP alike (§8). */
    boundary: jsonb("boundary").$type<{ lat: number; lng: number }[]>(),
    /** Temporary fencing across the zone — the Pasture's cross-fence (§5.1). */
    dividers: jsonb("dividers").$type<
      {
        id: string;
        name: string;
        line: { lat: number; lng: number }[];
        up: boolean;
        waterSourceIds: string[];
        closes?: string;
        notes?: string;
      }[]
    >(),
    baselineSafetyLevel: integer("baseline_safety_level").notNull(),
    waterSourceIds: text("water_source_ids").array().notNull().default([]),
    customInstructions: text("custom_instructions"),
    resting: boolean("resting").notNull(),
    active: boolean("active").notNull(),
  },
  baseIndexes("zones"),
);

/**
 * Land upkeep per zone (§5.1, added v0.7).
 *
 * A log rather than fields on `zones`, because "when did we last overseed" is
 * the question the fall reminder is built on and that is a history.
 */
export const pastureCareLogs = pgTable(
  "pasture_care_logs",
  {
    ...baseColumns,
    zoneId: text("zone_id").notNull(),
    action: text("action").notNull(),
    performedOn: timestamp("performed_on", { withTimezone: true, mode: "date" }).notNull(),
    product: text("product"),
    ratePerAcre: jsonb("rate_per_acre").$type<{ amount: number; unit: string }>(),
    acres: doublePrecision("acres"),
    cost: jsonb("cost").$type<{ cents: number }>(),
    /** The supplies-module stock this drew from (§5.11). */
    supplyItemId: text("supply_item_id"),
    notes: text("notes"),
  },
  baseIndexes("pasture_care_logs"),
);

export const animals = pgTable(
  "animals",
  {
    ...baseColumns,
    species: text("species").notNull(),
    /** Which kind within the species — a gecko, for a reptile (0041). */
    kind: text("kind"),
    name: text("name"),
    /** What the farm calls her when her owner calls her something else (0057). */
    callName: text("call_name"),
    /** What the ear tag literally says, when that is not her number (0089). */
    tagSays: text("tag_says"),
    /** Registered name with herd prefix, "GLXY Cassiopeia" (0089). */
    registeredName: text("registered_name"),
    /** Which pieces make her name; null is tag color and number (0057). */
    nameParts: text("name_parts").array(),
    /** Horned, polled or dehorned (0057). */
    horns: text("horns"),
    tagNumber: text("tag_number"),
    tagColor: text("tag_color"),
    secondTag: text("second_tag"),
    secondTagColor: text("second_tag_color"),
    /** Official eartag, calfhood tag, tattoo: one of each kind (0070). */
    identifiers:
      jsonb("identifiers").$type<
        { kind: string; value: string; checkedOn?: string | undefined }[]
      >(),
    /** Health papers, tests and permits she travels on, newest first (0071). */
    papers: jsonb("papers").$type<Record<string, unknown>[]>(),
    /** Required on every add and edit since 0054; older rows may be blank. */
    color: text("color"),
    /** Brands, build, markings: the physical identifier of the herd key. */
    marks: text("marks"),
    breed: text("breed"),
    /** GLXY's halter color for her. */
    halterColor: text("halter_color"),
    sex: text("sex").notNull(),
    dob: timestamp("dob", { withTimezone: true, mode: "date" }),
    dobIsEstimate: boolean("dob_is_estimate").notNull(),
    status: text("status").notNull(),
    ownership: text("ownership").notNull(),
    ownerId: text("owner_id"),
    safetyLevel: integer("safety_level").notNull(),
    safetyNotes: text("safety_notes"),
    photoKeys: text("photo_keys").array().notNull().default([]),
    customInstructions: text("custom_instructions"),
    diedOn: timestamp("died_on", { withTimezone: true, mode: "date" }),
    causeOfDeath: text("cause_of_death"),
    notes: text("notes"),
    /** Barn cats kept as one record: how many (0085). */
    colonyCount: integer("colony_count"),
    /** A farm dog that works stock or guards (0085). */
    working: boolean("working"),
    /** Spayed or neutered; null is not known (0085). */
    fixed: boolean("fixed"),
    collarColor: text("collar_color"),
  },
  (table) => [
    ...baseIndexes("animals")(table),
    // The herd key (0054, narrowed to tagged cows in 0066): one tagged cow per
    // tag, color and marks within an owner's herd. Untagged cows may repeat.
    uniqueIndex("animals_herd_key_idx")
      .on(
        table.propertyId,
        sql`(CASE WHEN ${table.ownership} = 'client' AND ${table.ownerId} IS NOT NULL THEN ${table.ownerId} ELSE 'own' END)`,
        sql`lower(btrim(COALESCE(${table.tagColor}, '')))`,
        sql`lower(btrim(${table.tagNumber}))`,
        sql`lower(btrim(${table.color}))`,
        sql`lower(btrim(COALESCE(${table.marks}, '')))`,
      )
      .where(
        sql`${table.deletedAt} IS NULL AND ${table.color} IS NOT NULL AND btrim(${table.color}) <> '' AND ${table.tagNumber} IS NOT NULL AND btrim(${table.tagNumber}) <> ''`,
      ),
  ],
);

/**
 * Notes about animals (0054): dated, one or many animals each, farm-only
 * unless shared with the owner.
 */
export const animalNotes = pgTable(
  "animal_notes",
  {
    ...baseColumns,
    animalIds: text("animal_ids").array().notNull().default([]),
    notedOn: timestamp("noted_on", { withTimezone: true, mode: "date" }).notNull(),
    body: text("body").notNull(),
    writtenBy: text("written_by"),
    sharedWithOwner: boolean("shared_with_owner").notNull(),
  },
  baseIndexes("animal_notes"),
);

/** An animal moving from one owner's herd to another's (0054). */
export const ownershipChanges = pgTable(
  "ownership_changes",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    fromOwnerId: text("from_owner_id"),
    toOwnerId: text("to_owner_id"),
    changedOn: timestamp("changed_on", { withTimezone: true, mode: "date" }).notNull(),
    reason: text("reason").notNull(),
    notes: text("notes"),
  },
  baseIndexes("ownership_changes"),
);

/**
 * The papers (spec §5.2).
 *
 * A sidecar on `animals` rather than more columns on it, because §2 keeps one
 * Animal model across species and a chicken has no breed percentages or
 * association number. Registrations are an array: §5.2 says an animal can be
 * papered in several associations at once, which is ordinary for show cattle.
 */
export const cattleProfiles = pgTable(
  "cattle_profiles",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    /** What breed it is, in words. A list — a crossbred animal is more than one. */
    breed: jsonb("breed").$type<string[]>(),
    breedComposition: jsonb("breed_composition")
      .$type<{ breed: string; percent: number }[]>()
      .notNull()
      .default([]),
    hornStatus: text("horn_status"),
    color: text("color"),
    markings: text("markings"),
    /** Hair-card results — TH, PHA, DS and the rest (§5.2). */
    geneticTests: jsonb("genetic_tests")
      .$type<
        {
          defect: string;
          status: string;
          testedOn?: string;
          lab?: string;
          notes?: string;
        }[]
      >()
      .notNull()
      .default([]),
    /** Extension and roan alleles, for predicting a calf's color. */
    coatGenotype: jsonb("coat_genotype").$type<{
      extension?: [string, string];
      roan?: [string, string];
    }>(),
    registrations: jsonb("registrations")
      .$type<
        {
          association: string;
          regNumber: string;
          registeredName?: string;
          tattoo?: string;
          epdSnapshot?: Record<string, number>;
          epdCapturedOn?: string;
        }[]
      >()
      .notNull()
      .default([]),
    /** The day this calf came off its dam — what clears the weaning watch (§6). */
    weanedOn: timestamp("weaned_on", { withTimezone: true, mode: "date" }),
    /** The cow raising it, when a graft means she is not the one who calved it. */
    raisedById: text("raised_by_id"),
    /** Sire and dam resolve to an on-farm animal or an ExternalAnimal (§5.2). */
    sire: jsonb("sire").$type<{ kind: string; id: string }>(),
    dam: jsonb("dam").$type<{ kind: string; id: string }>(),
    /**
     * Structure notes from the old records (migration 0065): tail head, calf
     * size, depth, length. Optional, and only written when somebody has looked.
     */
    structure: jsonb("structure").$type<{
      highTailHead?: boolean;
      calfSize?: string;
      depth?: string;
      length?: string;
    }>(),
    /** Embryo-transferred, and when. Fallback for animals not born here (0065). */
    embryo: boolean("embryo"),
    embryoTransferOn: timestamp("embryo_transfer_on", { withTimezone: true, mode: "date" }),
    /** Pounds, for animals bought in; a calf born here reads her calving record. */
    birthWeightLb: doublePrecision("birth_weight_lb"),
  },
  baseIndexes("cattle_profiles"),
);

/**
 * Ancestors that are not ours (spec §5.2).
 *
 * A five-generation tree has thirty ancestors and this farm will own two of
 * them. Requiring the rest to be Animals would mean thirty records with no
 * location, no health, and no reason to exist.
 */
export const externalAnimals = pgTable(
  "external_animals",
  {
    ...baseColumns,
    name: text("name").notNull(),
    regNumber: text("reg_number"),
    association: text("association"),
    /**
     * Every registry this animal is recorded in.
     *
     * One animal, several numbers: a bull registered with both Maine-Anjou and
     * Chianina has a different number in each, and his dam's Chianina pedigree
     * prints her Chianina number while his Maine-Anjou pedigree prints her
     * Maine-Anjou one. `regNumber` alone made those two pages import the same
     * cow twice, with each copy holding half her descendants.
     */
    registrations: jsonb("registrations").$type<{ association: string; regNumber: string }[]>(),
    tattoo: text("tattoo"),
    sex: text("sex"),
    dob: timestamp("dob", { withTimezone: true }),
    color: text("color"),
    hornStatus: text("horn_status"),
    /** The class the papers state — `PB`, `FB`, `3/4`. Kept as printed. */
    classification: text("classification"),
    breed: jsonb("breed").$type<string[]>(),
    breedComposition: jsonb("breed_composition").$type<{ breed: string; percent: number }[]>(),
    /** The association's own inbreeding figure, not the one computed here. */
    coi: doublePrecision("coi"),
    status: text("status"),
    disposedOn: timestamp("disposed_on", { withTimezone: true }),
    serviceType: text("service_type"),
    sourceUrl: text("source_url"),
    geneticTests: jsonb("genetic_tests").$type<{ defect: string; status: string }[]>(),
    sire: jsonb("sire").$type<{ kind: string; id: string }>(),
    dam: jsonb("dam").$type<{ kind: string; id: string }>(),
    notes: text("notes"),
  },
  baseIndexes("external_animals"),
);

/**
 * Breeding, and every date that falls out of it (spec §5.2).
 *
 * `date` and `gestationDays` are the only things anybody types. The due date,
 * the calving window, the preg-check reminder and the watch card are all
 * derived from them (§2), so correcting a breeding date moves everything
 * downstream rather than leaving a stale copy behind.
 */
export const breedingRecords = pgTable(
  "breeding_records",
  {
    ...baseColumns,
    damId: text("dam_id").notNull(),
    method: text("method").notNull(),
    bullId: text("bull_id"),
    semenInventoryId: text("semen_inventory_id"),
    sireExternalId: text("sire_external_id"),
    /** The sire as written, when nothing on file is him. See migration 0030. */
    sireName: text("sire_name"),
    embryoDonorId: text("embryo_donor_id"),
    embryoCode: text("embryo_code"),
    /** The embryo out of a flush on file. See migration 0073. */
    embryoId: text("embryo_id"),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    technicianId: text("technician_id"),
    syncProtocolId: text("sync_protocol_id"),
    /** The breeding group she was bred in. See migration 0045. */
    groupId: text("group_id"),
    pregCheck: jsonb("preg_check").$type<{
      date: string;
      result: string;
      method: string;
      notes?: string;
      decision?: string;
    }>(),
    /** Overrides the property default; §12 decision 2 makes it configurable. */
    gestationDays: integer("gestation_days"),
    notes: text("notes"),
  },
  baseIndexes("breeding_records"),
);

/**
 * Calving (§5.2).
 *
 * `calf_animal_id` is what stops the flow producing twins. Recording a calving
 * creates the calf, and a device that syncs the calving before the animal — or
 * a person who taps save twice on a slow phone — would otherwise create a
 * second one. With the id on the record, the second run has nothing to do.
 */
export const calvingRecords = pgTable(
  "calving_records",
  {
    ...baseColumns,
    damId: text("dam_id").notNull(),
    /** The breeding this answers, so the sire resolves without being asked. */
    breedingRecordId: text("breeding_record_id"),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    calvingEase: integer("calving_ease").notNull(),
    /** Natural, pulled, or a C-section — the plain fact under the 1–5 score. */
    birthType: text("birth_type").notNull().default("natural"),
    premature: boolean("premature"),
    vigor: text("vigor").notNull(),
    calfSex: text("calf_sex"),
    birthWeightLb: doublePrecision("birth_weight_lb"),
    assisted: boolean("assisted").notNull(),
    assistDetail: text("assist_detail"),
    calfAnimalId: text("calf_animal_id"),
    /** The second calf of twins (CATTLE-R3, migration 0073). */
    twin: jsonb("twin").$type<{
      vigor: string;
      sex?: string;
      birthWeightLb?: number;
      animalId?: string;
    }>(),
    notes: text("notes"),
  },
  baseIndexes("calving_records"),
);

/**
 * A flush: a donor cow, a day, and the embryos collected (migration 0073).
 *
 * The embryos are a list on the flush. Which cow one went into is not stored
 * here: the ET breeding names the embryo (`breeding_records.embryo_id`).
 */
export const flushRecords = pgTable(
  "flush_records",
  {
    ...baseColumns,
    donorId: text("donor_id").notNull(),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    bullId: text("bull_id"),
    sireExternalId: text("sire_external_id"),
    sireName: text("sire_name"),
    doneBy: text("done_by"),
    unusable: integer("unusable"),
    embryos: jsonb("embryos")
      .$type<{ id: string; code?: string; fate: string; where?: string }[]>()
      .notNull()
      .default([]),
    notes: text("notes"),
  },
  baseIndexes("flush_records"),
);

/**
 * Weights (§5.2).
 *
 * A birth weight is a WeightRecord in the `birth` context rather than a field
 * on the calving record, so the growth chart, the ADG and the 205-day figure
 * all read one series instead of special-casing the first point.
 */
export const weightRecords = pgTable(
  "weight_records",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    weightLb: doublePrecision("weight_lb").notNull(),
    context: text("context").notNull(),
    notes: text("notes"),
  },
  baseIndexes("weight_records"),
);

/**
 * Treatments, and the clock they start (§5.2).
 *
 * `withdrawalDays` is copied from the product at the time of treatment rather
 * than read through to the inventory record. A label change next year must not
 * silently move a clearance date somebody has already sold an animal against.
 */
export const healthRecords = pgTable(
  "health_records",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    type: text("type").notNull(),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    product: text("product"),
    lotNumber: text("lot_number"),
    medInventoryId: text("med_inventory_id"),
    dose: jsonb("dose").$type<{ amount: number; unit: string }>(),
    route: text("route"),
    administeredBy: text("administered_by"),
    vetContactId: text("vet_contact_id"),
    cost: jsonb("cost").$type<{ cents: number }>(),
    withdrawalDays: integer("withdrawal_days"),
    boosterDueOn: timestamp("booster_due_on", { withTimezone: true, mode: "date" }),
    parasite: text("parasite"),
    heartwormTest: text("heartworm_test"),
    notes: text("notes"),
  },
  baseIndexes("health_records"),
);

/** Standing heats, which is what the next breeding window is built on (§5.2). */
export const heatRecords = pgTable(
  "heat_records",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true, mode: "date" }).notNull(),
    intensity: text("intensity").notNull(),
    observedBy: text("observed_by"),
    notes: text("notes"),
  },
  baseIndexes("heat_records"),
);

/**
 * Breeding groups (§5.2): one round of the synch protocol, the owners' drop-
 * offs for it, and each protocol step done for a cow. See migration 0045.
 */
export const breedingGroups = pgTable(
  "breeding_groups",
  {
    ...baseColumns,
    name: text("name").notNull(),
    startsOn: timestamp("starts_on", { withTimezone: true, mode: "date" }).notNull(),
    animalIds: text("animal_ids").array().notNull().default([]),
    feedingPlanId: text("feeding_plan_id"),
    closedOn: timestamp("closed_on", { withTimezone: true, mode: "date" }),
    notes: text("notes"),
    /** The bull planned for each of our own cows. See migration 0051. */
    cows: jsonb("cows").$type<
      {
        animalId: string;
        sireName?: string;
        semenSource?: string;
        semenInventoryId?: string;
        calfId?: string;
      }[]
    >(),
  },
  baseIndexes("breeding_groups"),
);

export const groupDropOffs = pgTable(
  "group_drop_offs",
  {
    ...baseColumns,
    groupId: text("group_id").notNull(),
    ownerId: text("owner_id").notNull(),
    droppedOffOn: timestamp("dropped_off_on", { withTimezone: true, mode: "date" }).notNull(),
    pickUpOn: timestamp("pick_up_on", { withTimezone: true, mode: "date" }),
    pickedUpOn: timestamp("picked_up_on", { withTimezone: true, mode: "date" }),
    animalIds: text("animal_ids").array().notNull().default([]),
    expectedHead: integer("expected_head"),
    service: text("service"),
    ownerPullsCidrs: boolean("owner_pulls_cidrs"),
    breedingOn: timestamp("breeding_on", { withTimezone: true, mode: "date" }),
    site: text("site"),
    cows: jsonb("cows").$type<
      {
        animalId: string;
        sireName?: string;
        semenSource?: string;
        semenInventoryId?: string;
        calfId?: string;
        /** When this cow went home. Kept in this jsonb, so a partial pick-up needs no column migration. */
        pickedUpOn?: string;
      }[]
    >(),
    notes: text("notes"),
  },
  baseIndexes("group_drop_offs"),
);

/**
 * GLXY's show string (spec §5.7; Eli, 2026-12-01): each calf on the halter
 * breaking and show prep program, ours and customers' alike. The owner is a
 * contact, the same customer list the breeding side keeps.
 */
export const programEnrollments = pgTable(
  "program_enrollments",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    customerId: text("customer_id"),
    agreementId: text("agreement_id"),
    halterColor: text("halter_color").notNull().default("#000000"),
    startDate: timestamp("start_date", { withTimezone: true, mode: "date" }).notNull(),
    targetEndDate: timestamp("target_end_date", { withTimezone: true, mode: "date" }),
    insideZoneId: text("inside_zone_id"),
    outsideZoneId: text("outside_zone_id"),
    feedingPlanId: text("feeding_plan_id"),
    packages: text("packages").array().notNull().default([]),
    dropOffDate: timestamp("drop_off_date", { withTimezone: true, mode: "date" }),
    estPickupDate: timestamp("est_pickup_date", { withTimezone: true, mode: "date" }),
    ownerNotes: text("owner_notes"),
    dailyFeedRate: jsonb("daily_feed_rate").$type<{ cents: number }>(),
    dailyServiceRate: jsonb("daily_service_rate").$type<{ cents: number }>(),
    walks: boolean("walks"),
    endedOn: timestamp("ended_on", { withTimezone: true, mode: "date" }),
    /** A customer's calf sold off the program (SHOW-R12, migration 0074). */
    sale: jsonb("sale").$type<{
      price: { cents: number };
      buyerName?: string;
      weightLb?: number;
      withdrawal?: { clearsOn: string; product?: string; reason: string };
    }>(),
    active: boolean("active").notNull(),
  },
  baseIndexes("program_enrollments"),
);

/** What was worked on with a calf, and each barn day step ticked off. */
export const trainingLogs = pgTable(
  "training_logs",
  {
    ...baseColumns,
    enrollmentId: text("enrollment_id").notNull(),
    loggedOn: timestamp("logged_on", { withTimezone: true, mode: "date" }).notNull(),
    activity: text("activity").notNull(),
    minutes: integer("minutes"),
    milestonesAchieved: text("milestones_achieved").array().notNull().default([]),
    notes: text("notes"),
    visibleToOwner: boolean("visible_to_owner").notNull(),
    routineStep: text("routine_step"),
  },
  baseIndexes("training_logs"),
);

/** A show a calf is going to, or went to, and how it did. */
export const showEntries = pgTable(
  "show_entries",
  {
    ...baseColumns,
    enrollmentId: text("enrollment_id").notNull(),
    showName: text("show_name").notNull(),
    showDate: timestamp("show_date", { withTimezone: true, mode: "date" }).notNull(),
    location: text("location"),
    /** The state the show is in (0071). */
    state: text("state"),
    requestUsToShow: boolean("request_us_to_show").notNull(),
    approved: boolean("approved"),
    notes: text("notes"),
    result: text("result"),
    /** Entry details and results, typed in by hand (0078). */
    entriesCloseOn: timestamp("entries_close_on", { withTimezone: true, mode: "date" }),
    entryFee: jsonb("entry_fee").$type<{ cents: number }>(),
    showClass: text("show_class"),
    enteredBy: text("entered_by"),
    placing: integer("placing"),
    entrants: integer("entrants"),
    premium: jsonb("premium").$type<{ cents: number }>(),
    judgeRemarks: text("judge_remarks"),
    packing: jsonb("packing").$type<{ item: string; packed: boolean }[]>(),
  },
  baseIndexes("show_entries"),
);

export const protocolStepLogs = pgTable(
  "protocol_step_logs",
  {
    ...baseColumns,
    groupId: text("group_id").notNull(),
    animalId: text("animal_id").notNull(),
    step: text("step").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  baseIndexes("protocol_step_logs"),
);

/** What is in the medicine fridge (§5.2). */
export const medInventory = pgTable(
  "med_inventory",
  {
    ...baseColumns,
    product: text("product").notNull(),
    category: text("category").notNull(),
    onHand: jsonb("on_hand").$type<{ amount: number; unit: string }>().notNull(),
    expiresOn: timestamp("expires_on", { withTimezone: true, mode: "date" }),
    lotNumber: text("lot_number"),
    unitCost: jsonb("unit_cost").$type<{ cents: number }>(),
    defaultWithdrawalDays: integer("default_withdrawal_days"),
    lowStockAt: doublePrecision("low_stock_at"),
    storageLocation: text("storage_location"),
    vendorContactId: text("vendor_contact_id"),
    notes: text("notes"),
  },
  baseIndexes("med_inventory"),
);

/** What is in the tank (§5.2). */
export const semenInventory = pgTable(
  "semen_inventory",
  {
    ...baseColumns,
    sireExternalId: text("sire_external_id"),
    sireAnimalId: text("sire_animal_id"),
    sireName: text("sire_name").notNull(),
    strawsOnHand: integer("straws_on_hand").notNull(),
    tank: text("tank"),
    canister: text("canister"),
    cane: text("cane"),
    source: text("source"),
    vendorContactId: text("vendor_contact_id"),
    pricePerStraw: jsonb("price_per_straw").$type<{ cents: number }>(),
    purchasedOn: timestamp("purchased_on", { withTimezone: true, mode: "date" }),
    reorderThreshold: integer("reorder_threshold"),
    notes: text("notes"),
    /** Whose semen it is; null is the farm's own. See migration 0050. */
    ownerContactId: text("owner_contact_id"),
  },
  baseIndexes("semen_inventory"),
);

/**
 * A semen order (0058): one shipment of straws for the farm's tank and for
 * customers, each line with the vendor's price and one shipping total.
 */
/**
 * The nitrogen in the semen tank, read off the dipstick (AI-R5, migration 0067).
 *
 * There is no tank table: a tank is whatever the straw lines call it, and a
 * reading belongs to the tank whose name it carries.
 */
export const tankReadings = pgTable(
  "tank_readings",
  {
    ...baseColumns,
    /** As typed on the straws kept in it; null is the one tank nobody named. */
    tank: text("tank"),
    readOn: timestamp("read_on", { withTimezone: true, mode: "date" }).notNull(),
    /** Fractional on purpose: a dipstick reads 6.5. */
    inches: doublePrecision("inches").notNull(),
    frost: boolean("frost").notNull(),
    source: text("source").notNull(),
    readBy: text("read_by"),
    notes: text("notes"),
  },
  baseIndexes("tank_readings"),
);

export const semenOrders = pgTable(
  "semen_orders",
  {
    ...baseColumns,
    orderedOn: timestamp("ordered_on", { withTimezone: true, mode: "date" }).notNull(),
    vendor: text("vendor").notNull(),
    shippingCents: integer("shipping_cents").notNull(),
    lines: jsonb("lines")
      .$type<
        {
          ownerContactId?: string;
          sireName: string;
          straws: number;
          pricePerStrawCents: number;
          semenInventoryId?: string;
          billedOn?: string;
        }[]
      >()
      .notNull(),
    notes: text("notes"),
  },
  baseIndexes("semen_orders"),
);

/**
 * An invoice draft for an owner (0058). Built from the group's records, edited
 * by hand, then typed into QuickBooks by the farm. Nothing here is sent there.
 */
export const invoiceDrafts = pgTable(
  "invoice_drafts",
  {
    ...baseColumns,
    ownerId: text("owner_id").notNull(),
    groupId: text("group_id"),
    dropOffId: text("drop_off_id"),
    invoiceDate: timestamp("invoice_date", { withTimezone: true, mode: "date" }).notNull(),
    lines: jsonb("lines")
      .$type<
        {
          item: string;
          description: string;
          quantity: number;
          unitCents: number;
          check?: string;
          orderId?: string;
          orderLine?: number;
        }[]
      >()
      .notNull(),
    status: text("status").notNull(),
    quickbooksNumber: text("quickbooks_number"),
    notes: text("notes"),
  },
  baseIndexes("invoice_drafts"),
);

/** Estrus synchronization protocols, as a template of dated steps (§5.2). */
export const syncProtocols = pgTable(
  "sync_protocols",
  {
    ...baseColumns,
    name: text("name").notNull(),
    detail: text("detail"),
    steps: jsonb("steps")
      .$type<
        {
          dayOffset: number;
          action: string;
          label: string;
          hourOffset?: number;
          product?: string;
          notes?: string;
        }[]
      >()
      .notNull()
      .default([]),
    active: boolean("active").notNull(),
  },
  baseIndexes("sync_protocols"),
);

/** Freezer beef: what went in, what came back, and who it went to (§5.2). */
export const processingRecords = pgTable(
  "processing_records",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    processorId: text("processor_id"),
    deliveredOn: timestamp("delivered_on", { withTimezone: true, mode: "date" }).notNull(),
    collectedOn: timestamp("collected_on", { withTimezone: true, mode: "date" }),
    liveScaleWeightLb: doublePrecision("live_scale_weight_lb"),
    hangingWeightLb: doublePrecision("hanging_weight_lb"),
    processingCost: jsonb("processing_cost").$type<{ cents: number }>(),
    paymentReceived: jsonb("payment_received").$type<{ cents: number }>(),
    cutLines: jsonb("cut_lines")
      .$type<{ cut: string; pounds: number; disposition: string }[]>()
      .notNull()
      .default([]),
    notes: text("notes"),
  },
  baseIndexes("processing_records"),
);

/** What an animal cost to get here (§5.2). */
export const acquisitionRecords = pgTable(
  "acquisition_records",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    counterpartyId: text("counterparty_id"),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    price: jsonb("price").$type<{ cents: number }>().notNull(),
    type: text("type").notNull(),
    transportNotes: text("transport_notes"),
    notes: text("notes"),
  },
  baseIndexes("acquisition_records"),
);

/** What she brought, and what the barn took out of it (§5.2). */
export const saleRecords = pgTable(
  "sale_records",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    counterpartyId: text("counterparty_id"),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    price: jsonb("price").$type<{ cents: number }>().notNull(),
    type: text("type").notNull(),
    commission: jsonb("commission").$type<{ cents: number }>(),
    transportNotes: text("transport_notes"),
    notes: text("notes"),
    /** The state she was sold into (0071). */
    destinationState: text("destination_state"),
  },
  baseIndexes("sale_records"),
);

/** What the herd is being bred toward (§5.2). */
export const geneticGoals = pgTable(
  "genetic_goals",
  {
    ...baseColumns,
    trait: text("trait").notNull(),
    direction: text("direction").notNull(),
    rationale: text("rationale"),
    active: boolean("active").notNull(),
  },
  baseIndexes("genetic_goals"),
);

/**
 * A mating before it happens (§5.2).
 *
 * `realizedAs` is the BreedingRecord it became — the planned-to-actual pattern
 * §5.9 uses everywhere: the plan becomes the fact in one tap and nothing is
 * typed twice.
 */
export const plannedMatings = pgTable(
  "planned_matings",
  {
    ...baseColumns,
    damId: text("dam_id"),
    damCriteria: text("dam_criteria"),
    method: text("method").notNull(),
    semenInventoryId: text("semen_inventory_id"),
    bullId: text("bull_id"),
    sireExternalId: text("sire_external_id"),
    targetSeason: text("target_season"),
    targetDate: timestamp("target_date", { withTimezone: true, mode: "date" }),
    rationale: text("rationale"),
    planStatus: text("plan_status").notNull(),
    realizedAs: text("realized_as"),
    realizedAt: timestamp("realized_at", { withTimezone: true, mode: "date" }),
    abandonedReason: text("abandoned_reason"),
  },
  baseIndexes("planned_matings"),
);

export const zoneAssignments = pgTable(
  "zone_assignments",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    zoneId: text("zone_id").notNull(),
    /** The open assignment is the current one; history is never overwritten. */
    periodFrom: timestamp("period_from", { withTimezone: true, mode: "date" }).notNull(),
    periodTo: timestamp("period_to", { withTimezone: true, mode: "date" }),
    slot: text("slot").notNull(),
  },
  baseIndexes("zone_assignments"),
);

/**
 * What something gets fed (§5.1), across all three scopes.
 *
 * One table for animal-, zone-, and group-targeted plans, because §5.1 makes a
 * per-cow mixture "an animal-targeted plan that overrides/extends the group
 * plan" — three tables would need the override rule written three times, and
 * §5.3's daily-demand sum would have to union them.
 *
 * `lines` is jsonb rather than a child table for the §4.2 reason above: the
 * sync engine patches fields, and a plan's lines change as a unit.
 */
/**
 * The feed catalog (§5.3).
 *
 * Cross-species on purpose: the same round bale feeds cattle and the same
 * scratch feeds chickens, so this is one list rather than one per animal type.
 * A feeding plan's lines name an entry here, which is what makes "40 lb a head
 * a day" and "three bales" comparable at all.
 */
export const feedTypes = pgTable(
  "feed_types",
  {
    ...baseColumns,
    name: text("name").notNull(),
    category: text("category").notNull(),
    unit: text("unit").notNull(),
    /** A round bale is 800 to 1,400 lb depending on who baled it. */
    estWeightLbPerUnit: doublePrecision("est_weight_lb_per_unit"),
    /** Hay feeds only: `hay` or `alfalfa`. Migration 0063. */
    hayKind: text("hay_kind"),
    currentUnitCost: jsonb("current_unit_cost").$type<{ cents: number }>(),
    reorderLeadDays: integer("reorder_lead_days").notNull(),
    reorderThreshold: doublePrecision("reorder_threshold"),
    active: boolean("active").notNull(),
    notes: text("notes"),
    /** A drug is in the feed; the two below are off its tag. Migration 0072. */
    medicated: boolean("medicated"),
    eggWithdrawalDays: integer("egg_withdrawal_days"),
    notForLayers: boolean("not_for_layers"),
  },
  baseIndexes("feed_types"),
);

export const feedingPlans = pgTable(
  "feeding_plans",
  {
    ...baseColumns,
    name: text("name").notNull(),
    /** One species per plan (0042, decision 49). */
    species: text("species").notNull(),
    /** The animals the plan feeds — all of `species`. */
    animalIds: text("animal_ids").array().notNull().default([]),
    /** Flocks it feeds — poultry only. */
    flockIds: text("flock_ids").array().notNull().default([]),
    /** `each | total`: what one animal gets, or what they all get together. */
    portion: text("portion").notNull().default("each"),
    /** Where they are fed: a zone, or words for somewhere that is not one. */
    placeZoneId: text("place_zone_id"),
    placeLabel: text("place_label"),
    lines: jsonb("lines")
      .$type<
        {
          feedTypeId: string;
          amount: { amount: number; unit: string };
          frequency: string;
          timeOfDay: string;
          receptacle?: string;
          notes?: string;
        }[]
      >()
      .notNull()
      .default([]),
    active: boolean("active").notNull(),
    specialNotes: text("special_notes"),
  },
  baseIndexes("feeding_plans"),
);

/**
 * Feed bought and feed used (§5.3, issue #18).
 *
 * Both are append-only logs, and the on-hand count is derived from them rather
 * than stored — §4.5's rule for a running total: the log entries carry the
 * CRUD and the total re-derives. A stored count would drift the first time
 * somebody edited a purchase.
 */
export const feedPurchases = pgTable(
  "feed_purchases",
  {
    ...baseColumns,
    feedTypeId: text("feed_type_id").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    // Nullable since 0039: a load can be counted before its bill arrives.
    unitCost: jsonb("unit_cost").$type<{ cents: number }>(),
    vendorContactId: text("vendor_contact_id"),
    purchasedOn: timestamp("purchased_on", { withTimezone: true }).notNull(),
    notes: text("notes"),
    /** Migration 0063: a weighed load's pounds per unit, and where it is kept. */
    weightLbPerUnit: doublePrecision("weight_lb_per_unit"),
    storedAt: text("stored_at"),
  },
  baseIndexes("feed_purchases"),
);

export const feedConsumption = pgTable(
  "feed_consumption",
  {
    ...baseColumns,
    feedTypeId: text("feed_type_id").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    kind: text("kind").notNull(),
    usedOn: timestamp("used_on", { withTimezone: true }).notNull(),
    animalId: text("animal_id"),
    zoneId: text("zone_id"),
    notes: text("notes"),
  },
  baseIndexes("feed_consumption"),
);

/**
 * The fleet, and everything that decides when it is due (§5.6).
 *
 * Four ledgers around one machine, and none of them is a field on it. What is
 * *due* is derived from the readings and the service history against the
 * rules, so a `next_service_at` column would be a second answer that goes
 * stale the moment somebody logs an oil change from the barn.
 */
export const equipment = pgTable(
  "equipment",
  {
    ...baseColumns,
    name: text("name").notNull(),
    category: text("category").notNull(),
    make: text("make"),
    model: text("model"),
    year: integer("year"),
    vin: text("vin"),
    status: text("status").notNull(),
    purchasedOn: timestamp("purchased_on", { withTimezone: true, mode: "date" }),
    purchasePrice: jsonb("purchase_price").$type<{ cents: number }>(),
    photoKeys: text("photo_keys").array().notNull().default([]),
    notes: text("notes"),
    /** The papers that lapse (EQUIP-R13). A title has no end date, so only these two. */
    registrationExpiresOn: timestamp("registration_expires_on", {
      withTimezone: true,
      mode: "date",
    }),
    insuranceExpiresOn: timestamp("insurance_expires_on", { withTimezone: true, mode: "date" }),
    /** Step 15 (0081): what is wrong, who sells and fixes it, where it stands, its pre-use check. */
    downReason: text("down_reason"),
    dealerId: text("dealer_id"),
    mechanicId: text("mechanic_id"),
    zoneId: text("zone_id"),
    checklist: text("checklist").array(),
  },
  baseIndexes("equipment"),
);

export const meterReadings = pgTable(
  "meter_readings",
  {
    ...baseColumns,
    equipmentId: text("equipment_id").notNull(),
    kind: text("kind").notNull(),
    /**
     * Fractional on purpose: a tractor's hour meter reads 412.7, and rounding
     * it to 413 moves an interval by twenty minutes of running.
     */
    value: doublePrecision("value").notNull(),
    readOn: timestamp("read_on", { withTimezone: true, mode: "date" }).notNull(),
    notes: text("notes"),
  },
  baseIndexes("meter_readings"),
);

export const maintenanceRules = pgTable(
  "maintenance_rules",
  {
    ...baseColumns,
    equipmentId: text("equipment_id").notNull(),
    task: text("task").notNull(),
    /** Any combination; the rule comes due at whichever arrives first (§5.6). */
    everyHours: doublePrecision("every_hours"),
    everyMiles: doublePrecision("every_miles"),
    everyMonths: doublePrecision("every_months"),
    parts: text("parts"),
    active: boolean("active").notNull(),
  },
  baseIndexes("maintenance_rules"),
);

export const maintenanceLogs = pgTable(
  "maintenance_logs",
  {
    ...baseColumns,
    equipmentId: text("equipment_id").notNull(),
    ruleId: text("rule_id"),
    task: text("task").notNull(),
    performedOn: timestamp("performed_on", { withTimezone: true, mode: "date" }).notNull(),
    cost: jsonb("cost").$type<{ cents: number }>(),
    parts: text("parts"),
    /** The meter at the time, so the next interval measures from the right place. */
    hours: doublePrecision("hours"),
    miles: doublePrecision("miles"),
    notes: text("notes"),
    /** Step 15 (0081): service, repair or check, and what a repair or check carries. */
    kind: text("kind"),
    symptom: text("symptom"),
    fixedOn: timestamp("fixed_on", { withTimezone: true, mode: "date" }),
    contactId: text("contact_id"),
    doneBy: text("done_by"),
    checkId: text("check_id"),
  },
  baseIndexes("maintenance_logs"),
);

export const fuelLogs = pgTable(
  "fuel_logs",
  {
    ...baseColumns,
    equipmentId: text("equipment_id").notNull(),
    gallons: doublePrecision("gallons").notNull(),
    // Nullable since 0038: bulk-tank fuel often has no receipt.
    cost: jsonb("cost").$type<{ cents: number }>(),
    filledOn: timestamp("filled_on", { withTimezone: true, mode: "date" }).notNull(),
    hours: doublePrecision("hours"),
    miles: doublePrecision("miles"),
    notes: text("notes"),
  },
  baseIndexes("fuel_logs"),
);

/**
 * Everything the ranch runs on that is not feed, medicine, or engine-bearing
 * (§5.11).
 *
 * `opening_qty` rather than a live count, for the reason feed keeps none: the
 * total is purchases less usage over the opening figure, and a stored count
 * drifts the first time somebody corrects a purchase.
 */
export const supplyItems = pgTable(
  "supply_items",
  {
    ...baseColumns,
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    category: text("category").notNull(),
    unit: text("unit").notNull(),
    openingQty: doublePrecision("opening_qty").notNull(),
    reorderThreshold: doublePrecision("reorder_threshold"),
    storageLocation: text("storage_location"),
    photoKey: text("photo_key"),
    notes: text("notes"),
    /** Step 16 (0082): an engine part's number, a spray's pre-harvest days. */
    partNumber: text("part_number"),
    preHarvestDays: integer("pre_harvest_days"),
  },
  baseIndexes("supply_items"),
);

export const supplyPurchases = pgTable(
  "supply_purchases",
  {
    ...baseColumns,
    supplyItemId: text("supply_item_id").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    // Nullable since 0038: a purchase moves stock whether or not it was priced.
    unitCost: jsonb("unit_cost").$type<{ cents: number }>(),
    vendorContactId: text("vendor_contact_id"),
    purchasedOn: timestamp("purchased_on", { withTimezone: true, mode: "date" }).notNull(),
    notes: text("notes"),
  },
  baseIndexes("supply_purchases"),
);

export const supplyUsage = pgTable(
  "supply_usage",
  {
    ...baseColumns,
    supplyItemId: text("supply_item_id").notNull(),
    quantity: doublePrecision("quantity").notNull(),
    usedOn: timestamp("used_on", { withTimezone: true, mode: "date" }).notNull(),
    /** Tagged usage is what puts a client calf's shavings on its invoice (§5.11). */
    animalId: text("animal_id"),
    zoneId: text("zone_id"),
    notes: text("notes"),
    /** Step 16 (0082): the service or garden entry it went into. */
    recordId: text("record_id"),
  },
  baseIndexes("supply_usage"),
);

export const durableAssignments = pgTable(
  "durable_assignments",
  {
    ...baseColumns,
    supplyItemId: text("supply_item_id").notNull(),
    quantity: integer("quantity").notNull(),
    animalId: text("animal_id"),
    zoneId: text("zone_id"),
    condition: text("condition").notNull(),
    /** The open assignment is the current one; history is never overwritten. */
    periodFrom: timestamp("period_from", { withTimezone: true, mode: "date" }).notNull(),
    periodTo: timestamp("period_to", { withTimezone: true, mode: "date" }),
    notes: text("notes"),
  },
  baseIndexes("durable_assignments"),
);

/**
 * Breeding soundness exams (§5.2).
 *
 * The cheapest insurance on a cattle operation and the one most often skipped
 * — a bull that fails does not look any different in the pasture.
 */
export const fertilityTests = pgTable(
  "fertility_tests",
  {
    ...baseColumns,
    animalId: text("animal_id").notNull(),
    date: timestamp("date", { withTimezone: true, mode: "date" }).notNull(),
    verdict: text("verdict").notNull(),
    scrotalCircumferenceCm: doublePrecision("scrotal_circumference_cm"),
    motilityPercent: doublePrecision("motility_percent"),
    morphologyPercent: doublePrecision("morphology_percent"),
    vet: text("vet"),
    retestDueOn: timestamp("retest_due_on", { withTimezone: true, mode: "date" }),
    notes: text("notes"),
  },
  baseIndexes("fertility_tests"),
);

/**
 * Poultry (§5.4).
 *
 * A flock rather than a row per bird: eighteen hens are one record with a
 * headcount, and §5.4 makes quail a value in `species` rather than a second
 * module — which is why nothing here is named for chickens.
 *
 * `opening_count` is the count when the flock was first written down. It is
 * not the count now: that derives from this plus the adjustment log, per
 * §4.5's rule for a running total. A stored headcount would answer "how many
 * birds" and nothing else; the log answers "we lost four to something on
 * Tuesday", which is the fact worth keeping.
 */
export const flocks = pgTable(
  "flocks",
  {
    ...baseColumns,
    name: text("name").notNull(),
    species: text("species").notNull(),
    /** The coop, as a Zone. */
    zoneId: text("zone_id"),
    breedMix: text("breed_mix"),
    openingCount: integer("opening_count").notNull(),
    active: boolean("active").notNull(),
    notes: text("notes"),
    /** Medicine given to the flock, newest first. Migration 0072. */
    medicines: jsonb("medicines").$type<Record<string, unknown>[]>(),
    /** Purpose, arrival, the chick count and the feed switch (POULTRY-R1, R9, R11). Migration 0079. */
    purpose: text("purpose"),
    arrivedOn: timestamp("arrived_on", { withTimezone: true, mode: "date" }),
    source: text("source"),
    received: integer("received"),
    deadOnArrival: integer("dead_on_arrival"),
    layerFeedOn: timestamp("layer_feed_on", { withTimezone: true, mode: "date" }),
    layerFeedStartedOn: timestamp("layer_feed_started_on", { withTimezone: true, mode: "date" }),
    /** Chick-level brooder temperatures, newest first (POULTRY-R10). Migration 0079. */
    brooderReadings: jsonb("brooder_readings").$type<Record<string, unknown>[]>(),
  },
  baseIndexes("flocks"),
);

export const flockAdjustments = pgTable(
  "flock_adjustments",
  {
    ...baseColumns,
    flockId: text("flock_id").notNull(),
    reason: text("reason").notNull(),
    quantity: integer("quantity").notNull(),
    occurredOn: timestamp("occurred_on", { withTimezone: true, mode: "date" }).notNull(),
    notes: text("notes"),
    /** For "moved": the flock the birds went to (POULTRY-R5). Migration 0079. */
    toFlockId: text("to_flock_id"),
  },
  baseIndexes("flock_adjustments"),
);

/**
 * A collection (§5.4).
 *
 * The total is the required field and the breakdown is optional, because the
 * kiosk entry for this is a row of +1 buttons at the coop (§4.4) and a log that
 * demanded a color and a size per egg is a log nobody fills in. The breakdown
 * is one jsonb column rather than a child table for the reason §4.2 gives:
 * sync patches *fields*, and a morning's rows change as a unit.
 */
export const eggLogs = pgTable(
  "egg_logs",
  {
    ...baseColumns,
    flockId: text("flock_id"),
    zoneId: text("zone_id"),
    collectedOn: timestamp("collected_on", { withTimezone: true, mode: "date" }).notNull(),
    total: integer("total").notNull(),
    /** Of the total: cracked ones stay out of the kitchen, dirty ones count. Migration 0076. */
    cracked: integer("cracked"),
    dirty: integer("dirty"),
    breakdown: jsonb("breakdown")
      .$type<{ color: string; size: string; count: number }[]>()
      .notNull()
      .default([]),
    notes: text("notes"),
  },
  baseIndexes("egg_logs"),
);

/** Where the eggs went (§5.4) — kept, given, or sold, with the money if sold. */
export const eggDispositions = pgTable(
  "egg_dispositions",
  {
    ...baseColumns,
    disposedOn: timestamp("disposed_on", { withTimezone: true, mode: "date" }).notNull(),
    quantity: integer("quantity").notNull(),
    kind: text("kind").notNull(),
    contactId: text("contact_id"),
    /** What that lot brought, not a price per egg. Only a sale carries one. */
    price: jsonb("price").$type<{ cents: number }>(),
    notes: text("notes"),
    /** Why they went while a flock's eggs were held. Migration 0072. */
    holdReason: text("hold_reason"),
    /** Graded, and washed, before they left. Null means nobody said. Migration 0076. */
    graded: boolean("graded"),
    washed: boolean("washed"),
  },
  baseIndexes("egg_dispositions"),
);

/**
 * A batch of meat birds (POULTRY-R15, R16, R17). Migration 0077.
 *
 * One row for the whole run, filled in at the order, the arrival and the
 * processing day. Weights are for the whole batch in pounds; yield and cost
 * per bird are worked out when read and have no column.
 */
export const meatBatches = pgTable(
  "meat_batches",
  {
    ...baseColumns,
    name: text("name").notNull(),
    breed: text("breed"),
    source: text("source"),
    orderedOn: timestamp("ordered_on", { withTimezone: true, mode: "date" }),
    ordered: integer("ordered").notNull(),
    arrivedOn: timestamp("arrived_on", { withTimezone: true, mode: "date" }),
    received: integer("received"),
    deadOnArrival: integer("dead_on_arrival"),
    movedOutOn: timestamp("moved_out_on", { withTimezone: true, mode: "date" }),
    growWeeks: integer("grow_weeks"),
    processOn: timestamp("process_on", { withTimezone: true, mode: "date" }),
    /** Contact: the processor. */
    processorId: text("processor_id"),
    processed: integer("processed"),
    liveWeightLb: doublePrecision("live_weight_lb"),
    dressedWeightLb: doublePrecision("dressed_weight_lb"),
    chickCost: jsonb("chick_cost").$type<{ cents: number }>(),
    feedCost: jsonb("feed_cost").$type<{ cents: number }>(),
    processingCost: jsonb("processing_cost").$type<{ cents: number }>(),
    notes: text("notes"),
  },
  baseIndexes("meat_batches"),
);

/**
 * The garden (§5.5).
 *
 * Ten tables for what is really three ideas: the ground, the seed, and what
 * came off it. The one worth explaining is `crops.family` — rotation is
 * checked on the botanical family rather than on the crop, because tomatoes
 * following peppers is the mistake rotation exists to prevent and the two
 * share nothing but a family.
 *
 * A bed is a child of a garden Zone rather than a Zone itself. §5.1's Zone is
 * "the universal place", and forty raised beds promoted to zones would render
 * on the Pen Board alongside the pens.
 */
export const beds = pgTable(
  "beds",
  {
    ...baseColumns,
    /** The garden Zone this sits in. */
    zoneId: text("zone_id").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(),
    lengthFt: doublePrecision("length_ft"),
    widthFt: doublePrecision("width_ft"),
    /**
     * Where the layout designer put it.
     *
     * Screen space, unlike a Zone's polygon, which is geographic — a raised
     * bed is drawn on a grid, not surveyed. Persisted here so the designer
     * (#33) has its geometry waiting for it rather than a migration in front
     * of it.
     */
    x: doublePrecision("x"),
    y: doublePrecision("y"),
    soilNotes: text("soil_notes"),
    active: boolean("active").notNull(),
  },
  baseIndexes("beds"),
);

export const crops = pgTable(
  "crops",
  {
    ...baseColumns,
    name: text("name").notNull(),
    /**
     * Botanical family. The rotation guard runs on this, not on the name.
     * Nullable since 0037: NULL means "inferred from the name" (§5.5).
     */
    family: text("family"),
    scientificName: text("scientific_name"),
    notes: text("notes"),
    /** How it is grown (0040, §5.5): typical figures a new variety starts from. */
    daysToMaturity: integer("days_to_maturity"),
    spacingInches: doublePrecision("spacing_inches"),
    season: text("season"),
    lifecycle: text("lifecycle"),
    sun: text("sun"),
    sowing: text("sowing"),
    depthInches: doublePrecision("depth_inches"),
    /** When to plant, and how much cold it takes (0043, §5.5). */
    frostTolerance: text("frost_tolerance"),
    germinationDays: integer("germination_days"),
    startIndoorsWeeks: doublePrecision("start_indoors_weeks"),
    plantOutWeeks: doublePrecision("plant_out_weeks"),
    fallPlantWeeks: doublePrecision("fall_plant_weeks"),
    harvestWeeks: doublePrecision("harvest_weeks"),
    successionDays: integer("succession_days"),
  },
  baseIndexes("crops"),
);

export const varieties = pgTable(
  "varieties",
  {
    ...baseColumns,
    cropId: text("crop_id").notNull(),
    name: text("name").notNull(),
    daysToMaturity: integer("days_to_maturity"),
    spacingInches: doublePrecision("spacing_inches"),
    source: text("source"),
    notes: text("notes"),
  },
  baseIndexes("varieties"),
);

/**
 * What is in the seed box (§5.5).
 *
 * `quantity` is `double precision` rather than an integer because the unit is
 * a column: three packets is a whole number and 2.5 grams is not, and one
 * column cannot be both unless it is a float.
 */
export const seedInventory = pgTable(
  "seed_inventory",
  {
    ...baseColumns,
    varietyId: text("variety_id").notNull(),
    quantity: doublePrecision("quantity"),
    unit: text("unit").notNull(),
    packedForYear: integer("packed_for_year"),
    source: text("source"),
    germinationNotes: text("germination_notes"),
  },
  baseIndexes("seed_inventory"),
);

/**
 * Something in the ground (§5.5).
 *
 * No `expectedHarvestOn` column, deliberately: §2's "derive, don't duplicate".
 * It falls out of the planting date and the variety's days to maturity, and a
 * stored copy would be the one that stayed at the old date when somebody
 * corrected when they actually planted.
 */
export const plantings = pgTable(
  "plantings",
  {
    ...baseColumns,
    /** Optional until it goes in the ground — a seedling indoors has no bed (0043). */
    bedId: text("bed_id"),
    varietyId: text("variety_id").notNull(),
    method: text("method").notNull(),
    indoorStartedOn: timestamp("indoor_started_on", { withTimezone: true, mode: "date" }),
    hardenedOffOn: timestamp("hardened_off_on", { withTimezone: true, mode: "date" }),
    plantedOn: timestamp("planted_on", { withTimezone: true, mode: "date" }),
    status: text("status").notNull(),
    quantity: doublePrecision("quantity"),
    notes: text("notes"),
  },
  baseIndexes("plantings"),
);

/** Watering, weeding, feeding and spraying — against a bed or a planting. */
export const gardenCareLogs = pgTable(
  "garden_care_logs",
  {
    ...baseColumns,
    bedId: text("bed_id"),
    plantingId: text("planting_id"),
    action: text("action").notNull(),
    performedOn: timestamp("performed_on", { withTimezone: true, mode: "date" }).notNull(),
    product: text("product"),
    /** How much went on, and the days from it to a safe picking. Migration 0076. */
    rate: text("rate"),
    preHarvestDays: integer("pre_harvest_days"),
    notes: text("notes"),
  },
  baseIndexes("garden_care_logs"),
);

export const harvestLogs = pgTable(
  "harvest_logs",
  {
    ...baseColumns,
    plantingId: text("planting_id").notNull(),
    harvestedOn: timestamp("harvested_on", { withTimezone: true, mode: "date" }).notNull(),
    quantity: doublePrecision("quantity"),
    unit: text("unit").notNull(),
    notes: text("notes"),
  },
  baseIndexes("harvest_logs"),
);

/**
 * The pantry (§5.5).
 *
 * `harvestLogId` is nullable, and that is not an oversight. Half of what gets
 * put by never went through a harvest row — apples from a neighbor, a case of
 * tomatoes off a truck — and a jar on a shelf is a fact about the pantry
 * whether or not this farm grew what is in it.
 */
export const preservationLogs = pgTable(
  "preservation_logs",
  {
    ...baseColumns,
    harvestLogId: text("harvest_log_id"),
    label: text("label").notNull(),
    method: text("method").notNull(),
    quantity: doublePrecision("quantity"),
    unit: text("unit").notNull(),
    preservedOn: timestamp("preserved_on", { withTimezone: true, mode: "date" }).notNull(),
    storageLocation: text("storage_location"),
    /** The lid code, and whether it is a low-acid food. Migration 0076. */
    lot: text("lot"),
    lowAcid: boolean("low_acid"),
    notes: text("notes"),
  },
  baseIndexes("preservation_logs"),
);

export const seasonPlans = pgTable(
  "season_plans",
  {
    ...baseColumns,
    name: text("name").notNull(),
    year: integer("year").notNull(),
    notes: text("notes"),
    active: boolean("active").notNull(),
  },
  baseIndexes("season_plans"),
);

/**
 * One line of the plan, and the only thing that raises a notification (§5.5).
 *
 * §5.5 is explicit that alerts fire for what is *in the plan* and not for the
 * whole seed catalog, which is why the window lives on this row rather than
 * on the variety: a variety says when okra can go in, and this says that this
 * farm means to put okra in this year.
 *
 * `realizedAs` points at the Planting it became — the same planned→actual
 * shape as `planned_matings.realizedAs` (§5.2).
 */
export const plannedPlantings = pgTable(
  "planned_plantings",
  {
    ...baseColumns,
    seasonPlanId: text("season_plan_id").notNull(),
    varietyId: text("variety_id").notNull(),
    method: text("method").notNull(),
    bedId: text("bed_id"),
    windowFrom: timestamp("window_from", { withTimezone: true, mode: "date" }).notNull(),
    windowTo: timestamp("window_to", { withTimezone: true, mode: "date" }).notNull(),
    quantity: doublePrecision("quantity"),
    planStatus: text("plan_status").notNull(),
    realizedAs: text("realized_as"),
    realizedAt: timestamp("realized_at", { withTimezone: true, mode: "date" }),
    abandonedReason: text("abandoned_reason"),
    notes: text("notes"),
  },
  baseIndexes("planned_plantings"),
);

/**
 * QuickBooks history (0059): what past invoices say happened, one row per
 * thing, each naming its source invoice. Read-only record, never live data.
 */
export const qbCustomerLinks = pgTable(
  "qb_customer_links",
  {
    ...baseColumns,
    contactId: text("contact_id").notNull(),
    qbCustomerId: text("qb_customer_id").notNull(),
    qbDisplayName: text("qb_display_name").notNull(),
    importBatch: text("import_batch").notNull(),
  },
  baseIndexes("qb_customer_links"),
);

export const herdHistoryEvents = pgTable(
  "herd_history_events",
  {
    ...baseColumns,
    ownerId: text("owner_id").notNull(),
    animalId: text("animal_id"),
    kind: text("kind").notNull(),
    eventDate: timestamp("event_date", { withTimezone: true, mode: "date" }),
    invoiceDate: timestamp("invoice_date", { withTimezone: true, mode: "date" }).notNull(),
    details: jsonb("details").$type<Record<string, unknown>>().notNull(),
    source: text("source").notNull().default("quickbooks"),
    qbInvoiceId: text("qb_invoice_id").notNull(),
    qbDocNumber: text("qb_doc_number"),
    qbLine: integer("qb_line"),
    sourceText: text("source_text"),
    uncertain: boolean("uncertain").notNull().default(false),
    note: text("note"),
    importBatch: text("import_batch").notNull(),
  },
  baseIndexes("herd_history_events"),
);

export const historyReviewItems = pgTable(
  "history_review_items",
  {
    ...baseColumns,
    ownerId: text("owner_id"),
    animalId: text("animal_id"),
    kind: text("kind").notNull(),
    summary: text("summary").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>().notNull(),
    qbInvoiceId: text("qb_invoice_id"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    resolution: text("resolution"),
    importBatch: text("import_batch").notNull(),
  },
  baseIndexes("history_review_items"),
);

export const qbImportRows = pgTable(
  "qb_import_rows",
  {
    ...baseColumns,
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    importBatch: text("import_batch").notNull(),
  },
  baseIndexes("qb_import_rows"),
);

export const contacts = pgTable(
  "contacts",
  {
    ...baseColumns,
    name: text("name").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    /** Not taking their cattle (0054). */
    doNotBook: boolean("do_not_book"),
    company: text("company"),
    tags: text("tags").array().notNull().default([]),
    phones: jsonb("phones").$type<{ label: string; number: string }[]>().notNull().default([]),
    emails: jsonb("emails").$type<{ label: string; address: string }[]>().notNull().default([]),
    address: text("address"),
    /** The state their cattle come from, by postal code (0084). */
    state: text("state"),
    notes: text("notes"),
  },
  baseIndexes("contacts"),
);

export const attachments = pgTable(
  "attachments",
  {
    ...baseColumns,
    ownerEntity: text("owner_entity").notNull(),
    ownerId: text("owner_id").notNull(),
    key: text("key").notNull(),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    bytes: integer("bytes").notNull(),
    caption: text("caption"),
    /** False until the upload reaches R2; the record exists first (§4.2). */
    uploaded: boolean("uploaded").notNull(),
  },
  baseIndexes("attachments"),
);

/**
 * The care guide, and only the half of it somebody writes (spec §5.10).
 *
 * The pens, the chores, the emergency numbers and the vet are composed from
 * live records every time the guide is opened — a guide that was generated
 * once and saved would be wrong the first time an animal moved, which is the
 * week it is most likely to be read. What is stored is the title, the intro,
 * which auto-sections to include, and the sections written by hand.
 */
export const careGuides = pgTable(
  "care_guides",
  {
    ...baseColumns,
    title: text("title").notNull(),
    intro: text("intro"),
    includes: text("includes").array().notNull().default([]),
    active: boolean("active").notNull(),
    /** What a sitter may spend at the vet without ringing first (PETS-R26). */
    emergencyLimit: jsonb("emergency_limit").$type<{ cents: number }>(),
  },
  baseIndexes("care_guides"),
);

export const guideSections = pgTable(
  "guide_sections",
  {
    ...baseColumns,
    careGuideId: text("care_guide_id").notNull(),
    title: text("title").notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    order: integer("order").notNull(),
  },
  baseIndexes("guide_sections"),
);

/**
 * The owners being away (spec §5.10).
 *
 * `legs` is jsonb for the reason `careGuides.includes` is `text[]`: sync
 * patches fields (§4.2), and a child table has no field-level patch. The wall
 * clocks inside it are clock faces in a place rather than instants — see
 * `TripLeg` in the housesitting module for why that is the right storage here
 * and the wrong storage for `startDate`/`endDate`.
 */
export const trips = pgTable(
  "trips",
  {
    ...baseColumns,
    name: text("name").notNull(),
    destination: text("destination"),
    startDate: timestamp("start_date", { withTimezone: true }).notNull(),
    endDate: timestamp("end_date", { withTimezone: true }).notNull(),
    whoIsAway: text("who_is_away").notNull(),
    reachableAt: text("reachable_at"),
    notes: text("notes"),
    legs: jsonb("legs")
      .$type<
        {
          transport: string;
          number?: string;
          from: string;
          to: string;
          departAt: string;
          departTz: string;
          arriveAt?: string;
          arriveTz?: string;
          notes?: string;
        }[]
      >()
      .notNull()
      .default([]),
    source: text("source").notNull().default("manual"),
    externalId: text("external_id"),
  },
  baseIndexes("trips"),
);

export const choreTemplates = pgTable(
  "chore_templates",
  {
    ...baseColumns,
    title: text("title").notNull(),
    detail: text("detail"),
    recurrence: text("recurrence").notNull(),
    recurrenceDays: integer("recurrence_days").array().notNull().default([]),
    timeOfDay: text("time_of_day"),
    weather: text("weather"),
    zoneId: text("zone_id"),
    animalId: text("animal_id"),
    active: boolean("active").notNull(),
  },
  baseIndexes("chore_templates"),
);

export const tasks = pgTable(
  "tasks",
  {
    ...baseColumns,
    templateId: text("template_id"),
    /**
     * The derived occurrence this row answers, for chores with no template
     * behind them — feeding, today. Matched by value rather than by foreign
     * key: the occurrence is a sum over whatever plans landed on one trip, and
     * there is no row to point at.
     */
    sourceKey: text("source_key"),
    title: text("title").notNull(),
    detail: text("detail"),
    dueAt: timestamp("due_at", { withTimezone: true, mode: "date" }).notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
    completedBy: text("completed_by"),
    assignedTo: text("assigned_to"),
    zoneId: text("zone_id"),
    animalId: text("animal_id"),
  },
  baseIndexes("tasks"),
);

/**
 * The hand-entered half of the calendar (§5.1).
 *
 * Only this half is stored. Calving windows, withdrawal ends, run-outs and
 * maintenance due dates are projections over records that already exist, and
 * storing them would give a corrected breeding date two answers.
 */
export const calendarEvents = pgTable(
  "calendar_events",
  {
    ...baseColumns,
    title: text("title").notNull(),
    detail: text("detail"),
    at: timestamp("at", { withTimezone: true, mode: "date" }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true, mode: "date" }),
    allDay: boolean("all_day").notNull(),
    zoneId: text("zone_id"),
    animalId: text("animal_id"),
  },
  baseIndexes("calendar_events"),
);

export const roadmapItems = pgTable(
  "roadmap_items",
  {
    ...baseColumns,
    domain: text("domain").notNull(),
    type: text("type").notNull(),
    title: text("title").notNull(),
    detail: text("detail"),
    targetDate: timestamp("target_date", { withTimezone: true, mode: "date" }),
    targetSeason: text("target_season"),
    priority: text("priority").notNull(),
    /** Whole cents. Floating-point dollars drift; per-animal P&L cannot. */
    budgetEstimate: jsonb("budget_estimate").$type<{ cents: number }>(),
    status: text("status").notNull(),
  },
  baseIndexes("roadmap_items"),
);

/**
 * A sale we are going to (Eli, 2026-12-20). Migration 0091. Its lots are
 * `sale_lots`; the catalog half and Eli's half sit side by side on each lot.
 */
export const cattleSales = pgTable(
  "cattle_sales",
  {
    ...baseColumns,
    name: text("name").notNull(),
    saleDate: timestamp("sale_date", { withTimezone: true, mode: "date" }),
    venue: text("venue"),
    seller: text("seller"),
    status: text("status").notNull(),
    sourceUrl: text("source_url"),
    notes: text("notes"),
  },
  baseIndexes("cattle_sales"),
);

export const saleLots = pgTable(
  "sale_lots",
  {
    ...baseColumns,
    saleId: text("sale_id").notNull(),
    lotNumber: text("lot_number").notNull(),
    name: text("name").notNull(),
    section: text("section"),
    breed: text("breed"),
    breedShare: doublePrecision("breed_share"),
    sex: text("sex").notNull(),
    color: text("color"),
    birthDate: timestamp("birth_date", { withTimezone: true, mode: "date" }),
    registration: text("registration"),
    tattoo: text("tattoo"),
    sire: text("sire"),
    dam: text("dam"),
    bredStatus: text("bred_status"),
    bredTo: text("bred_to"),
    aiDate: timestamp("ai_date", { withTimezone: true, mode: "date" }),
    monthsAlong: doublePrecision("months_along"),
    description: text("description"),
    catalogNotes: text("catalog_notes"),
    pedigree: jsonb("pedigree")
      .$type<{ relation: string; ancestor: string; generation: number }[]>()
      .notNull()
      .default([]),
    links: jsonb("links")
      .$type<{ url: string; kind: string; label?: string; savedKey?: string }[]>()
      .notNull()
      .default([]),
    verdict: text("verdict").notNull(),
    rating: integer("rating"),
    ratingCatalog: integer("rating_catalog"),
    ratingPens: integer("rating_pens"),
    ratingRing: integer("rating_ring"),
    maxBid: jsonb("max_bid").$type<{ cents: number }>(),
    notes: text("notes"),
    result: text("result"),
    soldPrice: jsonb("sold_price").$type<{ cents: number }>(),
    buyer: text("buyer"),
    bought: boolean("bought").notNull().default(false),
  },
  baseIndexes("sale_lots"),
);

export const purchaseCandidates = pgTable(
  "purchase_candidates",
  {
    ...baseColumns,
    domain: text("domain").notNull(),
    roadmapItemId: text("roadmap_item_id"),
    title: text("title").notNull(),
    status: text("status").notNull(),
    // Nullable since 0038: "price on request" is a real listing.
    askingPrice: jsonb("asking_price").$type<{ cents: number }>(),
    /** Hauling, inspection, repairs — the costs that decide the purchase. */
    additionalCosts: jsonb("additional_costs")
      .$type<{ label: string; amount: { cents: number } }[]>()
      .notNull()
      .default([]),
    listingUrl: text("listing_url"),
    sellerId: text("seller_id"),
    location: text("location"),
    /** Fractional: "12.4 miles" is a real answer and integer miles would round it. */
    distanceMiles: doublePrecision("distance_miles"),
    listedDate: timestamp("listed_date", { withTimezone: true, mode: "date" }),
    firstSeen: timestamp("first_seen", { withTimezone: true, mode: "date" }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }),
    photoKeys: text("photo_keys").array().notNull().default([]),
    pros: text("pros").array().notNull().default([]),
    cons: text("cons").array().notNull().default([]),
    notes: text("notes"),
    planStatus: text("plan_status").notNull(),
    realizedAs: text("realized_as"),
    realizedAt: timestamp("realized_at", { withTimezone: true, mode: "date" }),
    abandonedReason: text("abandoned_reason"),
    /**
     * The domain-specific half — §5.2's `CattleCandidateDetail`, and whatever
     * equipment and horses add later.
     *
     * A column rather than a table because the detail is one-per-candidate and
     * is never queried on its own, and because it is not a `BaseRecord` — it
     * has no id of its own to sync by. As jsonb it rides along with its
     * candidate as one field, which is what the field-level merge wants: the
     * whole detail changes as a unit.
     */
    domainDetail: jsonb("domain_detail").$type<Record<string, unknown>>(),
  },
  baseIndexes("purchase_candidates"),
);

/**
 * People who can sign in (spec §4.3).
 *
 * In our own database rather than a provider's, which is what makes §10's
 * move home a `pg_dump | pg_restore` rather than a re-registration of every
 * account. Auth.js is a credentials provider over this table; no vendor holds
 * the identity.
 *
 * `passwordHash` is a scrypt hash with its parameters and salt encoded in the
 * string — see `@galaxy-farm/infra-auth`. Sessions are JWTs, so there is no
 * session table to keep in step.
 */
export const users = pgTable(
  "users",
  {
    ...baseColumns,
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    role: text("role").notNull(),
    /**
     * Null until they accept an invitation and choose one themselves.
     *
     * Nobody sets somebody else's password here: a password two people know
     * arrives over whatever channel was to hand and is almost never changed
     * afterwards.
     */
    passwordHash: text("password_hash"),
    /** The hash of the invitation token, never the token. Cleared on use. */
    inviteTokenHash: text("invite_token_hash"),
    inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true, mode: "date" }),
    /** Set for `housesitter`: outside this window they have no access at all. */
    accessFrom: timestamp("access_from", { withTimezone: true, mode: "date" }),
    accessTo: timestamp("access_to", { withTimezone: true, mode: "date" }),
    /** Set for `customer`: their contact record in the CRM. */
    contactId: text("contact_id"),
    /**
     * The phone a customer gave when they signed themselves up, so the farm
     * can tell which owner they are before linking them to a contact.
     */
    phone: text("phone"),
    lastSignedInAt: timestamp("last_signed_in_at", { withTimezone: true, mode: "date" }),
    /** Their saved Simple or Full view, on every device they sign in on (0086). */
    view: text("view"),
    active: boolean("active").notNull().default(true),
  },
  baseIndexes("users"),
);

/**
 * Paired barn screens (spec §4.4).
 *
 * A device holds a long-lived token rather than a person's session, because
 * the screen is unattended and the person who paired it goes home. Revocable
 * by id and not editable — a §4.5 system-owned row.
 */
export const kioskDevices = pgTable(
  "kiosk_devices",
  {
    ...baseColumns,
    name: text("name").notNull(),
    /** Hashed like a password: a leaked table must not be a set of keys. */
    tokenHash: text("token_hash").notNull(),
    /** One-time pairing code, cleared once used. */
    pairingCode: text("pairing_code"),
    pairingExpiresAt: timestamp("pairing_expires_at", { withTimezone: true, mode: "date" }),
    pairedAt: timestamp("paired_at", { withTimezone: true, mode: "date" }),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: "date" }),
    /** Lock the screen to one board, per §4.4. */
    lockedToBoard: text("locked_to_board"),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  },
  baseIndexes("kiosk_devices"),
);

/**
 * The breeding group's breeder, on a link (spec §5.2).
 *
 * He is not part of the household and has no account: the link carries a
 * long random token, stored only as a hash like a kiosk screen's, and opening
 * it signs him in to `/breeder` and nowhere else. Revocable by id.
 */
export const breederLinks = pgTable(
  "breeder_links",
  {
    ...baseColumns,
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: "date" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  },
  baseIndexes("breeder_links"),
);

/**
 * The shared kiosk PIN, no longer used.
 *
 * The owner ruled a PIN out on the barn tablet (2026-12-10, spec decision
 * 99), so nothing reads or writes this table any more. It stays declared so
 * the table in the database still has a definition here, and no migration
 * drops it: a row an owner once set is theirs to keep.
 *
 * Deliberately outside `allTables`. It is not a synced entity, has no domain
 * schema, and is never handed a `Repository`: the hash must not be a column
 * a device could ever be sent.
 */
export const kioskPins = pgTable("kiosk_pins", {
  propertyId: text("property_id").primaryKey(),
  pinHash: text("pin_hash"),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull(),
});

/**
 * The link to Wander, where the owner plans travel (spec §5.10).
 *
 * **Deliberately outside `allTables`**, the same exception as the two tables
 * either side of it. The token here is not scoped to the one trip the farm
 * follows — it reads every trip its owner is on — and sync copies rows to
 * every device on the property. A barn screen in an unlocked feed room must
 * never hold it. `apps/web/lib/wander-store.ts` is its only reader and writer,
 * and nothing it returns to a browser carries `token`.
 *
 * A §4.5 system-owned row: created by pasting a token, deleted by
 * disconnecting, never tombstoned — a tombstone exists so a deletion can
 * replicate, and nothing here replicates.
 */
export const wanderConnections = pgTable("wander_connections", {
  propertyId: text("property_id").primaryKey(),
  token: text("token").notNull(),
  functionsBaseUrl: text("functions_base_url").notNull(),
  tripId: text("trip_id"),
  tripName: text("trip_name"),
  connectedAt: timestamp("connected_at", { withTimezone: true, mode: "date" }).notNull(),
  lastPulledAt: timestamp("last_pulled_at", { withTimezone: true, mode: "date" }),
  lastError: text("last_error"),
});

/**
 * Bearer tokens for connected apps — another of the household's apps reading
 * this farm's board server-to-server (spec §4.3 "Connected apps").
 *
 * **Deliberately outside `allTables`**, with `kiosk_pins` and
 * `wander_connections`: it holds a credential's hash, and sync copies rows to
 * every device on the property. `apps/web/lib/api-token-store.ts` is its only
 * reader and writer, and nothing it returns carries `tokenHash`.
 *
 * Scoped to one property by `propertyId` — the API takes the property from
 * the token row and never from the request. A §4.5 system-owned row: minted
 * by the owner (the token is shown once), revoked by the owner, never edited
 * and never deleted, so the revoked row stays as the record of what wrote
 * under its id in the sync audit.
 */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id").notNull(),
    /** Which app holds it — "Fridge Board". */
    label: text("label").notNull(),
    /** SHA-256 of the token, base64url. The token itself is never stored. */
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    createdBy: text("created_by").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: "date" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [index("api_tokens_property_idx").on(table.propertyId)],
);

/**
 * Eggs to the kitchen (spec §4.3 "Connected apps") — when this property
 * started feeding KitchenHub, and how the last send went.
 *
 * **Deliberately outside `allTables`**, with `api_tokens`: server
 * bookkeeping, never synced. `apps/web/lib/kitchen-egg-store.ts` is its only
 * reader and writer. Records created before `startedAt` are never sent, so
 * switching the link on does not pour the egg history into the fridge.
 */
export const kitchenEggLinks = pgTable("kitchen_egg_links", {
  propertyId: text("property_id").primaryKey(),
  startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull(),
  lastSentAt: timestamp("last_sent_at", { withTimezone: true, mode: "date" }),
  lastError: text("last_error"),
});

/**
 * The version of each egg log and disposition KitchenHub last acknowledged.
 *
 * The farm's own records are the outbox: one is waiting while its
 * `updated_at` is newer than `version` here (or there is no row), so a failed
 * send loses nothing and the next write retries it. Outside `allTables`, like
 * the table above.
 */
export const kitchenEggSends = pgTable(
  "kitchen_egg_sends",
  {
    /** The sync entity name — `eggLogs` or `eggDispositions`. */
    entity: text("entity").notNull(),
    recordId: text("record_id").notNull(),
    propertyId: text("property_id").notNull(),
    version: timestamp("version", { withTimezone: true, mode: "date" }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [
    primaryKey({ name: "kitchen_egg_sends_pk", columns: [table.entity, table.recordId] }),
    index("kitchen_egg_sends_property_idx").on(table.propertyId),
  ],
);

/**
 * One browser on one device, subscribed to push (spec §6).
 *
 * A subscription is a capability URL plus the two keys that decrypt what is
 * sent to it, which puts it in the same class as `kioskDevices`' token hash and
 * `kioskPins`' scrypt hash: **deliberately outside `allTables`**. Sync copies
 * rows to every device on the property, and a barn screen holding the owner's
 * subscription keys could read the owner's notifications. `apps/web/lib/push-store.ts`
 * is its only reader and writer.
 *
 * One row per browser rather than per person — the endpoint is unique because
 * the push service already guarantees it is, and a phone and a laptop are two
 * rows, so unsubscribing one leaves the other alone. A §4.5 system-owned row:
 * minted by a browser, revoked by a person, never edited, and deleted outright
 * rather than tombstoned, because a tombstone exists to replicate a deletion
 * and nothing here replicates.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id").notNull(),
    /** Whose it is. Preferences and revocation are both per person. */
    userId: text("user_id").notNull(),
    endpoint: text("endpoint").notNull().unique(),
    /** The browser's public key and auth secret, base64url, exactly as it gave them. */
    p256dh: text("p256dh").notNull(),
    authSecret: text("auth_secret").notNull(),
    /** A human's word for which device this is — an endpoint is unrecognizable. */
    deviceLabel: text("device_label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [index("push_subscriptions_user_idx").on(table.userId)],
);

/**
 * The §6 preference model — per trigger, per person (spec §6).
 *
 * Off `allTables` for a quieter reason than the table above it. Nothing here is
 * secret; it is simply not a device's business. These rows are read on the
 * server at the moment something is about to be sent, a kiosk sends nothing,
 * and replicating them would put one person's choices on every screen in the
 * household.
 *
 * `userId` null is the property-wide default that applies until somebody makes
 * a choice of their own; `settingFor` in core resolves the two in that order.
 * `NULLS NOT DISTINCT` on the uniqueness is what keeps that default single —
 * without it Postgres treats every NULL as its own value, and the constraint
 * would hold for everybody except the row it exists to protect.
 */
export const notificationSettings = pgTable(
  "notification_settings",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id").notNull(),
    userId: text("user_id"),
    trigger: text("trigger").notNull(),
    channel: text("channel").notNull(),
    leadDays: integer("lead_days").notNull(),
    enabled: boolean("enabled").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [
    unique("notification_settings_scope_unique")
      .on(table.propertyId, table.userId, table.trigger)
      .nullsNotDistinct(),
  ],
);

/**
 * Who last wrote each field, and when (§4.2).
 *
 * The merge is per-field last-write-wins, so the server has to know when each
 * *field* was last written. The row's `updated_at` cannot answer that: a device
 * that edits `notes` offline on Monday and pushes on Wednesday would lose the
 * edit to an unrelated change of `name` on Tuesday — silently, and in exactly
 * the offline case this whole architecture exists to serve.
 *
 * A row per field rather than a JSON blob per record, so two pushes touching
 * different fields of one record cannot lose each other's update through a
 * read-modify-write. Kept out of the entity tables because it is sync
 * bookkeeping: the domain types know nothing about it and it never crosses the
 * wire on a pull.
 */
export const syncFieldMeta = pgTable(
  "sync_field_meta",
  {
    entity: text("entity").notNull(),
    recordId: text("record_id").notNull(),
    field: text("field").notNull(),
    propertyId: text("property_id").notNull(),
    /** When the field changed on the device that wrote it, not on arrival. */
    writtenAt: timestamp("written_at", { withTimezone: true, mode: "date" }).notNull(),
    writtenBy: text("written_by").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entity, table.recordId, table.field] }),
    index("sync_field_meta_record_idx").on(table.entity, table.recordId),
  ],
);

/**
 * The sync audit — a field-level change log (§4.2, decision 23).
 *
 * Append-only and on the §4.5 exception list: create-and-read, never edited,
 * never deleted. Corrections happen by superseding entry.
 */
export const syncAudit = pgTable(
  "sync_audit",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id").notNull(),
    entity: text("entity").notNull(),
    recordId: text("record_id").notNull(),
    field: text("field").notNull(),
    winnerValue: jsonb("winner_value"),
    winnerAt: timestamp("winner_at", { withTimezone: true, mode: "date" }).notNull(),
    winnerDeviceId: text("winner_device_id").notNull(),
    loserValue: jsonb("loser_value"),
    loserAt: timestamp("loser_at", { withTimezone: true, mode: "date" }).notNull(),
    loserDeviceId: text("loser_device_id").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [
    // The query that matters: "what happened to this record's fields?"
    index().on(table.recordId),
    index().on(table.resolvedAt),
  ],
);

/**
 * Records deleted for good from Trash (§4.5): the row is gone, and this is how
 * every other device learns to drop its copy. Pulled as `PURGES_ENTITY`, by
 * `(updated_at, id)` like any entity. Also what stops an edit queued on a
 * phone before the purge from bringing the record back when it is pushed.
 * Append-only bookkeeping, not an entity: never synced as a store, never edited.
 */
export const syncPurges = pgTable(
  "sync_purges",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id").notNull(),
    entity: text("entity").notNull(),
    recordId: text("record_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    /** The pull cursor: when the purge arrived. Equal to createdAt. */
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [
    index("sync_purges_property_updated_idx").on(table.propertyId, table.updatedAt, table.id),
    uniqueIndex("sync_purges_record_idx").on(table.entity, table.recordId),
  ],
);

export const allTables = {
  properties,
  brandingConfigs,
  waterSources,
  zones,
  pastureCareLogs,
  animals,
  animalNotes,
  ownershipChanges,
  cattleProfiles,
  externalAnimals,
  breedingRecords,
  calvingRecords,
  weightRecords,
  healthRecords,
  heatRecords,
  breedingGroups,
  groupDropOffs,
  protocolStepLogs,
  programEnrollments,
  trainingLogs,
  showEntries,
  medInventory,
  semenInventory,
  tankReadings,
  flushRecords,
  semenOrders,
  qbCustomerLinks,
  herdHistoryEvents,
  historyReviewItems,
  qbImportRows,
  invoiceDrafts,
  syncProtocols,
  processingRecords,
  acquisitionRecords,
  saleRecords,
  geneticGoals,
  plannedMatings,
  zoneAssignments,
  feedTypes,
  feedingPlans,
  feedPurchases,
  feedConsumption,
  equipment,
  meterReadings,
  maintenanceRules,
  maintenanceLogs,
  fuelLogs,
  supplyItems,
  supplyPurchases,
  supplyUsage,
  durableAssignments,
  fertilityTests,
  flocks,
  flockAdjustments,
  eggLogs,
  eggDispositions,
  meatBatches,
  beds,
  crops,
  varieties,
  seedInventory,
  plantings,
  gardenCareLogs,
  harvestLogs,
  preservationLogs,
  seasonPlans,
  plannedPlantings,
  contacts,
  attachments,
  careGuides,
  guideSections,
  trips,
  choreTemplates,
  tasks,
  calendarEvents,
  roadmapItems,
  purchaseCandidates,
  cattleSales,
  saleLots,
  users,
  kioskDevices,
  breederLinks,
  syncAudit,
  syncFieldMeta,
  syncPurges,
};

/**
 * Which reminders have already gone to which phones (migration 0067).
 *
 * **Deliberately outside `allTables`**: it is the reminder job's own memory,
 * written after a notice is sent so the next hour's run does not send it
 * again. No screen reads it. The key is `<audience>|<due item id>|<day>`.
 */
export const reminderSends = pgTable(
  "reminder_sends",
  {
    propertyId: text("property_id").notNull(),
    key: text("key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [primaryKey({ name: "reminder_sends_pk", columns: [table.propertyId, table.key] })],
);

/**
 * The scales under the semen tanks (migration 0068).
 *
 * **Deliberately outside `allTables`**: a scale talks to the server by its own
 * key, never through sync, and no barn device should hold its key hash. One
 * row per tank. The weights themselves are not kept: `state` holds the small
 * running picture the alert rules need (`tank-scale.ts`), so a report costs one
 * read and one write however long the scale has run.
 */
export const tankScales = pgTable(
  "tank_scales",
  {
    id: text("id").primaryKey(),
    propertyId: text("property_id").notNull(),
    /** As typed on the straws kept in it; null is the one tank nobody named. */
    tank: text("tank"),
    /** SHA-256 of the key the ESP32 sends. The key itself is shown once and kept nowhere. */
    keyHash: text("key_hash").notNull(),
    capacityLiters: doublePrecision("capacity_liters").notNull(),
    zeroRaw: doublePrecision("zero_raw"),
    countsPerKg: doublePrecision("counts_per_kg"),
    fullTotalKg: doublePrecision("full_total_kg"),
    dryKg: doublePrecision("dry_kg"),
    minLn2Kg: doublePrecision("min_ln2_kg"),
    state: jsonb("state").$type<unknown>().notNull(),
    /** Which alerts went out and when, so none is sent twice in a row. */
    alertLedger: jsonb("alert_ledger").$type<Record<string, number>>().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull(),
    retiredAt: timestamp("retired_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("tank_scales_key_hash_idx").on(table.keyHash),
    index("tank_scales_property_idx").on(table.propertyId),
  ],
);

/**
 * What a customer asks the farm for from the portal (breeding, boarding or
 * anything else), and what the farm said (spec §5.7).
 *
 * **Deliberately outside `allTables`**, like the tables above: a request is
 * between one customer and the farm, carries their words, and has no business
 * on a barn screen. `apps/web/lib/request-store.ts` is its only reader and
 * writer. Withdrawn and declined requests stay as rows with their status, so
 * there is nothing to tombstone.
 */
export const serviceRequests = pgTable(
  "service_requests",
  {
    ...baseColumns,
    userId: text("user_id").notNull(),
    contactId: text("contact_id").notNull(),
    kind: text("kind").notNull(),
    headCount: integer("head_count").notNull(),
    preferredOn: timestamp("preferred_on", { withTimezone: true, mode: "date" }),
    notes: text("notes"),
    status: text("status").notNull(),
    decidedOn: timestamp("decided_on", { withTimezone: true, mode: "date" }),
    reply: text("reply"),
    contactedAt: timestamp("contacted_at", { withTimezone: true, mode: "date" }),
    groupId: text("group_id"),
    /** Breeding asks only: the drop-off service the customer chose (decision 60). */
    service: text("service"),
  },
  (table) => [index("service_requests_property_idx").on(table.propertyId, table.createdAt)],
);

/**
 * Egg orders: what people ask for from the public order page, and what the
 * farm writes in by hand.
 *
 * **Deliberately outside `allTables`**, like `service_requests`: an order
 * carries a stranger's name and town, and nothing on a barn screen needs it.
 * `apps/web/lib/egg-order-store.ts` is its only reader and writer. A cancelled
 * order stays as a row with its status, so there is nothing to tombstone.
 */
export const eggOrders = pgTable(
  "egg_orders",
  {
    ...baseColumns,
    name: text("name").notNull(),
    city: text("city").notNull(),
    /** Orders come in halves of a dozen: 2 is one dozen. */
    halfDozens: integer("half_dozens").notNull(),
    comments: text("comments"),
    /** "web" from the public page, "manual" typed in by the farm. */
    source: text("source").notNull(),
    /** "new", "filled" or "cancelled". */
    status: text("status").notNull(),
    filledAt: timestamp("filled_at", { withTimezone: true, mode: "date" }),
    /** Cents per half dozen on the day it was ordered. 0 means no price. */
    priceCents: integer("price_cents").notNull().default(0),
    /** The "sold" entry that took this order's eggs out of the basket. Migration 0093. */
    dispositionId: text("disposition_id"),
    /** How to reach the customer, as typed. Null on orders from before it was asked. Migration 0094. */
    phone: text("phone"),
  },
  (table) => [index("egg_orders_property_idx").on(table.propertyId, table.createdAt)],
);

/**
 * The egg price the farm sets, one row a property. Server-only, never synced.
 * Zero (or no row) means no price is shown to anyone.
 */
export const eggSettings = pgTable("egg_settings", {
  propertyId: text("property_id").primaryKey(),
  /** Cents per half dozen. */
  priceCents: integer("price_cents").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull(),
});

/**
 * The farm's log of getting in touch with a customer (spec §5.7). Every group
 * entry needs one first, returning customers too. Server-only: the note is
 * the farm's and the customer never sees it.
 */
export const customerContacts = pgTable(
  "customer_contacts",
  {
    ...baseColumns,
    contactId: text("contact_id").notNull(),
    requestId: text("request_id"),
    byUserId: text("by_user_id").notNull(),
    /** call, text, email or in_person. */
    method: text("method").notNull(),
    /** False for a try that got nobody. */
    reached: boolean("reached").notNull(),
    at: timestamp("at", { withTimezone: true, mode: "date" }).notNull(),
    note: text("note"),
  },
  (table) => [index("customer_contacts_owner_idx").on(table.propertyId, table.contactId, table.at)],
);

/**
 * A customer's signed portal form (spec §5.7, §7). Signed records are never
 * edited or deleted: a new version of a form is a new row. Outside `allTables`
 * like the requests above, because it carries the customer's own words and a
 * name, and `apps/web/lib/forms-store.ts` is its only reader and writer.
 */
export const formSubmissions = pgTable(
  "form_submissions",
  {
    ...baseColumns,
    contactId: text("contact_id").notNull(),
    userId: text("user_id").notNull(),
    formId: text("form_id").notNull(),
    formVersion: integer("form_version").notNull(),
    signedName: text("signed_name").notNull(),
    acknowledgements: jsonb("acknowledgements").$type<string[]>().notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true, mode: "date" }).notNull(),
  },
  (table) => [
    index("form_submissions_contact_idx").on(table.propertyId, table.contactId, table.createdAt),
  ],
);

/**
 * The office whiteboard (spec §5.2): what Dad would write on the board in
 * the ZNT office, on the office screen and the ZNT page instead. A note is
 * written, maybe pinned, and wiped (a tombstone, so a wipe by mistake can be
 * brought back).
 *
 * **Outside `allTables`**, like the two above: written only by
 * `apps/web/lib/office-store.ts`, read on the server, never on a barn screen.
 */
export const officeNotes = pgTable(
  "office_notes",
  {
    ...baseColumns,
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    /** Who wrote it, in words: "Dad", "Eli". */
    byName: text("by_name"),
  },
  (table) => [index("office_notes_property_idx").on(table.propertyId, table.createdAt)],
);

/**
 * The ink on the office whiteboard: what is drawn with a stylus. One row a
 * property (its id is the property's), holding every stroke in a unit square
 * so it fits whatever screen opens it. Same rule as `officeNotes`: outside
 * `allTables`, written only by `apps/web/lib/office-store.ts`.
 */
export const officeInk = pgTable("office_ink", {
  ...baseColumns,
  strokes: jsonb("strokes").notNull().default([]),
});
