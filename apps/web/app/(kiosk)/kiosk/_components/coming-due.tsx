import { CalendarCheck, Syringe, ThermometerCold, Wrench } from "@phosphor-icons/react/dist/ssr";

import type { DueItem } from "@galaxy-farm/core";

import { dueLine } from "@/lib/due-list";

/**
 * The due list on the barn board (X-R2): service owed on a machine, papers
 * running out, withdrawals ending, the nitrogen check. The same list Today's
 * "Needs you" reads, so the tablet in the barn and the phone in the house
 * cannot disagree.
 *
 * Read-only. Each row leaves when the record behind it changes: the oil
 * change is logged, a new reading is entered. Nothing here is ticked.
 */

/** How many rows show before the rest are a count. The calendar board has them all. */
const ROWS = 5;

function glyph(item: DueItem) {
  if (item.kind === "tank_check" || item.kind === "tank_alert") return ThermometerCold;
  if (item.module === "equipment") return Wrench;
  return item.kind === "preg_check_due" ? CalendarCheck : Syringe;
}

export function ComingDue({
  title,
  items,
  alert = false,
}: {
  readonly title: string;
  readonly items: readonly DueItem[];
  /** The straws-at-risk kind: said in red, and never cut short. */
  readonly alert?: boolean;
}) {
  if (items.length === 0) return null;

  const shown = alert ? items : items.slice(0, ROWS);
  const more = items.length - shown.length;
  const heading = `kiosk-due-${alert ? "alerts" : "coming"}`;

  return (
    <section
      aria-labelledby={heading}
      className={`flex flex-col gap-2 border-t-4 bg-raised p-2 ${alert ? "border-danger" : "border-rule"}`}
    >
      <header className="flex items-baseline justify-between gap-2">
        <h2 id={heading} className={`text-lg ${alert ? "text-danger" : "text-ink"}`}>
          {title}
        </h2>
        <span className="text-base text-muted">{items.length}</span>
      </header>

      <ul className="flex flex-col gap-1">
        {shown.map((item) => {
          const Glyph = glyph(item);
          const red = alert || item.late;
          const line = dueLine(item);
          return (
            <li key={item.id} className="flex min-h-16 items-center gap-3 bg-panel px-3 py-2">
              <Glyph
                aria-hidden
                size={28}
                weight="regular"
                className={`shrink-0 ${red ? "text-danger" : "text-muted"}`}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-2xl font-medium leading-tight text-ink [overflow-wrap:anywhere]">
                  {item.title}
                </span>
                {line === "" ? null : (
                  <span
                    className={`text-base ${item.late && !alert ? "text-danger" : "text-muted"}`}
                  >
                    {line}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      {more <= 0 ? null : (
        <p className="px-1 text-base text-muted">{more} more on the Calendar board.</p>
      )}
    </section>
  );
}
