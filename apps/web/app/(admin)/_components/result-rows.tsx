import Link from "next/link";

import { AnimalFace } from "@galaxy-farm/ui";

import type { SearchRow } from "@/app/(admin)/_components/search-rank";

/** One list of results: an animal's face and owner where there is one, a title and a line elsewhere. */
export function ResultRows({
  rows,
  onPick,
}: {
  readonly rows: readonly SearchRow[];
  readonly onPick: (row: SearchRow) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule">
      {rows.map((row) => (
        <li key={row.key}>
          <Link
            href={row.href}
            onClick={() => onPick(row)}
            className="flex min-h-target items-center gap-3 px-3 py-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action"
          >
            {row.face === undefined ? null : <AnimalFace {...row.face} size="sm" />}
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-density font-semibold text-ink">{row.title}</span>
              {row.line === "" ? null : (
                <span className="truncate text-sm text-muted">{row.line}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
