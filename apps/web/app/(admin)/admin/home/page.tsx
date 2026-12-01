import Link from "next/link";
import {
  Bug,
  Cat,
  Circle,
  Cow,
  Dog,
  Egg,
  Grains,
  Horse,
  MapTrifold,
  Package,
  PawPrint,
  Plant,
  PottedPlant,
  Tractor,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { PageBody, PageHeader } from "@galaxy-farm/ui";

import { NAV } from "@/app/(admin)/_components/nav-groups";

export const metadata = { title: "Home" };

/**
 * Our own place (spec §7): every animal of ours and what the farm runs on, on
 * one page. The work done for other people (ZNT) is under Business.
 *
 * Drawn from the Animals and Farm destinations in `nav-groups.ts`, so the page
 * and the strips on the pages it opens cannot drift apart.
 */

const HINTS: Readonly<Record<string, string>> = {
  "/admin/animals": "Every animal on the place, in one list",
  "/admin/cattle": "Our herd: weights, breeding, calving, health, sales",
  "/admin/horses": "Pens, feeding and breeding",
  "/admin/chickens/flock": "The flock, eggs and the coop",
  "/admin/pets/dogs": "Dogs and their care",
  "/admin/pets/cats": "Cats and their care",
  "/admin/pets/reptiles": "Reptiles and their care",
  "/admin/feed": "What is on hand, what is fed, and hay deliveries",
  "/admin/pastures": "Pastures, pens and water",
  "/admin/map": "The place from above",
  "/admin/supplies": "Medicine, fencing and everything else on the shelf",
  "/admin/equipment": "Tractors, trailers and their upkeep",
  "/admin/garden/plantings": "What is planted and what to grow",
};

const GROUPS = [
  { label: "Our animals", from: "/admin/animals" },
  { label: "The farm", from: "/admin/feed" },
] as const;

/** One Phosphor icon per place, so the grid is scanned by shape before it is read. */
const ICONS: Readonly<Record<string, Icon>> = {
  "/admin/animals": PawPrint,
  "/admin/cattle": Cow,
  "/admin/horses": Horse,
  "/admin/chickens/flock": Egg,
  "/admin/pets/dogs": Dog,
  "/admin/pets/cats": Cat,
  "/admin/pets/reptiles": Bug,
  "/admin/feed": Grains,
  "/admin/pastures": Plant,
  "/admin/map": MapTrifold,
  "/admin/supplies": Package,
  "/admin/equipment": Tractor,
  "/admin/garden/plantings": PottedPlant,
};

function PlaceIcon({ href }: { readonly href: string }) {
  const Glyph = ICONS[href] ?? Circle;
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-density bg-raised text-action">
      <Glyph aria-hidden size={26} weight="duotone" />
    </span>
  );
}

export default function HomePage() {
  return (
    <PageBody>
      <PageHeader title="Home" />
      {GROUPS.map((group) => {
        const items = NAV.find((destination) => destination.href === group.from)?.sections ?? [];
        return (
          <section key={group.label} className="flex flex-col gap-3" aria-label={group.label}>
            <h2 className="gf-label">{group.label}</h2>
            {/* Tiles, two across a phone: thirteen places read as a map of the
                farm rather than a settings list. */}
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {items.map((item) => (
                <li key={item.href} className="flex">
                  <Link
                    href={item.href}
                    className="flex w-full flex-col gap-3 rounded-density border border-rule bg-panel p-3.5 shadow-card transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-0.5 hover:shadow-float focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action active:scale-[0.98]"
                  >
                    <PlaceIcon href={item.href} />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-heading text-lg font-semibold leading-tight text-ink">
                        {item.href === "/admin/animals" ? "All animals" : item.label}
                      </span>
                      {HINTS[item.href] === undefined ? null : (
                        <span className="text-sm leading-snug text-muted">{HINTS[item.href]}</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </PageBody>
  );
}
