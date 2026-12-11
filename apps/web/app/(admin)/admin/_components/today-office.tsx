"use client";

import { CaretRight } from "@phosphor-icons/react/dist/ssr";

import { Suspense, use } from "react";

import { OfficeBoard } from "@/app/_components/office-board";
import type { OfficeNote } from "@/lib/office-store";

export interface OfficeNotes {
  readonly notes: readonly OfficeNote[];
  readonly unavailable: boolean;
  /** The farm's zone, so note times read the same on the server and the device. */
  readonly timeZone?: string | undefined;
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
    <Suspense fallback={<OfficeBoardSlot />}>
      <Board notes={notes} open={open} />
    </Suspense>
  );
}

/**
 * The space the office board takes while its notes are still being read.
 *
 * Today draws before the server's answer can land (its grace is a fraction of a
 * second), so the board arrives after the rest of the page is on screen. A null
 * fallback meant that arrival inserted a panel above the pen board and pushed
 * everything under it down: the layout shift Today's QA kept measuring. This is
 * the folded board's own frame and summary row, at the same height, so the
 * real board takes its place without moving anything. Decorative only: the
 * reader is told by the page's busy state, not by this.
 */
function OfficeBoardSlot() {
  return (
    <div
      aria-hidden="true"
      data-office-slot=""
      className="rounded-density border border-rule bg-panel p-density look-sheet look-fold-sheet"
    >
      <div className="flex min-h-target items-center text-density font-semibold text-ink look-sec look-sec-fold">
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-4" />
          Office board
        </span>
      </div>
    </div>
  );
}

function Board({ notes, open }: { readonly notes: Promise<OfficeNotes>; readonly open: boolean }) {
  const board = use(notes);
  const pinned = board.notes.some((note) => note.pinned);
  return (
    <details
      open={open || pinned}
      className="group rounded-density border border-rule bg-panel p-density [&_summary::-webkit-details-marker]:hidden look-sheet look-fold-sheet"
    >
      <summary className="flex min-h-target cursor-pointer list-none items-center justify-between gap-3 text-density font-semibold text-ink look-sec look-sec-fold">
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
        <OfficeBoard
          notes={board.notes}
          unavailable={board.unavailable}
          titled={false}
          timeZone={board.timeZone}
        />
      </div>
    </details>
  );
}
