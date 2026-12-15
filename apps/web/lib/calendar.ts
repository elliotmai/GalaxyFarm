import {
  headCountOf,
  choreCalendarEntries,
  DEFAULT_TANK_CHECK_DAYS,
  EVENT_KIND_MODULE,
  openAssignments,
  projectedId,
  type Animal,
  type CalendarEntry,
  type Contact,
  type CalendarModule,
  type ChoreTemplate,
  type FeedingPlan,
  type PurchaseCandidate,
  type Task,
  type Ulid,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import {
  BREEDING_DAYS,
  cattleCalendarEntries,
  groupDay,
  ourBreedings,
  semenTankEntries,
  STEP_DAYS,
  isFinished,
  type BreedingGroup,
  type BreedingRecord,
  type GroupDropOff,
  type CalvingRecord,
  type HealthRecord,
  type MedInventory,
  type SemenInventory,
  type SyncProtocol,
  type TankReading,
  type TankRule,
  type PregCheckPlan,
} from "@galaxy-farm/module-cattle";
import {
  equipmentCalendarEntries,
  type Equipment,
  type MaintenanceLog,
  type MaintenanceRule,
  type MeterReading,
} from "@galaxy-farm/module-equipment";
import {
  feedCalendarEntries,
  herdDemand,
  type FeedConsumption,
  type FeedPurchase,
  type FeedType,
} from "@galaxy-farm/module-feed";
import {
  gardenCalendarEntries,
  type Crop,
  type PlannedPlanting,
  type Planting,
  type Variety,
} from "@galaxy-farm/module-garden";

import {
  eggClearEntries,
  feedSwitchCalendarEntries,
  meatBatchCalendarEntries,
  type Flock,
  type MeatBatch,
} from "@galaxy-farm/module-poultry";

import { varietyFacts, varietyLabel } from "@/lib/garden";

/**
 * The projected half of the unified calendar, assembled (spec §6, §4.1).
 *
 * Every row below is computed by the module that owns the records behind it —
 * cattle projects its own windows, feed its own run-outs, the kernel its own
 * chores. This file is the composition root doing what §4.1 says only
 * `apps/web` may do: importing all of them at once and handing the results to
 * `projectEvents`, which merges, windows and filters them without knowing what
 * any of them are.
 *
 * Nothing here is stored. §4.5 puts the projected half on the derived
 * read-model exception list, so there is no CRUD to write and no row to keep
 * in step — correcting the breeding record moves its calving window the next
 * time this runs, which on a live query is immediately.
 *
 * The garden adds its planned windows, a seedling's harden-off and transplant
 * dates and each planting's harvest window — read from the device's own
 * stores, so they show without the server's cron having run. Business still
 * projects nothing here: program enrollments are not yet a local store.
 */

export interface CalendarSources {
  readonly propertyId: Ulid;
  readonly animals: readonly Animal[];
  readonly breedings: readonly BreedingRecord[];
  /** So a cow with a calf at side loses her window, and next year's is hers. */
  readonly calvings: readonly CalvingRecord[];
  /** The farm's gestation setting, so every projected due date uses it. */
  readonly defaultGestationDays?: number;
  /** The farm's check method and its days, so a preg check is due on the farm's day. */
  readonly pregCheck?: PregCheckPlan;
  readonly protocols: readonly SyncProtocol[];
  readonly health: readonly HealthRecord[];
  readonly meds: readonly MedInventory[];
  readonly candidates: readonly PurchaseCandidate[];
  readonly feeds: readonly FeedType[];
  readonly purchases: readonly FeedPurchase[];
  readonly consumption: readonly FeedConsumption[];
  readonly plans: readonly FeedingPlan[];
  readonly assignments: readonly ZoneAssignment[];
  readonly equipment: readonly Equipment[];
  readonly maintenanceRules: readonly MaintenanceRule[];
  readonly maintenanceLogs: readonly MaintenanceLog[];
  readonly meterReadings: readonly MeterReading[];
  readonly tasks: readonly Task[];
  readonly choreTemplates: readonly ChoreTemplate[];
  /** The garden's, optional: a surface that has not loaded them shows none. */
  readonly plannedPlantings?: readonly PlannedPlanting[];
  readonly plantings?: readonly Planting[];
  readonly varieties?: readonly Variety[];
  readonly crops?: readonly Crop[];
  /** ZNT's breeding groups, drop-offs and owners; optional like the garden's. */
  readonly groups?: readonly BreedingGroup[];
  readonly dropOffs?: readonly GroupDropOff[];
  readonly contacts?: readonly Contact[];
  /** The semen tank's nitrogen: its readings, the straws in it, and the farm's rule. */
  readonly tankReadings?: readonly TankReading[];
  readonly semen?: readonly SemenInventory[];
  readonly tankRule?: TankRule;
  /** The flocks, for the day a medicine lets their eggs go again. */
  readonly flocks?: readonly Flock[];
  /** Batches of meat birds, for the days the chicks come and go to the processor. */
  readonly meatBatches?: readonly MeatBatch[];
}

export interface CalendarHorizon {
  /** Local midnight of the first day the caller is showing. */
  readonly from: Date;
  /** How many days it is showing, which is what the chore rows are walked over. */
  readonly days: number;
  readonly now: Date;
}

/**
 * Every projected row the device can produce, unordered and unwindowed.
 *
 * Windowing is left to `projectEvents` rather than done per module, so "does
 * this fall in March" is answered one way for a calving window and a chore
 * alike.
 */
export function projectedCalendarEntries(
  sources: CalendarSources,
  horizon: CalendarHorizon,
): CalendarEntry[] {
  return [
    ...cattleCalendarEntries(
      {
        animals: sources.animals,
        breedings: ourBreedings(sources.breedings, sources.animals),
        calvings: sources.calvings,
        protocols: sources.protocols,
        health: sources.health,
        meds: sources.meds,
        candidates: sources.candidates,
      },
      {
        ...(sources.defaultGestationDays === undefined
          ? {}
          : { defaultGestationDays: sources.defaultGestationDays }),
        ...(sources.pregCheck === undefined
          ? {}
          : {
              pregCheckMethod: sources.pregCheck.method,
              pregCheckDays: sources.pregCheck.days,
            }),
      },
    ),
    ...feedCalendarEntries(
      {
        feedTypes: sources.feeds,
        purchases: sources.purchases,
        consumption: sources.consumption,
        demandByFeedType: dailyDemand(sources),
      },
      horizon.now,
    ),
    ...equipmentCalendarEntries({
      equipment: sources.equipment,
      rules: sources.maintenanceRules,
      logs: sources.maintenanceLogs,
      readings: sources.meterReadings,
    }),
    ...choreCalendarEntries(
      { tasks: sources.tasks, templates: sources.choreTemplates },
      horizon.from,
      horizon.days,
      horizon.now,
    ),
    ...gardenEntries(sources),
    ...groupEntries(sources, horizon.now),
    ...eggClearEntries({
      flocks: sources.flocks ?? [],
      feeds: sources.feeds,
      plans: sources.plans,
      now: horizon.now,
    }),
    ...meatBatchCalendarEntries(sources.meatBatches ?? []),
    ...feedSwitchCalendarEntries(sources.flocks ?? []),
    ...semenTankEntries({
      readings: sources.tankReadings ?? [],
      straws: sources.semen ?? [],
      rule: sources.tankRule ?? { checkEveryDays: DEFAULT_TANK_CHECK_DAYS },
    }),
  ];
}

/**
 * The breeding groups' dates (spec §5.2): CIDR in and GnRH, CIDR out and Lutalyse, the
 * breeding days as a window, and each owner's drop-off and pick-up. The dates
 * Dad writes on the whiteboard's group table, worked out from the CIDR-in day
 * so they cannot be copied wrong.
 */
export function groupEntries(
  sources: Pick<CalendarSources, "groups" | "dropOffs" | "contacts">,
  now: Date = new Date(),
): CalendarEntry[] {
  // A finished group (every cow home, breeding days past) is history, not a
  // highlight: its dates leave the calendar with the rest of its quick access.
  const finished = new Set(
    (sources.groups ?? [])
      .filter((group) => isFinished(group, sources.dropOffs ?? [], now))
      .map((group) => group.id),
  );
  const names = new Map((sources.contacts ?? []).map((contact) => [contact.id, contact.name]));
  const entries: CalendarEntry[] = [];
  for (const group of (sources.groups ?? []).filter((entry) => !finished.has(entry.id))) {
    const step = (key: string, title: string, at: Date, endAt?: Date): CalendarEntry => ({
      id: `${projectedId("breeding_protocol_step", "breedingGroups", group.id)}:${key}`,
      kind: "breeding_protocol_step",
      module: EVENT_KIND_MODULE.breeding_protocol_step,
      title: `${group.name}: ${title}`,
      at,
      ...(endAt === undefined ? {} : { endAt }),
      allDay: true,
      source: { entity: "breedingGroups", id: group.id },
    });
    entries.push(
      step("cidr_in", "CIDR in and GnRH", groupDay(group, STEP_DAYS.cidr_in)),
      step("cidr_out", "CIDR out and Lutalyse", groupDay(group, STEP_DAYS.cidr_out)),
      step(
        "breed",
        "breeding days",
        groupDay(group, BREEDING_DAYS.from),
        groupDay(group, BREEDING_DAYS.to + 1),
      ),
    );
  }
  for (const drop of (sources.dropOffs ?? []).filter((entry) => !finished.has(entry.groupId))) {
    const owner = names.get(drop.ownerId) ?? "A customer";
    if (drop.droppedOffOn !== undefined) {
      entries.push({
        id: projectedId("drop_off", "groupDropOffs", drop.id),
        kind: "drop_off",
        module: EVENT_KIND_MODULE.drop_off,
        title: `${owner} drops off`,
        at: drop.droppedOffOn,
        allDay: true,
        source: { entity: "groupDropOffs", id: drop.id },
      });
    }
    const pickUp = drop.pickedUpOn ?? drop.pickUpOn;
    if (pickUp !== undefined) {
      entries.push({
        id: projectedId("pickup_estimate", "groupDropOffs", drop.id),
        kind: "pickup_estimate",
        module: EVENT_KIND_MODULE.pickup_estimate,
        title: `${owner} picks up`,
        at: pickUp,
        allDay: true,
        source: { entity: "groupDropOffs", id: drop.id },
      });
    }
  }
  return entries;
}

function gardenEntries(sources: CalendarSources) {
  const varieties = sources.varieties ?? [];
  const crops = sources.crops ?? [];
  const varietyNames = new Map(
    varieties.map((variety) => [variety.id, varietyLabel(variety, crops)]),
  );
  return gardenCalendarEntries({
    planned: sources.plannedPlantings ?? [],
    plantings: sources.plantings ?? [],
    varietyNames,
    factsFor: (varietyId) => varietyFacts(varietyId, varieties, crops),
  });
}

/**
 * What the herd eats in a day, per feed type.
 *
 * The same resolution the feed screen does, and for the same reason it lives
 * in `herdDemand` rather than in either screen: the run-out date on the
 * calendar and the run-out date on `/admin/feed` have to be the same date, and
 * two sums over feeding plans would eventually disagree.
 */
function dailyDemand(sources: CalendarSources): ReadonlyMap<Ulid, number> {
  const scopes = sources.animals
    .filter((animal) => animal.status === "active")
    .map((animal) => ({
      id: animal.id,
      heads: headCountOf(animal),
      zoneIds: openAssignments(sources.assignments, animal.id).map((entry) => entry.zoneId),
    }));

  return herdDemand({
    plans: sources.plans.filter((plan) => plan.active),
    feeds: sources.feeds,
    animals: scopes,
    propertyId: sources.propertyId,
  }).perDay;
}

/**
 * The modules that actually have something to show, in §6's own order.
 *
 * Offering the full list would put a "poultry" chip on a farm whose poultry
 * module projects nothing yet — a filter that can only ever empty the screen,
 * which reads as the calendar being broken rather than the module being
 * unbuilt.
 */
export function modulesPresent(entries: readonly CalendarEntry[]): CalendarModule[] {
  const present = new Set(entries.map((entry) => entry.module));
  return [...present].sort();
}
