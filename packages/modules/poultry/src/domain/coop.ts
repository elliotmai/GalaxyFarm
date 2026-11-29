import { z } from "zod";

import { dayKey } from "@galaxy-farm/core";

/**
 * The coop's RFID readers (spec §5.4 "Coop readers").
 *
 * Five readers in the coop — one at the pop door, one under each nest box —
 * read the tag on a hen's leg or neck disk and report to Hive. The readings
 * live in Hive's database, not this one; the farm reads them, and keeps the
 * tag list (which tag is which hen) there too. Nothing here is synced or
 * stored locally: it is a live view of somebody else's records.
 *
 * A reader reports a *visit*: repeat reads of one tag within a minute merge
 * into a single row with a first and last read, so a hen sitting on a nest for
 * half an hour is one row thirty minutes long, not eighteen hundred reads.
 *
 * Pure: the adapter (`infra-db` `createCoopSource`) does the reading.
 */

export const COOP_READER_ROLES = ["door", "nest"] as const;
export type CoopReaderRole = (typeof COOP_READER_ROLES)[number];

export const COOP_TAG_KINDS = ["band", "disk"] as const;
export type CoopTagKind = (typeof COOP_TAG_KINDS)[number];

export interface CoopReader {
  readonly name: string;
  readonly role: CoopReaderRole;
  readonly lastSeenAt: Date | null;
  readonly lastRssi: number | null;
}

export interface CoopTag {
  /** The number printed on the band, as the reader reads it. */
  readonly tag: string;
  /** What is written on it, e.g. "Disk 1". */
  readonly label: string | null;
  /** The hen wearing it, if anyone is. */
  readonly hen: string | null;
  readonly kind: CoopTagKind;
  /** A retired tag stays on file but drops out of every list of hens. */
  readonly active: boolean;
}

export const COOP_EVENT_KINDS = ["tag", "door", "boot"] as const;
export type CoopEventKind = (typeof COOP_EVENT_KINDS)[number];

export interface CoopEvent {
  readonly id: number;
  readonly reader: string;
  readonly role: CoopReaderRole;
  readonly kind: CoopEventKind;
  readonly tag: string | null;
  readonly doorOpen: boolean | null;
  readonly reads: number;
  readonly firstAt: Date;
  readonly lastAt: Date;
}

/** Everything the screen shows, as the adapter reads it. */
export interface CoopSnapshot {
  readonly readers: readonly CoopReader[];
  readonly tags: readonly CoopTag[];
  /** Newest first. */
  readonly events: readonly CoopEvent[];
  readonly readAt: Date;
}

/** A tag as the form writes it: the same rules Hive's table enforces. */
export const coopTagSchema = z.object({
  tag: z
    .string()
    .trim()
    .regex(/^[0-9]{1,12}$/, "A tag number is 1 to 12 digits, as the reader shows it"),
  label: z.string().trim().max(60).nullable(),
  hen: z.string().trim().max(60).nullable(),
  kind: z.enum(COOP_TAG_KINDS),
  active: z.boolean(),
});
export type CoopTagInput = z.infer<typeof coopTagSchema>;

/**
 * A nest visit this long is a sit, not a look.
 *
 * A hen laying spends twenty minutes to an hour on the nest; one checking it
 * out, or walking through, is gone in a minute or two. Fifteen minutes keeps
 * the second out without losing a quick layer. It is a hint, never an egg:
 * broody hens sit for hours and lay nothing.
 */
export const LONG_SIT_MINUTES = 15;

/** A nest read this recent means she is still on it. */
export const ON_NEST_MINUTES = 3;

/** A reader silent this long is worth a look. */
export const QUIET_READER_HOURS = 24;

/** This many restarts in the last hour is a reader in trouble. */
export const RESTARTS_TO_FLAG = 3;

const MINUTE = 60_000;

/** What to call a tag's wearer. */
export function henName(tag: Pick<CoopTag, "tag" | "label" | "hen">): string {
  return tag.hen?.trim() || tag.label?.trim() || `Tag ${tag.tag}`;
}

/** A visit's length in whole minutes. */
export function visitMinutes(event: Pick<CoopEvent, "firstAt" | "lastAt">): number {
  return Math.max(0, Math.round((event.lastAt.getTime() - event.firstAt.getTime()) / MINUTE));
}

export function isLongSit(event: CoopEvent): boolean {
  return event.kind === "tag" && event.role === "nest" && visitMinutes(event) >= LONG_SIT_MINUTES;
}

export type Whereabouts =
  | { readonly state: "nest"; readonly reader: string; readonly since: Date }
  | { readonly state: "in" | "out"; readonly since: Date; readonly sure: false }
  | { readonly state: "unknown" };

/**
 * Where a hen is, from her reads.
 *
 * One reader at the door sees a hen go through, not which way. So the walk
 * starts from what is certain — a nest read means she is inside — and each
 * door pass after it flips her. A door pass with nothing certain before it
 * says nothing yet: she is "unknown" until a nest read anchors her. Anything
 * but "on a nest right now" is a best guess, because a pass the reader missed
 * flips every guess after it, and the screen says "probably".
 */
