"use client";

import Link from "next/link";
import { Check } from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import { useId, useState, type ReactNode } from "react";

import { NeedRow, type StatusKind } from "@galaxy-farm/ui";

/**
 * The "Needs you" list on the Today screen (audit pain 1).
 *
 * One ordered list of what is owed: heats to breed, protocol steps, customer
 * requests, medicine, changes not sent, calving, weaning, overdue chores. A
 * row exists only when something is owed. Each row carries its own action
 * (a link, or a button that opens the detail in place), so the reader never
 * has to find the screen the thing lives on. When nothing is owed the list is
 * replaced by one small line.
 */

export interface Need {
  readonly key: string;
  /** The status the row is in: its icon tile and the chip-like tint. The title says it too. */
  readonly kind: StatusKind;
  readonly icon: Icon;
  readonly title: string;
  /** One line of facts. Not a sentence about why. */
  readonly line: string;
  /** The verb on the row's button. Left out when the row has nothing to press (a change waiting for signal). */
  readonly action?: string;
  /** What a screen reader hears for the button, when several rows share a verb ("Done: Feed the cats"). */
  readonly actionLabel?: string;
  /** Where the row goes, for a need dealt with on another screen. */
  readonly href?: string;
  /** Runs when the button is pressed, for a need dealt with right here. */
  readonly onAct?: () => void;
  /** What the button opens in place, for a need with a panel to read. */
  readonly detail?: ReactNode;
}

/** The row's one button. A link when it leaves the page; a button otherwise. */
const ACTION =
  "look-btn inline-flex min-h-target shrink-0 items-center whitespace-nowrap rounded-density bg-action px-3.5 text-sm font-semibold text-action-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

function NeedItem({ need }: { readonly need: Need }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const Glyph = need.icon;

  const label = need.action;
  const action =
    label === undefined ? undefined : need.href !== undefined ? (
      <Link href={need.href} className={ACTION} aria-label={need.actionLabel}>
        {label}
      </Link>
    ) : need.detail !== undefined ? (
      <button
        type="button"
        className={ACTION}
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((was) => !was)}
      >
        {label}
      </button>
    ) : need.onAct !== undefined ? (
      <button type="button" className={ACTION} aria-label={need.actionLabel} onClick={need.onAct}>
        {label}
      </button>
    ) : undefined;

  return (
    <li>
      <NeedRow
        icon={<Glyph aria-hidden size={22} weight="regular" />}
        kind={need.kind}
        title={need.title}
        sub={need.line === "" ? undefined : need.line}
        action={action}
      />
      {open && need.detail !== undefined ? (
        <div id={panel} className="border-t border-rule py-density">
          {need.detail}
        </div>
      ) : null}
    </li>
  );
}

/** The one small line that stands in for the list when nothing is owed. */
export function AllClear({ children }: { readonly children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm text-muted">
      <Check aria-hidden size={16} weight="bold" className="shrink-0 text-ok" />
      <span>{children}</span>
    </p>
  );
}

export function NeedsYou({ needs }: { readonly needs: readonly Need[] }) {
  return (
    <section aria-labelledby="today-needs" className="flex min-w-0 flex-col gap-2">
      <h2 id="today-needs" className="gf-label look-sec">
        Needs you · {needs.length}
      </h2>
      <ul
        className={`rounded-density border border-rule bg-panel px-4 look-sheet look-needs${needs.some((need) => need.kind === "overdue") ? " is-overdue" : ""}`}
      >
        {needs.map((need) => (
          <NeedItem key={need.key} need={need} />
        ))}
      </ul>
    </section>
  );
}
