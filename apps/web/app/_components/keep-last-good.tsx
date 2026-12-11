"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";

import { Button } from "@galaxy-farm/ui";

import { SNAPSHOT_KEY_PREFIX } from "@/lib/open-snapshot";

/**
 * A page drawn on the server never trades what it loaded for an apology.
 *
 * The sitter's page (and any other page that reads on the server rather than
 * from the device) is redrawn whole on every refresh. When that read failed,
 * the redraw replaced a list of chores and three phone numbers with "could not
 * load", which is the one moment a guest most needs the numbers.
 *
 * So the last page that loaded is kept twice: in memory, where it stays fully
 * live through a failed refresh, and as HTML on the device, for a reload that
 * finds the server unable to answer. The stored copy is a picture to read and
 * to ring from; its boxes are switched off, because nothing behind it can save.
 *
 * Stored under the open-snapshot prefix, so signing out clears it with the
 * rest (`snapshotKeysIn`).
 */

export type LoadState =
  /** The read worked: show it and keep it. */
  | "ok"
  /** The read failed: show the last one that worked, if there is one. */
  | "failed"
  /** Nothing here should outlive the visit: drop the stored copy. */
  | "forget";

interface Kept {
  readonly at: number;
  readonly html: string;
}

const keptKey = (scope: string) => `${SNAPSHOT_KEY_PREFIX}kept:${scope}`;

function parseKept(raw: string | null): Kept | undefined {
  if (raw === null) return undefined;
  try {
    const value = JSON.parse(raw) as Partial<Kept> | null;
    return typeof value?.at === "number" && typeof value.html === "string"
      ? { at: value.at, html: value.html }
      : undefined;
  } catch {
    return undefined;
  }
}

/** "10:03 AM", or "Dec 9 at 10:03 AM" once it is another day's page. */
export function loadedWords(at: number, now: number, timeZone: string): string {
  const then = new Date(at);
  const day = (date: Date) => date.toLocaleDateString("en-US", { timeZone });
  const time = then.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
  if (day(then) === day(new Date(now))) return time;
  return `${then.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone })} at ${time}`;
}

const never = () => () => undefined;

/** Ask the server again, from anywhere on a page that failed to load. */
export function TryAgain({ className }: { readonly className?: string }) {
  const router = useRouter();
  const [trying, start] = useTransition();
  return (
    <Button
      busy={trying}
      onClick={() => start(() => router.refresh())}
      {...(className === undefined ? {} : { className })}
    >
      {trying ? "Trying…" : "Try again"}
    </Button>
  );
}

export function KeepLastGood({
  state,
  loadedAt,
  scope,
  timeZone,
  frozenNote,
  children,
}: {
  readonly state: LoadState;
  /** When the server drew `children`. */
  readonly loadedAt: Date;
  /** Whose copy this is: the surface and the signed-in person. */
  readonly scope: string;
  readonly timeZone: string;
  /** Said beside the stored copy, whose controls are off: "Ticking is off until it loads." */
  readonly frozenNote?: string;
  readonly children: ReactNode;
}) {
  const key = keptKey(scope);
  const at = loadedAt.getTime();
  // When this page was opened: near enough to "now" for "today or another day".
  const [opened] = useState(() => Date.now());
  const live = useRef<HTMLDivElement>(null);
  const frozen = useRef<HTMLDivElement>(null);

  // In memory: the last page that loaded, still live (its ticks still save).
  const [good, setGood] = useState<{ readonly children: ReactNode; readonly at: number }>();
  if (state === "ok" && good?.children !== children) setGood({ children, at });

  // On the device: read only when there is nothing in memory, after hydration,
  // so the server's markup and the first client render agree.
  const raw = useSyncExternalStore(
    never,
    () => (state === "failed" ? localStorage.getItem(key) : null),
    () => null,
  );
  const stored = good === undefined ? parseKept(raw) : undefined;

  useEffect(() => {
    try {
      if (state === "forget") localStorage.removeItem(key);
      if (state === "ok" && live.current !== null) {
        localStorage.setItem(key, JSON.stringify({ at, html: live.current.innerHTML }));
      }
    } catch {
      // Full or blocked storage: the copy in memory still covers a refresh.
    }
  }, [state, key, at, children]);

  // The stored copy cannot save anything, so nothing in it may look like it can.
  useEffect(() => {
    frozen.current
      ?.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input, button, select, textarea")
      .forEach((control) => {
        control.disabled = true;
      });
  }, [stored?.html]);

  const kept = state === "failed" ? (good ?? stored) : undefined;
  const showFrozen = kept !== undefined && good === undefined;

  // One shape whatever the state, so the live page keeps its place in the tree
  // (and a tick made a moment ago keeps its state) when a refresh fails.
  return (
    <>
      {kept === undefined ? null : (
        <div
          role="status"
          className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-4"
        >
          <p className="min-w-0 flex-1 text-sm text-muted">
            Could not {showFrozen ? "load" : "refresh"}. Showing what loaded at{" "}
            {loadedWords(kept.at, opened, timeZone)}.
            {showFrozen && frozenNote !== undefined ? ` ${frozenNote}` : ""}
          </p>
          <TryAgain />
        </div>
      )}
      {showFrozen ? (
        <div
          key="frozen"
          ref={frozen}
          className="contents"
          // Our own page, as this device last drew it: no input from anybody else.
          dangerouslySetInnerHTML={{ __html: stored?.html ?? "" }}
        />
      ) : (
        <div key="live" ref={live} className="contents">
          {state === "failed" && good !== undefined ? good.children : children}
        </div>
      )}
    </>
  );
}
