import type { GroupCow } from "@galaxy-farm/module-cattle";

/** What is painted on her ear, which is what is read in the pen. */
export function tagOf(
  cow: Pick<GroupCow, "tagNumber" | "name"> & { readonly secondTag?: string | undefined },
): string {
  const first = cow.tagNumber ?? cow.name ?? "No tag";
  return cow.secondTag === undefined ? first : `${first} / ${cow.secondTag}`;
}

export function formatDay(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function formatTime(date: Date): string {
  return date.toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "now" for a datetime-local field, in local time. */
export function nowInput(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
}

export function fromDateTimeInput(value: string): Date | undefined {
  if (value.trim() === "") return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** Big, square-ish tag buttons: read from arm's length, hit with a gloved thumb. */
export const TAG_BUTTON =
  "flex min-h-14 min-w-16 items-center justify-center rounded-density border-2 px-3 py-2 font-heading text-xl font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * A tag you tap: the coloured tag face fills it, the border says its state,
 * and a strip under the face says it in words.
 */
export const TAG_TILE =
  "flex min-w-16 flex-col items-stretch overflow-hidden rounded-density border-2 text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";
