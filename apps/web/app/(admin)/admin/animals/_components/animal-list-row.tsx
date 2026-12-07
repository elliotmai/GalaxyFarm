"use client";

import { Check } from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";

import { AnimalFace, Pill, SafetyBadge, TagMark, tickBoxClass } from "@galaxy-farm/ui";

import type { AnimalEntry } from "@/app/(admin)/admin/animals/_components/animal-entries";

/**
 * One row of the Animals list: the badge, the name, one muted line, at most
 * one chip — the herd row's anatomy, for every species.
 *
 * Two shapes. Browsing, the whole row is a link to the animal. Selecting, the
 * whole row is a checkbox, so there is never a link and a toggle fighting over
 * the same thumb.
 */

const ROW =
  "flex min-h-[66px] w-full min-w-0 items-center gap-3 py-2 pl-4 pr-3 text-left text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action";

export function AnimalListRow({
  entry,
  selecting,
  selected,
  onToggle,
}: {
  readonly entry: AnimalEntry;
  readonly selecting: boolean;
  readonly selected: boolean;
  readonly onToggle: () => void;
}) {
  const body = (
    <>
      {!selecting ? null : entry.selectable ? (
        <Tick on={selected} />
      ) : (
        <span aria-hidden="true" className="w-[26px] shrink-0" />
      )}
      {/* An animal gets her face, named first; a tag shows only if she has one. Flocks keep their headcount badge. */}
      {entry.selectable ? (
        <AnimalFace
          name={entry.title}
          coat={entry.coat}
          size="sm"
          {...(entry.tag === undefined ? {} : { tag: entry.tag })}
        />
      ) : (
        <TagMark tag={entry.badge} />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate font-semibold">{entry.title}</span>
        {entry.line === "" ? null : (
          <span className="truncate text-sm text-muted">{entry.line}</span>
        )}
      </span>
      {entry.flag === undefined ? null : (
        <span className="shrink-0">
          {entry.flag.kind === "safety" ? (
            <SafetyBadge level={entry.flag.level} size="compact" />
          ) : (
            <Pill tone={entry.flag.tone}>{entry.flag.label}</Pill>
          )}
        </span>
      )}
    </>
  );

  return (
    <li className={selected ? "bg-action/10" : "bg-panel"}>
      {selecting && !entry.selectable ? (
        // Shown, so the list does not jump when Select is pressed, but not a
        // control — see `selectable`.
        <div className={`${ROW} opacity-50`}>{body}</div>
      ) : selecting ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={entry.title}
          onClick={onToggle}
          className={`${ROW} hover:bg-canvas`}
        >
          {body}
        </button>
      ) : (
        <Link href={entry.href} className={`${ROW} hover:bg-canvas`}>
          {body}
        </Link>
      )}
    </li>
  );
}

/** The drawn checkbox. The row itself carries the checkbox role and state. */
function Tick({ on }: { readonly on: boolean }) {
  return (
    <span aria-hidden="true" className={tickBoxClass(on)}>
      {on ? <Check aria-hidden size={16} weight="bold" /> : null}
    </span>
  );
}
