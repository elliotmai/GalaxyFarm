import Link from "next/link";
import { Bug, Cat, Cow, Dog, Egg, Horse } from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import {
  GROUP_HOMES,
  GROUP_LABELS,
  GROUPS,
  PET_GROUPS,
  type AnimalGroup,
} from "@/app/(admin)/admin/animals/_components/animal-entries";

/**
 * A card per herd or flock, at the top of the Animals room (Eli, 2026-12-01).
 *
 * The farm's own animals always have a card, so an empty one says where a new
 * herd goes; the household's pets only once there is one. Pigs, a meat flock
 * or a second herd arrive the same way: a card here, never a new tab.
 */

const ICONS: Readonly<Record<AnimalGroup, Icon>> = {
  cattle: Cow,
  horses: Horse,
  chickens: Egg,
  dogs: Dog,
  cats: Cat,
  reptiles: Bug,
};

export function HerdCards({ counts }: { readonly counts: ReadonlyMap<AnimalGroup, number> }) {
  const shown = GROUPS.filter((key) => !PET_GROUPS.has(key) || (counts.get(key) ?? 0) > 0);
  return (
    <nav aria-label="Herds and flocks">
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((key) => {
          const Glyph = ICONS[key];
          const count = counts.get(key) ?? 0;
          return (
            <li key={key} className="flex">
              <Link
                href={GROUP_HOMES[key]}
                prefetch
                className="flex w-full flex-col gap-2.5 rounded-density border border-rule bg-panel p-3.5 shadow-card transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action active:scale-[0.98]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-density bg-raised text-action">
                  <Glyph aria-hidden size={24} weight="duotone" />
                </span>
                <span className="flex flex-col">
                  <span className="font-heading text-lg font-semibold leading-tight text-ink">
                    {GROUP_LABELS[key]}
                  </span>
                  <span className="text-sm text-muted">
                    {count === 0 ? "None yet" : `${count} on the place`}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
