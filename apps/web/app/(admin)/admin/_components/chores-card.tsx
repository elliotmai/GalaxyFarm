"use client";

import { CaretRight, Check } from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { Suspense, use, useState } from "react";

import { tickBoxClass, useToast } from "@galaxy-farm/ui";
import {
  choreDaySheet,
  choreProgress,
  startOfDay,
  taskSchema,
  type ChoreEntry,
  type ChoreTemplate,
  type Task,
  type Ulid,
  type FeedingPlan,
  type Zone,
} from "@galaxy-farm/core";

import { tickToast, toggleChore } from "@/lib/chores";
import { launchCheck } from "@/lib/chore-flight";
import { useEggHandoff } from "@/lib/use-egg-handoff";
import { useMutations } from "@/lib/local/mutations";
import type { FeedType } from "@galaxy-farm/module-feed";
import type { Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import { eggChoresFor } from "@/lib/egg-chores";
import { feedingChoreText, feedingChoresFor } from "@/lib/feeding-chores";
import {
  cattleFeedingKeys,
  collapseFeedingRounds,
  feedingKeyOf,
  roundTargets,
  stopName,
  type FeedingRound,
} from "@/lib/feeding-rounds";
import { useRecords } from "@/lib/local/use-records";
import { useWeatherChores, type WeatherChores } from "@/lib/use-weather-chores";

/**
 * Today's feeding and chores, on the Today screen (spec §7).
 *
 * The same day sheet the barn kiosk draws: `choreDaySheet` over the stored
 * tasks, the templates and the feeding trips derived from the plans — the
 * exact reads and derivation `/kiosk/chores` makes — so a tick on the phone
 * and a tick on the post are ticks on one list, and the count above it says
 * the same number in both places.
 *
 * Drawn by place (lib/today-jobs.ts) rather than in the kiosk's parts of the
 * day: a person walking the farm does everything at the coop, then everything
 * in the barn. Each line is a box that fills in, the shape a chore list has on
 * paper. A finished line folds away under its place, still saying who ticked it
 * and when: that is the record somebody away from the farm is checking.
 */

/**
 * Who a completion is attributed to, by id — people and barn screens both,
 * because a kiosk tick is written as the screen. Read on the server: the
 * users table never reaches a device (§4.3).
 */
export type PeopleNames = Readonly<Record<string, string>>;

export interface ChoreSheet {
  /** Feeding folded into one round per part of the day (`collapseFeedingRounds`). */
  readonly sheet: readonly ChoreEntry[];
  /** The trips behind each round, by the round's id. */
  readonly rounds: ReadonlyMap<string, FeedingRound>;
  readonly feeding: readonly ChoreEntry[];
  readonly chores: readonly ChoreEntry[];
  readonly progress: ReturnType<typeof choreProgress>;
  readonly busy: string | undefined;
  readonly tick: (entry: ChoreEntry) => Promise<void>;
  /** What the forecast made of the day, for Today's quiet line. */
  readonly weather: WeatherChores;
}

/**
 * Today's sheet and the tick that changes it.
 *
 * A hook rather than a card so the Today screen can count what is overdue in
 * its "Needs you" list from the same sheet the checklists draw.
 */
export function useChoreSheet(propertyId: Ulid, actorId: Ulid): ChoreSheet {
  const query = { propertyId };
  const { records: tasks } = useRecords<Task>("tasks", query);
  const { records: templates } = useRecords<ChoreTemplate>("choreTemplates", query);
  // The same reads the kiosk board makes, for the same reason: feeding is
  // derived from the plans, and a phone that left it out would disagree with
  // the screen in the barn.
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  // The egg round rides the flocks (§5.4), not a template.
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const { records: flockAdjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);

  const api = useMutations<Task>("tasks", "tasks", taskSchema, propertyId, actorId);
  const { show } = useToast();
  const eggHandoff = useEggHandoff();
  const [busy, setBusy] = useState<string | undefined>();

  const now = new Date();
  const today = startOfDay(now);
  const feeding = feedingChoresFor(
    plans,
    feedingChoreText({ zones, feeds, propertyId }),
    today,
    now,
  );
  // The weather's jobs — covers before a freeze, ice on a freezing morning —
  // sit in the chore list rather than beside it, so they are ticked the same
  // way and the kiosk shows them too.
  const weather = useWeatherChores(propertyId, today, now);
  const sheet = choreDaySheet(
    {
      tasks,
      templates,
      derived: [
        ...feeding,
        ...eggChoresFor({ flocks, adjustments: flockAdjustments, zones }, today, now),
        ...weather.derived,
      ],
      weather: weather.weather,
      weatherArrives: weather.arrives,
    },
    today,
    now,
  );

  // Cattle feeding shows as one round per part of the day; the pens and
  // amounts are on the Feed page. Pets and other species keep a row each. A ticked trip keeps its `feeding:` key as `sourceKey`,
  // which is how a round finds it again.
  const { entries: collapsed, rounds } = collapseFeedingRounds(
    sheet,
    cattleFeedingKeys(plans, today),
  );
  const isFeeding = (entry: ChoreEntry) =>
    rounds.has(entry.id) || feedingKeyOf(entry) !== undefined;

  async function tick(entry: ChoreEntry) {
    const round = rounds.get(entry.id);
    if (round !== undefined) {
      setBusy(entry.id);
      try {
        // One tap feeds the whole round: every pen still open, or all of them
        // back to open. Pens ticked one at a time on the Feed page keep theirs.
        const { stops, done } = roundTargets(round);
        let failed = false;
        const written = [];
        for (const stop of stops) {
          const result = await toggleChore(api, {
            entry: stop,
            template: undefined,
            date: today,
            at: new Date(),
            actorId,
          });
          if (result.ok) written.push({ entry: stop, task: result.value });
          else failed = true;
        }
        if (failed) show({ message: "Could not tick all of that off", tone: "danger" });
        // Undo puts back the pens this tap changed, and no others.
        else show(tickToast(api, entry.title, done, written));
      } finally {
        setBusy(undefined);
      }
      return;
    }

    setBusy(entry.id);
    try {
      // A toggle: ticking a finished chore un-ticks it, and `toggleChore` owns
      // the subtle half of that.
      const result = await toggleChore(api, {
        entry,
        template: templates.find((candidate) => candidate.id === entry.templateId),
        date: today,
        at: new Date(),
        actorId,
      });

      if (!result.ok) {
        show({ message: "Could not tick that off", tone: "danger" });
        return;
      }
      // Ticking off the egg round opens the egg count, which has the floor
      // then; any other tick says so, with Undo.
      if (!eggHandoff(entry, entry.completedAt !== undefined)) {
        show(
          tickToast(api, entry.title, entry.completedAt === undefined, [
            { entry, task: result.value },
          ]),
        );
      }
    } finally {
      setBusy(undefined);
    }
  }

  return {
    sheet: collapsed,
    rounds,
    feeding: collapsed.filter(isFeeding),
    chores: collapsed.filter((entry) => !isFeeding(entry)),
    progress: choreProgress(collapsed),
    busy,
    tick,
    weather,
  };
}

function timeOf(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** "Done by Sam · 6:40", once the server has said who Sam is. */
function NamedDone({
  id,
  at,
  names,
}: {
  readonly id: Ulid;
  readonly at: string;
  readonly names: Promise<PeopleNames>;
}) {
  const name = use(names)[id];
  return <>{name === undefined ? `Done · ${at}` : `Done by ${name} · ${at}`}</>;
}

function DoneLine({
  entry,
  actorId,
  names,
}: {
  readonly entry: ChoreEntry;
  readonly actorId: Ulid;
  readonly names: Promise<PeopleNames> | undefined;
}) {
  const at = entry.completedAt === undefined ? "" : timeOf(entry.completedAt);
  const by = entry.completedBy;
  const plain = <>Done · {at}</>;

  if (by === undefined) return plain;
  if (by === actorId) return <>Done by You · {at}</>;
  if (names === undefined) return plain;

  // The time stands on its own while the name is on its way, and stays alone
  // if the server cannot be reached — the round still happened.
  return (
    <Suspense fallback={plain}>
      <NamedDone id={by} at={at} names={names} />
    </Suspense>
  );
}

/** What a row says under its title: where, or which animal. */
export type JobWhere = (entry: ChoreEntry) => string | undefined;

/**
 * The jobs at one place: the ones left as rows to tick, the finished ones
 * folded into one gray line under them.
 */
export function JobList({
  id,
  title,
  heading: Heading = "h3",
  open,
  done,
  tone,
  chores,
  where,
  stopWhere = where,
  actorId,
  names,
}: {
  readonly id: string;
  readonly title: string;
  /** The heading's level, for a page where the list sits right under the title. */
  readonly heading?: "h2" | "h3";
  readonly open: readonly ChoreEntry[];
  readonly done: readonly ChoreEntry[];
  /** "late" for what was left from an earlier day: the heading and its rows read in red. */
  readonly tone?: "late" | undefined;
  readonly chores: Pick<ChoreSheet, "busy" | "tick" | "rounds">;
  readonly where: JobWhere;
  /** The pen beside each stop of an opened feeding round. */
  readonly stopWhere?: JobWhere;
  readonly actorId: Ulid;
  readonly names?: Promise<PeopleNames> | undefined;
}) {
  const { busy, tick, rounds } = chores;
  /** Rounds somebody opened to see the pens. Opening one ticks nothing. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** Finished jobs are one line until somebody asks to see them. */
  const [shown, setShown] = useState(false);
  /**
   * The chore ticked last, and where it stood in the list. It keeps that place,
   * struck through, until another is ticked or the focus leaves the list: the
   * box under the finger or the cursor is still the one that was pressed, so a
   * second press unticks it (audit J6). Without this the row jumped into the
   * folded "done" line and the keyboard lost its place.
   */
  const [held, setHeld] = useState<{ readonly id: string; readonly at: number }>();
  if (open.length === 0 && done.length === 0) return null;

  const kept = held === undefined ? undefined : done.find((entry) => entry.id === held.id);
  const listed =
    kept === undefined || held === undefined
      ? open
      : [...open.slice(0, held.at), kept, ...open.slice(held.at)];
  const folded = kept === undefined ? done : done.filter((entry) => entry !== kept);

  const press = (entry: ChoreEntry, from?: Element | null) => {
    // Not `disabled` while it saves: a disabled box drops the focus it holds.
    if (busy === entry.id) return;
    if (entry.completedAt === undefined) {
      // Her place among the open ones: that is where she is put back once she is done.
      setHeld({ id: entry.id, at: Math.max(0, open.indexOf(entry)) });
      if (from) launchCheck(from, entry.zoneId);
    }
    void tick(entry);
  };

  const toggleOpen = (id: string) =>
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

  const row = (entry: ChoreEntry) => {
    const isDone = entry.completedAt !== undefined;
    const late = !isDone && (entry.overdue || tone === "late");
    const facts = [entry.detail, where(entry)].filter(
      (part): part is string => part !== undefined && part !== "",
    );
    const round = rounds.get(entry.id);
    const isOpen = opened.has(entry.id);

    const text = (
      <>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`text-density ${isDone ? "text-muted line-through" : "text-ink"}`}>
            {entry.title}
          </span>
          {isDone || facts.length > 0 ? (
            <span className="text-sm text-muted [font-variant-numeric:tabular-nums]">
              {isDone ? (
                <DoneLine entry={entry} actorId={actorId} names={names} />
              ) : (
                facts.join(" · ")
              )}
            </span>
          ) : null}
        </span>
        {/* Late is a word of its own, not a color on the line. */}
        {late && tone !== "late" ? (
          <span className="shrink-0 text-sm font-bold text-danger">Late</span>
        ) : null}
      </>
    );

    // A chore the Chores page can open has its own tick and its own link. A
    // feeding round has no edit form, so its whole row still ticks.
    const separated =
      round === undefined && (entry.taskId !== undefined || entry.templateId !== undefined);

    return (
      <li key={entry.id}>
        <div className="flex items-stretch">
          {separated ? (
            <>
              {/* The tick is its own target, 44px at least, with a real checkbox
                  inside: it is announced as one, and Space toggles it. Its name
                  is the chore's title, since the text beside it is a link. */}
              <label className="flex min-h-target w-14 min-w-target shrink-0 cursor-pointer items-center justify-center hover:bg-canvas">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  aria-label={entry.title}
                  checked={isDone}
                  aria-busy={busy === entry.id}
                  onChange={(event) => press(entry, event.currentTarget.parentElement)}
                />
                <span aria-hidden className={tickBoxClass(isDone)}>
                  {isDone ? <Check aria-hidden size={14} weight="bold" /> : null}
                </span>
              </label>
              <Link
                href={`/admin/chores#chore=${encodeURIComponent(entry.id)}`}
                className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2 pr-4 text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
              >
                {text}
              </Link>
            </>
          ) : (
            // The whole row is the label, so the target is the line and not a
            // 26px box. A real checkbox underneath, as above.
            <label className="flex min-h-[56px] min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-canvas">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={isDone}
                aria-busy={busy === entry.id}
                onChange={(event) => press(entry, event.currentTarget.parentElement)}
              />
              <span aria-hidden className={tickBoxClass(isDone)}>
                {isDone ? <Check aria-hidden size={14} weight="bold" /> : null}
              </span>
              {text}
            </label>
          )}
          {round === undefined ? null : (
            // Its own target beside the tick: looking at the pens must never
            // count as feeding them.
            <button
              type="button"
              onClick={() => toggleOpen(entry.id)}
              aria-expanded={isOpen}
              aria-label={
                isOpen ? `Hide ${entry.title} pens` : `Show ${entry.title} pens and amounts`
              }
              className="flex w-14 shrink-0 items-center justify-center border-l border-rule text-muted hover:bg-canvas hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
            >
              <CaretRight
                aria-hidden
                size={18}
                weight="bold"
                className={`transition-transform ${isOpen ? "rotate-90" : ""}`}
              />
            </button>
          )}
        </div>
        {round === undefined || !isOpen ? null : <RoundStops round={round} where={stopWhere} />}
      </li>
    );
  };

  const rows = "divide-y divide-rule overflow-hidden rounded-density border bg-panel";
  const fold = (
    <button
      type="button"
      aria-expanded={shown}
      aria-controls={`${id}-done`}
      onClick={() => setShown((was) => !was)}
      className="-my-2 inline-flex min-h-target items-center gap-1.5 py-2 text-sm text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      <Check aria-hidden size={14} weight="bold" />
      <span>{folded.length} done</span>
      <span className="font-medium underline underline-offset-2">{shown ? "Hide" : "Show"}</span>
    </button>
  );

  return (
    <section
      aria-labelledby={id}
      data-place={id}
      className="flex min-w-0 flex-col gap-2"
      // Once the focus is somewhere else, the ticked row goes to the done line.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(undefined);
      }}
    >
      <div className="flex min-h-7 items-baseline justify-between gap-3">
        <Heading
          id={id}
          className={`font-heading text-lg font-bold ${
            tone === "late" ? "text-danger" : open.length === 0 ? "text-muted" : "text-ink"
          }`}
        >
          {title}
        </Heading>
        {open.length === 0 ? (
          folded.length === 0 ? null : (
            fold
          )
        ) : (
          <span
            className={`shrink-0 text-sm [font-variant-numeric:tabular-nums] ${
              tone === "late" ? "font-bold text-danger" : "text-muted"
            }`}
          >
            {open.length} left
          </span>
        )}
      </div>

      {listed.length === 0 ? null : (
        <ul className={`${rows} ${tone === "late" ? "border-danger" : "border-rule"}`}>
          {listed.map(row)}
        </ul>
      )}
      {open.length === 0 || folded.length === 0 ? null : <div>{fold}</div>}
      {folded.length === 0 ? null : (
        <ul id={`${id}-done`} hidden={!shown} className={`${rows} border-rule`}>
          {folded.map(row)}
        </ul>
      )}
    </section>
  );
}

