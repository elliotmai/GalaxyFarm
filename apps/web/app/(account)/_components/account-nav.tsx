"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The customer portal's pages, as one strip of tabs (spec §7).
 *
 * The pages that are built. Show calves is GLXY's programme (Eli,
 * 2026-12-01); invoices and forms wait, and a tab that opened a placeholder
 * would be a promise.
 * A horizontal scroller on a phone, so five tabs never widen the page past
 * the screen.
 */
const PAGES = [
  { href: "/account", label: "Home" },
  { href: "/account/animals", label: "My cattle" },
  { href: "/account/shows", label: "Show calves" },
  { href: "/account/requests", label: "Requests" },
  { href: "/account/profile", label: "Profile" },
] as const;

export function AccountNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Your account" className="-mx-2 -mb-px overflow-x-auto">
      <ul className="flex">
        {PAGES.map((page) => {
          const current =
            page.href === "/account"
              ? pathname === "/account"
              : pathname === page.href || pathname.startsWith(`${page.href}/`);

          return (
            <li key={page.href} className="shrink-0">
              <Link
                href={page.href}
                aria-current={current ? "page" : undefined}
                className={[
                  "inline-flex min-h-target items-center border-b-2 px-2 text-sm font-semibold",
                  current
                    ? "border-action text-ink"
                    : "border-transparent text-muted hover:text-ink",
                ].join(" ")}
              >
                {page.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
