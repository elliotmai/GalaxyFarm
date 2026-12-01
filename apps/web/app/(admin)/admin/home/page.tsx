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

/**
 * One small drawing per place, so the grid is scanned by shape before it is
 * read. Drawn on a 24 grid with a 2px stroke, in the brand navy on a paper
 * tile.
 */
const ICONS: Readonly<Record<string, string>> = {
  "/admin/animals": "M4 6h16M4 12h16M4 18h10",
  "/admin/cattle":
    "M5 7c-1.5 0-2.5-1-3-2.5C3.5 5 5 5 6 5.5M19 7c1.5 0 2.5-1 3-2.5C20.5 5 19 5 18 5.5M7 6h10l1 6-2 6H8l-2-6 1-6zM10 15h.01M14 15h.01",
  "/admin/horses": "M8 20l1-7-4-2 3-7 6 1 4 5-2 2-3-2v10",
  "/admin/chickens/flock":
    "M7 20h9a5 5 0 0 0 5-5c0-3-2-5-4-6l-1-4-3 1-2 3a6 6 0 0 0-4 11zM10 20v2M14 20v2",
  "/admin/pets/dogs": "M5 9l2-5 3 3h4l3-3 2 5v5a7 7 0 0 1-14 0V9zM10 13h.01M14 13h.01M11 17h2",
  "/admin/pets/cats": "M5 20V8l3-4 2 4h4l2-4 3 4v12zM10 13h.01M14 13h.01",
  "/admin/pets/reptiles": "M4 15c3 0 4-6 8-6s5 4 8 4M8 13l-2 4M15 11l2 4M20 13c1 0 2 1 2 2",
  "/admin/feed": "M4 9h16v10H4zM4 13h16M9 9v10M15 9v10M6 9l2-4h8l2 4",
  "/admin/pastures":
    "M3 18c3-2 6-2 9 0s6 2 9 0M12 3v9M12 6c-2 0-3 1-3 3 2 0 3-1 3-3zm0 0c2 0 3 1 3 3-2 0-3-1-3-3z",
  "/admin/map": "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14",
  "/admin/supplies": "M4 8l8-4 8 4v8l-8 4-8-4V8zM4 8l8 4 8-4M12 12v8",
  "/admin/equipment":
    "M3 17a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM14 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0zM6 14V8h6l2 6M12 8V5h3v9",
  "/admin/garden/plantings":
    "M12 21v-9M12 12c0-4 3-7 7-7 0 4-3 7-7 7zm0 0c0-3-2-5-5-5 0 3 2 5 5 5zM6 21h12",
};

function PlaceIcon({ href }: { readonly href: string }) {
  const d = ICONS[href];
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-density bg-raised text-action">
      <svg
        aria-hidden
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {d === undefined ? <circle cx="12" cy="12" r="6" /> : <path d={d} />}
      </svg>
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
