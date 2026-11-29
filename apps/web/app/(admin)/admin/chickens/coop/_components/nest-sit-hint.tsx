"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { longSitsOn } from "@galaxy-farm/module-poultry";

import { parseCoop } from "@/app/(admin)/admin/chickens/coop/_components/use-coop";

/**
 * "4 long nest sits today", beside the egg count (spec §5.4 "Coop readers").
 *
 * A hint for the basket, never a number put into it: the readers see a hen
 * sit, not an egg. Read once when the form opens, and said only when the
 * readers are connected and saw something, so a farm without them sees
 * nothing new.
 */
export function NestSitHint() {
  const [sits, setSits] = useState<number | undefined>();

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const response = await fetch("/api/coop", { cache: "no-store" });
        if (!response.ok) return;
        const snapshot = parseCoop(await response.json());
        if (live && snapshot !== undefined) setSits(longSitsOn(snapshot.events, new Date()));
      } catch {
        // No readers, no signal: the form is the same without the hint.
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  if (sits === undefined || sits === 0) return null;
  return (
    <p className="text-sm text-muted">
      The coop readers saw {sits} long nest {sits === 1 ? "sit" : "sits"} today.{" "}
      <Link href="/admin/chickens/coop" className="text-action underline-offset-2 hover:underline">
        See who
      </Link>
    </p>
  );
}