/**
 * A round opened up: each pen, what goes out there, and whether it is done.
 * Read-only — the round ticks them all, and a single pen is ticked on the
 * Feed page or the Feed Room board, which is where the amounts are scooped.
 */
function RoundStops({
  round,
  where,
}: {
  readonly round: FeedingRound;
  readonly where: (entry: ChoreEntry) => string | undefined;
}) {
  return (
    <div className="border-t border-rule bg-canvas px-4 py-3">
      <ul className="flex flex-col gap-2.5">
        {round.stops.map((stop) => {
          const done = stop.completedAt !== undefined;
          const place = where(stop);
          return (
            <li key={stop.id} className="flex items-start gap-2.5">
              <span
                role="img"
                aria-label={done ? "Fed" : "Not fed yet"}
                className={`mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                  done ? "bg-calm text-panel" : "border-2 border-edge"
                }`}
              >
                {done ? <Check aria-hidden size={10} weight="bold" /> : null}
              </span>
              <span className="flex min-w-0 flex-col">
                <span className={`text-sm font-semibold ${done ? "text-muted" : "text-ink"}`}>
                  {stopName(stop)}
                  {place === undefined ? null : (
                    <span className="font-normal text-muted"> · {place}</span>
                  )}
                </span>
                {stop.detail === undefined ? null : (
                  <span className="text-sm text-muted">{stop.detail}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <Link
        href="/admin/feed"
        className="mt-1 inline-flex min-h-target items-center text-sm font-medium text-action underline-offset-2 hover:underline"
      >
        Tick one pen at a time on the Feed page
      </Link>
    </div>
  );
}
