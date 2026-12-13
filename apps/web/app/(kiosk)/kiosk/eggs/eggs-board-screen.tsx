"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus } from "@phosphor-icons/react/dist/ssr";

import { PageBody, Select, useToast } from "@galaxy-farm/ui";
import { dayKey, encodeUlid, type Ulid } from "@galaxy-farm/core";
import type { EggLog, Flock } from "@galaxy-farm/module-poultry";

import { KioskHeader } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import type { KioskResult } from "@/app/(kiosk)/kiosk/_actions";
import { KEPT_NOTE, keptShows, useKeptTaps } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { useSyncEngine } from "@/app/_components/sync-provider";
import type { EggReturn } from "@/lib/chores";
import { MAX_KIOSK_EGG_COUNT } from "@/lib/kiosk-limits";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Egg Quick-Entry (spec §4.4, §5.4).
 *
 * How many, and nothing else. Count the basket up with the big buttons, log
 * it once — one row for the whole collection, no color and no size, because
 * a log that asks for either at the coop is a log nobody keeps up.
 *
 * A count can be taken back (audit E6): the toast after logging offers Undo,
 * and today's collections are listed under the buttons with Remove beside
 * each, so a miscount is fixed where it was made.
 *
 * With no signal a count is kept on the screen and sent when it is back
 * (decision 100). It is listed and counted like any other, marked "waiting to
 * send", and carries its own id so that sending it twice is one collection.
 *
 * Opened on its own from the boards, or straight from ticking off the egg
 * round anywhere a chore is ticked; then `returnTo` names that screen, back
 * goes there, and logging the count hands back to it.
 *
 * `hive` is the fridge board and Hive's widgets: the screen is in one of
 * Hive's frames, so handing back is asking Hive to close it. Hive draws its
 * own Home button around the frame, so there is no back link of ours.
 */

/** Ask Hive to close the frame this screen is in. Nothing else is said. */
function closeHiveFrame() {
  if (window.parent === window) return;
  // Any origin: the message carries nothing, and Hive checks that it came
  // from a frame it opened, at GalaxyFarm's own address, before acting on it.
  window.parent.postMessage({ type: "hive:close", v: 1 }, "*");
}

const STEPS = [1, 6, 12] as const;

const eggs = (count: number) => `${count} ${count === 1 ? "egg" : "eggs"}`;

/** The request itself never arrived, as a result the screen can show. */
const unreachable = (): KioskResult => ({
  ok: false,
  error: "Could not reach the farm. Try again in a moment.",
});

type Collection = {
  readonly id: string;
  readonly total: number;
  readonly flockId?: Ulid | undefined;
};

/** A collection on the list: one the store has, or one still waiting to send. */
type Row = Collection & {
  readonly collectedOn: Date;
  /** Its place in the kept-taps list, while it has not been sent. */
  readonly held?: string | undefined;
};

