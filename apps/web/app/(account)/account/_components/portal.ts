import { redirect } from "next/navigation";

import { can, type Actor } from "@galaxy-farm/core";

import { customerView, type CustomerView, type HistoryEntry } from "@/lib/account-store";
import { currentActor } from "@/lib/auth";
import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { withDeadline } from "@/lib/deadline";
import { STEP_LABELS } from "@galaxy-farm/module-cattle";

/**
 * What every portal page starts with: who is signed in and what they own,
 * read once on the server with the usual deadline.
 */

export interface PortalPage {
  readonly actor: Actor;
  readonly view: CustomerView;
  readonly unavailable: boolean;
}

const NOTHING: CustomerView = {
  state: "none",
  timeZone: DEFAULT_TIMEZONE,
  animals: [],
  calves: [],
  cows: [],
  groups: [],
  pastGroups: [],
  requests: [],
};

export async function portalPage(path: string): Promise<PortalPage> {
  const actor = await currentActor();
  if (actor === undefined) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (!can(actor, "records.read.own", new Date()))
    return { actor, view: NOTHING, unavailable: false };
  try {
    const view = await withDeadline(customerView(actor), "your animals");
    return { actor, view, unavailable: false };
  } catch (error) {
    console.error("[account:view]", error);
    return { actor, view: NOTHING, unavailable: true };
  }
}

export function formatDay(date: Date, timeZone: string): string {
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  });
}

export function formatShort(date: Date, timeZone: string): string {
  return date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone,
  });
}

export function historyLine(entry: HistoryEntry): string {
  switch (entry.kind) {
    case "bred":
      return entry.method === "AI" ? "Bred AI" : `Bred (${entry.method})`;
    case "step":
      return STEP_LABELS[entry.step];
    case "calved":
      return "Calved";
  }
}

export function pregLine(entry: Extract<HistoryEntry, { kind: "bred" }>): string | undefined {
  switch (entry.checked) {
    case "bred":
      return "Preg check: bred";
    case "open":
      return "Preg check: open";
    case "recheck":
      return "Preg check: check again";
    default:
      return undefined;
  }
}
