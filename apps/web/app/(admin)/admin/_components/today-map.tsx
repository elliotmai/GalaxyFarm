"use client";

import { useMemo, useState, type RefObject } from "react";

import Link from "next/link";

import { ArrowRight, Check, X } from "@phosphor-icons/react/dist/ssr";

import type { Ulid, Zone } from "@galaxy-farm/core";

import { PlacePlan } from "@/app/_components/place-plan";
import { headLine, placeHref, planCounts, planNumber } from "@/lib/places";

import { LivePlan } from "../farm/_components/live-plan";
import { usePlaceResidents } from "../farm/_components/use-places";

/** Places that show a 0 on the plan when nobody is in them. */
const COUNTED: ReadonlySet<Zone["type"]> = new Set(["pasture", "pen", "stall", "coop"]);

/** The plan's drawing height, against a width of 320: the same shape the Places tab uses. */
const HEIGHT = 200;

/**
 * Ranch now: the plan of Flying Double M Ranch on Today, the herd out on it
 * and the light on the real clock. Tap a place and the plan eases in to it and
 * says who is there and what is late; slide or play the day to see it at dusk.
 * Sliding changes only the picture, never a record.
 *
 * Built from the same places the Places tab draws (one source for the plan, its
 * counts and the herd), so what Today shows can never disagree with it.
 */
export function TodayMap({
  propertyId,
  marks,
  late,
  flight,
}: {
  readonly propertyId: Ulid;
  /** How many late jobs are at each place. */
  readonly marks: ReadonlyMap<Ulid, number>;
  /** Every late job, marked on the plan or not. */
  readonly late: number;
  /** A hidden icon a ticked job's flying check is copied from. */
  readonly flight: RefObject<HTMLSpanElement | null>;
}) {
  const places = usePlaceResidents(propertyId);
  const { zones } = places;
  const [picked, setPicked] = useState<Ulid | undefined>(undefined);

  const heads = useMemo(() => planCounts(places.residents, zones), [places.residents, zones]);
  const counts = useMemo(() => {
    const map = new Map<Ulid, number>();
    for (const zone of zones) {
      const total = planNumber(heads.get(zone.id));
      if (total > 0 || COUNTED.has(zone.type)) map.set(zone.id, total);
    }
    return map;
  }, [heads, zones]);

  const describe = (zone: Zone) => {
    const here = marks.get(zone.id) ?? 0;
    return [
      zone.name,
      headLine(heads.get(zone.id) ?? { head: 0, birds: 0 }) ||
        (COUNTED.has(zone.type) ? "empty" : undefined),
      here === 0 ? undefined : `${here} late`,
    ]
      .filter((part) => part !== undefined)
      .join(", ");
  };

  // Who is where, biggest first: the row of places under the plan.
  const chips = useMemo(
    () =>
      zones
        .filter((zone) => (counts.get(zone.id) ?? 0) > 0)
        .sort(
          (a, b) =>
            (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name),
        ),
    [zones, counts],
  );

  const one = zones.find((zone) => zone.id === picked);
  const lateNames = zones.filter((zone) => marks.has(zone.id)).map((zone) => zone.name);
  const status =
    lateNames.length > 0
      ? `Late at ${lateNames.slice(0, 2).join(" and ")}${lateNames.length > 2 ? ` and ${lateNames.length - 2} more` : ""}`
      : late === 0
        ? "Nothing late on the place"
        : "Open a place to see its jobs";

  return (
    <section
      aria-label="Ranch now"
      className="min-w-0 overflow-hidden rounded-density border border-rule bg-panel"
    >
      <span ref={flight} hidden>
        <Check weight="bold" aria-hidden size={14} />
      </span>
      <div className="flex min-h-11 items-center gap-2 px-3 py-1.5">
        <h2 className="m-0 font-heading text-lg">Ranch now</h2>
        <span className="inline-flex items-center gap-1.5 text-sm text-muted">
          <span aria-hidden className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full rounded-full bg-action opacity-60 motion-safe:animate-ping" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-action" />
          </span>
          Live
        </span>
        <p
          className={`m-0 min-w-0 flex-1 truncate text-right text-sm ${
            lateNames.length === 0 ? "text-muted" : "font-semibold text-danger"
          }`}
        >
          {status}
        </p>
      </div>

      {places.loading ? (
        // The plan's own shape, held until the places are read, so nothing under it moves.
        <div aria-hidden data-plan-held className="aspect-[8/5] border-t border-rule bg-raised" />
      ) : (
        <div className="border-t border-rule">
          <LivePlan propertyId={propertyId} places={places} height={HEIGHT} focus={picked}>
            <PlacePlan
              zones={zones}
              marks={marks}
              counts={counts}
              picked={picked}
              onPick={(id) => setPicked((now) => (now === id ? undefined : id))}
              describe={describe}
              label="Plan of the place"
              height={HEIGHT}
              className="block h-auto w-full"
            />
          </LivePlan>
        </div>
      )}

      {one === undefined ? (
        <>
          <p className="m-0 border-t border-rule px-3 py-2 text-sm text-muted">
            Tap a pen or a pasture to see who is there.
          </p>
          {chips.length === 0 ? null : (
            <ul
              aria-label="Who is where"
              className="m-0 flex list-none gap-2 overflow-x-auto border-t border-rule p-2"
            >
              {chips.map((zone) => {
                const here = marks.get(zone.id) ?? 0;
                return (
                  <li key={zone.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => setPicked(zone.id)}
                      className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-density border bg-panel px-3 text-sm hover:border-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
                        here > 0 ? "border-danger text-danger" : "border-rule text-ink"
                      }`}
                    >
                      {zone.name}
                      <span className="font-heading font-bold [font-variant-numeric:tabular-nums]">
                        {counts.get(zone.id)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <div className="flex min-h-11 items-center gap-2 border-t border-rule px-3 py-1.5">
          <div className="min-w-0 flex-1">
            <p className="m-0 truncate font-heading font-bold">{one.name}</p>
            <p className="m-0 truncate text-sm text-muted">
              {[
                headLine(heads.get(one.id) ?? { head: 0, birds: 0 }) || "Nobody here",
                (marks.get(one.id) ?? 0) === 0 ? undefined : `${marks.get(one.id)} late`,
              ]
                .filter((part) => part !== undefined)
                .join(", ")}
            </p>
          </div>
          <Link
            href={placeHref(one.id)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-density px-2 font-semibold text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            Open
            <ArrowRight size={16} weight="bold" aria-hidden />
          </Link>
          <button
            type="button"
            onClick={() => setPicked(undefined)}
            aria-label="Put the place down"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-density text-muted hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <X size={18} weight="bold" aria-hidden />
          </button>
        </div>
      )}
    </section>
  );
}