export function EggsBoardScreen({
  propertyId,
  returnTo,
}: {
  readonly propertyId: Ulid;
  readonly returnTo?: EggReturn | undefined;
}) {
  const { store, syncNow } = useSyncEngine();
  const { show } = useToast();
  const { kept, send, takeBack } = useKeptTaps();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [count, setCount] = useState(0);
  const [flockId, setFlockId] = useState<Ulid | undefined>();

  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: flocks, loading: flocksLoading } = useRecords<Flock>("flocks", query);
  const { records: logs, loading: logsLoading } = useRecords<EggLog>("eggLogs", query);

  const activeFlocks = useMemo(
    () => [...flocks].filter((f) => f.active).sort((a, b) => a.name.localeCompare(b.name)),
    [flocks],
  );

  // The first flock once the list arrives, so a one-coop farm never has to
  // pick — there is nothing to choose between.
  const selected = flockId ?? activeFlocks[0]?.id;

  // What the store has, less anything whose removal is waiting to send, plus
  // the counts that are waiting themselves.
  const waiting = kept.flatMap((tap) =>
    tap.kind === "eggs"
      ? [
          {
            id: tap.input.id,
            total: tap.input.count ?? 1,
            flockId: tap.input.flockId,
            collectedOn: new Date(tap.at),
            held: tap.id,
          } satisfies Row,
        ]
      : [],
  );
  const leaving = keptShows(kept, "eggs-off");
  const rows: readonly Row[] = [
    ...logs
      .filter((log) => !leaving.has(log.id) && !waiting.some((row) => row.id === log.id))
      .map((log) => ({
        id: log.id,
        total: log.total,
        flockId: log.flockId,
        collectedOn: log.collectedOn,
      })),
    ...waiting,
  ].filter((row) => selected === undefined || row.flockId === selected);

  const today = dayKey(new Date());
  const todays = rows
    .filter((row) => dayKey(row.collectedOn) === today)
    .sort((a, b) => b.collectedOn.getTime() - a.collectedOn.getTime());
  const todayTotal = todays.reduce((sum, row) => sum + row.total, 0);
  const weekStart = dayKey(new Date(Date.now() - 6 * 86_400_000));
  const weekTotal = rows
    .filter((row) => dayKey(row.collectedOn) >= weekStart)
    .reduce((sum, row) => sum + row.total, 0);

  const adjust = (by: number) =>
    setCount((current) => Math.min(MAX_KIOSK_EGG_COUNT, Math.max(0, current + by)));

  function logCount() {
    if (count < 1) return;
    startTransition(async () => {
      // Its id is made here, so a count that has to be sent again is the same one.
      const id = encodeUlid(Date.now());
      const result = await send("eggs", {
        ...(selected === undefined ? {} : { flockId: selected }),
        count,
        id,
      });

      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      const held = "kept" in result ? result.kept : undefined;
      const logged = { id, total: count };
      show({
        message: `Logged ${eggs(count)}.${held === undefined ? "" : ` ${KEPT_NOTE}`}`,
        action: {
          label: "Undo",
          onAct: () => {
            // One that never left this screen is dropped from the list.
            if (held !== undefined && takeBack(held)) {
              show({ message: `Removed ${eggs(count)}.` });
              return;
            }
            // crud-guard: allow-unconfirmed — Undo of the collection just logged; a tombstone the owner can restore
            remove(logged, false);
          },
        },
      });
      setCount(0);
      if (returnTo === "hive") closeHiveFrame();
      else if (returnTo !== undefined) router.push(returnTo);
      await syncNow();
    });
  }

  /*
   * Not in the transition above: the toast's Undo outlives this screen when
   * logging hands back to the board it was opened from.
   */
  function remove(collection: Collection, undoable: boolean) {
    // crud-guard: allow-unconfirmed — a tombstone: the toast offers Undo and the owner can restore it from Trash
    void send("eggs-off", { id: collection.id }, { [collection.id]: false })
      .catch(unreachable)
      .then(async (result) => {
        if (!result.ok) {
          show({ message: result.error, tone: "danger" });
          return;
        }
        show({
          message: `Removed ${eggs(collection.total)}.${"kept" in result ? ` ${KEPT_NOTE}` : ""}`,
          // Removed from the list by mistake: the same count goes back on.
          ...(undoable ? { action: { label: "Undo", onAct: () => logAgain(collection) } } : {}),
        });
        await syncNow();
      });
  }

  function logAgain(collection: Collection) {
    void send("eggs", {
      ...(collection.flockId === undefined ? {} : { flockId: collection.flockId }),
      count: collection.total,
      id: encodeUlid(Date.now()),
    })
      .catch(unreachable)
      .then(async (result) => {
        if (!result.ok) {
          show({ message: result.error, tone: "danger" });
          return;
        }
        show({
          message: `Logged ${eggs(collection.total)} again.${"kept" in result ? ` ${KEPT_NOTE}` : ""}`,
        });
        await syncNow();
      });
  }

  return (
    <PageBody>
      <KioskHeader
        back={returnTo !== undefined && returnTo !== "hive"}
        {...(returnTo === undefined || returnTo === "hive" ? {} : { backTo: returnTo })}
        title="Egg Quick-Entry"
        fact={logsLoading ? "…" : `${todayTotal} collected today · ${weekTotal} in the last 7 days`}
      />

      {flocksLoading || store === undefined ? (
        <RecordsWait />
      ) : (
        <div className="flex flex-col gap-density">
          {/* No flock yet (Eli, 2026-12-07): the eggs are still saved, unassigned,
              and a flock is picked for them later in the admin app. */}
          {activeFlocks.length === 0 ? (
            <p className="text-base text-muted">No flock yet. These eggs are saved unassigned.</p>
          ) : null}
          {activeFlocks.length > 1 ? (
            <Select
              label="Coop"
              value={selected ?? ""}
              options={activeFlocks.map((flock) => ({ value: flock.id, label: flock.name }))}
              onChange={(event) => setFlockId(event.target.value as Ulid)}
            />
          ) : null}

          <div className="gf-kiosk-egg-count" aria-live="polite">
            <p className="gf-kiosk-egg-count__n">{count}</p>
            <p className="text-muted">{count === 1 ? "egg" : "eggs"} in this collection</p>
          </div>

          <div className="grid grid-cols-2 gap-density sm:grid-cols-4">
            <button
              type="button"
              disabled={pending || count === 0}
              onClick={() => adjust(-1)}
              aria-label="One fewer"
              className="gf-kiosk-egg-button"
            >
              <span className="gf-kiosk-egg-button__plus">
                <Minus aria-hidden size={36} weight="bold" />1
              </span>
            </button>
            {STEPS.map((step) => (
              <button
                key={step}
                type="button"
                disabled={pending || count >= MAX_KIOSK_EGG_COUNT}
                onClick={() => adjust(step)}
                aria-label={`Add ${step}`}
                className="gf-kiosk-egg-button"
              >
                <span className="gf-kiosk-egg-button__plus">
                  <Plus aria-hidden size={36} weight="bold" />
                  {step}
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={pending || count === 0}
            onClick={logCount}
            className="gf-kiosk-egg-log"
          >
            {pending ? "Logging…" : count === 0 ? "Count the eggs first" : `Log ${eggs(count)}`}
          </button>

          {todays.length === 0 ? null : (
            <section aria-label="Today's collections" className="flex flex-col gap-2">
              <h2 className="text-density font-semibold text-muted">Today&apos;s collections</h2>
              <ul className="flex flex-col divide-y divide-rule border border-rule bg-panel">
                {todays.map((log) => {
                  const at = log.collectedOn.toLocaleTimeString("en-US", {
                    hour: "numeric",
                    minute: "2-digit",
                  });
                  return (
                    <li key={log.id} className="flex items-center justify-between gap-3 pl-4">
                      <span className="text-density text-ink">
                        <span className="font-semibold tabular-nums">{log.total}</span> at {at}
                        {log.held === undefined ? null : (
                          <span className="text-muted"> · waiting to send</span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          // One that never left this screen is dropped from the list.
                          if (log.held !== undefined && takeBack(log.held)) {
                            show({ message: `Removed ${eggs(log.total)}.` });
                            return;
                          }
                          // crud-guard: allow-unconfirmed — a tombstone, with Undo on the toast right after
                          remove(log, true);
                        }}
                        className="min-h-16 px-4 text-density font-semibold text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                      >
                        Remove
                        <span className="sr-only">
                          {" "}
                          {eggs(log.total)} logged at {at}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </PageBody>
  );
}
