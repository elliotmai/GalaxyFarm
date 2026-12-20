"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { Check } from "@phosphor-icons/react/dist/ssr";

import { PageBody, StatusChip, useToast } from "@galaxy-farm/ui";
import type { Animal, FeedingPlan, Task, Ulid, Zone } from "@galaxy-farm/core";
import type { FeedConsumption, FeedPurchase, FeedType } from "@galaxy-farm/module-feed";
import type { Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import { KEPT_NOTE, keptShows, useKeptTaps } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { KioskFetching, KioskHeader } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { unsettled } from "@/app/(kiosk)/kiosk/_components/tap-overrides";
import { useSyncEngine } from "@/app/_components/sync-provider";
import { feedRoomDay, type FeedRoomStop } from "@/lib/feed-room";
import { feedShelf, shelfAmount, shelfDays } from "@/lib/feed-shelf";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * The feed room board (spec §4.4; Eli, 2026-12-01).
 *
 * Read standing at the bins with a bucket in each hand. Each part of the day
 * is a column: first what to scoop altogether, feed by feed, then pen by pen
 * what goes where, in what, and for how many head. Tapping a pen marks it fed.
 *
 * The ticks are the feeding chores themselves, written through the same
 * kiosk action under the same ids, so a pen fed here is fed on Today's
 * Chores, the phone and the sitter's screen too.
 *
 * Under the columns, what is on the shelf (design requirements 2026-12-10,
 * build step 1b): the same lines the old hand's page shows, read off this
 * screen's own copy. Reading only here; the count is entered on his page.
 */

/** Noon on the day in this device's timezone; see `ChoreBoard`. */
function dayString(date: Date): string {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0).toISOString();
}

