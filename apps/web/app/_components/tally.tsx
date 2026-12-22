import { CountPop } from "./count-pop";

/** Left and done in one line: the count still to do, how many are late, and a tile that fills as the day does. */
export function Tally({
  done,
  total,
  left,
  late,
}: {
  readonly done: number;
  readonly total: number;
  readonly left: number;
  readonly late: number;
}) {
  if (total === 0) return null;

  return (
    <div className="flex min-w-0 items-stretch gap-3">
      <p className="m-0 flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 rounded-density border border-rule bg-panel px-4 py-2">
        {left === 0 ? (
          <span className="font-heading text-2xl font-bold text-ink">All done</span>
        ) : (
          <span className="text-density text-ink">
            <CountPop
              value={left}
              className="font-heading text-3xl font-bold [font-variant-numeric:tabular-nums]"
            >
              {left}
            </CountPop>{" "}
            left
          </span>
        )}
        {late === 0 ? null : (
          <span className="text-density font-bold text-danger [font-variant-numeric:tabular-nums]">
            {late} late
          </span>
        )}
      </p>
      <div className="flex shrink-0 flex-col justify-center gap-1.5 rounded-density bg-action px-4 py-2 text-action-ink">
        <span data-done-count className="text-sm [font-variant-numeric:tabular-nums]">
          <CountPop value={done} className="font-heading text-2xl font-bold">
            {done}
          </CountPop>{" "}
          of {total} done
        </span>
        <div
          role="progressbar"
          aria-label="Jobs done today"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="h-1.5 overflow-hidden rounded-full bg-action-ink/25"
        >
          {/* Scaled, not resized: a transform does not lay the page out again. */}
          <div
            className="h-full w-full origin-left bg-action-ink transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: `scaleX(${done / total})` }}
          />
        </div>
      </div>
    </div>
  );
}
