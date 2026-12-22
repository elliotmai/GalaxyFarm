"use client";

import { useMemo } from "react";

import Link from "next/link";
import { Drop, House, PawPrint } from "@phosphor-icons/react/dist/ssr";

import {
  COLLAR_COLOR_LABELS,
  displayName,
  isOnFarm,
  type Animal,
  type Ulid,
  type WaterSource,
  type Zone,
} from "@galaxy-farm/core";

import { animalHref } from "@/lib/animal-slug";
import { useRecords } from "@/lib/local/use-records";

const HEADING = "font-heading text-base font-bold text-ink";
const ROWS = "divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";

/** What a pet's page says at a glance: colony, working, fixed, collar. */
export function petLine(pet: Animal): string {
  const parts: string[] = [];
  if (pet.species === "cat" && (pet.colonyCount ?? 0) > 1)
    parts.push(`colony of ${pet.colonyCount}`);
  if (pet.species === "dog" && pet.working === true) parts.push("working dog");
  if (pet.fixed === true) parts.push("fixed");
  if (pet.species === "dog" && pet.collarColor !== undefined) {
    parts.push(`${COLLAR_COLOR_LABELS[pet.collarColor].toLowerCase()} collar`);
  }
  if (pet.color !== undefined && pet.color !== "") parts.push(pet.color);
  return parts.join(", ");
}

/**
 * Under the plan: where the water comes from, and who is at the house.
 *
 * Most tanks here fill themselves, so they are listed as that and raise no
 * job. Only a tank that does not (a static tank, a pond, a creek) says what
 * somebody has to do, and only the ones without a heater or with a cover off
 * are freeze-day work.
 *
 * Pets live in the house unless a placement says otherwise, and the house is
 * not a zone, so they cannot be drawn on the plan; they are listed here.
 */
export function WaterAndHouse({
  propertyId,
  zones,
  animals,
}: {
  readonly propertyId: Ulid;
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
}) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: water } = useRecords<WaterSource>("waterSources", query);
  const tanks = water.filter((tank) => tank.active);
  const pets = animals.filter(
    (animal) =>
      isOnFarm(animal) &&
      (animal.species === "dog" || animal.species === "cat" || animal.species === "reptile"),
  );
  const drinkers = (tank: WaterSource) =>
    zones.filter((zone) => zone.active && zone.waterSourceIds.includes(tank.id)).map((z) => z.name);

  if (tanks.length === 0 && pets.length === 0) return null;
  return (
    <div className="grid min-w-0 gap-density sm:grid-cols-2" data-water-house>
      {tanks.length === 0 ? null : (
        <section aria-labelledby="water-heading" className="flex min-w-0 flex-col gap-2">
          <h2 id="water-heading" className={`m-0 flex items-center gap-2 ${HEADING}`}>
            <Drop size={18} weight="fill" aria-hidden className="text-action" />
            Water
          </h2>
          <ul className={`m-0 list-none p-0 ${ROWS}`}>
            {tanks.map((tank) => {
              const auto = tank.type === "auto_refill";
              const where = drinkers(tank);
              return (
                <li key={tank.id} className="px-3 py-2 text-sm">
                  <span className="font-semibold text-ink">{tank.name}</span>
                  <span className="text-muted">
                    {" "}
                    {auto
                      ? "fills itself"
                      : tank.type === "static_tank"
                        ? "filled by hand"
                        : "natural water"}
                    {where.length > 0 ? `, serves ${where.join(", ")}` : ""}
                    {tank.hasHeater ? ", heated" : ""}
                    {tank.cover === "off" ? ", cover is off" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {pets.length === 0 ? null : (
        <section aria-labelledby="house-heading" className="flex min-w-0 flex-col gap-2">
          <h2 id="house-heading" className={`m-0 flex items-center gap-2 ${HEADING}`}>
            <House size={18} weight="fill" aria-hidden className="text-action" />
            At the house
          </h2>
          <ul className={`m-0 list-none p-0 ${ROWS}`}>
            {pets.map((pet) => (
              <li key={pet.id}>
                <Link
                  href={animalHref(pet)}
                  className="flex min-h-11 items-center gap-2 px-3 py-2 text-sm hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action"
                >
                  <PawPrint size={16} aria-hidden className="shrink-0 text-muted" />
                  <span className="min-w-0">
                    <span className="font-semibold text-ink">{displayName(pet)}</span>
                    <span className="text-muted">
                      {petLine(pet) === "" ? "" : `, ${petLine(pet)}`}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
