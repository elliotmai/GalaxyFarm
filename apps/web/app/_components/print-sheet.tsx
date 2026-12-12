"use client";

import { useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

/**
 * A sheet printed from the app (design requirement X-R4, spec decision 96).
 *
 * One template: a head that says whose sheet it is and the few facts that
 * head it, whatever sections the caller puts under it, and a line at the foot
 * that says when it was made and how old the records behind it are. Paper
 * goes stale the moment it leaves the printer, so every sheet carries both
 * times (design requirements, "No signal").
 *
 * It prints through the browser, on the print stylesheet in `globals.css`:
 * `data-print="sheet"` takes the app off the page, starts each sheet on a page
 * of its own, and sets it in ink. On screen the same markup is the preview.
 *
 * His breeding sheet is the first and, until somebody asks for another, the
 * only one (AI-R17).
 */

export interface PrintSheetFact {
  readonly label: string;
  readonly value: string;
}

export interface PrintSheetProps {
  /** Whose sheet it is, largest on the page. */
  readonly title: string;
  /** What it belongs to: the group, the day. */
  readonly subtitle?: string | undefined;
  readonly facts?: readonly PrintSheetFact[];
  /** When it was made. Absent before the page has a clock (first render). */
  readonly madeAt: Date | undefined;
  /** When this device last heard from the server, if it has. */
  readonly syncedAt: Date | undefined;
  readonly children: ReactNode;
}

export function PrintSheet({
  title,
  subtitle,
  facts = [],
  madeAt,
  syncedAt,
  children,
}: PrintSheetProps) {
  return (
    <article
      data-print="sheet"
      className="gf-print-open flex flex-col gap-4 rounded-density border border-rule bg-panel p-4 sm:p-6"
    >
      <header className="flex flex-col gap-3 border-b-2 border-ink pb-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-ink">{title}</h2>
          {subtitle === undefined ? null : <p className="text-density text-ink">{subtitle}</p>}
        </div>
        {facts.length === 0 ? null : (
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {facts.map((fact) => (
              <div key={fact.label} className="flex flex-col">
                <dt className="text-sm text-muted">{fact.label}</dt>
                <dd className="font-semibold tabular-nums text-ink">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </header>

      {children}

      <footer className="text-sm text-muted">{sheetStamp(madeAt, syncedAt)}</footer>
    </article>
  );
}

const DAY_AND_TIME: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};

/**
 * The foot of a sheet: when it was made, and how old its records are.
 *
 * The sync time says its day only when that is not the day the sheet was
 * made, which is the case that matters: a sheet printed Saturday from a copy
 * last synced Thursday.
 */
export function sheetStamp(madeAt: Date | undefined, syncedAt: Date | undefined): string {
  if (madeAt === undefined) return "";
  const made = madeAt.toLocaleString("en-US", { ...DAY_AND_TIME, year: "numeric" });
  if (syncedAt === undefined) {
    return `Made ${made}, from the copy on this device. Not synced yet on this device.`;
  }
  const sameDay = madeAt.toDateString() === syncedAt.toDateString();
  const synced = sameDay
    ? syncedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : syncedAt.toLocaleString("en-US", DAY_AND_TIME);
  return `Made ${made}, from the copy on this device. Last synced ${synced}.`;
}

/**
 * The moment the sheet is dated: when the page mounts, and again the instant
 * somebody prints.
 *
 * Undefined on the first render, so the server's clock and the device's never
 * disagree in the markup. `beforeprint` fires for the browser's own Ctrl+P as
 * well as a Print button, and `flushSync` lands the new time before the
 * browser takes its snapshot of the page (see `usePrintedAt` in the care
 * guide's preview, where this was measured).
 */
export function useMadeAt(): Date | undefined {
  const [madeAt, setMadeAt] = useState<Date | undefined>(undefined);

  useEffect(() => {
    setMadeAt(new Date());
    const restamp = () => {
      flushSync(() => setMadeAt(new Date()));
    };
    window.addEventListener("beforeprint", restamp);
    return () => window.removeEventListener("beforeprint", restamp);
  }, []);

  return madeAt;
}
