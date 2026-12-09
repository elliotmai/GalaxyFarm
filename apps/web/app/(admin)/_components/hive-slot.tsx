"use client";

import { useMounted } from "@/lib/device-clock";

/**
 * The place Hive's button goes, at the left of the bar (Hive's hive-chrome.js).
 *
 * Only rendered once the device has mounted. hive-chrome.js writes its button
 * into this span as soon as Hive answers, and that answer can land before React
 * has hydrated the page. A span the server drew empty would then hydrate with a
 * child React never rendered, which is React error #418 on the first admin
 * load after sign-in inside Hive. Mounting the span afterwards means React has
 * nothing in it to disagree with, and Hive fills it as it appears.
 */
export function HiveSlot() {
  return useMounted() ? <span data-hive-slot className="empty:hidden" /> : null;
}
