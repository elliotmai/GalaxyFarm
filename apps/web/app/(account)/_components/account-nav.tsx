"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The customer portal's pages, as one row of five tabs (spec §7).
 *
 * Paperwork holds the forms, the invoices and the stored straws, so its tab
 * stays marked on those pages too. Show calves is not a tab: a customer with
 * a calf on the program reaches it from Home. Each tab is as wide as its word
 * and the spare room goes between them: five equal columns let "Paperwork"
 * run into its neighbors on a 360 px phone.
 */
const PAGES = [
  { href: "/account", label: "Home", within: [] },
  { href: "/account/animals", label: "My cattle", within: [] },
  { href: "/account/requests", label: "Requests", within: [] },
  {
    href: "/account/paperwork",
    label: "Paperwork",
    within: ["/account/forms", "/account/invoices"],
  },
  { href: "/account/profile", label: "Profile", within: [] },
] as const;

function isWithin(pathname: string, href: string): boolean {
  if (href === "/account") return pathname === "/account";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AccountNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Your account" className="-mx-2 -mb-px">
      <ul className="flex justify-between">
        {PAGES.map((page) => {
          const current =
            isWithin(pathname, page.href) || page.within.some((href) => isWithin(pathname, href));

          return (
            <li key={page.href}>
              <Link
                href={page.href}
                aria-current={current ? "page" : undefined}
                className={[
                  "flex min-h-target min-w-target items-center justify-center whitespace-nowrap border-b-2 px-1 text-sm font-semibold leading-tight",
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
