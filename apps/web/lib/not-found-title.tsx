"use client";

import { useEffect } from "react";

import { FALLBACK_FARM_NAME, type Ulid } from "@galaxy-farm/core";

import { useFarmName } from "@/lib/branding";

/**
 * The tab title of a page whose record is not on this device.
 *
 * The admin entity pages resolve their slug or id on the client (the herd, the
 * show string and the pets live in the device's store, §4.2), so the server
 * cannot know a record is missing and its `metadata.title` names the kind of
 * page, not the answer. This sets the title the reader can see, in the same
 * `… · farm name` shape the root layout's template gives every other page.
 */
export function NotFoundTitle({ propertyId }: { readonly propertyId: Ulid }) {
  const farm = useFarmName(
    propertyId,
    process.env.NEXT_PUBLIC_FARM_NAME ?? FALLBACK_FARM_NAME,
  );
  useEffect(() => {
    const previous = document.title;
    document.title = `Not found · ${farm}`;
    return () => {
      document.title = previous;
    };
  }, [farm]);
  return null;
}
