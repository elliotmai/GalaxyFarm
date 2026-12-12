import Link from "next/link";

import { buttonClass } from "@galaxy-farm/ui";

const PAGES = [
  { href: "/breeder", label: "Breeding" },
  { href: "/breeder/groups", label: "Groups" },
  { href: "/breeder/office", label: "Office" },
] as const;

/**
 * The way between his pages (audit G4): last on the page, where his thumb is,
 * one tap to either of the other two. The page he is on is left out, as the
 * row on his breeding page leaves itself out. Addresses only, never a name.
 */
export function BreederPages({ here }: { readonly here: (typeof PAGES)[number]["href"] }) {
  return (
    <nav aria-label="Other pages" className="grid grid-cols-2 gap-2">
      {PAGES.filter((page) => page.href !== here).map((page) => (
        <Link
          key={page.href}
          href={page.href}
          className={buttonClass("secondary", { block: true })}
        >
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
