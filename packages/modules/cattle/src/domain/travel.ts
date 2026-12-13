import {
  crossesStateLine,
  PAPER_LABELS,
  PAPER_NOUNS,
  paperCovers,
  paperEnd,
  startOfDay,
  type Animal,
  type AnimalPaper,
  type PaperKind,
  type UsState,
} from "@galaxy-farm/core";

import { officialTagOwed } from "./official-id.js";

/**
 * What an animal is short of for a trip across a state line (CATTLE-R9,
 * CATTLE-R31, SHOW-R23, AI-R23).
 *
 * A show or a sale in another state asks for an official eartag (when the
 * federal rule reaches her) and for whatever is on the farm's vet's list: the
 * health paper, and any test or permit the vet has said to carry. This names
 * what is missing or out of date on the day of the trip. It warns; it does
 * not refuse. The state she is going to can ask for more or for less, and its
 * vet decides, so a list that blocked the sale would be claiming to know a
 * rule it does not hold.
 */

export interface Trip {
  readonly animal: Animal;
  /** The day she travels: the show day, or the day of the sale. */
  readonly on: Date;
  readonly toState: UsState | undefined;
  readonly homeState: UsState | undefined;
  /** The vet's list (`travelPapersOf` the property). */
  readonly required: readonly PaperKind[];
  /** Whether she is on the show string, which the eartag rule turns on. */
  readonly shown: boolean;
}

export interface TripGap {
  readonly what: "official_eartag" | PaperKind;
  /**
   * `missing`: nothing of the kind on file for that state. `expired`: the
   * newest one ran out before the trip. `early`: it is dated after the trip.
   */
  readonly why: "missing" | "expired" | "early";
  /** The paper that fell short, when there is one. */
  readonly paper?: AnimalPaper | undefined;
}

/** Empty when the trip stays in the state, or when either end is not known. */
export function tripGaps(trip: Trip): TripGap[] {
  if (!crossesStateLine(trip.homeState, trip.toState)) return [];

  const gaps: TripGap[] = [];
  if (officialTagOwed(trip.animal, trip.on, trip.shown) !== undefined) {
    gaps.push({ what: "official_eartag", why: "missing" });
  }

  const day = startOfDay(trip.on);
  for (const kind of trip.required) {
    // A paper written for another state does not cover this one; one with no
    // state on it covers any.
    const ofKind = (trip.animal.papers ?? [])
      .filter(
        (paper) =>
          paper.kind === kind && (paper.toState === undefined || paper.toState === trip.toState),
      )
      .sort((a, b) => new Date(b.issuedOn).getTime() - new Date(a.issuedOn).getTime());
    if (ofKind.some((paper) => paperCovers(paper, trip.on))) continue;

    // The one to name: the newest written by the day of the trip, or failing
    // that the newest at all.
    const paper = ofKind.find((entry) => startOfDay(entry.issuedOn) <= day) ?? ofKind[0];
    gaps.push(
      paper === undefined
        ? { what: kind, why: "missing" }
        : { what: kind, why: startOfDay(paper.issuedOn) > day ? "early" : "expired", paper },
    );
  }
  return gaps;
}

function day(value: Date): string {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** One gap in words, the same on the show, the sale and Today. */
export function tripGapLine(gap: TripGap): string {
  if (gap.what === "official_eartag") return "No official eartag on file";
  if (gap.paper === undefined) return `No ${PAPER_NOUNS[gap.what]} on file`;

  const named = `${PAPER_LABELS[gap.what]}${gap.paper.number === undefined ? "" : ` ${gap.paper.number}`}`;
  if (gap.why === "early") return `${named} is dated after the trip`;
  const end = paperEnd(gap.paper);
  return end === undefined ? `${named} does not cover that day` : `${named} ran out ${day(end)}`;
}