export function FeedRoomScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: plans, loading } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: tasks } = useRecords<Task>("tasks", query);
  const { records: purchases } = useRecords<FeedPurchase>("feedPurchases", query);
  const { records: consumption } = useRecords<FeedConsumption>("feedConsumption", query);
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const { records: flockAdjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);
  const { syncNow, caughtUp } = useSyncEngine();
  const { show } = useToast();
  const { kept, send, takeBack } = useKeptTaps();
  /** Ticks still waiting to send (no signal): drawn until the store has them. */
  const waiting = useMemo(() => keptShows(kept, "chore"), [kept]);
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** What a tapped pen shows until the synced store agrees. */
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());

  const today = useMemo(() => new Date(), []);
  const times = useMemo(
    () => feedRoomDay({ plans, zones, feeds, animals, tasks, date: today }),
    [plans, zones, feeds, animals, tasks, today],
  );

  const shelf = useMemo(
    () =>
      feedShelf({
        feeds,
        purchases,
        consumption,
        plans,
        animals,
        flocks,
        flockAdjustments,
        now: today,
      }),
    [feeds, purchases, consumption, plans, animals, flocks, flockAdjustments, today],
  );

  // A pen un-ticked on another screen has to read so here: the tap's own
  // answer is kept only until the store agrees with it.
  useEffect(() => {
    const stored = new Map(
      times.flatMap((time) => time.stops.map((stop) => [stop.id, stop.done] as const)),
    );
    setOverrides((current) => unsettled(current, stored));
  }, [times]);

  const isDone = (stop: FeedRoomStop): boolean => {
    const held = waiting.get(stop.id);
    return overrides.get(stop.id) ?? (held === undefined ? stop.done : held !== false);
  };

  function toggle(stop: FeedRoomStop) {
    if (busy.has(stop.id)) return;
    change(stop, !isDone(stop), stop.task?.id, false);
  }

  /**
   * Tick or un-tick one pen. `undoing` is the toast's Undo: it says so and
   * offers nothing further. One toast at a time, as on the chore board
   * (decision 99).
   */
  function change(stop: FeedRoomStop, done: boolean, taskId: string | undefined, undoing: boolean) {
    setBusy((current) => new Set(current).add(stop.id));
    setOverrides((current) => new Map(current).set(stop.id, done));

    startTransition(async () => {
      const result = await send(
        "chore",
        {
          ...(taskId === undefined ? { sourceKey: stop.id } : { taskId }),
          day: dayString(today),
          done,
        },
        { [stop.id]: done ? new Date().toISOString() : false },
      );
      setBusy((current) => new Set([...current].filter((id) => id !== stop.id)));
      if (!result.ok) {
        // Put the tick back the way it was, and say why.
        setOverrides((current) => new Map([...current].filter(([id]) => id !== stop.id)));
        show({ message: result.error, tone: "danger" });
        return;
      }
      // Kept with no signal: it is on this screen's list, not yet a row.
      const held = "kept" in result ? result.kept : undefined;
      const row = "kept" in result ? taskId : (result.id ?? taskId);
      show(
        undoing
          ? { message: "Taken back", tone: "success", key: "kiosk-tick" }
          : {
              message: `${stop.where}: ${done ? "fed" : "not fed"}${held === undefined ? "" : `. ${KEPT_NOTE}`}`,
              tone: "success",
              key: "kiosk-tick",
              action: {
                label: "Undo",
                onAct: () => {
                  // One that never left this screen is dropped from the list.
                  if (held !== undefined && takeBack(held)) {
                    setOverrides(
                      (current) => new Map([...current].filter(([id]) => id !== stop.id)),
                    );
                    show({ message: "Taken back", tone: "success", key: "kiosk-tick" });
                    return;
                  }
                  change(stop, !done, row, true);
                },
              },
            },
      );
      await syncNow();
    });
  }

  const stops = times.flatMap((time) => time.stops);
  const left = stops.filter((stop) => !isDone(stop)).length;

  return (
    <PageBody>
      <KioskHeader
        title="Feed room"
        fact={
          loading
            ? undefined
            : stops.length === 0
              ? caughtUp === false
                ? undefined
                : "No feeding plans yet"
              : left === 0
                ? "Everyone is fed"
                : `${left} of ${stops.length} to feed`
        }
      />

      {loading ? (
        <RecordsWait />
      ) : times.length === 0 && caughtUp === false ? (
        <KioskFetching what="the feeding plans" />
      ) : times.length === 0 ? (
        <p className="text-muted">
          Nothing to feed today. Feeding plans are made under each herd&apos;s Feed tab.
        </p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-density md:grid-cols-2 xl:grid-cols-3">
          {times.map((time) => (
            <section
              key={time.timeOfDay}
              aria-label={time.label}
              className="flex flex-col gap-2 border-t-4 border-action bg-raised p-2"
            >
              <h2 className="text-xl text-ink">{time.label}</h2>

              {/* The scoop list: everything for this part of the day. */}
              <div className="bg-panel p-3">
                <h3 className="text-base font-semibold text-muted">Scoop in all</h3>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {time.totals.map((total) => (
                    <li
                      key={`${total.feed}:${total.amount}`}
                      className="flex items-baseline justify-between gap-3 text-lg"
                    >
                      <span className="text-ink">{total.feed}</span>
                      <span className="font-semibold tabular-nums text-ink">{total.amount}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <ul className="flex flex-col gap-1.5">
                {time.stops.map((stop) => {
                  const done = isDone(stop);
                  return (
                    <li key={stop.id}>
                      <button
                        type="button"
                        onClick={() => toggle(stop)}
                        disabled={busy.has(stop.id)}
                        aria-pressed={done}
                        aria-label={`${stop.where}, ${time.label.toLowerCase()}: ${
                          done ? "fed" : "not fed yet"
                        }`}
                        className={`flex min-h-[4.5rem] w-full items-stretch gap-3 border-l-4 bg-panel p-3 text-left hover:bg-canvas disabled:opacity-40 ${
                          done ? "border-calm" : "border-action"
                        }`}
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <span
                            className={`font-heading text-lg leading-tight ${
                              done ? "text-muted line-through" : "text-ink"
                            }`}
                          >
                            {stop.where}
                          </span>
                          {done
                            ? null
                            : stop.groups.map((group) => (
                                <span key={group.name} className="flex flex-col gap-0.5">
                                  <span className="text-base font-semibold text-muted">
                                    {group.name}
                                    {group.head > 1 ? ` · ${group.head} ${group.noun}` : ""}
                                  </span>
                                  {group.lines.map((line, index) => (
                                    <span key={index} className="text-lg text-ink">
                                      <span className="font-heading text-2xl font-semibold tabular-nums">
                                        {line.scoop}
                                      </span>
                                      {line.forWhom === "" ? null : (
                                        <span className="text-muted"> {line.forWhom}</span>
                                      )}
                                      {line.into === "" ? null : (
                                        <span className="text-muted"> · {line.into}</span>
                                      )}
                                      {line.notes === undefined ? null : (
                                        <span className="block text-base text-muted">
                                          {line.notes}
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                  {group.specialNotes === undefined ? null : (
                                    <span className="text-base font-semibold text-ink">
                                      {group.specialNotes}
                                    </span>
                                  )}
                                </span>
                              ))}
                        </span>
                        {/* The one thing to do, as a word and a box: a big Feed, then Fed. */}
                        <span
                          aria-hidden
                          className={`flex min-h-16 min-w-24 shrink-0 flex-col items-center justify-center gap-1 border-2 px-2 font-heading text-lg font-semibold ${
                            done
                              ? "border-calm bg-calm text-canvas"
                              : "border-action bg-action text-action-ink"
                          }`}
                        >
                          {done ? <Check size={22} weight="bold" /> : null}
                          {done ? "Fed" : "Feed"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {loading || shelf.length === 0 ? null : (
        <section aria-labelledby="on-hand" className="flex flex-col gap-2 bg-raised p-2">
          <h2 id="on-hand" className="text-xl text-ink">
            On hand
          </h2>
          <ul className="grid grid-cols-1 gap-1.5 md:grid-cols-2 xl:grid-cols-3">
            {shelf.map((line) => {
              const days = shelfDays(line);
              return (
                <li
                  key={line.feedTypeId}
                  className="flex items-center justify-between gap-3 bg-panel p-3"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2 text-lg text-ink">
                    {line.name}
                    {line.onHand <= 0 ? (
                      <StatusChip kind="danger" label="Out" />
                    ) : line.low ? (
                      <StatusChip kind="due" label="Low" />
                    ) : null}
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="text-lg font-semibold tabular-nums text-ink">
                      {shelfAmount(line)}
                    </span>
                    {line.overUsed ? (
                      <span className="text-base text-muted">More was used than bought</span>
                    ) : days === undefined || line.onHand <= 0 ? null : (
                      <span className="text-base text-muted">{days}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </PageBody>
  );
}
