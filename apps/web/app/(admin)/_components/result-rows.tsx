import Link from "next/link";

import { AnimalFace } from "@galaxy-farm/ui";

import type { SearchRow } from "@/app/(admin)/_components/search-rank";

/**
 * One list of results: an animal's face and owner where there is one, a title
 * and a line elsewhere.
 *
 * With `option` the rows are the options of the search field's listbox (the
 * arrow keys walk them, audit J7), so they are not list items: a listbox may
 * only hold options and groups.
 */
export function ResultRows({
  rows,
  onPick,
  option,
}: {
  readonly rows: readonly SearchRow[];
  readonly onPick: (row: SearchRow) => void;
  /** The element id of a row and whether the arrow keys are on it. */
  readonly option?:
    ((row: SearchRow) => { readonly id: string; readonly selected: boolean }) | undefined;
}) {
  const frame =
    "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule";
  const link = (row: SearchRow) => {
    const as = option?.(row);
    return (
      <Link
        key={row.key}
        {...(as === undefined ? {} : { id: as.id, role: "option", "aria-selected": as.selected })}
        href={row.href}
        onClick={() => onPick(row)}
        className={`flex min-h-target items-center gap-3 px-3 py-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action ${
          as?.selected === true ? "bg-raised" : ""
        }`}
      >
        {row.face === undefined ? null : <AnimalFace {...row.face} size="sm" />}
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-density font-semibold text-ink">{row.title}</span>
          {row.line === "" ? null : <span className="truncate text-sm text-muted">{row.line}</span>}
        </span>
      </Link>
    );
  };
  if (option !== undefined) return <div className={frame}>{rows.map(link)}</div>;
  return (
    <ul className={frame}>
      {rows.map((row) => (
        <li key={row.key}>{link(row)}</li>
      ))}
    </ul>
  );
}