export function whereabouts(tag: string, events: readonly CoopEvent[], now: Date): Whereabouts {
  const hers = events
    .filter((event) => event.kind === "tag" && event.tag === tag)
    .sort((a, b) => a.firstAt.getTime() - b.firstAt.getTime());
  const last = hers.at(-1);
  if (last === undefined) return { state: "unknown" };
  if (last.role === "nest" && now.getTime() - last.lastAt.getTime() <= ON_NEST_MINUTES * MINUTE) {
    return { state: "nest", reader: last.reader, since: last.firstAt };
  }

  let state: "in" | "out" | undefined;
  let since = last.lastAt;
  for (const event of hers) {
    if (event.role === "nest") {
      state = "in";
      since = event.firstAt;
    } else if (state !== undefined) {
      state = state === "in" ? "out" : "in";
      since = event.lastAt;
    }
  }
  return state === undefined ? { state: "unknown" } : { state, since, sure: false };
}

export interface HenNow {
  readonly tag: CoopTag;
  readonly name: string;
  readonly where: Whereabouts;
  /** Her most recent read anywhere, or null if no reader has seen her. */
  readonly lastSeenAt: Date | null;
  /** Long nest sits that started today. */
  readonly sitsToday: number;
}

/** Every active tag, with where its hen is — on a nest first, then by name. */
export function hensNow(snapshot: CoopSnapshot, now: Date): HenNow[] {
  const today = dayKey(now);
  const order = { nest: 0, in: 1, out: 2, unknown: 3 } as const;
  return snapshot.tags
    .filter((tag) => tag.active)
    .map((tag) => {
      const hers = snapshot.events.filter((event) => event.kind === "tag" && event.tag === tag.tag);
      const lastSeen = hers.reduce<Date | null>(
        (latest, event) => (latest === null || event.lastAt > latest ? event.lastAt : latest),
        null,
      );
      return {
        tag,
        name: henName(tag),
        where: whereabouts(tag.tag, snapshot.events, now),
        lastSeenAt: lastSeen,
        sitsToday: hers.filter((event) => isLongSit(event) && dayKey(event.firstAt) === today)
          .length,
      };
    })
    .sort((a, b) => order[a.where.state] - order[b.where.state] || a.name.localeCompare(b.name));
}

export interface CoopDay {
  readonly day: string;
  readonly visits: readonly CoopEvent[];
  readonly doorPasses: number;
  readonly nestMinutes: number;
  readonly longSits: number;
}

/** One hen's visits, a day at a time, newest day first. */
export function henHistory(tag: string, events: readonly CoopEvent[]): CoopDay[] {
  const days = new Map<string, CoopEvent[]>();
  for (const event of events) {
    if (event.kind !== "tag" || event.tag !== tag) continue;
    const key = dayKey(event.firstAt);
    days.set(key, [...(days.get(key) ?? []), event]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, visits]) => {
      const sorted = [...visits].sort((a, b) => b.firstAt.getTime() - a.firstAt.getTime());
      const nests = sorted.filter((event) => event.role === "nest");
      return {
        day,
        visits: sorted,
        doorPasses: sorted.length - nests.length,
        nestMinutes: nests.reduce((total, event) => total + visitMinutes(event), 0),
        longSits: nests.filter(isLongSit).length,
      };
    });
}

/** Long nest sits that started today, across the flock — the egg round's hint. */
export function longSitsOn(events: readonly CoopEvent[], date: Date): number {
  const day = dayKey(date);
  return events.filter((event) => isLongSit(event) && dayKey(event.firstAt) === day).length;
}

export type ReaderHealth = "ok" | "quiet" | "restarting" | "never";

export interface ReaderStatus {
  readonly reader: CoopReader;
  readonly health: ReaderHealth;
  readonly restartsLastHour: number;
}

/**
 * Each reader, and whether it needs a look.
 *
 * Readers report when something happens, so silence alone is not a fault: a
 * nest nobody sat on all morning is quiet and fine. A day of it is worth
 * checking. Restarting over and over is the louder sign — a loose wire or a
 * power supply that browns out when the WiFi radio wakes.
 */
export function readerStatus(snapshot: CoopSnapshot, now: Date): ReaderStatus[] {
  const hourAgo = now.getTime() - 60 * MINUTE;
  return [...snapshot.readers]
    .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name))
    .map((reader) => {
      const restartsLastHour = snapshot.events.filter(
        (event) =>
          event.kind === "boot" &&
          event.reader === reader.name &&
          event.firstAt.getTime() >= hourAgo,
      ).length;
      const health: ReaderHealth =
        reader.lastSeenAt === null
          ? "never"
          : restartsLastHour >= RESTARTS_TO_FLAG
            ? "restarting"
            : now.getTime() - reader.lastSeenAt.getTime() > QUIET_READER_HOURS * 60 * MINUTE
              ? "quiet"
              : "ok";
      return { reader, health, restartsLastHour };
    });
}

/** Signal strength in words; WiFi RSSI is negative dBm, closer to 0 is better. */
export function signalWord(rssi: number | null): string {
  if (rssi === null) return "no signal reading";
  if (rssi >= -55) return "strong signal";
  if (rssi >= -70) return "fair signal";
  return "weak signal";
}
