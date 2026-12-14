/**
 * The kiosk boards (spec §4.4), named once.
 *
 * Settings' "lock to board" dropdown and the kiosk home picker both need this
 * exact list — a board added to one and not the other is a screen Settings can
 * lock to a picker tile that does not exist, or a tile home offers that
 * Settings can never assign. `lockedToBoard` on `kioskDevices` stores the
 * `slug`, not the route, so renaming a route later does not orphan every
 * screen already locked to it.
 */

export type KioskBoardSlug =
  | "pen-board"
  | "feed-room"
  | "calendar"
  | "chores"
  | "eggs"
  | "machines"
  | "program-day"
  | "housesitter"
  | "office";

export interface KioskBoard {
  readonly slug: KioskBoardSlug;
  readonly label: string;
  /** What fits on one line of the board switcher. */
  readonly short: string;
  readonly route: string;
}

export const KIOSK_BOARDS: readonly KioskBoard[] = [
  { slug: "pen-board", label: "Pen Board", short: "Pens", route: "/kiosk/pen-board" },
  // The bins: what to scoop, then pen by pen, ticked as each is fed.
  { slug: "feed-room", label: "Feed Room", short: "Feed", route: "/kiosk/feed-room" },
  { slug: "calendar", label: "Calendar", short: "Calendar", route: "/kiosk/calendar" },
  { slug: "chores", label: "Today's Chores", short: "Chores", route: "/kiosk/chores" },
  { slug: "eggs", label: "Egg Quick-Entry", short: "Eggs", route: "/kiosk/eggs" },
  // Fill-ups and meter readings, by whoever fills up (the owner, 2026-12-10).
  { slug: "machines", label: "Machines", short: "Machines", route: "/kiosk/machines" },
  // GLXY's barn day: each show calf's routine, ticked as it is done. The
  // slug stays "program-day" so a screen already locked to it keeps working.
  { slug: "program-day", label: "Barn Day", short: "Barn day", route: "/kiosk/program-day" },
  { slug: "housesitter", label: "Housesitter Mode", short: "Sitter", route: "/kiosk/housesitter" },
  // Dad's tablet in the ZNT office: lock it to this board in Settings, Devices.
  { slug: "office", label: "ZNT Office", short: "Office", route: "/kiosk/office" },
] as const;

export function kioskBoardFor(slug: string | undefined): KioskBoard | undefined {
  return KIOSK_BOARDS.find((board) => board.slug === slug);
}
