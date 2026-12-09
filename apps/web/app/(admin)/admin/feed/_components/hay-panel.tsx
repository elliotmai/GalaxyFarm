"use client";

import { Button, PlusIcon, StatusChip } from "@galaxy-farm/ui";
import type { HayProjection } from "@galaxy-farm/module-feed";
import type { Ulid } from "@galaxy-farm/core";

import { hayStatus, shownHay } from "@/lib/hay-projection";

import { formatDate, qty } from "./feed-format";

/**
 * The bale screen (feed §5.3): the hay in the shed, by kind and shape.
 *
 * It records nothing of its own. Adding bales is a purchase of a hay feed,
 * a recount is a correction, bales used are an extra — the same three entries
 * the shed already keeps — so the projection below and the shed's run-out
 * dates read one ledger. Each row says what it weighs when that is known,
 * and says so when it is not, rather than inventing a figure.
 */

const KIND_LABEL = { hay: "Hay", alfalfa: "Alfalfa" } as const;
const SHAPE_LABEL = { round: "Round bales", square: "Square bales" } as const;

export function HayPanel({
  projection,
  onAddBales,
  onCount,
  onUse,
  onAddFeed,
}: {
  readonly projection: HayProjection;
  /** A purchase of one hay feed, or the picker when none is given. */
  readonly onAddBales: (feedTypeId?: Ulid) => void;
  readonly onCount: (feedTypeId?: Ulid) => void;
  readonly onUse: (feedTypeId?: Ulid) => void;
  /** A hay feed has to exist before bales can be recorded against it. */
  readonly onAddFeed: () => void;
}) {
  const status = hayStatus(projection);
  const chipKind =
    status.level === "out"
      ? "overdue"
      : status.level === "low"
        ? "due"
        : status.level === "fine"
          ? "done"
          : "neutral";
  const hasHay = projection.lines.length > 0;

  return (
    <section aria-labelledby="hay-panel" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="hay-panel" className="gf-label">
          Hay and bales
        </h2>
        <StatusChip kind={chipKind} label={status.title} />
      </div>

      {status.line === "" ? null : <p className="text-sm text-muted">{status.line}</p>}
      {status.note === undefined ? null : (
        <p className="text-sm font-semibold text-danger">{status.note}</p>
      )}
      {projection.daysLeft === undefined || projection.runsOutOn === undefined ? null : (
        <p className="text-sm text-ink">
          About {projection.daysLeft} days at{" "}
          {projection.lines.some((line) => line.dailyBasis === "past-use")
            ? "the rate of past use"
            : "the plans' rate"}
          , runs out {formatDate(projection.runsOutOn)}.
        </p>
      )}

      {hasHay ? (
        <ul className="divide-y divide-rule rounded-density border border-rule bg-panel">
          {projection.lines.map((line) => {
            return (
              <li
                key={line.feedTypeId}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{line.name}</span>
                  <span className="block text-sm text-muted">
                    {KIND_LABEL[line.kind]} · {SHAPE_LABEL[line.shape]}
                    {line.poundsPerBale === undefined
                      ? " · no weight: enter lb each on a purchase"
                      : ` · about ${Math.round(line.poundsPerBale).toLocaleString("en-US")} lb each`}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums text-ink">
                      {qty(shownHay(line.bales))} bales
                    </span>
                    {line.poundsOnHand === undefined ? null : (
                      <span className="block text-sm tabular-nums text-muted">
                        {Math.round(shownHay(line.poundsOnHand)).toLocaleString("en-US")} lb
                      </span>
                    )}
                  </span>
                  <Button aria-haspopup="dialog" onClick={() => onAddBales(line.feedTypeId)}>
                    <PlusIcon />
                    Add
                  </Button>
                  <Button aria-haspopup="dialog" onClick={() => onCount(line.feedTypeId)}>
                    Adjust
                  </Button>
                  <Button aria-haspopup="dialog" onClick={() => onUse(line.feedTypeId)}>
                    Used
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-muted">
            No bales on file. Add a hay feed, then record the bales as they come in.
          </p>
          <Button variant="primary" aria-haspopup="dialog" onClick={onAddFeed}>
            <PlusIcon />
            Add hay
          </Button>
        </div>
      )}

      {projection.unplanned.length === 0 ? null : (
        <p className="text-sm text-muted">
          {projection.unplanned.length} animal{projection.unplanned.length === 1 ? "" : "s"} on the
          place {projection.unplanned.length === 1 ? "is" : "are"} on no hay plan, so their hay is
          not counted down.
        </p>
      )}
    </section>
  );
}
