"use client";

import type { ReactNode } from "react";

import { PageBody, PageHeader } from "@galaxy-farm/ui";

import { AfterMount } from "@/lib/device-clock";

/**
 * The frame every one-setting page shares (`/admin/settings/<section>`).
 *
 * Drawn only after the device has mounted: the people, devices and
 * notifications it shows carry times that the server cannot format the way
 * the device does (see `AfterMount`). The way back to the index is the shared
 * way up (`‹ Settings`), not a link repeated here.
 */
export function SettingsFrame({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <AfterMount>
      <PageBody>
        <PageHeader title={title} />
        {/* A reading width: a farm name or an address box stretched across a
            laptop (1,060px) is hard to scan and looks unfinished (audit). */}
        <div className="flex max-w-3xl flex-col gap-density pt-density">{children}</div>
      </PageBody>
    </AfterMount>
  );
}
