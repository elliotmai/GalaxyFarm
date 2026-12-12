import Link from "next/link";
import { Certificate } from "@phosphor-icons/react/dist/ssr";

import { stateName, type AnimalLabel } from "@galaxy-farm/core";
import { tripGapLine } from "@galaxy-farm/module-cattle";

import type { Need } from "@/app/(admin)/admin/_components/needs-you";
import { animalHref } from "@/lib/animal-slug";
import type { ShowTrip } from "@/lib/show-trips";

/**
 * Shows in another state inside the next thirty days, where the calf is short
 * of a paper for the trip (SHOW-R7, SHOW-R23): one row on "Needs you". One
 * trip goes straight to her papers; several open a list, each a link to hers.
 * The row goes when the papers are on file or the show is over.
 */

function when(trip: ShowTrip): string {
  const day = new Date(trip.entry.showDate).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  return trip.entry.state === undefined ? day : `${day} in ${stateName(trip.entry.state)}`;
}

function Which({
  trips,
  label,
}: {
  readonly trips: readonly ShowTrip[];
  readonly label: AnimalLabel;
}) {
  return (
    <ul className="flex flex-col divide-y divide-rule">
      {trips.map((trip) => (
        <li key={trip.entry.id}>
          <Link
            href={`${animalHref(trip.animal)}#papers`}
            className="flex min-h-target flex-col justify-center gap-0.5 py-2 text-ink hover:text-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <span className="font-semibold">
              {label(trip.animal)}, {trip.entry.showName}
            </span>
            <span className="text-sm text-muted">
              {when(trip)}. {trip.gaps.map(tripGapLine).join(". ")}.
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function showPapersNeed(trips: readonly ShowTrip[], label: AnimalLabel): Need | undefined {
  const [first] = trips;
  if (first === undefined) return undefined;

  if (trips.length === 1) {
    return {
      key: "show-papers",
      kind: "due",
      icon: Certificate,
      title: `${label(first.animal)} needs papers for ${first.entry.showName}`,
      line: `${when(first)}. ${first.gaps.map(tripGapLine).join(". ")}.`,
      action: "Open her papers",
      href: `${animalHref(first.animal)}#papers`,
    };
  }

  return {
    key: "show-papers",
    kind: "due",
    icon: Certificate,
    title: `${trips.length} show trips need papers`,
    line: "Out of state in the next 30 days",
    action: "See which",
    detail: <Which trips={trips} label={label} />,
  };
}
