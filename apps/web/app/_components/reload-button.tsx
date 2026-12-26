"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@galaxy-farm/ui";

/** How long the button stays busy before it gives up and can be tapped again. */
export const RELOAD_BUSY_MS = 6000;

/**
 * A Reload button that answers the tap.
 *
 * It says "Reloading…" and turns itself off for the first tap, so a slow
 * reload is not met with fifteen more. It never stays off: if the page has not
 * gone away after `RELOAD_BUSY_MS`, the button is back and can be tried again.
 *
 * Each place passes its own `label`, so usage numbers can tell which Reload a
 * person was looking at.
 */
export function ReloadButton({
  label,
  onReload,
}: {
  readonly label: string;
  readonly onReload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <Button
      variant="primary"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setBusy(false), RELOAD_BUSY_MS);
        onReload();
      }}
    >
      {busy ? "Reloading…" : label}
    </Button>
  );
}
