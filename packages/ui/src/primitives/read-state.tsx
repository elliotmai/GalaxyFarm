import type { ReactNode } from "react";

import { Skeleton } from "./skeleton.js";
import { Callout } from "./widgets.js";

/**
 * The four things a list read from the server can be (spec §8).
 *
 * A read that failed and a read that found nothing both arrive as zero rows,
 * and a screen that only looks at the rows says "Nobody but you" under "Could
 * not reach the database" with five people on file. So the state of the read
 * is passed in, and the empty state is drawn only for a read that worked:
 *
 * - `loading`: the shape of the list, at its size.
 * - `failed`: one sentence and the way to ask again. If the caller still holds
 *   the last list that loaded, it stays on screen under the sentence.
 * - empty: `ready` with nothing to show.
 * - `ready`: the list.
 */
export interface ReadStateProps {
  readonly state: "loading" | "failed" | "ready";
  /** What was being read, said after "Could not load": "the people list". */
  readonly what: string;
  /** No rows to draw. On a failed read, false means `children` is the last list that loaded. */
  readonly isEmpty: boolean;
  /** Drawn only after a read that worked and found nothing. */
  readonly empty?: ReactNode;
  /** The "Try again" control. The app supplies it: how a screen asks again is the app's to know. */
  readonly retry?: ReactNode;
  /** What is switched off until it loads: "Adding people is off until it loads." */
  readonly failedNote?: string;
  /** The list's own shape while it loads; three rows when not given. */
  readonly skeleton?: ReactNode;
  /** A line and a button, for a panel among others, where a filled callout would shout. */
  readonly compact?: boolean;
  /** Names the failure, so a control it switches off can point at the reason. */
  readonly id?: string;
  readonly children?: ReactNode;
}

export function ReadState({
  state,
  what,
  isEmpty,
  empty,
  retry,
  failedNote,
  skeleton,
  compact = false,
  id,
  children,
}: ReadStateProps) {
  if (state === "loading") {
    return (
      <div role="status" aria-busy="true" className="flex flex-col gap-2">
        <span className="sr-only">Loading {what}…</span>
        {skeleton ?? (
          <>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </>
        )}
      </div>
    );
  }

  if (state === "ready") return <>{isEmpty ? empty : children}</>;

  const title = isEmpty
    ? `Could not load ${what}`
    : `Could not refresh ${what}. This is what loaded last.`;
  return (
    <>
      <div id={id}>
        {compact ? (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 flex-1 text-density text-danger">{title}</p>
            {retry}
          </div>
        ) : (
          <Callout tone="danger" title={title} actions={retry}>
            {failedNote}
          </Callout>
        )}
      </div>
      {isEmpty ? null : children}
    </>
  );
}
