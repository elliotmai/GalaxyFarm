"use client";

import { Button, Modal } from "@galaxy-farm/ui";
import {
  henHistory,
  isLongSit,
  visitMinutes,
  type CoopEvent,
  type HenNow,
} from "@galaxy-farm/module-poultry";

import {
  clock,
  dayTitle,
  minutesWords,
  readerName,
  whereWords,
} from "@/app/(admin)/admin/chickens/coop/_components/coop-format";

/**
 * One hen's week, from the readers: a day at a time, each visit on a line.
 *
 * Opened from her row. The tag is the only thing about her that is editable
 * here, because it is the only thing about her this record holds.
 */
export function HenSheet({
  hen,
  events,
  now,
  canEdit,
  onEdit,
  onClose,
}: {
  readonly hen: HenNow;
  readonly events: readonly CoopEvent[];
  readonly now: Date;
  readonly canEdit: boolean;
  readonly onEdit: () => void;
  readonly onClose: () => void;
}) {
  const days = henHistory(hen.tag.tag, events);
  const where =
    hen.where.state === "nest"
      ? `On ${readerName(hen.where.reader)} since ${clock(hen.where.since)}`
      : hen.where.state === "unknown"
        ? "Not placed yet: no nest read to go from"
        : `${whereWords(hen.where)} since ${clock(hen.where.since)}`;

  return (
    <Modal
      title={hen.name}
      description={where}
      placement="side"
      onClose={onClose}
      footer={
        canEdit ? (
          <Button variant="secondary" onClick={onEdit}>
            Edit tag
          </Button>
        ) : undefined
      }
    >
      {days.length === 0 ? (
        <p className="text-sm text-muted">No reader has seen her in the last week.</p>
      ) : (
        <div className="flex flex-col gap-5">
          {days.map((day) => (
            <section key={day.day} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-density font-semibold text-ink">{dayTitle(day.day, now)}</h3>
                <span className="text-sm text-muted">
                  {[
                    `${minutesWords(day.nestMinutes)} on nests`,
                    day.longSits > 0
                      ? `${day.longSits} long ${day.longSits === 1 ? "sit" : "sits"}`
                      : undefined,
                    day.doorPasses > 0
                      ? `${day.doorPasses} door ${day.doorPasses === 1 ? "pass" : "passes"}`
                      : undefined,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </div>
              <ol className="flex flex-col gap-1 border-l-2 border-rule pl-3">
                {day.visits.map((visit) => (
                  <li key={visit.id} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className={isLongSit(visit) ? "font-semibold text-ink" : "text-ink"}>
                      {visit.role === "door"
                        ? "Through the door"
                        : `${readerName(visit.reader)}, ${minutesWords(visitMinutes(visit))}`}
                    </span>
                    <time
                      className="gf-numeric shrink-0 text-muted"
                      dateTime={visit.firstAt.toISOString()}
                    >
                      {clock(visit.firstAt)}
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          ))}
          <p className="text-sm text-muted">
            A long sit is fifteen minutes or more on a nest, usually an egg. A broody hen sits for
            hours and lays nothing, so count the basket, not the sits.
          </p>
        </div>
      )}
    </Modal>
  );
}
