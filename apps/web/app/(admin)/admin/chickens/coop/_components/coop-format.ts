import {
  henName,
  visitMinutes,
  type CoopEvent,
  type CoopTag,
  type Whereabouts,
} from "@galaxy-farm/module-poultry";

/** Words for the Coop screen, kept apart so each is said one way. */

export function clock(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function ago(date: Date, now: Date): string {
  const minutes = Math.round((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export function dayTitle(key: string, now: Date): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

/** "Nest 2" for `nest-2`, "the door" for `door`. */
export function readerName(reader: string): string {
  if (reader === "door") return "the door";
  const nest = /^nest-(\d+)$/.exec(reader);
  return nest === null ? reader : `Nest ${nest[1]}`;
}

export function whereWords(where: Whereabouts): string {
  switch (where.state) {
    case "nest":
      return "On a nest";
    case "in":
      return "Probably in the coop";
    case "out":
      return "Probably out";
    case "unknown":
      return "Not placed yet";
  }
}

export function minutesWords(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** One line of the activity feed. */
export function eventWords(event: CoopEvent, tags: ReadonlyMap<string, CoopTag>): string {
  if (event.kind === "boot") return `${capital(readerName(event.reader))} reader restarted`;
  if (event.kind === "door") {
    return event.doorOpen === false ? "Pop door closed" : "Pop door opened";
  }
  const tag = event.tag === null ? undefined : tags.get(event.tag);
  const who = tag === undefined ? `Unknown tag ${event.tag ?? ""}`.trim() : henName(tag);
  if (event.role === "door") return `${who} went through the door`;
  const minutes = visitMinutes(event);
  return minutes < 1
    ? `${who} looked in at ${readerName(event.reader)}`
    : `${who} sat ${minutesWords(minutes)} on ${readerName(event.reader)}`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
