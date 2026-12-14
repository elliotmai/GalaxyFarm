"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SEGMENT_TRACK_CLASS, segmentClass } from "@galaxy-farm/ui";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { Flock } from "@galaxy-farm/module-poultry";

import { useRecords } from "@/lib/local/use-records";
import { isOnFarm } from "@galaxy-farm/core";
import { rememberAnimalHome, type AnimalHome } from "@/lib/last-species";
import { speciesHomeFor } from "@/app/(admin)/_components/nav-groups";

/**
 * The species switch at the top of every animal page (look K3): Cattle,
 * Horses, Chickens, Pets and All, each with how many are here. One tap to go,
 * and the choice is remembered, so the Animals tab reopens it next time.
 *
 * The layout draws it (`SpeciesStrip`), above the section's own tabs, the way
 * Business draws its four tabs above its pages: every view of a species has
 * it, not only the list, and All is the way up (audit, 2026-12-14). A list
 * page names itself with `SpeciesTitle`, since the cells are its title.
 *
 * It is always on the screen, where decision 45 had it behind the page title,
 * and it is one row on a phone: the household's dogs, cats and reptiles share
 * the Pets cell, and a pet page shows the three under it. Nothing scrolls
 * sideways, which is what put a species off the edge of a phone before.
 *
 * The farm's own species always have a cell, so an empty one says where a new
 * herd goes. Pets get theirs once there is one.
 */

interface Counts {
  readonly cattle: number;
  readonly horses: number;
  readonly birds: number;
  readonly flocks: number;
  readonly dogs: number;
  readonly cats: number;
  readonly reptiles: number;
}

interface Choice {
  readonly home: AnimalHome;
  readonly label: string;
  readonly count: (counts: Counts) => number;
}

const FARM: readonly Choice[] = [
  { home: "/admin/cattle", label: "Cattle", count: (c) => c.cattle },
  { home: "/admin/horses", label: "Horses", count: (c) => c.horses },
  { home: "/admin/chickens/flock", label: "Chickens", count: (c) => c.flocks + c.birds },
];

const PETS: readonly Choice[] = [
  { home: "/admin/pets/dogs", label: "Dogs", count: (c) => c.dogs },
  { home: "/admin/pets/cats", label: "Cats", count: (c) => c.cats },
  { home: "/admin/pets/reptiles", label: "Reptiles", count: (c) => c.reptiles },
];

const ALL: Choice = {
  home: "/admin/animals",
  label: "All",
  count: (c) => c.cattle + c.horses + c.flocks + c.birds + c.dogs + c.cats + c.reptiles,
};

const CELL =
  "flex min-h-target min-w-0 flex-col items-center justify-center rounded-density px-1 py-1 text-center leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/** The species a home page is about, as its title reads. */
function titleOf(current: AnimalHome): string {
  return current === ALL.home
    ? "Animals"
    : ([...FARM, ...PETS].find((choice) => choice.home === current)?.label ?? "Animals");
}

/**
 * A species list's own name, for everything but a sighted reader, who has the
 * lit cell above: the page's heading, and the fact that goes with it when the
 * page is shared.
 */
export function SpeciesTitle({
  current,
  detail,
}: {
  readonly current: AnimalHome;
  /** The fact that goes with the title when the page is shared: "8 head", "16 birds". */
  readonly detail?: string;
}) {
  const title = titleOf(current);
  return (
    <>
      <h1 className="sr-only" data-title={title}>
        {title}
      </h1>
      {detail === undefined ? null : (
        <span data-share-detail className="sr-only">
          {detail}
        </span>
      )}
    </>
  );
}

/** The switch on whichever animal page this is, or nothing off them. Drawn by the layout. */
export function SpeciesStrip({ propertyId }: { readonly propertyId: Ulid }) {
  const home = speciesHomeFor(usePathname());
  if (home === undefined) return null;
  return (
    <div data-species-strip className="mb-density">
      <SpeciesSwitcher propertyId={propertyId} current={home} />
    </div>
  );
}

export function SpeciesSwitcher({
  propertyId,
  current,
}: {
  readonly propertyId: Ulid;
  /** The species home this page belongs to. */
  readonly current: AnimalHome;
}) {
  const query = { propertyId };
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: flocks } = useRecords<Flock>("flocks", query);

  // Being here is choosing it: the Animals tab comes back to this page.
  useEffect(() => rememberAnimalHome(current), [current]);

  const here = animals.filter(isOnFarm);
  const of = (species: string) => here.filter((animal) => animal.species === species).length;
  const counts: Counts = {
    cattle: of("cattle"),
    horses: of("horse"),
    birds: of("chicken") + of("quail"),
    flocks: flocks.filter((flock) => flock.active).length,
    dogs: of("dog"),
    cats: of("cat"),
    reptiles: of("reptile"),
  };

  const pet = PETS.find((choice) => choice.home === current);
  // The pet species there is one of, and the page being looked at even when it is empty.
  const pets = PETS.filter((choice) => choice === pet || choice.count(counts) > 0);
  const petCount = PETS.reduce((sum, choice) => sum + choice.count(counts), 0);
  const cells: readonly (Choice & { readonly on: boolean })[] = [
    ...FARM.map((choice) => ({ ...choice, on: choice.home === current })),
    ...(pets.length === 0
      ? []
      : [
          {
            // The pet page being looked at, or the first kind of pet there is.
            home: (pet ?? pets[0] ?? PETS[0])?.home ?? "/admin/pets/dogs",
            label: "Pets",
            count: () => petCount,
            on: pet !== undefined,
          },
        ]),
    { ...ALL, on: current === ALL.home },
  ];
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <nav aria-label="Species">
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(4rem,1fr))] gap-1 p-0 md:grid-cols-[repeat(auto-fit,minmax(6rem,8rem))]">
          {cells.map((choice) => (
            <li key={choice.label} className="flex min-w-0">
              <Link
                href={choice.home}
                aria-current={choice.on ? "page" : undefined}
                onClick={() => rememberAnimalHome(choice.home)}
                className={`${CELL} w-full ${
                  choice.on
                    ? "bg-action text-action-ink"
                    : "border border-rule bg-panel text-ink hover:bg-raised"
                }`}
              >
                <span className="max-w-full truncate text-sm font-semibold">{choice.label}</span>
                <span className={`gf-numeric text-xs ${choice.on ? "" : "text-muted"}`}>
                  {choice.count(counts)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {pet === undefined || pets.length < 2 ? null : (
        <nav aria-label="Pets">
          <ul className={`m-0 list-none ${SEGMENT_TRACK_CLASS}`}>
            {pets.map((choice) => (
              <li key={choice.home} className="flex min-w-0 flex-auto sm:flex-none">
                <Link
                  href={choice.home}
                  aria-current={choice === pet ? "page" : undefined}
                  onClick={() => rememberAnimalHome(choice.home)}
                  className={`${segmentClass(choice === pet)} w-full`}
                >
                  {choice.label}
                  <span className="gf-numeric text-xs">{choice.count(counts)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
