"use client";

import Link from "next/link";

import type { PointerEvent } from "react";

import { CaretRight, DotsSixVertical, Warning } from "@phosphor-icons/react/dist/ssr";

import { SafetyBadge, buttonClass } from "@galaxy-farm/ui";
import {
  effectiveSafetyLevel,
  type ChoreEntry,
  type SafetyLevel,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";

import { JobList } from "@/app/(admin)/admin/_components/chores-card";
import type { AnimalEntry } from "@/app/(admin)/admin/animals/_components/animal-entries";
import { AnimalTile } from "@/app/(admin)/admin/animals/_components/animal-tile";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import {
  emptySince,
  headLine,
  headOf,
  hereSince,
  jobsHere,
  placeHref,
  withInside,
  type Head,
  type JobsHere,
} from "@/lib/places";
import { leftoverTitle } from "@/lib/today-jobs";

import type { Places } from "./use-places";

/**
 * The parts a place is made of (look K4), shared by the panel that opens
 * under the plan and by the place's own page: its jobs, who is there now, and
 * the buttons that act on everybody there at once.
 */

export { placeHref };

const shortDay = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Everything one place's panel or page needs, worked out once. */
export interface PlaceView {
  readonly zone: Zone;
  /** The place and the places inside it. */
  readonly ids: ReadonlySet<Ulid>;
  /** Everybody here and in the places inside it. */
  readonly residents: readonly AnimalEntry[];
  readonly head: Head;
  readonly jobs: JobsHere;
  /** The place's own level, raised by whoever is standing in it. */
  readonly safety: SafetyLevel;
  /** Who raised it. */
  readonly raisedBy: readonly string[];
  /** "2 head. Here since Nov 29." */
  readonly facts: string;
}

export function placeView(places: Places, zone: Zone): PlaceView {
  const ids = withInside(places.zones, zone.id);
  const residents = [...ids].flatMap((id) => places.residents.get(id) ?? []);
  const head = headOf(residents);
  const occupants = residents.flatMap((resident) => {
    const animal = places.animalById.get(resident.id);
    return animal === undefined ? [] : [animal];
  });
  const safety = effectiveSafetyLevel(
    zone.baselineSafetyLevel,
    occupants.map((animal) => animal.safetyLevel),
  );

  const since = hereSince(
    ids,
    occupants.map((animal) => animal.id),
    places.placements,
  );
  const left = residents.length === 0 ? emptySince(ids, places.placements) : undefined;
  const facts = [
    residents.length === 0
      ? left === undefined
        ? "Empty"
        : `Empty since ${shortDay(left)}`
      : headLine(head) || `${residents.length} here`,
    since === undefined ? undefined : `Here since ${shortDay(since)}`,
    zone.resting ? "Resting" : undefined,
  ]
    .filter((part) => part !== undefined)
    .map((part) => `${part}.`)
    .join(" ");

  return {
    zone,
    ids,
    residents,
    head,
    jobs: jobsHere(places.jobs, ids, places.context),
    safety,
    raisedBy:
      safety > zone.baselineSafetyLevel
        ? occupants
            .filter((animal) => animal.safetyLevel === safety)
            .map((animal) => places.label(animal))
        : [],
    facts,
  };
}

/**
 * The head on the property: everybody still on the farm who is not standing
 * somewhere away. An animal with no pen recorded is still on the place.
 */
export function headOnThePlace(places: Places): Head {
  const away = new Set(
    places.zones.filter((zone) => zone.type === "off_site").map((zone) => zone.id),
  );
  return headOf(
    places.entries.filter((entry) => {
      const place = entry.outside ?? entry.inside;
      return entry.onFarm && (place === undefined || !away.has(place.id));
    }),
  );
}

/**
 * Today's jobs here. What was left from an earlier day leads in red, the same
 * as on Today, and the rows tick the same sheet.
 */
export function PlaceJobs({
  id,
  heading,
  view,
  places,
  actorId,
}: {
  /** Unique on the page: the headings are labeled by it. */
  readonly id: string;
  readonly heading: "h2" | "h3";
  readonly view: PlaceView;
  readonly places: Places;
  readonly actorId: Ulid;
}) {
  const { jobs, zone } = view;
  // Under this place's heading a row says which animal, or which stall inside it.
  const where = (entry: ChoreEntry) => {
    const animal = entry.animalId === undefined ? undefined : places.animalById.get(entry.animalId);
    if (animal !== undefined) return places.label(animal);
    return entry.zoneId === undefined || entry.zoneId === zone.id
      ? undefined
      : places.zones.find((candidate) => candidate.id === entry.zoneId)?.name;
  };
  const leftoverWhere = (entry: ChoreEntry) =>
    [where(entry), `from ${entry.dueAt.toLocaleDateString("en-US", { weekday: "long" })}`]
      .filter(Boolean)
      .join(" · ");

  if (jobs.leftover.length + jobs.open.length + jobs.done.length === 0) {
    return (
      <p data-place-jobs="none" className="m-0 text-sm text-muted">
        Nothing to do here today.
      </p>
    );
  }
  return (
    <div data-place-jobs className="flex flex-col gap-3">
      <JobList
        id={`${id}-leftover`}
        heading={heading}
        title={leftoverTitle(jobs.leftover, places.now)}
        tone="late"
        open={jobs.leftover}
        done={[]}
        chores={places.chores}
        where={leftoverWhere}
        actorId={actorId}
      />
      <JobList
        id={`${id}-today`}
        heading={heading}
        title="To do here"
        open={jobs.open}
        done={jobs.done}
        chores={places.chores}
        where={where}
        actorId={actorId}
      />
    </div>
  );
}

/**
 * Who is here now: a cow as her ear tag, a horse as her face, a flock as its
 * count. The same tiles the Animals pages draw, each the way to its own page.
 */
export function HereNow({
  heading: Heading,
  view,
  places,
  max,
  onGrab,
}: {
  readonly heading: "h2" | "h3";
  readonly view: PlaceView;
  readonly places: Places;
  /** Draw this many and say how many more there are. */
  readonly max?: number;
  /** Puts a grip on each animal that can be dragged onto another place on the plan. */
  readonly onGrab?: ((event: PointerEvent, animalId: string) => void) | undefined;
}) {
  const { residents, zone } = view;
  const shown = max === undefined ? residents : residents.slice(0, max);
  const more = residents.length - shown.length;
  return (
    <section aria-label="Here now" data-here-now className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Heading className="font-heading text-lg font-bold text-ink">Here now</Heading>
        <span className="gf-numeric text-sm text-muted">
          {residents.length === 0 ? "Nobody" : headLine(view.head) || `${residents.length}`}
        </span>
      </div>
      {residents.length === 0 ? (
        <p className="m-0 text-sm text-muted">
          {zone.resting ? "Nobody is here. It is resting." : "Nobody is here."}
        </p>
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2 p-0">
          {shown.map((entry) => {
            const cow = entry.group === "cattle" ? places.animalById.get(entry.id) : undefined;
            return (
              <li key={`${entry.group}:${entry.id}`} className="relative flex min-w-0">
                <AnimalTile entry={entry} cow={cow} owner={places.bandOf(cow)} />
                {onGrab === undefined ||
                !entry.selectable ||
                (entry.group !== "cattle" && entry.group !== "horses") ? null : (
                  <button
                    type="button"
                    aria-label={`Drag ${entry.title} onto another place on the plan`}
                    onPointerDown={(event) => onGrab(event, entry.id)}
                    className="absolute right-0 top-0 flex h-11 w-11 touch-none cursor-grab items-center justify-center rounded-bl-density text-muted hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action active:cursor-grabbing"
                  >
                    <DotsSixVertical aria-hidden size={20} weight="bold" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {more <= 0 ? null : (
        <Link
          href={placeHref(zone.id)}
          className="inline-flex min-h-target items-center self-start text-sm font-semibold text-action underline-offset-2 hover:underline"
        >
          And {more} more
        </Link>
      )}
    </section>
  );
}

/** Places that stand empty when nobody is in them. A garden or a shop is not "empty" for having no stock. */
const HOLDS_ANIMALS: ReadonlySet<Zone["type"]> = new Set(["pasture", "pen", "stall", "coop"]);

/**
 * One place as a line of a list: its name, what is to do there, and who is
 * there. The whole line is the way to the place's own page.
 */
export function PlaceRowLink({
  view,
  depth = 0,
  beds = 0,
}: {
  readonly view: PlaceView;
  /** 1 for a stall set in under its barn. */
  readonly depth?: 0 | 1;
  /** A garden's beds, counted where the head would be. */
  readonly beds?: number;
}) {
  const { zone, jobs } = view;
  const count = headLine(view.head);
  const todo = jobs.leftover.length + jobs.open.length;
  const fact = [
    count !== ""
      ? count
      : beds > 0
        ? `${beds} ${beds === 1 ? "bed" : "beds"}`
        : HOLDS_ANIMALS.has(zone.type)
          ? "Empty"
          : undefined,
    zone.resting ? "resting" : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(", ");
  return (
    <Link
      href={placeHref(zone.id)}
      data-place-row={zone.id}
      className={`flex min-h-[56px] items-center gap-3 py-2 pr-3 text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action ${
        depth === 1 ? "pl-8" : "pl-4"
      }`}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-semibold [overflow-wrap:anywhere]">{zone.name}</span>
        {todo === 0 && view.safety < 3 ? null : (
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {jobs.late === 0 ? null : (
              <span className="inline-flex items-center gap-1 font-bold text-danger">
                <Warning aria-hidden size={14} weight="fill" />
                {jobs.late} late
              </span>
            )}
            {todo - jobs.late <= 0 ? null : (
              <span className="text-muted">{todo - jobs.late} to do</span>
            )}
            {view.safety < 3 ? null : <SafetyBadge level={view.safety} size="compact" showLabel />}
          </span>
        )}
      </span>
      <span
        className={`gf-numeric shrink-0 text-sm ${count === "" ? "text-muted" : "font-semibold text-ink"}`}
      >
        {fact}
      </span>
      <CaretRight aria-hidden size={16} className="shrink-0 text-muted" />
    </Link>
  );
}

/** Places stock is moved in and out of. Not a coop, a garden or a named part of the farm. */
const HOLDS_STOCK: ReadonlySet<Zone["type"]> = new Set([
  "pasture",
  "pen",
  "stall",
  "barn",
  "working_facility",
  "off_site",
]);

/**
 * One log for everyone here, and the way to move stock in or out.
 *
 * The log opens with everybody here already picked and asks what happened. A
 * coop's one log is the egg count. Moving opens the Log's move, with this
 * place already chosen when there is nobody here to move out.
 */
export function PlaceButtons({ view, from }: { readonly view: PlaceView; readonly from: string }) {
  const { zone, residents } = view;
  const animals = residents.filter((entry) => entry.selectable).map((entry) => entry.id);
  const flocks = residents.filter((entry) => !entry.selectable);
  const everyone =
    animals.length === 1
      ? (residents.find((entry) => entry.selectable)?.title ?? "her")
      : animals.length === 2
        ? "both"
        : `all ${animals.length}`;
  const moves = HOLDS_STOCK.has(zone.type);
  if (animals.length === 0 && flocks.length === 0 && !moves) return null;

  return (
    <div data-place-buttons className="flex flex-wrap gap-2">
      {animals.length === 0 ? null : (
        <Link href={logHref({ animals, from })} className={buttonClass("primary")}>
          Log for {everyone}
        </Link>
      )}
      {flocks.map((flock, index) => (
        <Link
          key={flock.id}
          href={logHref({ kind: "eggs", flock: flock.id, from })}
          className={buttonClass(animals.length === 0 && index === 0 ? "primary" : "secondary")}
        >
          {flocks.length === 1 ? "Collect eggs" : `Collect eggs, ${flock.title}`}
        </Link>
      ))}
      {!moves ? null : (
        <Link
          href={logHref({
            kind: "move",
            from,
            ...(animals.length === 0 ? { to: zone.id } : {}),
          })}
          className={buttonClass("secondary")}
        >
          {animals.length === 0 ? "Move animals in" : "Move in or out"}
        </Link>
      )}
    </div>
  );
}
