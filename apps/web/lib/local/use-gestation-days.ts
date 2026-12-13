"use client";

import { resolveWatchSettings, type Property, type Ulid } from "@galaxy-farm/core";
import type { PregCheckPlan } from "@galaxy-farm/module-cattle";

import { useRecords } from "@/lib/local/use-records";

/** The farm's own gestation length, as set in Settings. Every projected due date uses it. */
export function useGestationDays(propertyId: Ulid): number {
  const { records } = useRecords<Property>("properties", { propertyId });
  return resolveWatchSettings(records.find((row) => row.id === propertyId)?.watchSettings)
    .gestationDays;
}

/**
 * How the farm checks a cow and the day each way can first be read, as set in
 * Settings: the vet's days win over the app's (AI-R10).
 */
export function usePregCheckPlan(propertyId: Ulid): PregCheckPlan {
  const { records } = useRecords<Property>("properties", { propertyId });
  const settings = resolveWatchSettings(
    records.find((row) => row.id === propertyId)?.watchSettings,
  );
  return { method: settings.pregCheckMethod, days: settings.pregCheckDays };
}
