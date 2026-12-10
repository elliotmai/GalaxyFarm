/**
 * Reading a `<input type="date">` (spec §4.2).
 *
 * The control hands over `2026-02-14` and nothing else — no time, no zone —
 * and `new Date("2026-02-14")` reads that as **midnight UTC**, because the
 * language says a bare date string is UTC. Every screen then renders it with
 * `toLocaleDateString`, which is local. West of Greenwich those two disagree
 * by a day: midnight UTC on the 14th is six in the evening on the 13th in
 * Iowa, so a cow bred on Valentine's Day was logged, projected and displayed
 * as bred on the 13th. Her due date, her calving window and her preg-check
 * reminder were all a day early with her.
 *
 * Midday local is the reading that survives. It is the same calendar day in
 * every timezone on earth, it stays that day across both daylight-saving
 * changes, and it is what the rest of the app already did — the calving,
 * health, weight and sales screens all wrote `T12:00:00` by hand. This is
 * that, in one place, so a screen cannot get it wrong by not knowing.
 */

/** Midday local on the day the field names. */
export function fromDateInput(value: string): Date | undefined {
  const trimmed = value.trim();
  if (trimmed === "") return undefined;

  // Not `new Date(trimmed + "T12:00:00")` on its own: an unparseable field
  // would yield an Invalid Date, which every downstream projection happily
  // turns into NaN and renders as an empty cell rather than an error.
  const parsed = new Date(`${trimmed}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * A stored value back to a `Date` (spec §4.2).
 *
 * Storage keeps what it was given: a date-only field stays `2026-02-14`, a
 * timestamp stays an ISO instant. Reading a date-only string with a bare
 * `new Date(...)` is the same midnight-UTC trap as above, so it goes through
 * `fromDateInput` instead. Anything with a time in it is still a timestamp and
 * is read as one. An unparseable value comes back as an Invalid Date, which
 * the caller already turns into "absent".
 */
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function reviveStoredDate(value: string): Date {
  if (DATE_ONLY.test(value.trim())) {
    return fromDateInput(value) ?? new Date(Number.NaN);
  }
  return new Date(value);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A day with no time, in words: `2026-12-10` reads "Dec 10, 2026".
 *
 * Split, never parsed. A day has no zone to shift in, and building a `Date`
 * from it is what printed a sitter's "From Dec 10" as Dec 9 (the server is in
 * UTC, the farm is not). Anything that is not a day comes back as it was.
 */
export function formatDay(value: string, options: { readonly year?: boolean } = {}): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  const month = match === null ? undefined : MONTHS[Number(match[2]) - 1];
  if (match === null || month === undefined) return value;
  const day = `${month} ${Number(match[3])}`;
  return options.year === false ? day : `${day}, ${match[1]}`;
}

/** The other direction: a stored day, as the field wants it. */
export function toDateInput(value: Date | undefined): string {
  if (value === undefined || Number.isNaN(value.getTime())) return "";

  // Built from the local parts rather than `toISOString().slice(0, 10)`, which
  // is UTC and would hand back the previous day for anything before the zone's
  // offset — the same bug in the opposite direction.
  const year = String(value.getFullYear()).padStart(4, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * The day a registry date names, as `YYYY-MM-DD`, read in UTC.
 *
 * The association catalog stores birth dates as calendar days and sends them as
 * UTC-midnight instants (`2001-03-04T00:00:00.000Z`). That instant is the day,
 * so it is read in UTC. Reading it in the viewer's zone would hand back the
 * evening before in every zone west of Greenwich. Not for a value typed into a
 * local field: those are midday local (`fromDateInput`).
 */
export function utcDayInput(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

/** Today, as the field wants it. What every date field on the farm opens at. */
export function todayInput(now: Date = new Date()): string {
  return toDateInput(now);
}
