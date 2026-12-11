import Link from "next/link";

import { FALLBACK_FARM_NAME, type Role } from "@galaxy-farm/core";
import { buttonClass, Logomark } from "@galaxy-farm/ui";

import { currentActor } from "@/lib/auth";
import { homeSurfaceFor } from "@/lib/surface-access";

export const metadata = { title: "Page not found" };

/** The one button, worded for whoever is looking at it. */
const HOME_LABEL: Readonly<Record<Role, string>> = {
  owner: "Go to Today",
  member: "Go to Today",
  kiosk: "Go to the boards",
  customer: "Go to your account",
  housesitter: "Go to the care guide",
  breeder: "Go to the breeding page",
};

/**
 * Any address that is not a page.
 *
 * An installed phone app and a full-screen barn tablet have no address bar, so
 * the framework's bare "404" was a dead end. This says where you are and gives
 * one way out: the home of whoever is signed in, or the front page.
 */
export default async function NotFound() {
  // A page whose whole job is to be the way out must not fail on a bad session.
  const actor = await currentActor().catch(() => undefined);
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;

  return (
    <div data-surface="public" data-theme="flying-day">
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center gap-density px-6 text-center supports-[height:100dvh]:min-h-dvh">
        <Logomark size="large" decorative />
        <p className="gf-label">{farmName}</p>
        <h1 className="text-ink">That page is not here.</h1>
        <p className="text-density text-muted">
          The address may be mistyped, or the page may have moved.
        </p>
        <Link
          href={actor === undefined ? "/" : homeSurfaceFor(actor.role)}
          className={buttonClass("primary")}
        >
          {actor === undefined ? "Go to the front page" : HOME_LABEL[actor.role]}
        </Link>
      </main>
    </div>
  );
}
