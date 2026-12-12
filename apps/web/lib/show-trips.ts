import {
  addCalendarDays,
  CVI_DAYS,
  startOfDay,
  travelPapersOf,
  type Animal,
  type Property,
} from "@galaxy-farm/core";
import type { ProgramEnrollment, ShowEntry } from "@galaxy-farm/module-business";
import { tripGaps, type TripGap } from "@galaxy-farm/module-cattle";

/**
 * Shows in another state that are close enough to need the vet now, and what
 * each calf is still short of for the trip (SHOW-R7, SHOW-R23).
 *
 * The window is the life of a health paper: one written today is good for a
 * show up to thirty days out, so that is when a missing one becomes something
 * to do, and before that it would sit on Today for weeks with nothing to do
 * about it.
 */
export interface ShowTrip {
  readonly entry: ShowEntry;
  readonly animal: Animal;
  readonly gaps: readonly TripGap[];
}

export function showTripsShortOfPapers(input: {
  readonly shows: readonly ShowEntry[];
  readonly enrollments: readonly ProgramEnrollment[];
  readonly animals: readonly Animal[];
  readonly farm: Property | undefined;
  readonly now: Date;
}): ShowTrip[] {
  const today = startOfDay(input.now);
  const horizon = addCalendarDays(today, CVI_DAYS);
  const required = travelPapersOf(input.farm);
  const trips: ShowTrip[] = [];

  for (const entry of input.shows) {
    if (entry.deletedAt !== undefined || entry.result !== undefined) continue;
    const day = startOfDay(entry.showDate);
    if (day < today || day > horizon) continue;

    const enrollment = input.enrollments.find((row) => row.id === entry.enrollmentId);
    if (enrollment === undefined || !enrollment.active || enrollment.endedOn !== undefined) {
      continue;
    }
    const animal = input.animals.find((row) => row.id === enrollment.animalId);
    if (animal === undefined) continue;

    const gaps = tripGaps({
      animal,
      on: entry.showDate,
      toState: entry.state,
      homeState: input.farm?.state,
      required,
      shown: true,
    });
    if (gaps.length > 0) trips.push({ entry, animal, gaps });
  }

  return trips.sort(
    (a, b) => new Date(a.entry.showDate).getTime() - new Date(b.entry.showDate).getTime(),
  );
}
