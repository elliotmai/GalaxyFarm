"use client";

import { useMemo } from "react";

import Link from "next/link";

import { EmptyState, PageBody, SafetyBadge } from "@galaxy-farm/ui";
import type { PastureCareLog, Task, Ulid } from "@galaxy-farm/core";
import { NOT_IN_GROUND, type Bed, type Planting, type Variety } from "@galaxy-farm/module-garden";
import type { Equipment } from "@galaxy-farm/module-equipment";

import { PlacePlan } from "@/app/_components/place-plan";
import { bedHref } from "@/lib/bed-story";
import { AfterMount } from "@/lib/device-clock";
import { placeTitle } from "@/lib/herd-places";
import { useRecords } from "@/lib/local/use-records";
import { placeHistory } from "@/lib/places";
import { drawnPlace } from "@/lib/today-jobs";

import {
  HereNow,
  PlaceButtons,
  PlaceJobs,
  PlaceRowLink,
  placeHref,
  placeView,
} from "./place-parts";
import { usePlaces } from "./use-places";

/**
 * One place (look K4): a pasture, a pen, a barn, a coop, a garden.
 *
 * In the order somebody standing at the gate wants it: what is to do here,
 * who is here, one log for all of them, then what has happened here lately.
 * A small plan beside the name shows where on the farm this is.
 *
 * The address is the place's id. The place is found on this device, so the
 * page opens with no signal (§4.2).
 */
export function PlaceScreen(props: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly zoneId: string;
}) {
  return (
    <AfterMount>
      <PlaceBody {...props} />
    </AfterMount>
  );
}

const HEADING = "font-heading text-lg font-bold text-ink";
const ROWS = "divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";
const QUIET_LINK =
  "inline-flex min-h-target items-center text-sm font-semibold text-action underline-offset-2 hover:underline";

const shortDay = (date: Date, now: Date) =>
  date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });

