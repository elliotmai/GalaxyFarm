"use client";

import { Check } from "@phosphor-icons/react/dist/ssr";

import { useRouter } from "next/navigation";

import { Suspense, use, useState, useTransition } from "react";

import { Pill, tickBoxClass } from "@galaxy-farm/ui";
import { choreProgress, type ChoreEntry, type Ulid, type Zone } from "@galaxy-farm/core";

import { setChoreDone } from "@/app/(sitter)/sitter/_components/chore-actions";
import { wallClock, zonedNoon } from "@/lib/farm-time";
import type { PeopleNames } from "@/lib/people-names";

/**
 * Today's chores, and the tick that finishes them (spec §5.10, §4.3).
 *
 * The one thing a housesitter may write, drawn the way the admin Today screen
 * and the barn board draw the same list: one row per chore, the whole row the
 * target, a box that fills in, and a finished row staying put — struck
 * through, saying who and when — because that line is what whoever is away is
 * checking. What is left leads; what is done sinks below it; a finished day
 * says so in one green line.
 *
 * The write goes to a server action and the page re-reads. This surface has no
 * local store (a sitter's device holds nothing, see `lib/sitter-store.ts`), so
 * there is a round trip here. The box still answers the tap at once, as it
 * does on the owner's Today: a row that grays, waits a second and comes back
 * unticked reads as "it did not work", and gets tapped again. If the save
 * fails the tick is taken back and the row says why.
 */

/** A tick this device made that the page's own data does not show yet. */
interface LocalTick {
  readonly done: boolean;
  readonly at: Date;
}

/**
 * In the sitter's zone, stated rather than assumed: this is also drawn on the
 * server, which runs in UTC, and a time that changed once the page woke up in
 * the browser would read as a mistake.
 */
function timeLabel(date: Date, timeZone: string): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
}

/** "Done by Mai · 6:40", once the server has said who Mai is. */
function NamedDone({
  id,
  at,
  names,
}: {
  readonly id: string;
  readonly at: string;
  readonly names: Promise<PeopleNames>;
}) {
  const name = use(names)[id];
  return <>{name === undefined ? `Done · ${at}` : `Done by ${name} · ${at}`}</>;
}

function DoneLine({
  entry,
  timeZone,
  actorId,
  names,
}: {
  readonly entry: ChoreEntry;
  readonly timeZone: string;
  readonly actorId: Ulid | undefined;
  readonly names: Promise<PeopleNames> | undefined;
}) {
  const at = entry.completedAt === undefined ? "" : timeLabel(entry.completedAt, timeZone);
  const by = entry.completedBy;
  const plain = <>Done · {at}</>;

  if (by === undefined) return plain;
  if (by === actorId) return <>Done by you · {at}</>;
  if (names === undefined) return plain;

  // The time stands on its own while the name is on its way, and stays alone
  // if the server cannot be reached — the round still happened.
  return (
    <Suspense fallback={plain}>
      <NamedDone id={by} at={at} names={names} />
    </Suspense>
  );
}

function Box({ done }: { readonly done: boolean }) {
  return (
    <span aria-hidden className={tickBoxClass(done)}>
      {done ? <Check aria-hidden size={16} weight="bold" /> : null}
    </span>
  );
}

