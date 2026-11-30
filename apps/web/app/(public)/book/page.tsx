import Link from "next/link";

import { FALLBACK_FARM_NAME } from "@galaxy-farm/core";
import { buttonClass } from "@galaxy-farm/ui";

import { SitePage } from "@/app/(public)/_components/public-shell";

export const metadata = { title: "Ask about service" };

/**
 * Where the landing's "Ask about boarding" goes (spec §7). Requests are made
 * from an account, so the farm knows who is asking and the answer has
 * somewhere to land: this page says so and points at the two doors.
 */
export default function BookPage() {
  const farmName = process.env["NEXT_PUBLIC_FARM_NAME"] ?? FALLBACK_FARM_NAME;

  return (
    <SitePage farmName={farmName}>
      <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-12 sm:px-6">
        <h1 className="text-ink">Ask about breeding or boarding</h1>
        <p className="text-lg text-muted">
          Make an account and send your request from it. You will see the farm&apos;s answer there,
          and once your cattle are here you can follow their CIDRs, Lutalyse, breeding and preg
          checks.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/signup" className={buttonClass("primary")}>
            Make an account
          </Link>
          <Link href="/login?next=/account/requests/new" className={buttonClass("secondary")}>
            I have an account
          </Link>
        </div>
      </section>
    </SitePage>
  );
}
