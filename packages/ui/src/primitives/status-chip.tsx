import type { HTMLAttributes, ReactNode } from "react";
import {
  CheckCircle,
  Circle,
  Clock,
  Heart,
  Info,
  Prohibit,
  Warning,
  WarningCircle,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";

import { safetyScale } from "@galaxy-farm/config/tailwind";

/**
 * The one status chip (redesign: visual 3).
 *
 * Due, overdue, in heat, withheld, done: each is a word, an icon and a color,
 * in that order of importance. Color is the fastest of the three and the one
 * that fails first (a red-green difference is lost to a sixth of men, to a
 * photo, to sun on a screen), so it is never the only thing that carries the
 * meaning. The word is always rendered and the icon is always drawn; the color
 * is what the eye finds across a pen.
 *
 * Built beside `Pill` rather than as a variant of `Tone`, so `Tone` keeps its
 * meaning for everything that already uses it. A pill says what a record is;
 * a status chip says what it needs.
 *
 * The danger kind is the safety scale's level 5 fill and ink, not a new red:
 * "do not enter" reads the same on a pen board and on a chip about a cow.
 */

export type StatusKind =
  "due" | "overdue" | "heat" | "withheld" | "done" | "info" | "danger" | "neutral";

interface KindStyle {
  readonly label: string;
  readonly icon: Icon;
  readonly className: string;
  /** Set for the danger kind, which uses the safety scale's own fill. */
  readonly style?: { readonly backgroundColor: string; readonly color: string };
}

const KIND: Readonly<Record<StatusKind, KindStyle>> = {
  due: { label: "Due", icon: Clock, className: "bg-info-tint text-info" },
  overdue: { label: "Overdue", icon: WarningCircle, className: "bg-heat-tint text-heat" },
  heat: { label: "In heat", icon: Heart, className: "bg-heat-tint text-heat" },
  withheld: { label: "Withheld", icon: Prohibit, className: "bg-warn-tint text-warn" },
  done: { label: "Done", icon: CheckCircle, className: "bg-ok-tint text-ok" },
  info: { label: "Info", icon: Info, className: "bg-info-tint text-info" },
  danger: {
    label: "Do not enter",
    icon: Warning,
    className: "",
    style: { backgroundColor: safetyScale[5].color, color: safetyScale[5].ink },
  },
  neutral: { label: "Note", icon: Circle, className: "bg-raised text-ink" },
};

export interface StatusChipProps extends HTMLAttributes<HTMLSpanElement> {
  readonly kind: StatusKind;
  /** The word. Defaults to the kind's own ("Due", "In heat"); say something specific when it helps. */
  readonly label?: ReactNode;
}

export function StatusChip({ kind, label, className, ...rest }: StatusChipProps) {
  const style = KIND[kind];
  const Glyph = style.icon;
  return (
    <span
      data-status={kind}
      className={[
        "inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold leading-snug",
        style.className,
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={style.style}
      {...rest}
    >
      <Glyph aria-hidden size={16} weight="bold" className="shrink-0" />
      <span className="min-w-0">{label ?? style.label}</span>
    </span>
  );
}
