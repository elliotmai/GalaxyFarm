"use client";

import { CaretRight, Check } from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { Suspense, use, useState } from "react";

import { Pill, tickBoxClass, useToast } from "@galaxy-farm/ui";
import {
  choreDaySheet,
  choreProgress,
  startOfDay,
  taskSchema,
  type Animal,
  type AnimalLabel,
  type ChoreEntry,
  type ChoreTemplate,
  type Task,
  type Ulid,
  type FeedingPlan,
  type Zone,
} from "@galaxy-farm/core";

import { toggleChore } from "@/lib/chores";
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
 * Two lists rather than the kiosk's parts of the day, because on a phone the
 * question is "has the stock been fed" before it is "what is left this
 * morning". Each line is a box that fills in: the shape a chore list has on
 * paper, and a ticked line staying put (struck through, saying who and when)
 * is the record of the round somebody away from the place is checking.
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
        const { stops } = roundTargets(round);
        let failed = false;
        for (const stop of stops) {
          const result = await toggleChore(api, {
            entry: stop,
            template: undefined,
            date: today,
            at: new Date(),
            actorId,
          });
          if (!result.ok) failed = true;
        }
        if (failed) show({ message: "Could not tick all of that off", tone: "danger" });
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
      // Ticking off the egg round opens the egg count.
      eggHandoff(entry, entry.completedAt !== undefined);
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

