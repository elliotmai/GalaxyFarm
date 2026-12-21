"use client";

import { Button } from "@galaxy-farm/ui";

import { MAX_HALF_DOZENS, dozensLabel } from "@/lib/egg-orders";

/**
 * How many eggs, as +6 and +12 buttons like the egg board's quick add (Eli,
 * 2026-12-21). Orders come in half dozens, so there is no +1. The count is
 * kept in half dozens: this takes and hands back that number.
 */
export function EggStepper({
  halfDozens,
  onChange,
  error,
}: {
  readonly halfDozens: number;
  readonly onChange: (halfDozens: number) => void;
  readonly error?: string | undefined;
}) {
  const set = (next: number) => onChange(Math.min(MAX_HALF_DOZENS, Math.max(0, next)));
  const full = halfDozens >= MAX_HALF_DOZENS;
  return (
    <div className="flex flex-col gap-2" role="group" aria-label="How many eggs">
      <p className="text-sm font-medium text-ink">How many?</p>
      <p
        className="flex items-baseline gap-2 rounded-density border border-rule bg-panel px-3 py-2"
        role="status"
        aria-live="polite"
      >
        <span className="font-heading text-3xl font-semibold tabular-nums text-ink">
          {halfDozens * 6}
        </span>
        <span className="text-ink">eggs</span>
        <span className="ml-auto text-sm text-muted">
          {halfDozens === 0 ? "" : dozensLabel(halfDozens).toLowerCase()}
        </span>
      </p>
      <div className="grid grid-cols-3 gap-2">
        <Button
          onClick={() => set(halfDozens - 1)}
          disabled={halfDozens === 0}
          why="Nothing to take off yet"
          aria-label="Take a half dozen off"
          className="h-12 text-lg font-semibold"
        >
          −6
        </Button>
        <Button
          variant="primary"
          onClick={() => set(halfDozens + 1)}
          disabled={full}
          why="That is the most one order can ask for"
          aria-label="Add a half dozen"
          className="h-12 text-lg font-semibold"
        >
          +6
        </Button>
        <Button
          variant="primary"
          onClick={() => set(halfDozens + 2)}
          disabled={halfDozens + 2 > MAX_HALF_DOZENS}
          why="That is the most one order can ask for"
          aria-label="Add a dozen"
          className="h-12 text-lg font-semibold"
        >
          +12
        </Button>
      </div>
      <div className="flex justify-end">
        <Button
          variant="ghost"
          onClick={() => set(0)}
          disabled={halfDozens === 0}
          why="Nothing counted yet"
        >
          Start over
        </Button>
      </div>
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
