"use client";

import Link from "next/link";
import { useEffect } from "react";

import type { Animal, Ulid } from "@galaxy-farm/core";
import type { Flock } from "@galaxy-farm/module-poultry";

import { useRecords } from "@/lib/local/use-records";
import { isOnFarm } from "@galaxy-farm/core";
import { rememberAnimalHome, type AnimalHome } from "@/lib/last-species";
import { segmentClass } from "@/app/(admin)/_components/view-toggle";

/**
 * The species switch at the top of every animal page (look K3): Cattle,
 * Horses, Chickens, Pets and All, each with how many are here. One tap to go,
 * and the choice is remembered, so the Animals tab reopens it next time.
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

export function SpeciesSwitcher({
  propertyId,
  current,
  detail,
}: {
  readonly propertyId: Ulid;
  /** The page this switch sits on. */
  readonly current: AnimalHome;
  /** The fact that goes with the title when the page is shared: "8 head", "16 birds". */
  readonly detail?: string;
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
  const title =
    current === ALL.home
      ? "Animals"
      : ([...FARM, ...PETS].find((choice) => choice.home === current)?.label ?? "Animals");

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      {/* The cells below are the title a sighted reader sees; this is the page's name for everything else. */}
      <h1 className="sr-only" data-title={title}>
        {title}
      </h1>
      {detail === undefined ? null : (
        <span data-share-detail className="sr-only">
          {detail}
        </span>
      )}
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
          <ul className="m-0 flex list-none gap-1 rounded-density border border-rule bg-panel p-1 md:inline-flex">
            {pets.map((choice) => (
              <li key={choice.home} className="flex min-w-0 flex-1">
                <Link
                  href={choice.home}
                  aria-current={choice === pet ? "page" : undefined}
                  onClick={() => rememberAnimalHome(choice.home)}
                  className={`${segmentClass(choice === pet, "flex")} w-full`}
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
