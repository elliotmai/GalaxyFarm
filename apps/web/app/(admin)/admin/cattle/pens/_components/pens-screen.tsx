"use client";

import Link from "next/link";
import { useMemo } from "react";

import {
  AnimalFace,
  EmptyState,
  PageBody,
  Pill,
  SafetyBadge,
  SkeletonScreen,
  faceOf,
  buttonClass,
} from "@galaxy-farm/ui";
import type { Animal, FeedingPlan, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";
import {
  cattleClass,
  damsThatHaveCalved,
  type BreedingRecord,
  type CalvingRecord,
} from "@galaxy-farm/module-cattle";
import type { FeedType } from "@galaxy-farm/module-feed";

import { facts, ScreenHeader } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { cattlePens, type CattlePen } from "@/lib/cattle-pens";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords } from "@/lib/local/use-records";

/**
 * Cattle › Herd › Pens: the herd as it is run (Eli, 2026-12-01).
 *
 * One record row per pen (redesign: the Pens board). The name leads, a head
 * count chip says how many, and a safety chip appears only for a pen whose
 * zone is posted at a level that matters. Who is in each pen and what each
 * pen is fed sit under the row, so the show calves' mix and the heifers' hay
 * read as the two plans they are. Moving an animal or changing a ration is done
 * where it always was (the animal's page, the Feed tab); this is the overview.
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
          <SkeletonScreen stats={0} rows={4} />
        ) : pens.length === 0 ? (
          <EmptyState
            title="No cattle on the place yet"
            detail="Cattle added to the herd show up here, grouped by the pen they are in."
            action={
              <Link href="/admin/cattle" className={buttonClass("secondary")}>
                Open the herd
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {pens.map((pen) => (
              <PenRow key={pen.zone?.id ?? "loose"} pen={pen} />
            ))}
          </ul>
        )}
      </div>
    </PageBody>
  );
}

/** One pen as a record row: name, head count, safety, then who and what it is fed. */
function PenRow({ pen }: { readonly pen: CattlePen }) {
  const level = pen.zone?.baselineSafetyLevel;
  // Only a pen posted at a level that changes how people walk into it gets a
  // safety chip (the bull pen). The rest say nothing about safety, on purpose.
  const posted = level !== undefined && level >= 4 ? level : undefined;

  return (
    <li className="flex flex-col gap-3 p-density">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-density font-semibold text-ink">{pen.name}</h2>
          <p className="text-sm text-muted">{pen.makeup === "" ? "Empty" : pen.makeup}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Pill tone="neutral">
            <span className="gf-numeric">{pen.animals.length}</span> head
          </Pill>
          {posted === undefined ? null : <SafetyBadge level={posted} size="compact" />}
        </div>
      </div>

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

      {pen.animals.length === 0 ? null : (
        <ul aria-label={`In ${pen.name}`} className="flex flex-wrap gap-1.5">
          {pen.animals.map((animal) => (
            <li key={animal.id}>
              <Link
                href={`/admin/cattle/${animal.id}`}
                className="inline-flex min-h-target items-center gap-2 rounded-density border border-rule py-0.5 pl-0.5 pr-3 text-sm text-ink hover:bg-raised"
              >
                <AnimalFace {...faceOf(animal.mark, animal.label)} size="sm" />
                {animal.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
