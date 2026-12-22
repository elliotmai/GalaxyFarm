import Link from "next/link";
import type { ReactNode } from "react";

import { buttonClass, Logomark } from "@galaxy-farm/ui";

/**
 * The frames every public page sits in (spec §7, §8).
 *
 * Two of them, because the front door has two kinds of page. The site pages —
 * the landing, the boarding inquiry — share the landing's header, so somebody
 * moving between them is plainly still on the same site. The account pages —
 * sign in, set a password — are one card on the canvas under the mark, the
 * shape every sign-in screen has, with nothing else to read.
 *
 * Both carry a 16px gutter on a phone and the admin's quiet look: a white
 * panel on the light canvas, a hairline rule, one navy action.
 */

/** The landing's header, shared so the site pages read as one site. */
export function SiteHeader({
  farmName,
  bare = false,
}: {
  readonly farmName: string;
  /** Just the farm's name: no link home and no sign-in, for a page people only come to use. */
  readonly bare?: boolean;
}) {
  if (bare) {
    return (
      <header className="border-b border-rule bg-panel">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-2.5 px-4 py-3 sm:px-6">
          <Logomark size="small" decorative />
          <span className="truncate font-heading text-lg font-semibold text-ink">{farmName}</span>
        </div>
      </header>
    );
  }
  return (
    <header className="border-b border-rule bg-panel">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex min-h-target min-w-0 items-center gap-2.5">
          <Logomark size="small" decorative />
          <span className="truncate font-heading text-lg font-semibold text-ink">{farmName}</span>
        </Link>
        {/* Through /login/continue: somebody already signed in goes straight to their own side. */}
        <Link
          href="/login/continue"
          prefetch={false}
          className={buttonClass("secondary", { className: "shrink-0" })}
        >
          Sign in
        </Link>
      </div>
    </header>
  );
}

/** A site page that is not the landing: the shared header over one column. */
export function SitePage({
  farmName,
  bare = false,
  children,
}: {
  readonly farmName: string;
  readonly bare?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen supports-[height:100dvh]:min-h-[100dvh] flex-col">
      <SiteHeader farmName={farmName} bare={bare} />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10 sm:px-6">
        {children}
      </main>
    </div>
  );
}

/**
 * Sign in, set a password: one card under the mark.
 *
 * The farm's name is the page's heading and links home — the one way off a
 * page somebody may have reached from an email with nothing else open.
 */
export function AuthShell({
  farmName,
  children,
  footer,
}: {
  readonly farmName: string;
  readonly children: ReactNode;
  /** One quiet line under the card. */
  readonly footer?: ReactNode;
}) {
  return (
    <main className="flex min-h-screen supports-[height:100dvh]:min-h-[100dvh] flex-col md:flex-row">
      {/* The brand iron, as the half of the page that says whose farm this is:
          a band across the top of a phone, the left half of a laptop. */}
      <div
        data-theme="flying-iron"
        className="relative flex flex-col items-center justify-end gap-3 overflow-hidden px-6 pb-14 pt-[calc(3rem+var(--safe-top))] text-center md:w-[44%] md:items-start md:justify-center md:px-14 md:pb-0 md:text-left"
      >
        <Link href="/" className="flex flex-col items-center gap-4 md:items-start">
          <Logomark size="large" decorative />
          <h1 className="text-ink md:text-5xl">{farmName}</h1>
        </Link>
        <span aria-hidden className="h-1 w-12 rounded-full bg-action" />
      </div>

      <div className="relative -mt-8 flex flex-1 flex-col items-center gap-6 px-4 pb-10 md:mt-0 md:justify-center md:py-10">
        <div className="flex w-full max-w-sm flex-col gap-4">{children}</div>

        {footer === undefined ? null : (
          <div className="max-w-sm text-center text-sm text-muted">{footer}</div>
        )}
      </div>
    </main>
  );
}
