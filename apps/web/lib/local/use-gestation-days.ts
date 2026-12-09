"use client";

import { resolveWatchSettings, type Property, type Ulid } from "@galaxy-farm/core";

import { useRecords } from "@/lib/local/use-records";

/** The farm's own gestation length, as set in Settings. Every projected due date uses it. */
export function useGestationDays(propertyId: Ulid): number {
  const { records } = useRecords<Property>("properties", { propertyId });
  return resolveWatchSettings(records.find((row) => row.id === propertyId)?.watchSettings)
    .gestationDays;
}