function PlaceBody({
  propertyId,
  actorId,
  zoneId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly zoneId: string;
}) {
  const places = usePlaces(propertyId, actorId);
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: care } = useRecords<PastureCareLog>("pastureCareLogs", query);
  const { records: tasks } = useRecords<Task>("tasks", query);
  const { records: beds } = useRecords<Bed>("beds", query);
  const { records: plantings } = useRecords<Planting>("plantings", query);
  const { records: varieties } = useRecords<Variety>("varieties", query);
  const { records: machines } = useRecords<Equipment>("equipment", query);

  const { zones } = places;
  const zone = zones.find((candidate) => candidate.id === zoneId);
  if (zone === undefined) {
    // Still reading the device's store: say nothing yet, not "not on file".
    if (places.loading) return null;
    return (
      <PageBody>
        <EmptyState
          title="This place is not on file"
          detail="It may have been removed, or the link is an old one."
          action={
            <Link href="/admin/farm" className={QUIET_LINK}>
              All places
            </Link>
          }
        />
      </PageBody>
    );
  }

  const view = placeView(places, zone);
  const onPlan = drawnPlace(zone.id, zones);
  const inside = zones
    .filter((candidate) => candidate.active && candidate.parentZoneId === zone.id)
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));

  const history = placeHistory({
    ids: view.ids,
    assignments: places.placements,
    nameOf: (animalId) => {
      const animal = places.animalById.get(animalId);
      return animal === undefined ? undefined : places.label(animal);
    },
    care,
    tasks,
    eggs: places.eggLogs,
    flockPlace: new Map(
      places.flocks.flatMap((flock) =>
        flock.zoneId === undefined ? [] : [[flock.id, flock.zoneId] as const],
      ),
    ),
  });

  const bedsHere = beds
    .filter((bed) => bed.active && view.ids.has(bed.zoneId))
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
  // The chute and the gates kept here (EQUIP-R26), each the way to its checks.
  const gearHere = machines
    .filter(
      (machine) =>
        machine.zoneId !== undefined &&
        view.ids.has(machine.zoneId) &&
        machine.status !== "sold" &&
        machine.status !== "retired",
    )
    .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
  const varietyName = new Map(varieties.map((variety) => [variety.id, variety.name] as const));
  const growingIn = (bed: Bed) => [
    ...new Set(
      plantings
        .filter(
          (planting) =>
            planting.bedId === bed.id &&
            planting.deletedAt === undefined &&
            !NOT_IN_GROUND.has(planting.status) &&
            planting.status !== "finished" &&
            planting.status !== "failed",
        )
        .map((planting) => varietyName.get(planting.varietyId))
        .filter((name): name is string => name !== undefined),
    ),
  ];

  return (
    <PageBody>
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-ink">{placeTitle(zone, zones)}</h1>
          <p data-place-facts className="m-0 text-sm text-muted">
            {zone.active ? view.facts : "No longer in use."}
          </p>
          {view.safety < 3 ? null : (
            <SafetyBadge
              level={view.safety}
              size="compact"
              showLabel
              {...(view.raisedBy.length === 0 ? {} : { raisedBy: view.raisedBy.join(", ") })}
            />
          )}
        </div>
        {onPlan === undefined ? null : (
          <Link
            href={`/admin/farm#place=${onPlan}`}
            aria-label="Show on the plan of the place"
            className="shrink-0 overflow-hidden rounded-density border border-rule bg-panel hover:border-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <PlacePlan
              zones={zones}
              picked={onPlan}
              label="Where this is on the place"
              className="block h-16 w-28"
            />
          </Link>
        )}
      </header>

      <PlaceJobs id="place" heading="h2" view={view} places={places} actorId={actorId} />
      <HereNow heading="h2" view={view} places={places} />
      <PlaceButtons view={view} from={placeHref(zone.id)} />

      {bedsHere.length === 0 ? null : (
        <section aria-labelledby="place-beds" className="flex min-w-0 flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="place-beds" className={HEADING}>
              Beds
            </h2>
            <Link href="/admin/garden" className={`-my-2 ${QUIET_LINK}`}>
              Open the garden
            </Link>
          </div>
          <ul className={`m-0 list-none p-0 ${ROWS}`}>
            {bedsHere.map((bed) => {
              const growing = growingIn(bed);
              return (
                <li key={bed.id} className="flex min-h-12 items-center gap-3 px-4 py-2">
                  <Link
                    href={bedHref(bed.id)}
                    className="inline-flex min-h-target min-w-0 flex-1 items-center font-semibold text-ink underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                  >
                    {bed.name}
                  </Link>
                  <span className="min-w-0 text-right text-sm text-muted [overflow-wrap:anywhere]">
                    {growing.length === 0 ? "Nothing in the ground" : growing.join(", ")}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {gearHere.length === 0 ? null : (
        <section aria-labelledby="place-gear" className="flex min-w-0 flex-col gap-2">
          <h2 id="place-gear" className={HEADING}>
            Gear kept here
          </h2>
          <ul className={`m-0 list-none p-0 ${ROWS}`}>
            {gearHere.map((machine) => (
              <li key={machine.id} className="flex min-h-12 items-center gap-3 px-4 py-2">
                <Link
                  href={`/admin/equipment/${machine.id}`}
                  className="inline-flex min-h-target min-w-0 flex-1 items-center font-semibold text-ink underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                >
                  {machine.name}
                </Link>
                <span
                  className={`min-w-0 text-right text-sm [overflow-wrap:anywhere] ${machine.status === "down" ? "font-semibold text-danger" : "text-muted"}`}
                >
                  {machine.status === "down"
                    ? `Down${machine.downReason === undefined ? "" : `: ${machine.downReason}`}`
                    : (machine.checklist ?? []).length > 0
                      ? "Check before use"
                      : "In service"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inside.length === 0 ? null : (
        <section aria-labelledby="place-inside" className="flex min-w-0 flex-col gap-2">
          <h2 id="place-inside" className={HEADING}>
            Inside
          </h2>
          <ul className={`m-0 list-none p-0 ${ROWS}`}>
            {inside.map((child) => (
              <li key={child.id}>
                <PlaceRowLink
                  view={placeView(places, child)}
                  beds={beds.filter((bed) => bed.active && bed.zoneId === child.id).length}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="place-lately" className="flex min-w-0 flex-col gap-2">
        <h2 id="place-lately" className={HEADING}>
          Lately here
        </h2>
        {history.length === 0 ? (
          <p className="m-0 text-sm text-muted">
            Nothing has been written down here yet. Moves, finished jobs and pasture care show here.
          </p>
        ) : (
          <ul data-place-history className={`m-0 list-none p-0 ${ROWS}`}>
            {history.map((line) => (
              <li key={line.key} className="flex min-h-12 items-center gap-3 px-4 py-2">
                <span className="min-w-0 flex-1 text-ink [overflow-wrap:anywhere]">
                  {line.text}
                </span>
                <span className="gf-numeric shrink-0 text-sm text-muted">
                  {shortDay(line.at, places.now)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap gap-x-6">
        <Link href={`/admin/pastures?zone=${zone.id}`} className={QUIET_LINK}>
          Change this place
        </Link>
        <Link href="/admin/map" className={QUIET_LINK}>
          Open the map
        </Link>
      </div>
    </PageBody>
  );
}
