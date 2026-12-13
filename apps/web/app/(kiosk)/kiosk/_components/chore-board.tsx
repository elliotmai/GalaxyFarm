"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Check, CaretRight, Circle } from "@phosphor-icons/react/dist/ssr";

import { useToast } from "@galaxy-farm/ui";
import {
  choreProgress,
  displayName,
  type Animal,
  type ChoreEntry,
  type Zone,
} from "@galaxy-farm/core";

import type { setKioskChoreDone } from "@/app/(kiosk)/kiosk/_actions";
import { KEPT_NOTE, keptShows, useKeptTaps } from "@/app/(kiosk)/kiosk/_components/kept-taps";
import { KioskFetching } from "@/app/(kiosk)/kiosk/_components/kiosk-header";
import { useSyncEngine } from "@/app/_components/sync-provider";
import { groupChoresForBoard } from "@/lib/chores";
import { roundTargets, stopName, type FeedingRound } from "@/lib/feeding-rounds";
import type { PeopleNames } from "@/lib/people-names";
import { useEggHandoff } from "@/lib/use-egg-handoff";

/**
 * A day's chores on a kiosk board, checkable in place (spec §4.4, §5.1, §5.10).
 *
 * One component behind both boards that show the day — Today's Chores and the
 * housesitter board — because they are the same list of the same day, and two
 * copies of the tick would be two chances to write the un-tick wrongly.
 *
 * Sectioned by the part of the day and flat within it — feeding trips and
 * template chores in one list, in due order, the finished ones sinking to the
 * bottom of their section. Who a chore is about rides the row itself (the
 * ration in a feed's title, the animal or pen as a small tag), because on a
 * one-screen board every heading costs a row.
 *
 * Built to fit one screen. This is a kiosk on a post, glanced at with an
 * armful of feed, and a day that needs scrolling is a day whose evening half
 * gets forgotten. So the parts of the day sit side by side as columns, and
 * each chore is one row: the row ticks it, and a chore with more to say than
 * its line can hold gets a separate expander that opens the detail without
 * ticking anything.
 *
 * The tick goes through `setKioskChoreDone` — the kiosk's own server action,
 * with its capability check and its attribution to the screen — by way of the
 * kept-taps list, so a tick made with no signal is kept on the screen, stays
 * drawn, and is sent when the signal is back (decision 100). It does not
 * make the finger wait for the round trip: the row moves the moment it is
 * tapped, the write happens behind it, and the tick is put back with an error
 * if the farm refuses it. The overrides that carry that are dropped as soon as
 * the synced store agrees, so the server stays the authority.
 *
 * Every tick answers at the bottom edge with Undo for ten seconds (decision
 * 99). One toast at a time: a second tick takes the first one's place, and
 * the first row is still on the board to tap. Undo un-ticks the rows that tap
 * wrote and no others, so a pen ticked in the feed room before its round was
 * ticked here keeps its own time and name.
 *
 * Ticking off the egg round opens Egg Quick-Entry once the tick has landed,
 * so the count is taken with the basket still in hand, and the egg screen
 * hands back to this board when it is logged. Only on the way to done — and
 * only once the farm has accepted the tick, so a refused one leaves you on the
 * board with the error rather than on a screen for a chore that is not done.
 */

/**
 * The day on screen, as an absolute instant rather than a bare calendar
 * string — noon in *this device's* real timezone, serialized so the server
 * reads back the same instant rather than reinterpreting a bare date in its
 * own timezone (which is what silently shifted a tick onto the wrong day for
 * any farm whose local time isn't close to the server's).
 */
/** What the server finds a chore by: its stored row, its template, or its derived key. */
type TickTarget = Pick<
  Parameters<typeof setKioskChoreDone>[0],
  "taskId" | "templateId" | "sourceKey"
>;

/** A tick kept with no signal: its place in the list, and what it was for. */
interface HeldTick {
  readonly id: string;
  readonly target: TickTarget;
}

