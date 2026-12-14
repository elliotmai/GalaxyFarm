"use client";

import { useMemo } from "react";

import {
  displayName,
  startOfDay,
  type Animal,
  type DueItem,
  type Property,
  type Ulid,
} from "@galaxy-farm/core";
import {
  ourBreedings,
  type BreedingRecord,
  type CalvingRecord,
  type HealthRecord,
  type MedInventory,
  type SemenInventory,
  type TankReading,
} from "@galaxy-farm/module-cattle";
import type {
  Equipment,
  MaintenanceLog,
  MaintenanceRule,
  MeterReading,
} from "@galaxy-farm/module-equipment";
import { isPet } from "@galaxy-farm/module-pets";
import type { Flock } from "@galaxy-farm/module-poultry";

import { animalPage } from "@/lib/animal-slug";
import type { CalendarSources } from "@/lib/calendar";
import { farmDueList, tankRule } from "@/lib/due-list";
import { useGestationDays, usePregCheckPlan } from "@/lib/local/use-gestation-days";
import { useRecords } from "@/lib/local/use-records";

/**
 * The due list on this device (X-R2): what Today's "Needs you" rows and the
 * barn board's card read. Worked out from the device's own stores, so it is
 * there with no signal, and the hourly notice on the server is the same list.
 */

/** The semen tank's part of the calendar, for every screen that draws one. */
export function useTankSources(
  propertyId: Ulid,
): Required<Pick<CalendarSources, "tankReadings" | "semen" | "tankRule">> {
  const { records: tankReadings } = useRecords<TankReading>("tankReadings", { propertyId });
  const { records: semen } = useRecords<SemenInventory>("semenInventory", { propertyId });
  const { records: properties } = useRecords<Property>("properties", { propertyId });
  const settings = properties.find((row) => row.id === propertyId)?.watchSettings;
  const { checkEveryDays, minimumInches, minimumIsDefault, holdingDays } = tankRule(settings);

  return useMemo(
    () => ({
      tankReadings,
      semen,
      tankRule: { checkEveryDays, minimumInches, minimumIsDefault, holdingDays },
    }),
    [tankReadings, semen, checkEveryDays, minimumInches, minimumIsDefault, holdingDays],
  );
}

export interface DueView {
  readonly items: readonly DueItem[];
  /** Where a tap on a row lands. Built from ids only. */
  readonly hrefFor: (item: DueItem) => string;
  /**
   * A pet's medicine coming due: the dose given last time and the pet's name,
   * so the row can log the next one in one tap (PETS-R7). A vaccine is not
   * one of these: its lot and its vet are worth the pet's own page.
   */
  readonly petDose: (item: DueItem) => PetDose | undefined;
}

export interface PetDose {
  readonly last: HealthRecord;
  readonly name: string;
}

export function useDueList(propertyId: Ulid, now: Date): DueView {
  const query = { propertyId };
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: everyBreeding } = useRecords<BreedingRecord>("breedingRecords", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: meds } = useRecords<MedInventory>("medInventory", query);
  const { records: equipment } = useRecords<Equipment>("equipment", query);
  const { records: maintenanceRules } = useRecords<MaintenanceRule>("maintenanceRules", query);
  const { records: maintenanceLogs } = useRecords<MaintenanceLog>("maintenanceLogs", query);
  const { records: meterReadings } = useRecords<MeterReading>("meterReadings", query);
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const tank = useTankSources(propertyId);
  const defaultGestationDays = useGestationDays(propertyId);
  const pregCheck = usePregCheckPlan(propertyId);

  // The list only changes when a record does or the day turns over.
  const day = startOfDay(now).getTime();

  return useMemo(() => {
    const breedings = ourBreedings(everyBreeding, animals);
    const items = farmDueList(
      {
        propertyId,
        defaultGestationDays,
        pregCheck,
        animals,
        breedings,
        calvings,
        health,
        meds,
        equipment,
        maintenanceRules,
        maintenanceLogs,
        meterReadings,
        // shortcut: the flocks without the feeds and plans, so Today counts
        // down to a medicine's clear day and not to a stopped medicated
        // feed's (that row is on the calendar). Loading feeds here would also
        // switch on the feed reorder rows; pass them once those are wanted.
        flocks,
        ...tank,
      },
      new Date(day),
    );

    const hrefFor = (item: DueItem): string => {
      const id = item.source?.id;
      switch (item.kind) {
        case "tank_check":
        case "tank_alert":
          return "/admin/cattle/supplies";
        case "med_expiration":
          return "/admin/cattle/supplies";
        case "paper_expiry":
          return id === undefined ? "/admin/equipment" : `/admin/equipment/${id}`;
        case "maintenance_due": {
          const rule = maintenanceRules.find((one) => one.id === id);
          return rule === undefined ? "/admin/equipment" : `/admin/equipment/${rule.equipmentId}`;
        }
        case "feed_switch":
          return id === undefined ? "/admin/chickens/flock" : `/admin/chickens/flock/${id}`;
        case "withdrawal_end":
        case "booster_due": {
          // A flock's eggs clearing opens the flock, where its medicine is.
          if (item.source?.entity === "flocks") {
            return id === undefined ? "/admin/chickens/flock" : `/admin/chickens/flock/${id}`;
          }
          const record = health.find((one) => one.id === id);
          if (record === undefined) return "/admin/calendar";
          // A pet's booster opens the pet, not a cow's page that is not there.
          const treated = animals.find((one) => one.id === record.animalId);
          return treated === undefined ? `/admin/cattle/${record.animalId}` : animalPage(treated);
        }
        case "preg_check_due": {
          const record = everyBreeding.find((one) => one.id === id);
          return record === undefined ? "/admin/calendar" : `/admin/cattle/${record.damId}`;
        }
        default:
          return "/admin/calendar";
      }
    };

    const petDose = (item: DueItem): PetDose | undefined => {
      if (item.kind !== "booster_due" || item.source?.entity !== "healthRecords") return undefined;
      const last = health.find((one) => one.id === item.source?.id);
      if (last === undefined || (last.type !== "treatment" && last.type !== "deworming")) {
        return undefined;
      }
      const pet = animals.find((one) => one.id === last.animalId);
      return pet === undefined || !isPet(pet) ? undefined : { last, name: displayName(pet) };
    };

    return { items, hrefFor, petDose };
  }, [
    propertyId,
    defaultGestationDays,
    pregCheck,
    animals,
    everyBreeding,
    calvings,
    health,
    meds,
    equipment,
    maintenanceRules,
    maintenanceLogs,
    meterReadings,
    flocks,
    tank,
    day,
  ]);
}
