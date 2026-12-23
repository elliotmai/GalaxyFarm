"use client";

import { useMemo, type PointerEvent } from "react";

import Link from "next/link";
import {
  CaretRight,
  Circle,
  CurrencyDollar,
  Grains,
  Plant,
  PottedPlant,
  Tractor,
  X,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { PageBody, PageHeader, SafetyBadge, setHashValue, useHashValue } from "@galaxy-farm/ui";
import type { Ulid, Zone } from "@galaxy-farm/core";
import {
  maintenanceDue,
  type Equipment,
  type MaintenanceLog,
  type MaintenanceRule,
  type MeterReading,
} from "@galaxy-farm/module-equipment";
import type { Bed } from "@galaxy-farm/module-garden";

import { NAV } from "@/app/(admin)/_components/nav-groups";
import { PlacePlan, hasPlan } from "@/app/_components/place-plan";
import { AfterMount } from "@/lib/device-clock";
import { placeTitle } from "@/lib/herd-places";
import { useRecords } from "@/lib/local/use-records";
import { headLine, placeSections, planCounts, planNumber } from "@/lib/places";
import { latePlaces } from "@/lib/today-jobs";

import {
  HereNow,
  PlaceButtons,
  PlaceJobs,
  PlaceRowLink,
  headOnThePlace,
  placeHref,
  placeView,
  type PlaceView,
} from "./place-parts";
import { useDragMove } from "./drag-move";
import { LivePlan } from "./live-plan";
import { usePlaces, type Places } from "./use-places";
import { WaterAndHouse } from "./water-and-house";

/**
 * Places (look K4): the plan of the farm with a head count on every pasture
 * and pen. Tap a place on the plan and its jobs and animals open under it.
 * Under the plan every place is a line, the ones with no outline too, then the
 * machines, then the rest of what the place runs on.
 *
 * Drawn after the device has mounted: the jobs come off this device's clock,
 * which the server cannot match (see `AfterMount`).
 */
export function PlacesScreen(props: { readonly propertyId: Ulid; readonly actorId: Ulid }) {
  return (
    <AfterMount>
      <PlacesBody {...props} />
    </AfterMount>
  );
}

/** Where a picked place is kept: in the address, so Back from a tag returns to it. */
const PICKED = "place";

/** The tags drawn in the panel under the plan before it says "and 5 more". */
const PANEL_TAGS = 12;

/** Places that show a 0 on the plan when nobody is in them. */
const COUNTED: ReadonlySet<Zone["type"]> = new Set(["pasture", "pen", "stall", "coop"]);

const HINTS: Readonly<Record<string, string>> = {
  "/admin/pastures": "Add or change a pen, the water tanks, and what was seeded.",
  "/admin/feed": "What is on hand, how long it lasts, what each pen is fed, and the shelf.",
  "/admin/equipment": "Tractors and trailers, service by hours or by date.",
  "/admin/garden": "Today's jobs, the beds, the seed box, the pantry and the layout.",
  "/admin/reports": "What the place spent and sold, by month and by year.",
};

const ICONS: Readonly<Record<string, Icon>> = {
  "/admin/pastures": Plant,
  "/admin/feed": Grains,
  "/admin/equipment": Tractor,
  "/admin/garden": PottedPlant,
  "/admin/reports": CurrencyDollar,
};

const CATEGORY: Readonly<Record<Equipment["category"], string>> = {
  vehicle: "Vehicle",
  trailer: "Trailer",
  implement: "Implement",
  tool: "Tool",
  handling: "Handling gear",
};

const ROWS = "divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";
const HEADING = "font-heading text-lg font-bold text-ink";

function PlacesBody({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const places = usePlaces(propertyId, actorId);
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: beds } = useRecords<Bed>("beds", query);
  const { records: fleet, loading: fleetLoading } = useRecords<Equipment>("equipment", query);
  const { records: readings } = useRecords<MeterReading>("meterReadings", query);
  const { records: rules } = useRecords<MaintenanceRule>("maintenanceRules", query);
  const { records: logs } = useRecords<MaintenanceLog>("maintenanceLogs", query);

  const { zones } = places;
  const views = new Map<Ulid, PlaceView>(
    zones.filter((zone) => zone.active).map((zone) => [zone.id, placeView(places, zone)]),
  );
  const sections = placeSections(zones);
  const bedsIn = (zone: Zone) => beds.filter((bed) => bed.active && bed.zoneId === zone.id).length;

  const drag = useDragMove(propertyId, actorId, places);
  const pickedId = useHashValue(PICKED);
  const picked = pickedId === undefined ? undefined : views.get(pickedId as Ulid);
  const pick = (id: Ulid | undefined) =>
    setHashValue(PICKED, id === undefined || id === pickedId ? undefined : id);

  // The plan: a count on every place that holds animals, late in red.
  const marks = latePlaces(places.jobs, places.context);
  const heads = planCounts(places.residents, zones);
  const counts = new Map<Ulid, number>();
  for (const zone of zones) {
    const total = planNumber(heads.get(zone.id));
    if (total > 0 || COUNTED.has(zone.type)) counts.set(zone.id, total);
  }
  const describe = (zone: Zone) => {
    const late = marks.get(zone.id) ?? 0;
    return [
      zone.name,
      headLine(heads.get(zone.id) ?? { head: 0, birds: 0 }) ||
        (COUNTED.has(zone.type) ? "empty" : undefined),
      late === 0 ? undefined : `${late} late`,
    ]
      .filter((part) => part !== undefined)
      .join(", ");
  };

  const total = headLine(headOnThePlace(places));
  const plan = hasPlan(zones);

  // Machines still on the books, the ones that need something first.
  const overdue = new Map<Ulid, number>();
  for (const due of maintenanceDue(rules, logs, readings, places.now)) {
    if (!due.overdue) continue;
    overdue.set(due.rule.equipmentId, (overdue.get(due.rule.equipmentId) ?? 0) + 1);
  }
  const needs = (machine: Equipment) =>
    Number(machine.status === "down") * 2 + Number(overdue.has(machine.id));
  const machines = fleet
    .filter((machine) => machine.status === "in_service" || machine.status === "down")
    .sort(
      (left, right) =>
        needs(right) - needs(left) ||
        left.name.localeCompare(right.name, undefined, { numeric: true }),
    );

  const rooms = NAV.find((room) => room.href === "/admin/farm")?.sections ?? [];

  // The machines and the links under them wait for the places and the machines
  // to be read, so they are drawn once, in their place, and never pushed down.
  const held = places.loading || fleetLoading;

  return (
    <PageBody>
      {drag.layer}
      <PageHeader
        title="Places"
        // The line is held while this device's records load, so nothing under it jumps.
        subtitle={
          places.loading
            ? "\u00a0"
            : total === ""
              ? "No animals on the place yet"
              : `${total} on the place`
        }
        actions={
          <Link
            href="/admin/map"
            className="inline-flex min-h-target min-w-target items-center text-sm font-semibold text-action underline-offset-2 hover:underline"
          >
            Map
          </Link>
        }
      />

      <div className="grid min-w-0 gap-density lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-density">
          {places.loading ? (
            // The plan's own shape (320 by 200), held until the places are read.
            <div
              aria-hidden
              data-plan-held
              className="aspect-[8/5] rounded-density border border-rule bg-panel"
            />
          ) : plan ? (
            <div className="overflow-hidden rounded-density border border-rule bg-panel">
              <LivePlan
                propertyId={propertyId}
                places={places}
                height={200}
                focus={drag.dragging ? undefined : picked?.zone.id}
              >
                <PlacePlan
                  zones={zones}
                  marks={marks}
                  counts={counts}
                  picked={picked?.zone.id}
                  onPick={pick}
                  describe={describe}
                  label="Plan of the place"
                  height={200}
                  className="block h-auto w-full"
                />
              </LivePlan>
              {picked !== undefined ? null : (
                <p className="m-0 border-t border-rule px-3 py-2 text-sm text-muted">
                  Tap a place to see its jobs and who is there.
                </p>
              )}
            </div>
          ) : (
            <p className="m-0 rounded-density border border-rule bg-panel px-3 py-2 text-sm text-muted">
              No place has an outline yet.{" "}
              <Link
                href="/admin/map"
                className="font-semibold text-action underline-offset-2 hover:underline"
              >
                Draw them on the map
              </Link>{" "}
              and the plan shows here.
            </p>
          )}

          <WaterAndHouse propertyId={propertyId} zones={zones} animals={places.animals} />

          {picked === undefined ? null : (
            <PickedPanel
              view={picked}
              places={places}
              actorId={actorId}
              onClose={() => pick(undefined)}
              onGrab={drag.grab}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-density">
          {sections.map((section) => {
            const area = section.zone === undefined ? undefined : views.get(section.zone.id);
            return (
              <section
                key={section.key}
                data-place-section={section.key}
                aria-label={section.title ?? "On the place"}
                className="flex min-w-0 flex-col gap-2"
              >
                {section.title === undefined ? null : (
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className={HEADING}>
                      {area === undefined ? (
                        section.title
                      ) : (
                        <Link
                          href={placeHref(area.zone.id)}
                          className="-my-2 inline-flex min-h-target items-center underline-offset-2 hover:underline"
                        >
                          {section.title}
                        </Link>
                      )}
                    </h2>
                    {area === undefined ? null : (
                      <span className="gf-numeric text-sm text-muted">{headLine(area.head)}</span>
                    )}
                  </div>
                )}
                {section.rows.length === 0 ? (
                  <p className="m-0 text-sm text-muted">
                    Nothing is in this part of the place yet.
                  </p>
                ) : (
                  <ul className={`m-0 list-none p-0 ${ROWS}`}>
                    {section.rows.map((row) => {
                      const view = views.get(row.zone.id);
                      return view === undefined ? null : (
                        <li key={row.zone.id}>
                          <PlaceRowLink view={view} depth={row.depth} beds={bedsIn(row.zone)} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
          {places.loading || sections.length > 0 ? null : (
            <p className="m-0 text-sm text-muted">
              No places are on file yet.{" "}
              <Link
                href="/admin/pastures"
                className="font-semibold text-action underline-offset-2 hover:underline"
              >
                Add the first pen or pasture
              </Link>
              .
            </p>
          )}

          {held || machines.length === 0 ? null : (
            <section aria-labelledby="places-machines" className="flex min-w-0 flex-col gap-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="places-machines" className={HEADING}>
                  Machines
                </h2>
                <Link
                  href="/admin/equipment"
                  className="-my-2 inline-flex min-h-target items-center text-sm font-medium text-action underline-offset-2 hover:underline"
                >
                  All equipment
                </Link>
              </div>
              <ul className={`m-0 list-none p-0 ${ROWS}`}>
                {machines.map((machine) => {
                  const late = overdue.get(machine.id) ?? 0;
                  const down = machine.status === "down";
                  return (
                    <li key={machine.id}>
                      <Link
                        href={`/admin/equipment/${machine.id}`}
                        data-machine-row={machine.id}
                        className="flex min-h-[56px] items-center gap-3 py-2 pl-4 pr-3 text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                      >
                        <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere]">
                          {machine.name}
                        </span>
                        <span
                          className={`shrink-0 text-sm ${
                            down || late > 0 ? "font-bold text-danger" : "text-muted"
                          }`}
                        >
                          {down
                            ? "Down"
                            : late > 0
                              ? "Service overdue"
                              : CATEGORY[machine.category]}
                        </span>
                        <CaretRight aria-hidden size={16} className="shrink-0 text-muted" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {held ? null : (
            <section aria-labelledby="places-more" className="flex min-w-0 flex-col gap-2">
              <h2 id="places-more" className={HEADING}>
                What the place runs on
              </h2>
              <ul className={`m-0 list-none p-0 ${ROWS}`}>
                {rooms.map((room) => {
                  const Glyph = ICONS[room.href] ?? Circle;
                  return (
                    <li key={room.href}>
                      <Link
                        href={room.href}
                        prefetch
                        className="flex min-h-[56px] items-center gap-3 py-2 pl-4 pr-3 text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                      >
                        <Glyph
                          aria-hidden
                          size={24}
                          weight="duotone"
                          className="shrink-0 text-action"
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="font-semibold">{room.label}</span>
                          {HINTS[room.href] === undefined ? null : (
                            <span className="text-sm leading-snug text-muted">
                              {HINTS[room.href]}
                            </span>
                          )}
                        </span>
                        <CaretRight aria-hidden size={16} className="shrink-0 text-muted" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </PageBody>
  );
}

/**
 * The place picked on the plan, opened under it: its jobs, who is there, one
 * log for all of them, and the way to its own page.
 */
function PickedPanel({
  view,
  places,
  actorId,
  onClose,
  onGrab,
}: {
  readonly view: PlaceView;
  readonly places: Places;
  readonly actorId: Ulid;
  readonly onClose: () => void;
  readonly onGrab: (event: PointerEvent, animalId: string) => void;
}) {
  const { zone } = view;
  return (
    <section
      aria-labelledby="picked-place"
      data-picked-place={zone.id}
      className="flex min-w-0 flex-col gap-3 rounded-density border border-action bg-panel p-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="picked-place" className="font-heading text-xl font-bold text-ink">
            {placeTitle(zone, places.zones)}
          </h2>
          <p className="m-0 text-sm text-muted">{view.facts}</p>
          {view.safety < 3 ? null : (
            <SafetyBadge
              level={view.safety}
              size="compact"
              showLabel
              {...(view.raisedBy.length === 0 ? {} : { raisedBy: view.raisedBy.join(", ") })}
            />
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${zone.name}`}
          className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-density text-muted hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          <X aria-hidden size={20} weight="bold" />
        </button>
      </div>

      <PlaceJobs id="picked" heading="h3" view={view} places={places} actorId={actorId} />
      <HereNow heading="h3" view={view} places={places} max={PANEL_TAGS} onGrab={onGrab} />
      <PlaceButtons view={view} from={`/admin/farm#${PICKED}=${zone.id}`} />
      <Link
        href={placeHref(zone.id)}
        className="inline-flex min-h-target items-center self-start text-sm font-semibold text-action underline-offset-2 hover:underline"
      >
        Open {zone.name}
      </Link>
    </section>
  );
}