/** "N of M done", and a bar that fills — the one number the kiosk also shows. */
export function DayProgress({ chores }: { readonly chores: ChoreSheet }) {
  const { done, total } = chores.progress;
  if (total === 0) return null;

  return (
    <div className="flex flex-col gap-2 rounded-density border border-rule bg-panel px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <span className="text-density font-semibold text-ink">
          {done} of {total} done
        </span>
        <span className="text-sm text-muted">Same list as the barn kiosk</span>
      </div>
      <div
        role="progressbar"
        aria-label="Feeding and chores done today"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        className="h-2 overflow-hidden rounded-full bg-canvas"
      >
        <div
          className="h-full rounded-full bg-action transition-[width]"
          style={{ width: `${Math.round((done / total) * 100)}%` }}
        />
      </div>
    </div>
  );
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

export function TickList({
  id,
  title,
  entries,
  chores,
  animals,
  zones,
  actorId,
  names,
  action,
  label,
}: {
  readonly id: string;
  readonly title: string;
  readonly entries: readonly ChoreEntry[];
  readonly chores: ChoreSheet;
  readonly animals: readonly Animal[];
  readonly zones: readonly Zone[];
  readonly actorId: Ulid;
  readonly names?: Promise<PeopleNames> | undefined;
  /** One link beside the heading, to the screen that owns the list. */
  readonly action?: { readonly href: string; readonly label: string } | undefined;
  readonly label: AnimalLabel;
}) {
  const { busy, tick, rounds } = chores;
  /** Rounds somebody opened to see the pens. Opening one ticks nothing. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  /** A finished list is one line until somebody asks to see it (audit B1). */
  const [shown, setShown] = useState(false);
  if (entries.length === 0) return null;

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

  const where = (entry: ChoreEntry): string | undefined => {
    if (entry.animalId !== undefined) {
      const animal = animals.find((candidate) => candidate.id === entry.animalId);
      return animal === undefined ? undefined : label(animal);
    }
    if (entry.zoneId !== undefined) return zones.find((zone) => zone.id === entry.zoneId)?.name;
    return undefined;
  };
  const left = entries.filter((entry) => entry.completedAt === undefined).length;
  const folded = left === 0 && !shown;

  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={id} className="gf-label look-sec">
          {title}
          {left === 0 ? ` · ${entries.length} of ${entries.length} done` : ` · ${left} to do`}
        </h2>
        {action === undefined ? null : (
          <Link
            href={action.href}
            className="-my-3 inline-flex min-h-target min-w-target items-center py-3 text-sm font-medium text-action underline-offset-2 hover:underline"
          >
            {action.label}
          </Link>
        )}
      </div>

      <ul
        id={`${id}-rows`}
        hidden={folded}
        className="divide-y divide-rule rounded-density border border-rule bg-panel look-sheet look-rows"
      >
        {entries.map((entry) => {
          const done = entry.completedAt !== undefined;
          const late = !done && entry.overdue;
          const facts = [entry.detail, where(entry), `by ${timeOf(entry.dueAt)}`].filter(
            (part): part is string => part !== undefined && part !== "",
          );

          const round = rounds.get(entry.id);
          const isOpen = opened.has(entry.id);

          const text = (
            <>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={[
                    "text-density look-row-title",
                    done ? "text-muted line-through" : "text-ink",
                  ].join(" ")}
                >
                  {entry.title}
                </span>
                <span
                  className={[
                    "[font-variant-numeric:tabular-nums] look-row-detail",
                    late ? "font-medium text-danger" : "text-muted",
                  ].join(" ")}
                >
                  {done ? (
                    <DoneLine entry={entry} actorId={actorId} names={names} />
                  ) : (
                    facts.join(" · ")
                  )}
                </span>
              </span>
              {/* Late is a word of its own, not a colour on the detail line. */}
              {late ? <span className="look-late">Late</span> : null}
              {entry.carriedOver && !done ? <Pill tone="danger">Owed</Pill> : null}
            </>
          );

          // A chore the Chores page can open has its own tick and its own
          // link. A feeding round has no edit form, so its whole row still
          // ticks, as it always did.
          const separated =
            round === undefined && (entry.taskId !== undefined || entry.templateId !== undefined);

          return (
            <li key={entry.id}>
              <div className="flex items-stretch">
                {separated ? (
                  <>
                    {/*
                  The tick is its own target, 44px at least, with a real
                  checkbox inside: it is announced as one, and Space toggles
                  it. The name is the chore's title, since the text beside it
                  is a link and not the label.
                */}
                    <label className="flex min-h-target min-w-target w-14 shrink-0 cursor-pointer items-center justify-center hover:bg-canvas look-tick-target">
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        aria-label={entry.title}
                        checked={done}
                        disabled={busy === entry.id}
                        onChange={() => void tick(entry)}
                      />
                      <span aria-hidden className={`${tickBoxClass(done)} look-tick-box`}>
                        {done ? <Check aria-hidden size={14} weight="bold" /> : null}
                      </span>
                    </label>
                    <Link
                      href={`/admin/chores#chore=${encodeURIComponent(entry.id)}`}
                      className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2 pr-4 text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action look-row-link"
                    >
                      {text}
                    </Link>
                  </>
                ) : (
                  <label className="flex min-h-[56px] min-w-0 flex-1 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-canvas look-row-label">
                    {/*
                  The whole row is the label, so the target is the line and not
                  a 26px box. A real checkbox underneath: it is announced as one,
                  and Space toggles it.
                */}
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={done}
                      disabled={busy === entry.id}
                      onChange={() => void tick(entry)}
                    />
                    <span aria-hidden className={`${tickBoxClass(done)} look-tick-box`}>
                      {done ? <Check aria-hidden size={14} weight="bold" /> : null}
                    </span>
                    {text}
                  </label>
                )}
                {round === undefined ? null : (
                  // Its own target beside the tick: looking at the pens must
                  // never count as feeding them.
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
              {round === undefined || !isOpen ? null : <RoundStops round={round} where={where} />}
            </li>
          );
        })}
      </ul>
      {left !== 0 ? null : (
        <button
          type="button"
          aria-expanded={shown}
          aria-controls={`${id}-rows`}
          onClick={() => setShown((was) => !was)}
          className="look-fold"
        >
          {shown ? "Hide" : "Show"}
        </button>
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
        className="mt-3 inline-block text-sm font-medium text-action underline-offset-2 hover:underline"
      >
        Tick one pen at a time on the Feed page
      </Link>
    </div>
  );
}
