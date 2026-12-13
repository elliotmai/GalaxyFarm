"use client";

import { PageBody } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";

import { KioskHeader } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { ChoreBoard } from "@/app/(kiosk)/kiosk/_components/chore-board";
import { ComingDue } from "@/app/(kiosk)/kiosk/_components/coming-due";
import { useTodayChores } from "@/app/(kiosk)/kiosk/_components/use-today-chores";
import { useSyncEngine } from "@/app/_components/sync-provider";
import type { PeopleNames } from "@/lib/people-names";
import { useDueList } from "@/lib/use-due-list";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Today's Chores (spec §4.4, §5.1) — the same day sheet the admin app and
 * `/sitter` derive, run against what this device has already pulled.
 *
 * Laid out by `ChoreBoard`: the parts of the day side by side, one row per
 * chore, finished work folded away so what is left is what is on screen.
 */
export function ChoresBoardScreen({
  propertyId,
  names,
}: {
  readonly propertyId: Ulid;
  /** Who ticked each chore, resolved on the server; the row shows the time until it lands. */
  readonly names?: Promise<PeopleNames> | undefined;
}) {
  const { store } = useSyncEngine();
  const { entries, rounds, animals, zones, today, loading } = useTodayChores(propertyId);
  const due = useDueList(propertyId, today).items;
  const ready = !loading && store !== undefined;

  return (
    <PageBody>
      <KioskHeader
        title="Today's Chores"
        fact={today.toLocaleDateString("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
        })}
      />

      {/* A tank at risk is said before the chores; the dated reminders come
          after them, so the day's list is still the top of the board. */}
      {ready ? (
        <ComingDue title="Needs someone now" items={due.filter((item) => item.urgent)} alert />
      ) : null}

      {!ready ? (
        <RecordsWait />
      ) : (
        <ChoreBoard
          entries={entries}
          rounds={rounds}
          animals={animals}
          zones={zones}
          day={today}
          names={names}
        />
      )}

      {ready ? <ComingDue title="Coming due" items={due.filter((item) => !item.urgent)} /> : null}
    </PageBody>
  );
}
