import { CaretLeft } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import type { ReactNode } from "react";

import { KioskWeather } from "@/app/(kiosk)/kiosk/_components/kiosk-weather";

/**
 * The top of every barn board.
 *
 * Its own header rather than `PageHeader`, for two reasons that are both
 * about the distance it is read from. The way back to the boards is a 64px
 * square a gloved thumb can find, not a small eyebrow link — and `PageHeader`
 * hides its eyebrow on a phone, which is exactly where an owner opening a
 * board as themselves would lose the way out. And the one line under the
 * title is a fact ("Wed 28 Oct", "9 pens"), never an instruction: a board
 * that has to explain itself is read once and then skimmed past forever.
 */
export function KioskHeader({
  title,
  fact,
  back = true,
  backTo = "/kiosk",
  actions,
}: {
  readonly title: string;
  /** One short fact under the title. Not a sentence. */
  readonly fact?: ReactNode;
  /** Off for the picker itself, which is where back would go. */
  readonly back?: boolean;
  /** Where back goes, when a board was opened from another one. */
  readonly backTo?: string;
  readonly actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-density gap-y-2">
      {back ? <KioskBackLink href={backTo} /> : null}
      {/* One row: the board's name with its fact beside it, then the time and
          the weather (audit E4). The basis is what sends the clock to a line
          of its own on a phone instead of over the title. */}
      <div className="flex min-w-0 flex-[1_1_16rem] flex-wrap items-baseline gap-x-3">
        <h1 className="text-ink">{title}</h1>
        {fact === undefined ? null : <p className="text-density text-muted">{fact}</p>}
      </div>
      {actions === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
      {/* On every board, always: the time, and what it is doing outside. */}
      <KioskWeather />
    </header>
  );
}

/**
 * The way back to the picker: a 64px square a gloved thumb can find.
 *
 * `prefetch`, because the picker is the one screen every board goes back to
 * and the barn is the place most likely to be out of signal.
 */
export function KioskBackLink({ href = "/kiosk" }: { readonly href?: string } = {}) {
  return (
    <Link
      href={href}
      prefetch
      aria-label={href === "/kiosk" ? "All boards" : "Back"}
      className="gf-kiosk-back inline-flex min-h-16 min-w-16 shrink-0 items-center justify-center self-start rounded-density border border-rule bg-panel text-ink hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      <CaretLeft aria-hidden size={28} weight="bold" />
    </Link>
  );
}

/** "Wed 28 Oct" — the fact under a board's title when the day is the point. */
export function kioskDate(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
}

/**
 * What a board shows in place of its empty state until this screen has
 * finished a pull: a screen paired a minute ago holds nothing, and "Nothing on
 * today's list" was a false statement about a farm with ten chores (audit E3).
 */
export function KioskFetching({ what = "today's list" }: { readonly what?: string }) {
  return (
    <div role="status" className="flex flex-col gap-2 text-density text-muted">
      <p>Getting {what} from the farm…</p>
      <progress aria-label={`Getting ${what}`} className="h-2 w-full" />
    </div>
  );
}

/** The quiet line a board shows instead of a box when there is nothing to show. */
export function KioskQuiet({ children }: { readonly children: ReactNode }) {
  return (
    <p className="rounded-density border border-rule bg-panel px-5 py-4 text-density text-muted">
      {children}
    </p>
  );
}
