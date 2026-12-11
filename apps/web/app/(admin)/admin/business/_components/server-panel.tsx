"use client";

import { Suspense, use, type ReactNode } from "react";

import { HeroStat, ReadState, Skeleton } from "@galaxy-farm/ui";

import { TryAgain } from "@/app/_components/keep-last-good";
import { useLastGood } from "@/lib/use-last-good";

/**
 * What only the server knows, drawn when it lands (audit A13).
 *
 * The page hands each read over as a promise that never rejects, so the rest
 * of Business is on screen without waiting on any of them. A panel holds its
 * place while its read is out, says "Could not load" with a way to ask again
 * when it fails, and never prints a sentence that is only true of a read that
 * worked ("No calves on the program", a zero).
 */
export type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };

/** One read: its value, or the last one that loaded while a refresh is failing. */
function Loaded<T>({
  read,
  children,
}: {
  readonly read: Promise<Read<T>>;
  readonly children: (value: T | undefined, failed: boolean) => ReactNode;
}) {
  const result = use(read);
  const kept = useLastGood(result, !result.ok);
  return <>{children(kept.ok ? kept.value : undefined, !result.ok)}</>;
}

export function ServerPanel<T>({
  read,
  what,
  reserve,
  children,
}: {
  readonly read: Promise<Read<T>>;
  /** Said after "Could not load": "the show string". */
  readonly what: string;
  /** The height the panel takes once loaded, as a class: "h-16". */
  readonly reserve: string;
  readonly children: (value: T) => ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <ReadState
          state="loading"
          what={what}
          isEmpty
          skeleton={<Skeleton className={`${reserve} w-full`} />}
        />
      }
    >
      <Loaded read={read}>
        {(value, failed) => (
          <ReadState
            compact
            state={failed ? "failed" : "ready"}
            what={what}
            retry={<TryAgain />}
            isEmpty={value === undefined}
          >
            {value === undefined ? null : children(value)}
          </ReadState>
        )}
      </Loaded>
    </Suspense>
  );
}

/** A headline number from the server. A read that failed shows a dash, never a zero. */
export function ServerStat<T>({
  read,
  label,
  sub,
  pick,
}: {
  readonly read: Promise<Read<T>>;
  readonly label: string;
  readonly sub: string;
  readonly pick: (value: T) => number;
}) {
  return (
    <Suspense fallback={<HeroStat label={label} value="–" sub="Loading…" />}>
      <Loaded read={read}>
        {(value, failed) => (
          <HeroStat
            label={label}
            value={value === undefined ? "–" : pick(value)}
            sub={failed ? (value === undefined ? "Could not load" : "Could not refresh") : sub}
          />
        )}
      </Loaded>
    </Suspense>
  );
}

/** Text that is better once a read lands and fine without it: the Tanks door's "2 running low". */
export function ServerHint<T>({
  read,
  fallback,
  pick,
}: {
  readonly read: Promise<Read<T>>;
  readonly fallback: string;
  readonly pick: (value: T) => string | undefined;
}) {
  return (
    <Suspense fallback={fallback}>
      <Loaded read={read}>
        {(value) => (value === undefined ? fallback : (pick(value) ?? fallback))}
      </Loaded>
    </Suspense>
  );
}
