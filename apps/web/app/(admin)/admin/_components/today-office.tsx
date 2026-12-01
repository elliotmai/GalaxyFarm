"use client";

import { CaretRight } from "@phosphor-icons/react/dist/ssr";

import { Suspense, use } from "react";

import { OfficeBoard } from "@/app/_components/office-board";
import type { OfficeNote } from "@/lib/office-store";

export interface OfficeNotes {
  readonly notes: readonly OfficeNote[];
  readonly unavailable: boolean;
}

/**
 * The office whiteboard on Today (spec §5.2): the same board Dad writes on
 * from the office tablet, so a note put up there is seen at the house without
 * a trip to the ZNT page. Open when it leads Today or something is pinned;
 * otherwise folded to one line that says how much is up.
 */
export function TodayOffice({
  notes,
  open,
}: {
  readonly notes: Promise<OfficeNotes>;
  readonly open: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <Board notes={notes} open={open} />
    </Suspense>
  );
}

function Board({ notes, open }: { readonly notes: Promise<OfficeNotes>; readonly open: boolean }) {
  const board = use(notes);
  const pinned = board.notes.some((note) => note.pinned);
  return (
    <details
      open={open || pinned}
      className="group rounded-density border border-rule bg-panel p-density [&_summary::-webkit-details-marker]:hidden"
    >
      <summary className="flex min-h-target cursor-pointer list-none items-center justify-between gap-3 text-density font-semibold text-ink">
        <span className="flex items-center gap-2">
          <CaretRight
            aria-hidden
            size={16}
            weight="bold"
            className="text-muted transition-transform group-open:rotate-90"
          />
          Office board
        </span>
        <span className="text-sm font-normal text-muted">
          {board.unavailable
            ? "Could not be read"
            : board.notes.length === 0
              ? "Nothing up"
              : `${board.notes.length} up`}
        </span>
      </summary>
      <div className="pt-3">
        <OfficeBoard notes={board.notes} unavailable={board.unavailable} titled={false} />
      </div>
    </details>
  );
}