/** One toast for ticks, however many are made (see `ToastOptions.key`). */
const TICK_TOAST = "kiosk-tick";

function dayString(date: Date): string {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0).toISOString();
}

/**
 * "Done by Sam · 6:40", or "Done · 6:40" while the name is on its way — and
 * for good if the server cannot be reached.
 */
function doneBy(entry: ChoreEntry, names: PeopleNames | undefined): string {
  const at =
    entry.completedAt === undefined
      ? ""
      : entry.completedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const name = entry.completedBy === undefined ? undefined : names?.[entry.completedBy];
  return name === undefined ? `Done · ${at}` : `Done by ${name} · ${at}`;
}

export function ChoreBoard({
  entries,
  rounds,
  animals,
  zones,
  day,
  names,
}: {
  readonly entries: readonly ChoreEntry[];
  /**
   * Feeding folded into one row per part of the day (`collapseFeedingRounds`).
   * Absent on the housesitter board, which lists every pen with its amounts.
   */
  readonly rounds?: ReadonlyMap<string, FeedingRound> | undefined;
  readonly animals: readonly Animal[];
  readonly zones: readonly Zone[];
  readonly day: Date;
  /** Who ticked what, resolved on the server; never rejects. */
  readonly names?: Promise<PeopleNames> | undefined;
}) {
  const { syncNow, caughtUp } = useSyncEngine();
  const { show } = useToast();
  const { kept, send, takeBack } = useKeptTaps();
  const eggHandoff = useEggHandoff();
  const [, startTransition] = useTransition();
  /** In-flight rows, so a double tap cannot write the same chore twice. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** What each tapped row shows until the store catches up. */
  const [overrides, setOverrides] = useState<ReadonlyMap<string, Date | undefined>>(new Map());
  /*
   * Read once, at the board: a finished row is mounted only when its part of
   * the day is unfolded, and should not have to wait on the promise itself.
   */
  const [known, setKnown] = useState<PeopleNames>();
  useEffect(() => {
    let live = true;
    void names?.then((resolved) => {
      if (live) setKnown(resolved);
    });
    return () => {
      live = false;
    };
  }, [names]);
  /** Rows whose detail somebody opened. Opening one ticks nothing. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** Fully finished parts of the day somebody unfolded to look back over. */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  /*
   * Drop an override once the store agrees with it — from there the synced
   * record (and any other device's edits) is the authority again. An id the
   * sheet no longer produces is dropped too: a ticked feeding occurrence
   * comes back from the store as a stored row under a new id.
   */
  useEffect(() => {
    setOverrides((current) => {
      if (current.size === 0) return current;

      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      const next = new Map(current);
      for (const [id, completedAt] of current) {
        const entry = byId.get(id);
        if (
          entry === undefined ||
          (entry.completedAt !== undefined) === (completedAt !== undefined)
        ) {
          // crud-guard: allow-unconfirmed — drops a render-local override, nothing persisted
          next.delete(id);
        }
      }
      return next.size === current.size ? current : next;
    });
  }, [entries]);

  // A tick still waiting to send is drawn too, so a screen that restarts
  // with no signal comes back showing what was ticked on it.
  const waiting = keptShows(kept, "chore");
  const shown = entries.map((entry) => {
    if (overrides.has(entry.id)) return { ...entry, completedAt: overrides.get(entry.id) };
    const held = waiting.get(entry.id);
    if (held === undefined || (held !== false) === (entry.completedAt !== undefined)) return entry;
    return { ...entry, completedAt: typeof held === "string" ? new Date(held) : undefined };
  });
  const sections = groupChoresForBoard(shown);
  const progress = choreProgress(shown);

  const whereLabel = (entry: ChoreEntry): string | undefined => {
    if (entry.animalId !== undefined) {
      const animal = animals.find((candidate) => candidate.id === entry.animalId);
      return animal === undefined ? undefined : displayName(animal);
    }
    if (entry.zoneId !== undefined) return zones.find((zone) => zone.id === entry.zoneId)?.name;
    return undefined;
  };

  function toggle(entry: ChoreEntry) {
    if (busy.has(entry.id)) return;
    const done = entry.completedAt === undefined;
    // A feeding round is every pen in it still open (or all of them, to
    // un-tick), each under its own trip id, so the feed room agrees.
    const round = rounds?.get(entry.id);
    const stops = round === undefined ? [entry] : roundTargets(round).stops;
    change(
      entry,
      stops.map((stop) => ({
        ...(stop.taskId === undefined ? {} : { taskId: stop.taskId }),
        ...(stop.templateId === undefined ? {} : { templateId: stop.templateId }),
        // A derived feeding trip has neither a row nor a template — its own
        // id is the key the server re-derives it by.
        ...(stop.taskId === undefined && stop.templateId === undefined
          ? { sourceKey: stop.id }
          : {}),
      })),
      done,
      [entry.id],
      false,
    );
  }

  /**
   * Tick or un-tick `targets`, with `rows` moving on the board at once.
   * `undoing` is the toast's Undo: it says so and offers nothing further.
   */
  function change(
    entry: ChoreEntry,
    targets: readonly TickTarget[],
    done: boolean,
    rows: readonly string[],
    undoing: boolean,
  ) {
    // The row moves now; the write follows. Waiting for the round trip and
    // the sync pull is a visible pause between the tap and anything happening,
    // and a button that hesitates gets tapped again.
    setBusy((current) => new Set(current).add(entry.id));
    setOverrides((current) => {
      const next = new Map(current);
      for (const id of rows) next.set(id, done ? new Date() : undefined);
      return next;
    });

    startTransition(async () => {
      let failed: string | undefined;
      const written: string[] = [];
      const held: HeldTick[] = [];
      // What a kept tick draws: when it was done, or that it is not.
      const draws = Object.fromEntries(
        rows.map((id) => [id, done ? new Date().toISOString() : false]),
      );
      for (const target of targets) {
        const outcome = await send("chore", { ...target, day: dayString(day), done }, draws);
        if (!outcome.ok) failed = outcome.error;
        else if ("kept" in outcome) held.push({ id: outcome.kept, target });
        else if (outcome.id !== undefined) written.push(outcome.id);
      }

      setBusy((current) => new Set([...current].filter((id) => id !== entry.id)));

      if (failed !== undefined) {
        // Put the tick back the way it was, and say why.
        setOverrides((current) => new Map([...current].filter(([id]) => !rows.includes(id))));
        show({ message: failed, tone: "danger" });
        return;
      }
      if (undoing) {
        show({ message: "Taken back", tone: "success", key: TICK_TOAST });
      } else if (!eggHandoff(entry, !done)) {
        // (When the egg screen takes over there is no toast: the row is on
        // the board to un-tick when it hands back.)
        show({
          message: `${entry.title}: ${done ? "done" : "not done"}${held.length > 0 ? `. ${KEPT_NOTE}` : ""}`,
          tone: "success",
          key: TICK_TOAST,
          action: {
            label: "Undo",
            onAct: () => {
              // A tick that never left this screen is dropped from the list.
              // One that has gone since is un-ticked like any other.
              const gone = held.filter((tick) => !takeBack(tick.id)).map((tick) => tick.target);
              const back = [...written.map((taskId) => ({ taskId })), ...gone];
              if (back.length === 0) {
                setOverrides(
                  (current) => new Map([...current].filter(([id]) => !rows.includes(id))),
                );
                show({ message: "Taken back", tone: "success", key: TICK_TOAST });
                return;
              }
              change(
                entry,
                back,
                !done,
                // A derived trip comes back from the store under its row's id.
                [entry.id, ...written],
                true,
              );
            },
          },
        });
      }
      await syncNow();
    });
  }

  function toggleDetail(id: string) {
    setOpened((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        // crud-guard: allow-unconfirmed — closes an expander, nothing persisted
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleSection(label: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(label)) {
        // crud-guard: allow-unconfirmed — folds a section, nothing persisted
        next.delete(label);
      } else {
        next.add(label);
      }
      return next;
    });
  }

  /*
   * Read from across the barn (audit E4): the name is 24px and wraps instead
   * of ending in "…", and where it is, whether it is late and the amounts sit
   * on one 16px line under it. Nothing on the board is smaller than 16px.
   */
  const row = (entry: ChoreEntry) => {
    const finished = entry.completedAt !== undefined;
    const where = whereLabel(entry);
    const open = opened.has(entry.id);
    const round = rounds?.get(entry.id);
    // A round always opens — to its pens, done or not.
    const expandable = round !== undefined || (entry.detail !== undefined && !finished);
    const under = [where, open ? undefined : entry.detail].filter(
      (part): part is string => part !== undefined,
    );

    return (
      <li
        key={entry.id}
        className={`border-l-4 bg-panel ${
          finished ? "border-calm" : entry.overdue ? "border-danger" : "border-edge"
        }`}
      >
        <div className="flex items-stretch">
          <button
            type="button"
            onClick={() => toggle(entry)}
            disabled={busy.has(entry.id)}
            aria-pressed={finished}
            className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left hover:bg-raised disabled:opacity-40"
          >
            <span
              aria-hidden
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${
                finished ? "border-calm bg-calm text-canvas" : "border-edge text-transparent"
              }`}
            >
              <Check aria-hidden size={18} weight="bold" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span
                className={`text-2xl leading-tight [overflow-wrap:anywhere] ${
                  finished ? "text-muted line-through" : "font-medium text-ink"
                }`}
              >
                {entry.title}
              </span>
              {finished ? (
                entry.completedAt === undefined ? null : (
                  <span className="truncate text-base text-muted">{doneBy(entry, known)}</span>
                )
              ) : !entry.overdue && under.length === 0 ? null : (
                <span className="truncate text-base text-muted">
                  {entry.overdue ? (
                    <span className="font-semibold text-danger">
                      Late{under.length === 0 ? "" : " · "}
                    </span>
                  ) : null}
                  {under.join(" · ")}
                </span>
              )}
            </span>
          </button>

          {!expandable ? null : (
            // Its own target, beside the tick rather than inside it: reading
            // the full instruction must never count as doing the chore.
            <button
              type="button"
              onClick={() => toggleDetail(entry.id)}
              aria-expanded={open}
              aria-label={
                round === undefined
                  ? open
                    ? "Hide the detail"
                    : "Show the whole detail"
                  : open
                    ? "Hide the pens"
                    : "Show the pens and amounts"
              }
              className="flex w-16 shrink-0 items-center justify-center border-l border-rule text-lg text-muted hover:bg-raised"
            >
              <CaretRight
                aria-hidden
                size={24}
                weight="bold"
                className={`transition-transform ${open ? "rotate-90" : ""}`}
              />
            </button>
          )}
        </div>

        {open && round !== undefined ? (
          <div className="border-t border-rule px-3 py-2">
            <ul className="flex flex-col gap-1.5">
              {round.stops.map((stop) => {
                const fed = overrides.has(entry.id)
                  ? overrides.get(entry.id) !== undefined
                  : stop.completedAt !== undefined;
                const pen = whereLabel(stop);
                return (
                  <li key={stop.id} className="flex items-baseline gap-2 text-base">
                    <span
                      aria-label={fed ? "Fed" : "Not fed yet"}
                      className={fed ? "font-bold text-calm" : "text-muted"}
                    >
                      {fed ? (
                        <Check aria-hidden size={16} weight="bold" className="inline" />
                      ) : (
                        <Circle aria-hidden size={16} className="inline" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className={fed ? "text-muted" : "font-semibold text-ink"}>
                        {stopName(stop)}
                      </span>
                      {pen === undefined ? null : <span className="text-muted"> · {pen}</span>}
                      {stop.detail === undefined ? null : (
                        <span className="block text-muted">{stop.detail}</span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            <Link
              href="/kiosk/feed-room"
              className="mt-2 inline-flex min-h-16 items-center text-base font-semibold text-action underline-offset-2 hover:underline"
            >
              Feed room: scoop and tick pen by pen
            </Link>
          </div>
        ) : open && entry.detail !== undefined ? (
          <p className="whitespace-pre-wrap border-t border-rule px-3 py-2 text-base text-muted">
            {entry.detail}
          </p>
        ) : null}
      </li>
    );
  };

  if (entries.length === 0) {
    // Strictly false: a screen that has never finished a pull holds no list to call empty.
    if (caughtUp === false) return <KioskFetching />;
    return <p className="text-muted">Nothing on today's list.</p>;
  }

  const allDone = progress.open === 0;
  const nowHour = new Date().getHours();
  const currentLabel = sections.find(
    (section) =>
      section.label !== "Owed from earlier" &&
      section.entries.some((entry) => entry.completedAt === undefined) &&
      sectionHours(section.label)(nowHour),
  )?.label;

  return (
    <div className="flex flex-col gap-density">
      {/* The whole day as one sentence and one bar, readable from the alley. */}
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-baseline gap-x-3 text-base text-muted">
          <span className="font-heading text-[1.6em] leading-none text-ink">
            {allDone ? "All done" : `${progress.open} to go`}
          </span>
          <span>
            {progress.done} of {progress.total} done
            {progress.overdue > 0 ? (
              <span className="font-semibold text-danger"> · {progress.overdue} late</span>
            ) : null}
          </span>
        </p>
        <div
          role="progressbar"
          aria-label="Chores done today"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
          className="h-2 w-full bg-raised"
        >
          <div className="h-full bg-calm" style={{ width: `${progress.fraction * 100}%` }} />
        </div>
      </div>

      {/* The parts of the day side by side: two across on a barn tablet, so a name has room. */}
      <div className="grid grid-cols-1 items-start gap-density sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {sections.map((section) => {
          const todo = section.entries.filter((entry) => entry.completedAt === undefined);
          const done = section.entries.filter((entry) => entry.completedAt !== undefined);
          const folded = !expanded.has(section.label);
          const isNow = section.label === currentLabel;
          // Red only while something here is still owed: a late chore ticked today stays in
          // this section as finished, and a finished section is not an alarm.
          const owed = section.label === "Owed from earlier" && todo.length > 0;

          return (
            <section
              key={section.label}
              className={`flex flex-col gap-2 border-t-4 bg-raised p-2 ${
                owed ? "border-danger" : isNow ? "border-action" : "border-rule"
              }`}
            >
              <header className="flex items-baseline justify-between gap-2">
                <h3 className={`text-lg ${owed ? "text-danger" : "text-ink"}`}>{section.label}</h3>
                <span className="text-base text-muted">
                  {todo.length === 0 ? "done" : `${todo.length} to do`}
                </span>
              </header>

              {todo.length === 0 ? null : <ul className="flex flex-col gap-1">{todo.map(row)}</ul>}

              {done.length === 0 ? null : (
                <>
                  <button
                    type="button"
                    onClick={() => toggleSection(section.label)}
                    aria-expanded={!folded}
                    className="flex min-h-16 items-center justify-between gap-2 px-1 text-left text-base text-muted hover:text-ink"
                  >
                    <span>{done.length} finished</span>
                    <span aria-hidden>{folded ? "Show" : "Hide"}</span>
                  </button>
                  {folded ? null : <ul className="flex flex-col gap-1">{done.map(row)}</ul>}
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** Which hours of the day a board section covers; mirrors `groupChoresForBoard`. */
function sectionHours(label: string): (hour: number) => boolean {
  switch (label) {
    case "Morning":
      return (hour) => hour < 12;
    case "Midday":
      return (hour) => hour >= 12 && hour < 15;
    case "Evening":
      return (hour) => hour >= 15 && hour < 21;
    default:
      return (hour) => hour >= 21;
  }
}
