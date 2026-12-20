"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, buttonClass } from "@galaxy-farm/ui";

import { offlineHome, type WayHome } from "@/lib/offline-home";

/** The page's one button (audit J4): the right home for whoever landed here. */
export function WayHomeButton() {
  // The page is one static file for every address, so the address is read
  // after it loads. Until then it offers the front page, which is never wrong.
  const [way, setWay] = useState<WayHome | undefined>({ href: "/", label: "Go to the front page" });
  useEffect(() => setWay(offlineHome(window.location.pathname)), []);

  if (way === undefined) {
    return (
      <Button variant="primary" onClick={() => window.location.reload()}>
        Try again
      </Button>
    );
  }
  // `prefetch={false}`: there is nothing to prefetch with. The network is
  // down, which is why this page is on screen.
  return (
    <Link className={buttonClass("primary")} href={way.href} prefetch={false}>
      {way.label}
    </Link>
  );
}
