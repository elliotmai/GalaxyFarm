"use client";

import { useMemo } from "react";

import type {
  Animal,
  CalendarEvent,
  ChoreTemplate,
  Contact,
  FeedingPlan,
  PurchaseCandidate,
  Task,
  Ulid,
  ZoneAssignment,
} from "@galaxy-farm/core";
import type {
  BreedingGroup,
  BreedingRecord,
  CalvingRecord,
  GroupDropOff,
  HealthRecord,
  MedInventory,
  SyncProtocol,
} from "@galaxy-farm/module-cattle";
import type {
  Equipment,
  MaintenanceLog,
  MaintenanceRule,
  MeterReading,
} from "@galaxy-farm/module-equipment";
import type { FeedConsumption, FeedPurchase, FeedType } from "@galaxy-farm/module-feed";
import type { Crop, PlannedPlanting, Planting, Variety } from "@galaxy-farm/module-garden";
import type { Flock, MeatBatch } from "@galaxy-farm/module-poultry";

import type { CalendarSources } from "@/lib/calendar";
import { useGestationDays, usePregCheckPlan } from "@/lib/local/use-gestation-days";
import { useRecords } from "@/lib/local/use-records";
import { useTankSources } from "@/lib/use-due-list";

/**
 * Everything the calendar is worked out from, read off this device's store:
 * the manual events and the records `projectedCalendarEntries` derives the
 * rest from. One hook so the calendar and Today's week read the same things
 * and cannot disagree about what is on Thursday.
 */
export function useCalendarSources(propertyId: Ulid): {
  readonly events: readonly CalendarEvent[];
  /** The manual events are still being read. The derived half arrives with them. */
  readonly loading: boolean;
  readonly sources: CalendarSources;
} {
  const query = { propertyId };
  const gestationDays = useGestationDays(propertyId);
  const pregCheck = usePregCheckPlan(propertyId);

  const { records: events, loading } = useRecords<CalendarEvent>("calendarEvents", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);
  // A calving closes the attempt it came of: no window, no preg check, and
  // next year's dates belong to next year's service.
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: protocols } = useRecords<SyncProtocol>("syncProtocols", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: meds } = useRecords<MedInventory>("medInventory", query);
  const { records: candidates } = useRecords<PurchaseCandidate>("purchaseCandidates", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: purchases } = useRecords<FeedPurchase>("feedPurchases", query);
  const { records: consumption } = useRecords<FeedConsumption>("feedConsumption", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: equipment } = useRecords<Equipment>("equipment", query);
  const { records: maintenanceRules } = useRecords<MaintenanceRule>("maintenanceRules", query);
  const { records: maintenanceLogs } = useRecords<MaintenanceLog>("maintenanceLogs", query);
  const { records: meterReadings } = useRecords<MeterReading>("meterReadings", query);
  const { records: tasks } = useRecords<Task>("tasks", query);
  const { records: choreTemplates } = useRecords<ChoreTemplate>("choreTemplates", query);
  const { records: plannedPlantings } = useRecords<PlannedPlanting>("plannedPlantings", query);
  const { records: plantings } = useRecords<Planting>("plantings", query);
  const { records: varieties } = useRecords<Variety>("varieties", query);
  const { records: crops } = useRecords<Crop>("crops", query);
  const { records: groups } = useRecords<BreedingGroup>("breedingGroups", query);
  const { records: dropOffs } = useRecords<GroupDropOff>("groupDropOffs", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const { records: meatBatches } = useRecords<MeatBatch>("meatBatches", query);
  const tank = useTankSources(propertyId);

  const sources = useMemo(
    (): CalendarSources => ({
      propertyId,
      defaultGestationDays: gestationDays,
      pregCheck,
      animals,
      breedings,
      calvings,
      protocols,
      health,
      meds,
      candidates,
      feeds,
      purchases,
      consumption,
      plans,
      assignments,
      equipment,
      maintenanceRules,
      maintenanceLogs,
      meterReadings,
      tasks,
      choreTemplates,
      plannedPlantings,
      plantings,
      varieties,
      crops,
      groups,
      dropOffs,
      contacts,
      flocks,
      meatBatches,
      ...tank,
    }),
    [
      propertyId,
      gestationDays,
      pregCheck,
      animals,
      breedings,
      calvings,
      protocols,
      health,
      meds,
      candidates,
      feeds,
      purchases,
      consumption,
      plans,
      assignments,
      equipment,
      maintenanceRules,
      maintenanceLogs,
      meterReadings,
      tasks,
      choreTemplates,
      plannedPlantings,
      plantings,
      varieties,
      crops,
      groups,
      dropOffs,
      contacts,
      flocks,
      meatBatches,
      tank,
    ],
  );

  return { events, loading, sources };
}
