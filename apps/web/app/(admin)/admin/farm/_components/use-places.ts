"use client";

import { useMemo } from "react";

import type { Animal, Contact, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";
import type { BreedingRecord, CalvingRecord, HealthRecord } from "@galaxy-farm/module-cattle";
import { penAssignments } from "@galaxy-farm/module-pets";
import type { EggLog, Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import { useChoreSheet } from "@/app/(admin)/admin/_components/chores-card";
import { animalEntries } from "@/app/(admin)/admin/animals/_components/animal-entries";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useGestationDays } from "@/lib/local/use-gestation-days";
import { useRecords } from "@/lib/local/use-records";
import { ownerBands } from "@/lib/owner-color";
import { residentsByPlace } from "@/lib/places";
import { jobsByPlace, type PlaceContext } from "@/lib/today-jobs";

/**
 * What the Places tab and a place's own page both stand on: the places, who
 * is standing in each, and today's jobs by place. Read once from this device's
 * own store, so neither screen waits on the network.
 *
 * The animals are the same rows the Animals pages draw (`animalEntries`), so a
 * cow is the same tile here as there, and the jobs are the same sheet Today
 * and the barn screen tick.
 */
export function usePlaceResidents(propertyId: Ulid) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const gestationDays = useGestationDays(propertyId);
  const label = useAnimalLabel(propertyId);
  const { records: zones, loading } = useRecords<Zone>("zones", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const { records: adjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: eggLogs } = useRecords<EggLog>("eggLogs", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);

  // One clock for the render, so a due date cannot flip between two parts of the screen.
  const now = useMemo(() => new Date(), []);

  // A dog dragged onto a pasture by a slip is not standing in it (see `penAssignments`).
  const placements = useMemo(() => penAssignments(assignments, animals), [assignments, animals]);

  const entries = useMemo(
    () =>
      animalEntries({
        animals,
        flocks,
        adjustments,
        zones,
        assignments: placements,
        health,
        breedings,
        calvings,
        eggLogs,
        defaultGestationDays: gestationDays,
        label,
        now,
      }),
    [
      animals,
      flocks,
      adjustments,
      zones,
      placements,
      health,
      breedings,
      calvings,
      eggLogs,
      gestationDays,
      label,
      now,
    ],
  );
  const residents = useMemo(() => residentsByPlace(entries), [entries]);

  const animalById = useMemo(
    () => new Map(animals.map((animal) => [animal.id, animal] as const)),
    [animals],
  );
  const bandOf = useMemo(
    () =>
      ownerBands(
        animals.filter((animal) => animal.species === "cattle"),
        contacts,
      ),
    [animals, contacts],
  );

  return {
    loading,
    zones,
    animals,
    animalById,
    placements,
    flocks,
    eggLogs,
    entries,
    residents,
    bandOf,
    label,
    now,
  };
}

/**
 * What the Places tab and a place's own page both stand on: the places, who
 * is standing in each, and today's jobs by place. Read once from this device's
 * own store, so neither screen waits on the network.
 */
export function usePlaces(propertyId: Ulid, actorId: Ulid) {
  const base = usePlaceResidents(propertyId);
  const { zones, animals, placements } = base;
  const chores = useChoreSheet(propertyId, actorId);

  const context: PlaceContext = useMemo(
    () => ({ zones, animals, assignments: placements, rounds: chores.rounds }),
    [zones, animals, placements, chores.rounds],
  );
  const jobs = useMemo(() => jobsByPlace(chores.sheet, context), [chores.sheet, context]);

  return { ...base, chores, context, jobs };
}

export type Places = ReturnType<typeof usePlaces>;
