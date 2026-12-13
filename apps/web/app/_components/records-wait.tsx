"use client";

import { useSyncExternalStore } from "react";

import { Button, Callout, SkeletonRows } from "@galaxy-farm/ui";

import { readFailedSnapshot, subscribeReadFailed } from "@/lib/local/live-records";

/**
 * What a screen shows while it waits on the device: the space its rows will
 * take, or, if the device could not read them, that it could not and the one
 * thing to do about it (GARDEN-R24, audit 8c). Nothing is lost when a read
 * fails: the records are on the server too, and a reload reads them again.
 */
export function RecordsWait({ label, rows }: { readonly label?: string; readonly rows?: number }) {
  const failed = useSyncExternalStore(subscribeReadFailed, readFailedSnapshot, () => false);
  if (!failed) {
    return (
      <SkeletonRows
        {...(label === undefined ? {} : { label })}
        {...(rows === undefined ? {} : { rows })}
      />
    );
  }
  return (
    <Callout
      tone="danger"
      title="This device could not read its records"
      actions={
        <Button variant="primary" onClick={() => window.location.reload()}>
          Reload
        </Button>
      }
    >
      The farm&rsquo;s records are safe on the server. Reload to read them again.
    </Callout>
  );
}
