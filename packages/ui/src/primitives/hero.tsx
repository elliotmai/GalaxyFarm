import type { ReactNode } from "react";

import type { StatusKind } from "./status-chip.js";

/**
 * The numbers a screen is about, and the things that need doing (redesign:
 * visual 6 and pain 1).
 *
 * Both are server-component friendly: no state, no effects, nothing read from
 * a device. `Meter` is in `widgets.tsx` and is reused as it is.
 */

export interface HeroStatProps {
  /** What the number counts, above it: "Head on the place". */
  readonly label: ReactNode;
  /** The number, large. Use `gf-numeric` formatting upstream (commas, tabular figures are applied here). */
  readonly value: ReactNode;
  /** One line under the number: "3 due this week". */
  readonly sub?: ReactNode;
  /** A trend line, a sparkline or a delta. Drawn under the sub line. */
  readonly trend?: ReactNode;
}

/**
 * The big number a page is about. The figure is `.gf-figure` (2.2em, tabular)
 * so it outranks the label above it on every surface, and the sub line says
 * what the number means in a sentence.
 */
export function HeroStat({ label, value, sub, trend }: HeroStatProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm text-muted">{label}</span>
      <span className="gf-figure text-ink">{value}</span>
      {sub === undefined ? null : <span className="text-sm text-muted">{sub}</span>}
      {trend === undefined ? null : <div className="mt-1">{trend}</div>}
    </div>
  );
}

export interface NeedRowProps {
  /** A Phosphor icon, drawn without a label: the title says what it is. */
  readonly icon: ReactNode;
  /** The status the row is in. Sets the icon tile's tint, and is never the only signal: the title says it too. */
  readonly kind?: StatusKind;
  readonly title: ReactNode;
  /** The detail: "Day 9 of 14, due Thursday". */
  readonly sub?: ReactNode;
  /** One button, on the right. A row with more than one action is two rows. */
  readonly action?: ReactNode;
  /** A shorter row for a list read on a phone: a small tile, and the detail held to two lines. */
  readonly dense?: boolean;
}

const TILE: Readonly<Record<StatusKind, string>> = {
  due: "bg-info-tint text-info",
  overdue: "bg-heat-tint text-heat",
  heat: "bg-heat-tint text-heat",
  withheld: "bg-warn-tint text-warn",
  done: "bg-ok-tint text-ok",
  info: "bg-info-tint text-info",
  danger: "bg-danger text-panel",
  neutral: "bg-raised text-ink",
};

/**
 * One thing that needs the reader: an icon tile, what it is, and the one
 * button that does it. The "Needs you" list on Today is a stack of these, and
 * a protocol step or a heat sheet reads the same way wherever it appears.
 */
export function NeedRow({
  icon,
  kind = "neutral",
  title,
  sub,
  action,
  dense = false,
}: NeedRowProps) {
  return (
    <div
      className={`flex min-w-0 items-center gap-3 border-b border-rule last:border-b-0 ${dense ? "py-2.5" : "py-3"}`}
    >
      <span
        aria-hidden
        className={`flex shrink-0 items-center justify-center rounded-density ${dense ? "h-8 w-8" : "h-11 w-11"} ${TILE[kind]}`}
      >
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-density font-semibold text-ink">{title}</span>
        {sub === undefined ? null : (
          <span className={`text-sm text-muted ${dense ? "line-clamp-2" : ""}`}>{sub}</span>
        )}
      </div>
      {action === undefined ? null : <div className="shrink-0">{action}</div>}
    </div>
  );
}
