import { RowList } from "@/app/(admin)/admin/horses/_components/list-row";
import { EmptyState, Section } from "@galaxy-farm/ui";
import { soundEggs, type EggLog } from "@galaxy-farm/module-poultry";

/**
 * What is in the basket, and when it came in (redesign: the eggs basket list).
 *
 * A giving or a sale is recorded as a count, with no link to the collection it
 * came from, so there is no honest per-batch remainder. The basket is therefore
 * one count, and the list under it is the collections, day by day, newest
 * first. Nothing here is estimated.
 */

/** Days shown before the list stops; the full history is on the Log tab. */
const DAYS_SHOWN = 14;

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function BasketPanel({
  logs,
  basket,
}: {
  readonly logs: readonly EggLog[];
  /** The count in the basket now, derived from the logs and the gone-out entries. */
  readonly basket: number;
}) {
  const byDay = new Map<string, { readonly date: Date; total: number; cracked: number }>();
  for (const log of logs) {
    const key = dayKey(log.collectedOn);
    const day = byDay.get(key) ?? { date: log.collectedOn, total: 0, cracked: 0 };
    day.total += log.total;
    // What stayed out of the basket (POULTRY-R2), said beside the day's count.
    day.cracked += log.total - soundEggs(log);
    byDay.set(key, day);
  }
  const days = [...byDay.values()].sort(
    (left, right) => right.date.getTime() - left.date.getTime(),
  );
  const shown = days.slice(0, DAYS_SHOWN);

  return (
    <Section title="In the basket">
      <p className="text-sm text-muted">
        {basket} egg{basket === 1 ? "" : "s"} now. An egg given or sold is not tied to the
        collection it came from, so the basket is one count, not a count per batch. Cracked eggs are
        left out of it.
      </p>
      {shown.length === 0 ? (
        <EmptyState
          title="No collections yet"
          detail="Count a basket on this tab and it is listed here by day."
        />
      ) : (
        <RowList label="Collected by day">
          {shown.map((day) => (
            <li
              key={dayKey(day.date)}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <span className="text-ink">
                {day.date.toLocaleDateString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </span>
              <span className="gf-numeric font-semibold text-ink">
                {day.total} egg{day.total === 1 ? "" : "s"}
                {day.cracked === 0 ? null : (
                  <span className="font-normal text-muted"> · {day.cracked} cracked</span>
                )}
              </span>
            </li>
          ))}
        </RowList>
      )}
      {days.length > DAYS_SHOWN ? (
        <p className="text-sm text-muted">
          Showing the last {DAYS_SHOWN} days of {days.length}. The full list is on the Log tab.
        </p>
      ) : null}
    </Section>
  );
}