export function SitterChores({
  entries,
  day,
  timeZone,
  zones,
  mayTick,
  actorId,
  names,
}: {
  readonly entries: readonly ChoreEntry[];
  /** Now, as a real instant. */
  readonly day: Date;
  /** The sitter's device zone; the day on screen is the day there. */
  readonly timeZone: string;
  readonly zones: readonly Zone[];
  readonly mayTick: boolean;
  readonly actorId?: Ulid | undefined;
  readonly names?: Promise<PeopleNames> | undefined;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [ticks, setTicks] = useState<ReadonlyMap<string, LocalTick>>(new Map());
  const [error, setError] = useState<string | undefined>();

  // What the screen shows: the page's rows, with this device's own ticks laid
  // over them until the page has caught up (or for good, if a refresh fails
  // and the last page that loaded is all there is).
  const agrees = (entry: ChoreEntry, tick: LocalTick) =>
    tick.done === (entry.completedAt !== undefined);
  const shown = entries.map((entry): ChoreEntry => {
    const tick = ticks.get(entry.id);
    if (tick === undefined || agrees(entry, tick)) return entry;
    if (!tick.done) {
      return Object.fromEntries(
        Object.entries(entry).filter(([key]) => key !== "completedAt" && key !== "completedBy"),
      ) as unknown as ChoreEntry;
    }
    return {
      ...entry,
      completedAt: tick.at,
      ...(actorId === undefined ? {} : { completedBy: actorId }),
    };
  });

  // A tick the page now shows for itself is dropped, so that a later change
  // from somewhere else (the owner un-ticking it) is not painted over.
  const [seen, setSeen] = useState(entries);
  if (seen !== entries) {
    setSeen(entries);
    const waiting = new Map(
      [...ticks].filter(([id, tick]) => {
        const entry = entries.find((candidate) => candidate.id === id);
        return entry !== undefined && !agrees(entry, tick);
      }),
    );
    if (waiting.size !== ticks.size) setTicks(waiting);
  }

  const zoneName = (id: Ulid | undefined) =>
    id === undefined ? undefined : zones.find((zone) => zone.id === id)?.name;

  const wall = wallClock(day, timeZone);
  const screenDay = `${wall.getFullYear()}-${String(wall.getMonth() + 1).padStart(2, "0")}-${String(wall.getDate()).padStart(2, "0")}`;

  const progress = choreProgress(shown);
  const open = shown.filter((entry) => entry.completedAt === undefined);
  const done = shown.filter((entry) => entry.completedAt !== undefined);

  function toggle(entry: ChoreEntry) {
    const next = entry.completedAt === undefined;
    setError(undefined);
    setTicks((before) => new Map(before).set(entry.id, { done: next, at: new Date() }));

    startTransition(async () => {
      const result = await setChoreDone({
        ...(entry.taskId === undefined ? {} : { taskId: entry.taskId }),
        ...(entry.templateId === undefined ? {} : { templateId: entry.templateId }),
        // A derived chore — the weather's covers or ice — has neither; its own
        // id is the key the server re-derives it by.
        ...(entry.taskId === undefined && entry.templateId === undefined
          ? { sourceKey: entry.id }
          : {}),
        // The day on screen, not "today": a tick landing at ten past midnight
        // belongs to the evening round it finished. Sent as noon in the
        // sitter's zone, as an absolute instant, so the server reads back the
        // same day rather than reinterpreting a bare date in its own zone.
        day: zonedNoon(screenDay, timeZone).toISOString(),
        done: next,
      }).catch(() => ({ ok: false as const, error: "No signal. Try again in a moment." }));

      if (result.ok) {
        router.refresh();
        return;
      }
      // Taken back, and said: the box must not claim a tick the farm never got.
      setTicks((before) => {
        const after = new Map(before);
        // crud-guard: allow-unconfirmed — drops an in-memory tick; nothing persisted is removed
        after.delete(entry.id);
        return after;
      });
      setError(`"${entry.title}" was not saved. ${result.error}`);
    });
  }

  const row = (entry: ChoreEntry) => {
    const finished = entry.completedAt !== undefined;
    const late = !finished && entry.overdue;
    const facts = [
      entry.detail,
      zoneName(entry.zoneId),
      `by ${timeLabel(entry.dueAt, timeZone)}`,
    ].filter((part): part is string => part !== undefined && part !== "");

    const face = (
      <>
        <Box done={finished} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className={["text-density", finished ? "text-muted line-through" : "text-ink"].join(
              " ",
            )}
          >
            {entry.title}
          </span>
          <span
            className={[
              "text-sm [font-variant-numeric:tabular-nums]",
              late ? "font-medium text-danger" : "text-muted",
            ].join(" ")}
          >
            {finished ? (
              <DoneLine entry={entry} timeZone={timeZone} actorId={actorId} names={names} />
            ) : (
              <>
                {late ? "Late · " : ""}
                {facts.join(" · ")}
              </>
            )}
          </span>
        </span>
        {entry.carriedOver && !finished ? <Pill tone="danger">Owed</Pill> : null}
      </>
    );

    return (
      <li key={entry.id}>
        {mayTick ? (
          // The whole row is the label, so the target is the line and not a
          // 28px box — the hand doing the ticking is often in a glove. A real
          // checkbox underneath: announced as one, and Space toggles it.
          <label className="flex min-h-[64px] cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-canvas">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={finished}
              onChange={() => toggle(entry)}
            />
            {face}
          </label>
        ) : (
          <div className="flex min-h-[64px] items-center gap-3 px-4 py-2.5">{face}</div>
        )}
      </li>
    );
  };

  return (
    <section aria-labelledby="sitter-today" className="flex min-w-0 flex-col gap-2.5">
      <h2 id="sitter-today" className="gf-label">
        Today
        {shown.length === 0 ? "" : progress.open === 0 ? " · done" : ` · ${progress.open} to do`}
        {mayTick ? "" : " · read-only"}
      </h2>

      {entries.length === 0 ? (
        <p className="rounded-density border border-rule bg-panel px-4 py-3 text-sm text-muted">
          Nothing on today&rsquo;s list. The routine below still applies.
        </p>
      ) : (
        <>
          {progress.open === 0 ? (
            <p className="flex items-center gap-2.5 rounded-density bg-calm/15 px-4 py-3 text-calm">
              <Check aria-hidden size={20} weight="bold" />
              <span className="font-semibold">All done for today. Thank you.</span>
            </p>
          ) : (
            <div className="flex flex-col gap-2 rounded-density border border-rule bg-panel px-4 py-3">
              <span className="text-density font-semibold text-ink [font-variant-numeric:tabular-nums]">
                {progress.done} of {progress.total} done
              </span>
              <div
                role="progressbar"
                aria-label="Chores done today"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
                className="h-2 overflow-hidden rounded-full bg-raised"
              >
                <div
                  className="h-full rounded-full bg-action transition-[width]"
                  style={{ width: `${Math.round(progress.fraction * 100)}%` }}
                />
              </div>
            </div>
          )}

          {error === undefined ? null : (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}

          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {open.map(row)}
            {done.map(row)}
          </ul>
        </>
      )}
    </section>
  );
}
