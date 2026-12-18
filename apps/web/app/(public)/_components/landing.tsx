import { LANDING_DEFAULTS, type LandingText } from "@galaxy-farm/core";
import { buttonClass } from "@galaxy-farm/ui";
import { CheckCircle, Circle } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";

import { SiteHeader } from "@/app/(public)/_components/public-shell";

/**
 * The front door (spec §7, §8).
 *
 * Written for the people the boarding business will serve — somebody deciding
 * whether to send a show calf here — rather than for the family. §8 puts this
 * on Bluebonnet Linen for that reason: the dark theme is a working surface for
 * a barn at night, and a stranger's first impression of the place should be
 * daylight.
 *
 * **One call to action and one sign-in** (audit I4, I5). "Ask about breeding or
 * boarding" goes straight to sign-up, and "Sign in" in the header is for the
 * farm and for customers alike: sign-in sends each to their own side.
 *
 * Every claim here is deliberately about the operation rather than about
 * results. There are no client calves yet, and a landing page quoting a record
 * this farm has not set would be the one thing on it that a buyer could catch.
 */

/** The two things a customer comes for, breeding first: it is what most ask about. */
const SERVICES = [
  {
    title: "Breeding by A.I.",
    detail:
      "Bring your cows for a breeding group. The farm puts in the CIDRs, gives the Lutalyse, watches for heat and breeds each cow as she comes in. You can do the CIDRs and shots yourself, or have them bred at your place.",
  },
  {
    title: "Show calf boarding",
    detail:
      "Fed every day to a plan you can see, weighed on a schedule, and rinsed, tied and worked, with the week's work and photos written down.",
  },
];

/** The portal's own request steps (decision 60), drawn as a customer sees them part way. */
const TRACKER = [
  { label: "Asked", done: true },
  { label: "Farm got in touch", done: true },
  { label: "Added to a group", done: false },
];

export function Landing({
  farmName,
  businessName,
  landing,
}: {
  readonly farmName: string;
  readonly businessName?: string | undefined;
  readonly landing: LandingText;
}) {
  return (
    <div className="flex min-h-screen supports-[height:100dvh]:min-h-[100dvh] flex-col">
      <SiteHeader farmName={farmName} />

      <main className="flex flex-1 flex-col">
        <section className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-12 sm:px-6 sm:py-20">
          <p className="gf-label">{landing.region}</p>
          <h1 className="max-w-3xl text-4xl leading-tight text-ink sm:text-5xl">
            {landing.headline}
          </h1>
          <p className="max-w-2xl text-lg text-muted">
            {landing.summary}{" "}
            {businessName === undefined || businessName === ""
              ? LANDING_DEFAULTS.openingLine
              : `${businessName} is our show calf boarding and daily care program.`}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/signup" className={buttonClass("primary")}>
              Ask about breeding or boarding
            </Link>
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6">
          <ul className="grid gap-4 md:grid-cols-2">
            {SERVICES.map((service) => (
              <li
                key={service.title}
                className="flex flex-col gap-2 rounded-density border border-rule bg-panel p-5"
              >
                <h2 className="text-xl text-ink">{service.title}</h2>
                <p className="text-muted">{service.detail}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto grid w-full max-w-5xl gap-5 px-4 pb-12 sm:px-6 md:grid-cols-2 md:items-center">
          <div className="flex flex-col gap-2">
            <h2 className="text-ink">You see where things stand</h2>
            <p className="max-w-prose text-muted">
              Ask from your account and you see the farm&apos;s answer there. Once your cattle are
              here, each CIDR, shot, breeding and preg check shows up on the day it is done.
            </p>
          </div>
          {/* A picture of the portal's tracker, not a control: nothing here is pressed. */}
          <div
            role="img"
            aria-label="What you see in your account: asked, the farm got in touch, and next, added to a group."
            className="rounded-density border border-rule bg-panel p-5"
          >
            <p className="font-semibold text-ink">Breeding, 12 head</p>
            <ul className="mt-3 flex flex-col gap-2" aria-hidden>
              {TRACKER.map((step) => {
                const Glyph = step.done ? CheckCircle : Circle;
                return (
                  <li
                    key={step.label}
                    className={`flex items-center gap-2 text-sm ${step.done ? "font-semibold text-ink" : "text-muted"}`}
                  >
                    <Glyph
                      size={20}
                      weight={step.done ? "fill" : "regular"}
                      className={step.done ? "shrink-0 text-ok" : "shrink-0"}
                    />
                    {step.label}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/*
          `flex-1` on the closing section rather than on `main` alone. On a tall
          screen the leftover height has to land somewhere, and on `main` it
          landed *below* the last section's background — a band of bare canvas
          between a white panel and the footer that looked like a rendering
          fault. Here the slack is inside the section, so its background runs
          down to the footer however tall the window is.
        */}
        <section className="flex flex-1 flex-col border-t border-rule bg-panel">
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-12 sm:px-6">
            <h2 className="text-ink">Everything written down</h2>
            <p className="max-w-2xl text-muted">
              Every feeding, weight, treatment and working day is recorded as it happens — from a
              phone, in the barn, with or without signal. When your calf goes home you get the
              record, not a recollection.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-rule bg-panel">
        <div className="mx-auto w-full max-w-5xl px-4 py-4 text-sm text-muted sm:px-6">
          {farmName}, {landing.location}
        </div>
      </footer>
    </div>
  );
}
