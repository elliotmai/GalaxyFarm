import Link from "next/link";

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

export default function HomePage() {
  return (
    <PageBody>
      <PageHeader title="Home" />
      {GROUPS.map((group) => {
        const items = NAV.find((destination) => destination.href === group.from)?.sections ?? [];
        return (
          <section key={group.label} className="flex flex-col gap-2" aria-label={group.label}>
            <h2 className="gf-label">{group.label}</h2>
            <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
              {items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="flex min-h-target items-center justify-between gap-3 px-density py-3 hover:bg-raised"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="text-density font-semibold text-ink">
                        {item.href === "/admin/animals" ? "All animals" : item.label}
                      </span>
                      {HINTS[item.href] === undefined ? null : (
                        <span className="text-sm text-muted">{HINTS[item.href]}</span>
                      )}
                    </span>
                    <span aria-hidden className="text-muted">
                      ›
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
