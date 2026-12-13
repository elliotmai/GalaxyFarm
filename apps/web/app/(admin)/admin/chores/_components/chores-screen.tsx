"use client";

import { useEffect, useState } from "react";
import { CaretLeft, CaretRight } from "@phosphor-icons/react/dist/ssr";

import { Button, Meter, PageBody, PageHeader, Tabs } from "@galaxy-farm/ui";
import {
  addCalendarDays,
  choreDaySheet,
  choreProgress,
  startOfDay,
  type Animal,
  type ChoreTemplate,
  type Task,
  type Ulid,
  type Zone,
  type FeedingPlan,
} from "@galaxy-farm/core";

import {
  AddChoreModal,
  DaySheet,
  type ChorePerson,
} from "@/app/(admin)/admin/chores/_components/day-sheet";
import { TemplatesPanel } from "@/app/(admin)/admin/chores/_components/templates-panel";
import { dayLabel } from "@/lib/chores";
import { AfterMount } from "@/lib/device-clock";
import type { FeedType } from "@galaxy-farm/module-feed";
import type { Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import { eggChoresFor } from "@/lib/egg-chores";
import { feedingChoreText, feedingChoresFor } from "@/lib/feeding-chores";
import { cattleFeedingKeys, collapseFeedingRounds } from "@/lib/feeding-rounds";
import { useRecords } from "@/lib/local/use-records";
import { useWeatherChores } from "@/lib/use-weather-chores";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Chores — today, and the templates behind it (spec §6, §7).
 *
 * Two things on one screen because they are two views of one question. The
 * templates are the standing arrangement; today is what that arrangement plus
 * whatever anyone wrote down actually asks for this morning. Splitting them
 * across two routes would mean leaving the list to find out why something is
 * on it.
 *
 * Nothing on the Today tab is stored until it is ticked. `choreDaySheet`
 * derives the day from the templates and the tasks on the device, so changing
 * a template changes tomorrow without rewriting yesterday, and a year of empty
 * checkboxes never gets written at all (§4.5's derived read model).
 *
 * Every chore is made from one Add chore form (audit B21). "Who" needs the
 * people of the farm, which are not on the device: the page passes them in as
 * a promise, and until it lands the form has no Who. A repeating chore has no
 * person at all, because a template does not record one.
 */

/**
 * Drawn once the device has mounted. Which day it is, the header's date and
 * every chore's "late" come from this device's clock and zone; the server's
 * are UTC, so in the evening it drew tomorrow's date and React threw a
 * hydration error (audit A9). The title holds the header's place meanwhile.
 */
export function ChoresScreen(props: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly people?: Promise<readonly ChorePerson[]> | undefined;
}) {
  return (
    <AfterMount
      fallback={
        <PageBody>
          <PageHeader title="Chores" />
        </PageBody>
      }
    >
      <ChoresScreenBody {...props} />
    </AfterMount>
  );
}

function ChoresScreenBody({
  propertyId,
  actorId,
  people: peopleComing,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly people?: Promise<readonly ChorePerson[]> | undefined;
}) {
  // The people arrive after the page: nothing here waits on them. An empty list
  // is a failed read or a farm with nobody on file, so there is no Who to offer.
  const [landed, setLanded] = useState<readonly ChorePerson[]>([]);
  useEffect(() => {
    let current = true;
    void peopleComing?.then((list) => {
      if (current) setLanded(list);
    });
    return () => {
      current = false;
    };
  }, [peopleComing]);
  const people = landed.length === 0 ? undefined : landed;
  const query = { propertyId };
  const { records: tasks, loading } = useRecords<Task>("tasks", query);
  const { records: templates } = useRecords<ChoreTemplate>("choreTemplates", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  // Feeding is derived, never typed twice (§2). The plans say what goes out,
  // to whom and when; the sheet reads them rather than asking somebody to
  // write a chore template beside every ration.
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  // The egg round rides the flocks (§5.4), not a template.
  const { records: flocks } = useRecords<Flock>("flocks", query);
  const { records: flockAdjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);

  /**
   * Which day is on screen, as an offset rather than a date.
   *
   * An offset survives midnight. A `Date` held in state would still say
   * "Today" at ten past twelve while showing yesterday's list, which is
   * precisely when somebody is out there finishing the evening round.
   */
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);

  const now = new Date();
  const today = startOfDay(now);
  const date = addCalendarDays(today, offset);

  const text = feedingChoreText({ zones, feeds, propertyId });
  const weather = useWeatherChores(propertyId, date, now);
  const derived = [
    ...feedingChoresFor(plans, text, date, now),
    ...eggChoresFor({ flocks, adjustments: flockAdjustments, zones }, date, now),
    ...weather.derived,
  ];
  // Cattle feeding as one round per part of the day (the pens are on the Feed
  // page); pets and every other species keep a chore each.
  const { entries: sheet, rounds } = collapseFeedingRounds(
    choreDaySheet(
      { tasks, templates, derived, weather: weather.weather, weatherArrives: weather.arrives },
      date,
      now,
    ),
    cattleFeedingKeys(plans, date),
  );
  const progress = choreProgress(sheet);
  // One-off chores written down for a later day. Without this a chore dated
  // tomorrow is on no screen today, and looks like it was never saved.
  const horizon = addCalendarDays(today, 15);
  const comingUp = tasks
    .filter(
      (task) =>
        task.templateId === undefined &&
        task.sourceKey === undefined &&
        task.completedAt === undefined &&
        startOfDay(task.dueAt) > date &&
        task.dueAt < horizon,
    )
    .sort((left, right) => left.dueAt.getTime() - right.dueAt.getTime());
  const day = dayLabel(date, today);

  // The first tab is named for the day it is showing. Stepping back to
  // yesterday and finding a tab still labeled "Today" reads as the step
  // having done nothing.
  const tabs = [
    { id: "today", label: day, adornment: progress.open === 0 ? undefined : progress.open },
    // The id stays "templates": it is the hash of every link already made to this tab.
    { id: "templates", label: "Repeating" },
  ];

  // The header says the day; the meter says how far through it the list is.
  // Overdue only when there is some: "0 overdue" on a good day is a number
  // that teaches people to skip the line.
  const facts = [
    // Pinned locale, so every device reads the same order: Mon, Dec 7.
    date.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }),
    progress.overdue === 0 ? undefined : `${progress.overdue} overdue`,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
  const share = progress.total === 0 ? 0 : progress.done / progress.total;

  return (
    <PageBody>
      <PageHeader
        title="Chores"
        subtitle={facts}
        actions={
          <div className="flex items-center gap-1">
            <Button
              aria-label="Previous day"
              onClick={() => setOffset(offset - 1)}
              disabled={loading}
            >
              <CaretLeft aria-hidden size={18} weight="bold" />
            </Button>
            <Button onClick={() => setOffset(0)} disabled={offset === 0} why={"Already on today"}>
              Today
            </Button>
            <Button aria-label="Next day" onClick={() => setOffset(offset + 1)} disabled={loading}>
              <CaretRight aria-hidden size={18} weight="bold" />
            </Button>
          </div>
        }
      />

      {progress.total === 0 ? null : (
        <div className="pt-density">
          <Meter
            label={`${day}, feeding and chores`}
            detail={`${progress.done} of ${progress.total} done`}
            value={share}
            tone={progress.overdue > 0 ? "danger" : "action"}
          />
        </div>
      )}

      <Tabs tabs={tabs} label="Chores">
        {(active) => (
          <div className="pt-density">
            {active === "today" ? (
              loading ? (
                <RecordsWait label="Loading the day…" />
              ) : (
                <>
                  <DaySheet
                    entries={sheet}
                    rounds={rounds}
                    templates={templates}
                    zones={zones}
                    animals={animals}
                    date={date}
                    dayName={day}
                    propertyId={propertyId}
                    actorId={actorId}
                    onAdd={() => setAdding(true)}
                  />
                  {comingUp.length > 0 ? (
                    <section aria-label="Coming up" className="mt-6">
                      <h2 className="mb-2 text-sm font-medium text-muted">Coming up</h2>
                      <ul className="flex flex-col gap-1">
                        {comingUp.map((task) => {
                          const taskDay = startOfDay(task.dueAt);
                          const days = Math.round(
                            (taskDay.getTime() - today.getTime()) / 86_400_000,
                          );
                          return (
                            <li key={task.id}>
                              <button
                                type="button"
                                className="flex min-h-target w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-raised"
                                onClick={() => setOffset(days)}
                              >
                                <span>{task.title}</span>
                                <span className="shrink-0 text-sm text-muted">
                                  {dayLabel(taskDay, today)}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null}
                </>
              )
            ) : (
              <TemplatesPanel
                templates={templates}
                zones={zones}
                animals={animals}
                propertyId={propertyId}
                actorId={actorId}
                onAdd={() => setAdding(true)}
              />
            )}
          </div>
        )}
      </Tabs>

      {adding ? (
        <AddChoreModal
          propertyId={propertyId}
          actorId={actorId}
          zones={zones}
          animals={animals}
          people={people}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </PageBody>
  );
}
