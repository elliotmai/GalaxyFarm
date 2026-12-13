import { labelerFor, type Animal, type Contact } from "@galaxy-farm/core";
import { GROUP_SERVICE_LABELS, type GroupDropOff } from "@galaxy-farm/module-cattle";

/**
 * The cattle label (decision 68) with a second tag added after the first:
 * "Waller 52 / 53". Lists of mixed owners' cows use it, as do the group's
 * toasts and sheets. `headed` is for one owner's own card or sheet, which
 * already says whose cows they are.
 */
export function ownerCowLabel(
  cow: Pick<Animal, "tagNumber" | "name" | "tagColor" | "ownership" | "ownerId"> & {
    readonly secondTag?: string | undefined;
  },
  contacts: readonly Pick<Contact, "id" | "name" | "lastName">[],
  { headed = false }: { readonly headed?: boolean } = {},
): string {
  const label = labelerFor(contacts)(cow, { headed });
  return cow.secondTag === undefined || cow.tagNumber === undefined
    ? label
    : `${label} / ${cow.secondTag}`;
}

export function formatDay(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** What the farm does for this owner, in a line: on their card and on their sheet. */
export function serviceLine(
  drop: Pick<GroupDropOff, "service" | "ownerPullsCidrs"> & {
    readonly droppedOffOn?: Date | undefined;
  },
): string | undefined {
  if (drop.service === undefined) return undefined;
  const base = GROUP_SERVICE_LABELS[drop.service];
  if (drop.service === "own_cidr") {
    return `${base}, ${drop.ownerPullsCidrs ? "they pull them too" : "we pull them"}`;
  }
  if (drop.service === "own_cidr_lutalyse" && drop.droppedOffOn !== undefined)
    return `${base}, arrives ${formatDay(drop.droppedOffOn)}`;
  return base;
}

export function formatTime(date: Date): string {
  return date.toLocaleString("en-US", {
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
 * A tag you tap: the colored tag face fills it, the border says its state,
 * and a strip under the face says it in words.
 */
export const TAG_TILE =
  "flex min-w-16 flex-col items-stretch overflow-hidden rounded-density border-2 text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/**
 * A breeding batch's time as Dad would read it: "Breed at 6:15 PM today",
 * "Breed at 5:30 AM tomorrow", or "Breed now" for a cow whose window has
 * closed. Rounded to the quarter hour: nobody breeds at 6:07.
 */
export function batchLabel(at: Date, late: boolean, now: Date): string {
  if (late || at.getTime() <= now.getTime()) return "Breed now";
  const quarter = 15 * 60 * 1000;
  const rounded = new Date(Math.round(at.getTime() / quarter) * quarter);
  const days = Math.round(
    (new Date(rounded.getFullYear(), rounded.getMonth(), rounded.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000,
  );
  // "12:00 AM tomorrow" read at nine at night sounds a day away; it is three
  // hours. Midnight is said the way it is said out loud.
  if (rounded.getHours() === 0 && rounded.getMinutes() === 0 && days === 1) {
    return "Breed at midnight tonight";
  }
  const time = rounded.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const day =
    days <= 0
      ? "today"
      : days === 1
        ? "tomorrow"
        : rounded.toLocaleDateString("en-US", { weekday: "long" });
  return `Breed at ${time} ${day}`;
}

/**
 * Color and marks, when another cow in the same herd carries the same tag
 * (Eli, 2026-12-05): the tag alone then says nothing about which one is meant.
 * Undefined when the tag is unique, or there is no tag to share.
 */
export function tagDetailIn(
  cow: Pick<Animal, "id" | "tagNumber" | "tagColor" | "color" | "marks" | "ownerId">,
  herd: readonly Pick<Animal, "id" | "tagNumber" | "ownerId">[],
): string | undefined {
  const tag = cow.tagNumber?.trim().toLowerCase();
  if (tag === undefined || tag === "") return undefined;
  const shared = herd.some(
    (other) =>
      other.id !== cow.id &&
      other.ownerId === cow.ownerId &&
      other.tagNumber?.trim().toLowerCase() === tag,
  );
  if (!shared) return undefined;
  const detail = [cow.tagColor, cow.color, cow.marks].filter(
    (part) => part !== undefined && part !== "",
  );
  return detail.length === 0 ? undefined : detail.join(", ");
}

/** `ownerCowLabel`, with the color and marks added where the tag is shared. */
export function cowLabelIn(
  cow: Pick<
    Animal,
    "id" | "tagNumber" | "name" | "tagColor" | "color" | "marks" | "ownerId" | "ownership"
  >,
  herd: readonly Pick<Animal, "id" | "tagNumber" | "ownerId">[],
  contacts: readonly Pick<Contact, "id" | "name" | "lastName">[],
): string {
  const label = ownerCowLabel(cow, contacts);
  const detail = tagDetailIn(cow, herd);
  return detail === undefined ? label : `${label} · ${detail}`;
}
