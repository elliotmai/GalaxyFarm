"use client";

import Link from "next/link";
import { useMemo } from "react";

import { EmptyState, PageBody } from "@galaxy-farm/ui";
import type { Animal, FeedingPlan, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";
import {
  cattleClass,
  damsThatHaveCalved,
  type BreedingRecord,
  type CalvingRecord,
} from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";

import { facts, ScreenHeader } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { cattlePens } from "@/lib/cattle-pens";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords } from "@/lib/local/use-records";

/**
 * Cattle › Herd › Pens: the herd as it is run, a card per pen (Eli,
 * 2026-12-01).
 *
 * Who is in each pen by name and tag, how many of what, and every ration fed
 * there, so the show calves' mix and the heifers' hay in one pen read as the
 * two plans they are. Moving an animal or changing a ration is done where it
 * always was (the animal's page, the Feed tab); this is the overview.
 */
export function PensScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: animals, loading } = useRecords<Animal>("animals", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);

  const label = useAnimalLabel(propertyId);
  const pens = useMemo(() => {
    const asOf = new Date();
    const calved = damsThatHaveCalved(calvings, breedings);
    return cattlePens({
      animals,
      zones,
      assignments,
      plans,
      feeds,
      classOf: (animal) => cattleClass(animal, asOf, { hasCalved: calved.has(animal.id) }),
      labelOf: label,
    });
  }, [animals, zones, assignments, plans, feeds, calvings, breedings, label]);

  const penned = pens.filter((pen) => pen.zone !== undefined);
  const head = pens.reduce((sum, pen) => sum + pen.animals.length, 0);

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <ScreenHeader
          title="Pens"
          facts={facts(`${penned.length} ${penned.length === 1 ? "pen" : "pens"}`, `${head} head`)}
        />

        {loading ? (
          <p className="text-muted">Loading…</p>
        ) : pens.length === 0 ? (
          <EmptyState
            title="No cattle on the place yet"
            detail="Cattle added to the herd show up here, grouped by the pen they are in."
          />
        ) : (
          <ul className="grid gap-density lg:grid-cols-2">
            {pens.map((pen) => (
              <li
                key={pen.zone?.id ?? "loose"}
                className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density shadow-card"
              >
                <header className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h2 className="font-heading text-xl text-ink">{pen.name}</h2>
                  <span className="text-sm text-muted">
                    {pen.animals.length} head · {pen.makeup}
                  </span>
                </header>

                {pen.feeding.length === 0 ? (
                  pen.zone === undefined ? null : (
                    <p className="text-sm text-muted">No feeding plan here yet.</p>
                  )
                ) : (
                  <ul aria-label={`Fed in ${pen.name}`} className="flex flex-col gap-2">
                    {pen.feeding.map((plan) => (
                      <li key={plan.name} className="rounded-density bg-raised px-3 py-2">
                        <p className="text-sm font-semibold text-ink">
                          {plan.name}
                          <span className="font-normal text-muted"> · {plan.head} head</span>
                        </p>
                        <ul className="mt-0.5 flex flex-col text-sm text-muted">
                          {plan.lines.map((line, index) => (
                            <li key={index}>{line}</li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                )}

                <ul aria-label={`In ${pen.name}`} className="flex flex-wrap gap-1.5">
                  {pen.animals.map((animal) => (
                    <li key={animal.id}>
                      <Link
                        href={`/admin/cattle/${animal.id}`}
                        className="inline-flex min-h-target items-center rounded-full border border-rule px-3 text-sm text-ink hover:bg-raised"
                      >
                        {animal.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PageBody>
  );
}
