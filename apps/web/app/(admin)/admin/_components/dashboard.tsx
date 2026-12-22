"use client";

import {
  Baby,
  CalendarCheck,
  Check,
  CloudArrowUp,
  Cow,
  Envelope,
  Package,
  Syringe,
  ThermometerCold,
  Wrench,
} from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps } from "react";

import {
  buttonClass,
  EmptyState,
  PageBody,
  PageHeader,
  SkeletonScreen,
  useToast,
} from "@galaxy-farm/ui";
import {
  addCalendarDays,
  frostRisk,
  projectEvents,
  startOfDay,
  type Forecast,
  type Animal,
  type AnimalLabel,
  type ChoreEntry,
  type Property,
  type WatchSettings,
  type Ulid,
  type Zone,
  type ZoneAssignment,
  isOnFarm,
  openAssignments,
} from "@galaxy-farm/core";
import { penAssignments } from "@galaxy-farm/module-pets";
import {
  cattleOwingOfficialTag,
  expiringSoon,
  isExpired,
  healthRecordSchema,
  nextDose,
  type HealthRecord,
  type MedInventory,
} from "@galaxy-farm/module-cattle";
import type { ProgramEnrollment, ShowEntry } from "@galaxy-farm/module-business";

import { AfterMount } from "@/lib/device-clock";

import {
  CalvingWatchDetail,
  damName,
  useCalvingWatch,
  type CalvingWatch,
} from "@/app/(admin)/admin/_components/calving-watch-card";
import {
  JobList,
  useChoreSheet,
  type ChoreSheet,
  type PeopleNames,
} from "@/app/(admin)/admin/_components/chores-card";
import { Tally } from "@/app/_components/tally";
import { AllClear, NeedsYou, type Need } from "@/app/(admin)/admin/_components/needs-you";
import { officialTagNeed } from "@/app/(admin)/admin/_components/official-tag-need";
import { showPapersNeed } from "@/app/(admin)/admin/_components/show-papers-need";
import {
  BreedingGroupEntry,
  breedingNeeds,
} from "@/app/(admin)/admin/_components/breeding-group-card";
import { useGroup } from "@/app/(admin)/admin/cattle/group/_components/use-group";
import { useSync } from "@/app/_components/sync-provider";
import { TodayOffice, type OfficeNotes } from "@/app/(admin)/admin/_components/today-office";
import { useTodayFocus } from "@/lib/today-focus";
import {
  WeaningPanel,
  useWeaningWatch,
  type WeaningWatch,
} from "@/app/(admin)/admin/_components/weaning-card";
import type { OpenAskSummary } from "@/lib/customer-flow-store";
import type { HayProjection } from "@galaxy-farm/module-feed";
import { hayStatus, useHayProjection } from "@/lib/hay-projection";
import { showTripsShortOfPapers } from "@/lib/show-trips";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords, useStoresReady } from "@/lib/local/use-records";
import { TODAY_STORES } from "@/lib/today-stores";
import { dueLine } from "@/lib/due-list";
import { useMutations } from "@/lib/local/mutations";
import { useDueList, type DueView, type PetDose } from "@/lib/use-due-list";
import type { WeatherChores } from "@/lib/use-weather-chores";
import { isForecastDay, type WeatherJobs } from "@/lib/weather-jobs";
import { useShareSummary } from "@/app/(admin)/_components/share-button";
import { useForecast } from "@/lib/use-forecast";
import { LiveHerd } from "@/app/_components/live-herd";
import { PlacePlan, hasPlan } from "@/app/_components/place-plan";
import type { Resident } from "@/lib/places";
import { CHORE_FLIGHT, arc, type ChoreFlight } from "@/lib/chore-flight";
import { projectedCalendarEntries } from "@/lib/calendar";
import {
  ELSEWHERE,
  jobsByPlace,
  latePlaces,
  leftoverTitle,
  weekAhead,
  type JobsByPlace,
  type WeekDay,
  drawnPlace,
} from "@/lib/today-jobs";
import { useCalendarSources } from "@/lib/use-calendar-sources";
import { jumpTo } from "@/lib/jump";

/**
 * The admin dashboard — "Today".
 *
 * The top is short: what is left and what is done in one line, the next seven
 * days, and a small plan with a red mark where something is late. Then status
 * by exception ("Needs you"): a cow in her window, calves to wean, a customer
 * to answer. Then the day's jobs under the place they happen, on the same
 * list the barn kiosk ticks: what was left from an earlier day first and in
 * red, finished jobs folded to one gray line. The rest of the week is listed
 * under that.
 *
 * Everything here is derived from records rather than entered: where a job
 * happens from where its animal stands, the freeze list from which tanks lack
 * heaters. §2: derive, don't duplicate. Who is standing where, with each
 * place's handling level, is the Places tab (look K4); the small plan here is
 * the way to it.
 *
 * Reads come from the device's store, so this renders at the same speed with
 * no signal as with five bars.
 */

/**
 * Today. Drawn only after the device has mounted: the date, the greeting, the
 * weather and the "due today" lines are all read from this device's clock, which
 * the server cannot match (see `AfterMount`).
 */
export function Dashboard(props: ComponentProps<typeof DashboardBody>) {
  return (
    <AfterMount>
      <DashboardBody {...props} />
    </AfterMount>
  );
}

/**
 * Rows that arrive over the network (the customer asks, the forecast's calving,
 * weaning and weather rows) land after the first draw into "Needs you" and would
 * push everything below it down. Today never waits for them. Instead the list's
 * height from the last time it settled is kept on this device and held as a
 * minimum on the first draw, so late rows fill space that was already there.
 */
const NEEDS_HEIGHT_KEY = "gf-today-needs-height";

/**
 * The hold for a device that has never settled the list: room for about two
 * desktop rows, so the first rows that arrive land in space that is already
 * there. A phone's rows wrap taller, so the same hold covers fewer of them.
 */
const FIRST_VISIT_HOLD_PX = 180;

function readNeedsHeight(): number {
  try {
    const stored = Number(window.localStorage.getItem(NEEDS_HEIGHT_KEY));
    return Number.isFinite(stored) && stored > 0 && stored < 1600 ? stored : 0;
  } catch {
    return 0;
  }
}

function useNeedsHeight(asksPending: boolean) {
  const forecast = useForecast();
  const settled = !asksPending && forecast.asked;
  const [first] = useState(() => readNeedsHeight() || FIRST_VISIT_HOLD_PX);
  const inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!settled) return;
    const height = inner.current?.offsetHeight ?? 0;
    if (height <= 0) return;
    try {
      window.localStorage.setItem(NEEDS_HEIGHT_KEY, String(Math.round(height)));
    } catch {
      // Private mode: the next visit just has nothing held.
    }
  }, [settled]);
  // Held only until the late rows are in. After that a list shorter than last
  // time would leave a blank band under itself (audit B1).
  return { held: settled ? 0 : first, inner };
}

function DashboardBody({
  propertyId,
  actorId,
  names,
  office,
  asks,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** Who ticked what, resolved on the server; never rejects. */
  readonly names?: Promise<PeopleNames> | undefined;
  /** The office whiteboard, read on the server; never rejects. */
  readonly office?: Promise<OfficeNotes> | undefined;
  /** Customer asks the farm has not answered, read on the server; never rejects. */
  readonly asks?: Promise<OpenAskSummary> | undefined;
}) {
  const query = { propertyId };
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  // Everything Today reads, answered, before Today draws: one finished paint
  // instead of a layout per read (see `useStoresReady`).
  const ready = useStoresReady(TODAY_STORES, propertyId);

  if (!ready) {
    // The layout is known long before the records are, so draw it. A line of
    // gray text told the reader nothing about what was coming and let the page
    // jump the moment it did — this holds the geometry the rows will land in.
    return <SkeletonScreen title="Today" stats={0} rows={5} />;
  }

  if (zones.length === 0) {
    // The heading stays put through every state. A page whose `h1` only exists
    // once its data arrives has none when it is empty — which is the state a
    // new install spends its first week in.
    return (
      <PageBody>
        <PageHeader title="Today" />
        {/* Today is built from the places on the farm — what is in each pen,
            what each one needs. So the first thing to add is a place, and the
            empty state says that rather than naming a developer command. */}
        <EmptyState
          title="Add your first zone"
          detail="Today shows what each pasture and pen needs, so it starts with the zones on the farm."
          action={
            <Link href="/admin/pastures" className={buttonClass("primary")}>
              Go to Pastures
            </Link>
          }
        />
      </PageBody>
    );
  }

  return (
    <Today
      propertyId={propertyId}
      actorId={actorId}
      names={names}
      office={office}
      asks={asks}
      zones={zones}
      animals={animals}
      assignments={assignments}
    />
  );
}

/** "Rosie, Pearl and 2 more" — a line, not a roll call. */
function names(list: readonly string[], max = 2): string {
  if (list.length <= max) return list.join(" · ");
  return `${list.slice(0, max).join(" · ")} +${list.length - max} more`;
}

/**
 * One fact about the weather, for the header: "41°, rain from 3 PM, frost
 * tonight".
 *
 * The temperature nearest now, whether wet or windy weather is on its way and
 * when, and the night only when it matters — the same frost threshold the
 * watch settings use, read off the coming night's low. Nothing at all without
 * a forecast: offline is the ordinary case in a barn, and the date stands on
 * its own.
 */
function weatherFact(
  forecast: Forecast | undefined,
  settings: WatchSettings,
  coming: Pick<WeatherChores, "weather" | "arrives">,
  now: Date,
): string | undefined {
  if (forecast === undefined) return undefined;

  // Hours are on the farm's clock, read as UTC; placed on this device's clock
  // the same way, so "nearest now" means the hour it is at the farm.
  const nearest = [...forecast.hourly].sort(
    (left, right) =>
      Math.abs(farmClock(left.at).getTime() - now.getTime()) -
      Math.abs(farmClock(right.at).getTime() - now.getTime()),
  )[0];
  // A day's low lands in its small hours, so tonight is tomorrow's low.
  const tonight = forecast.daily.find((day) => isForecastDay(day.date, addCalendarDays(now, 1)));
  const frost =
    tonight === undefined
      ? undefined
      : frostRisk([tonight], { frostF: settings.frostF, hardFreezeF: settings.hardFreezeF })[0];

  const parts = [
    nearest === undefined ? undefined : `${Math.round(nearest.temperatureF)}°`,
    coming.weather === undefined
      ? undefined
      : coming.weather.has("rain_coming")
        ? arriving("rain", coming.arrives.rain_coming, now)
        : "dry",
    coming.weather?.has("wind_coming") === true
      ? arriving("high winds", coming.arrives.wind_coming, now)
      : undefined,
    frost === undefined ? undefined : frost.hardFreeze ? "hard freeze tonight" : "frost tonight",
  ].filter((part): part is string => part !== undefined);

  return parts.length === 0 ? undefined : parts.join(", ");
}

/** A forecast hour — the farm's clock read as UTC — as a time on this device. */
function farmClock(at: Date): Date {
  return new Date(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), at.getUTCHours());
}

/** "rain from 3 PM", "high winds now", or "rain on the way" when it lands after today. */
function arriving(what: string, at: Date | undefined, now: Date): string {
  if (at === undefined) return `${what} on the way`;
  if (at <= now) return `${what} now`;
  return `${what} from ${at.toLocaleTimeString("en-US", { hour: "numeric" })}`;
}

function shortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

/** "Calving, weaning and tank covers" — the things that were checked and are fine. */
function listed(parts: readonly string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function calvingNeed(watch: CalvingWatch): Need | undefined {
  if (watch.cards.length === 0) return undefined;

  const first = watch.cards[0];
  const title =
    watch.cards.length === 1 && first !== undefined
      ? `${damName(watch, first)} due to calve`
      : `${watch.cards.length} due to calve`;
  // The weather leads when it matters — it is the reason to look tonight — and
  // only its headline, not the whole sentence after the dash.
  const signals = [
    ...new Set(
      watch.cards
        .filter((card) => card.urgent)
        .flatMap((card) => card.signals.map((signal) => signal.detail.split(" — ")[0] ?? "")),
    ),
  ].filter(Boolean);
  const who = watch.cards.map(
    (card) => `${damName(watch, card)} day ${card.dayOfGestation}, due ${shortDate(card.dueOn)}`,
  );

  return {
    key: "calving",
    kind: watch.urgent ? "overdue" : "due",
    icon: Baby,
    title,
    line: [...signals, names(who, 1)].join(" · "),
    action: watch.urgent ? "Watch tonight" : "Calving watch",
    detail: <CalvingWatchDetail watch={watch} />,
  };
}

function weaningNeed(watch: WeaningWatch, propertyId: Ulid, actorId: Ulid): Need | undefined {
  if (watch.batches.length === 0) return undefined;

  const calves = watch.batches.flatMap((batch) => batch.calves);
  const first = watch.batches[0];
  const when =
    watch.late.length > 0
      ? "past the day"
      : first === undefined
        ? ""
        : first.ready
          ? `ready now, off by ${shortDate(first.mustGoBy)}`
          : `ready ${shortDate(first.readyOn)}`;

  return {
    key: "weaning",
    kind: watch.late.length > 0 ? "overdue" : "due",
    icon: Cow,
    title: `${calves.length} ${calves.length === 1 ? "calf" : "calves"} to wean`,
    line: [names(calves.map((calf) => calf.calfName)), when].filter(Boolean).join(" · "),
    action: "Wean",
    detail: <WeaningPanel propertyId={propertyId} actorId={actorId} watch={watch} />,
  };
}

/**
 * "Sat night" — the night a freeze lands, which is the evening before the
 * morning its low is dated. Read in UTC because forecast dates are bare dates.
 */
function freezeNight(freezeOn: Date): string {
  const night = new Date(freezeOn.getTime() - 86_400_000);
  return `${night.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })} night`;
}

/** What the quiet line says about the covers when there is nothing to do. */
function coversFine(jobs: WeatherJobs): string | undefined {
  if (jobs.covers !== undefined) return undefined;
  if (jobs.coversOff === 0) return "tank covers";
  if (!jobs.known) return undefined;
  return jobs.nextFreezeOn === undefined
    ? "tank covers (no freeze forecast)"
    : `tank covers (next freeze ${freezeNight(jobs.nextFreezeOn)})`;
}

/**
 * Customer asks waiting on the farm. Read on the server, so it arrives after the
 * device's own records; until it does, and when it cannot be read, no row shows.
 */
function asksNeed(asks: OpenAskSummary | undefined): Need | undefined {
  if (asks === undefined || asks.count === 0) return undefined;
  return {
    key: "asks",
    kind: "due",
    icon: Envelope,
    title: `${asks.count} customer ${asks.count === 1 ? "request" : "requests"} to answer`,
    line: names(asks.lines),
    action: "Open requests",
    href: "/admin/requests",
  };
}

/** A promise's value once it has settled, or undefined until then. Never suspends the page. */
function useSettled<T>(promise: Promise<T> | undefined): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void promise?.then((settled) => {
      if (live) setValue(settled);
    });
    return () => {
      live = false;
    };
  }, [promise]);
  return value;
}

/** How many dated reminders get a row of their own before the rest share one. */
const DUE_ROWS = 3;

/**
 * The due list as "Needs you" rows (X-R2): service owed on a machine, papers
 * running out, a withdrawal ending, a preg check, the nitrogen check. An alert
 * on the semen tank comes back separately, because it leads the whole list.
 * Medicine going out of date is on the due list too and is left to its own row.
 */
function dueNeeds(
  due: DueView,
  give: (dose: PetDose) => void,
): { readonly alerts: Need[]; readonly coming: Need[] } {
  const row = (item: DueView["items"][number]): Need => {
    const dose = due.petDose(item);
    return {
      ...facts(item),
      ...(dose === undefined
        ? { action: "Open", actionLabel: `Open: ${item.title}`, href: due.hrefFor(item) }
        : // A pet's medicine is logged from the row in one tap, with Undo (PETS-R7).
          { action: "Given", actionLabel: `Given: ${item.title}`, onAct: () => give(dose) }),
    };
  };
  const facts = (
    item: DueView["items"][number],
  ): Pick<Need, "key" | "kind" | "icon" | "title" | "line"> => ({
    key: `due-${item.id}`,
    kind: item.urgent || item.late ? "overdue" : "due",
    icon:
      item.kind === "tank_check" || item.kind === "tank_alert"
        ? ThermometerCold
        : item.module === "equipment"
          ? Wrench
          : item.kind === "preg_check_due"
            ? CalendarCheck
            : Syringe,
    title: item.title,
    line: dueLine(item),
  });

  const items = due.items.filter((item) => item.kind !== "med_expiration");
  const dated = items.filter((item) => !item.urgent);
  const rest = dated.slice(DUE_ROWS);

  return {
    alerts: items.filter((item) => item.urgent).map(row),
    coming: [
      ...dated.slice(0, DUE_ROWS).map(row),
      ...(rest.length === 0
        ? []
        : [
            {
              key: "due-more",
              kind: rest.some((item) => item.late) ? "overdue" : "due",
              icon: CalendarCheck,
              title: `${rest.length} more coming due`,
              line: names(rest.map((item) => item.title)),
              action: "Calendar",
              href: "/admin/calendar",
            } satisfies Need,
          ]),
    ],
  };
}

function Today({
  propertyId,
  actorId,
  names: peopleNamesPromise,
  office,
  asks,
  zones,
  animals,
  assignments,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly names: Promise<PeopleNames> | undefined;
  readonly office: Promise<OfficeNotes> | undefined;
  readonly asks: Promise<OpenAskSummary> | undefined;
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  readonly assignments: readonly ZoneAssignment[];
}) {
  const now = new Date();
  const calving = useCalvingWatch(propertyId);
  const weaning = useWeaningWatch(propertyId);
  const chores = useChoreSheet(propertyId, actorId);
  const label = useAnimalLabel(propertyId);
  // The open group is read once here and handed to both its own entry and the
  // rows it adds to "Needs you" (see breeding-group-card.tsx).
  const breeding = useGroup(propertyId, actorId, undefined);
  const medicines = useRecords<MedInventory>("medInventory", { propertyId });
  // The show string, because a shown animal is owed an official eartag at any age.
  const enrollments = useRecords<ProgramEnrollment>("programEnrollments", { propertyId });
  const shownIds = new Set(
    enrollments.records
      .filter((entry) => entry.active && entry.endedOn === undefined)
      .map((entry) => entry.animalId),
  );
  // Shows in another state coming up, checked against her papers (SHOW-R23).
  const shows = useRecords<ShowEntry>("showEntries", { propertyId });
  const farms = useRecords<Property>("properties", { propertyId });
  const showTrips = showTripsShortOfPapers({
    shows: shows.records,
    enrollments: enrollments.records,
    animals,
    farm: farms.records.find((entry) => entry.id === propertyId),
    now,
  });
  const hay = useHayProjection(propertyId, now);
  const { show } = useToast();
  const doses = useMutations<HealthRecord>(
    "healthRecords",
    "healthRecords",
    healthRecordSchema,
    propertyId,
    actorId,
  );
  /** Rows mid-write, so a second tap on "Given" cannot log the dose twice. */
  const giving = useRef(new Set<string>());
  /** The dose from last time, given now. The row leaves; Undo takes the dose back. */
  async function giveDose({ last, name }: PetDose) {
    if (giving.current.has(last.id)) return;
    giving.current.add(last.id);
    const made = await doses.create(nextDose(last, new Date())).catch(() => undefined);
    giving.current = new Set([...giving.current].filter((id) => id !== last.id));
    if (made === undefined || !made.ok) {
      show({ message: "That dose could not be saved. Try again.", tone: "danger" });
      return;
    }
    show({
      message: `${name}: ${last.product ?? "dose"} given`,
      tone: "success",
      action: {
        label: "Undo",
        // crud-guard: allow-unconfirmed — the Undo on the toast for a dose just logged
        onAct: () => void doses.remove(made.value.id, "Undone"),
      },
    });
  }
  const due = dueNeeds(useDueList(propertyId, now), (dose) => void giveDose(dose));
  const sync = useSync();
  const askSummary = useSettled(asks);
  const needsHeight = useNeedsHeight(asks !== undefined && askSummary === undefined);
  // Whose phone this is decides where the office board sits (lib/today-focus.ts).
  // Read from the device on the first draw, so the board is never moved after it lands.
  const [focus] = useTodayFocus({ immediate: true });

  // Pens hold stock, not pets (§5.8). A dog with a placement behind him — a
  // mis-drag on the property map writes one — must not file his jobs under a pen.
  const placements = penAssignments(assignments, animals);

  // Covers, ice and the garden are chores now, on this list and the kiosk's;
  // the forecast's verdict on them is read here only for the quiet line.
  const jobs = chores.weather.jobs;

  // The order is the order of the audit's list: heats, protocol steps, requests,
  // medicine, what is coming due, changes not sent, then calving and weaning.
  // Late chores are on the job list under this one, in red. A semen tank at risk leads all of it: nothing else on the
  // list is lost for good by waiting. A row exists only when something is owed.
  const needs = [
    ...due.alerts,
    ...breedingNeeds(breeding, now),
    asksNeed(askSummary),
    medicineNeed(medicines.records, now),
    hayNeed(hay),
    ...due.coming,
    unsentNeed(sync),
    calvingNeed(calving),
    weaningNeed(weaning, propertyId, actorId),
    showPapersNeed(showTrips, label),
    // Last: owed before she next crosses a state line, not today.
    officialTagNeed(cattleOwingOfficialTag(animals, now, shownIds), label),
  ].filter((need): need is Need => need !== undefined);

  // With nothing owed, one small line says what was checked. Covers are named
  // only when the forecast has a verdict on them.
  const checked = [
    "heats",
    "protocol steps",
    "requests",
    "medicine",
    "hay",
    "due dates",
    "changes",
    "calving",
    "weaning",
    "show papers",
    "official eartags",
    coversFine(jobs),
  ].filter((part): part is string => part !== undefined);
  const lateCount = chores.sheet.filter(
    (entry) => entry.completedAt === undefined && (entry.overdue || entry.carriedOver),
  ).length;
  // Late jobs are on the job list and not in this one, so with one late the
  // line must not say that nothing is owed.
  const allClear = `Nothing ${lateCount === 0 ? "" : "else "}needs you. Checked ${listed(checked)}.`;

  const weather = weatherFact(calving.forecast, calving.settings, chores.weather, now);
  // The day's jobs, cut by the place they happen; the plan marks where one is late.
  const places = { zones, animals, assignments: placements, rounds: chores.rounds };
  const byPlace = jobsByPlace(chores.sheet, places);
  const marks = latePlaces(byPlace, places);

  // The next seven days, from the same reads the calendar draws. Held to the
  // day, so a tick on the list does not work the week out again.
  const calendar = useCalendarSources(propertyId);
  const dayStart = startOfDay(now).getTime();
  const week = useMemo(() => {
    const from = new Date(dayStart);
    return weekAhead(
      projectEvents(
        {
          manual: calendar.events,
          projected: projectedCalendarEntries(calendar.sources, {
            from,
            days: WEEK_DAYS,
            now: from,
          }),
        },
        { from, to: addCalendarDays(from, WEEK_DAYS) },
      ),
      from,
      WEEK_DAYS,
    );
  }, [calendar.events, calendar.sources, dayStart]);

  const date = now.toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  // What somebody sending this to the household means by "today": what
  // needs a person, how the chores stand, and what is still to do.
  const open = chores.sheet.filter((entry) => entry.completedAt === undefined);
  useShareSummary({
    title: `Today on the farm · ${date}`,
    lines: [
      weather === undefined ? undefined : `Weather: ${weather}`,
      ...needs.map((need) => `${need.title}${need.line === "" ? "" : `: ${need.line}`}`),
      lateCount === 0 ? undefined : `Late: ${lateCount} ${lateCount === 1 ? "job" : "jobs"}`,
      chores.sheet.length === 0
        ? undefined
        : `Chores: ${chores.sheet.length - open.length} of ${chores.sheet.length} done`,
      open.length === 0
        ? undefined
        : `Still to do: ${open
            .slice(0, 4)
            .map((entry) => entry.title)
            .join(", ")}${open.length > 4 ? ` and ${open.length - 4} more` : ""}`,
      needs.length === 0 ? allClear : undefined,
    ],
  });

  // While a group runs, whoever runs the breeding sees it before the chores;
  // everybody else has it under them.
  const group = <BreedingGroupEntry breeding={breeding} />;

  return (
    <PageBody>
      <TodayTop
        now={now}
        weather={weather}
        done={chores.progress.done}
        total={chores.progress.total}
        left={open.length}
        late={lateCount}
        week={week}
        zones={zones}
        marks={marks}
        animals={animals}
        assignments={assignments}
      />

      <div style={{ minHeight: needsHeight.held }}>
        <div ref={needsHeight.inner}>
          {needs.length === 0 ? <AllClear>{allClear}</AllClear> : <NeedsYou needs={needs} />}
        </div>
      </div>

      {focus === "business" ? group : null}
      {focus === "business" && office !== undefined ? <TodayOffice notes={office} open /> : null}

      <JobsBlock
        jobs={byPlace}
        chores={chores}
        animals={animals}
        zones={zones}
        label={label}
        actorId={actorId}
        names={peopleNamesPromise}
        now={now}
      />

      {focus === "business" ? null : group}
      {focus !== "business" && office !== undefined ? (
        <TodayOffice notes={office} open={false} />
      ) : null}

      <WeekList week={week} />
    </PageBody>
  );
}

/** How many days the strip across the top and the list under the jobs cover, today included. */
const WEEK_DAYS = 7;

/**
 * The day's jobs under the place they happen (lib/today-jobs.ts), on the same
 * sheet the barn kiosk ticks. What was left from an earlier day leads, in red.
 * Two columns of places on a laptop, one on a phone.
 */
function JobsBlock({
  jobs,
  chores,
  animals,
  zones,
  label,
  actorId,
  names,
  now,
}: {
  readonly jobs: JobsByPlace;
  readonly chores: ChoreSheet;
  readonly animals: readonly Animal[];
  readonly zones: readonly Zone[];
  readonly label: AnimalLabel;
  readonly actorId: Ulid;
  readonly names: Promise<PeopleNames> | undefined;
  readonly now: Date;
}) {
  const animalName = (entry: ChoreEntry) => {
    const animal = animals.find((candidate) => candidate.id === entry.animalId);
    return animal === undefined ? undefined : label(animal);
  };
  const zoneName = (entry: ChoreEntry) => zones.find((zone) => zone.id === entry.zoneId)?.name;
  // Under a place's own heading a row says only which animal; anywhere else it says where too.
  const anywhere = (entry: ChoreEntry) => animalName(entry) ?? zoneName(entry);
  const leftoverWhere = (entry: ChoreEntry) =>
    [anywhere(entry), `from ${entry.dueAt.toLocaleDateString("en-US", { weekday: "long" })}`]
      .filter(Boolean)
      .join(" · ");

  return (
    <section
      id="today-jobs"
      aria-labelledby="today-jobs-title"
      className="flex min-w-0 scroll-mt-20 flex-col gap-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="today-jobs-title" className="font-heading text-lg font-bold text-ink">
          Jobs
        </h2>
        <Link
          href="/admin/chores"
          className="-my-3 inline-flex min-h-target items-center py-3 text-sm font-medium text-action underline-offset-2 hover:underline"
        >
          All chores
        </Link>
      </div>

      {chores.progress.total === 0 ? (
        <p className="m-0 text-density text-muted">
          Nothing is on today&apos;s list. Chores you add, and feeding from the feed plans, show
          here under the place they happen.
        </p>
      ) : null}

      <JobList
        id="today-leftover"
        title={leftoverTitle(jobs.leftover, now)}
        tone="late"
        open={jobs.leftover}
        done={[]}
        chores={chores}
        where={leftoverWhere}
        stopWhere={anywhere}
        actorId={actorId}
        names={names}
      />

      <div className="grid min-w-0 items-start gap-x-6 gap-y-4 lg:grid-cols-2">
        {jobs.places.map((place) => (
          <JobList
            key={place.key}
            id={`today-place-${place.key}`}
            title={place.name}
            open={place.open}
            done={place.done}
            chores={chores}
            where={place.key === ELSEWHERE ? anywhere : animalName}
            stopWhere={anywhere}
            actorId={actorId}
            names={names}
          />
        ))}
      </div>
    </section>
  );
}

/** "Tomorrow", then the weekday and the date. */
function weekDayName(day: WeekDay, index: number): string {
  if (index === 0) return "Today";
  if (index === 1) return "Tomorrow";
  return day.date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
}

/** A window says where it ends; an appointment says its time; an all-day thing says nothing more. */
function weekFact(entry: WeekDay["entries"][number]): string | undefined {
  const parts = [
    entry.endAt !== undefined && entry.endAt > entry.at
      ? `through ${entry.endAt.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
      : entry.allDay
        ? undefined
        : entry.at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    entry.detail,
  ].filter((part): part is string => part !== undefined && part !== "");
  return parts.length === 0 ? undefined : parts.join(" · ");
}

/**
 * The rest of the week, under today: each coming day that has something on
 * it, from the calendar's own reads. A day with nothing on it has no row; the
 * strip across the top already shows it as a quiet day.
 */
function WeekList({ week }: { readonly week: readonly WeekDay[] }) {
  const days = week
    .map((day, index) => ({ day, index }))
    .filter(({ day }) => day.entries.length > 0);

  return (
    <section aria-labelledby="today-week" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="today-week" className="font-heading text-lg font-bold text-ink">
          This week
        </h2>
        <Link
          href="/admin/calendar"
          className="-my-3 inline-flex min-h-target items-center py-3 text-sm font-medium text-action underline-offset-2 hover:underline"
        >
          Calendar
        </Link>
      </div>
      {days.length === 0 ? (
        <p className="m-0 text-density text-muted">Nothing else is on the calendar this week.</p>
      ) : (
        <div className="grid min-w-0 items-start gap-x-6 gap-y-3 lg:grid-cols-2">
          {days.map(({ day, index }) => (
            <div
              key={day.key}
              id={`week-${day.key}`}
              className="flex min-w-0 scroll-mt-20 flex-col gap-1.5"
            >
              <h3 className="text-sm font-semibold text-muted">{weekDayName(day, index)}</h3>
              <ul className="divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
                {day.entries.map((entry) => {
                  const fact = weekFact(entry);
                  return (
                    <li key={entry.id} className="flex min-h-12 flex-col justify-center px-4 py-2">
                      <span className="text-density text-ink">{entry.title}</span>
                      {fact === undefined ? null : (
                        <span className="text-sm text-muted">{fact}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Medicine that is out of date, or will be within the month (expired first). */
function medicineNeed(items: readonly MedInventory[], now: Date): Need | undefined {
  const flagged = expiringSoon(items, now, 30);
  if (flagged.length === 0) return undefined;
  const outOfDate = flagged.filter((item) => isExpired(item, now));
  const expired = outOfDate.length;
  // The line names what the title counts: products (two lots of one are one
  // name), and only the expired ones when any are.
  const products = [...new Set((expired > 0 ? outOfDate : flagged).map((item) => item.product))];
  const count = products.length;

  return {
    key: "medicine",
    kind: expired > 0 ? "overdue" : "withheld",
    icon: Package,
    title:
      expired > 0
        ? count === 1
          ? "Medicine out of date"
          : `${count} medicines out of date`
        : count === 1
          ? "Medicine expiring soon"
          : `${count} medicines expiring soon`,
    line: names(products),
    action: "Check",
    href: "/admin/cattle/supplies",
  };
}

/** Hay that will run out inside the supplier's lead time, or is already out. */
function hayNeed(projection: HayProjection): Need | undefined {
  const status = hayStatus(projection);
  if (status.level !== "low" && status.level !== "out") return undefined;
  return {
    key: "hay",
    kind: status.level === "out" ? "overdue" : "due",
    icon: Package,
    title: status.title,
    line: status.note === undefined ? status.line : `${status.note} · ${status.line}`,
    action: "Feed",
    href: "/admin/feed",
  };
}

/**
 * Changes this device is holding that the farm has not taken. Shown when they
 * are refused (set aside) or when there is no connection to send them over;
 * a change that is merely a second from going is not a thing to read on Today.
 */
function unsentNeed(sync: ReturnType<typeof useSync>): Need | undefined {
  if (sync.stuck > 0) {
    const count = sync.stuck;
    return {
      key: "unsent",
      kind: "overdue",
      icon: CloudArrowUp,
      title: `${count} ${count === 1 ? "change" : "changes"} not sent`,
      line: "The farm refused them. They are kept on this device.",
      action: "Try again",
      onAct: () => void sync.retryStuck(),
    };
  }
  if (sync.offline && sync.pending > 0) {
    const count = sync.pending;
    return {
      key: "unsent",
      kind: "info",
      icon: CloudArrowUp,
      title: `${count} ${count === 1 ? "change" : "changes"} waiting on this phone`,
      line: "No connection. They send when it is back.",
    };
  }
  return undefined;
}

/**
 * The top of Today, kept short so the jobs start on the first screen of a
 * phone: the name and the date on one line, what is left and what is done on
 * the next, the coming seven days, and a small plan of the place.
 *
 * The weather lands after the first paint, so its line is there (and as tall)
 * from the start and nothing under it moves when it arrives.
 */
function TodayTop({
  now,
  weather,
  done,
  total,
  left,
  late,
  week,
  zones,
  marks,
  animals,
  assignments,
}: {
  readonly animals: readonly Animal[];
  readonly assignments: readonly ZoneAssignment[];
  readonly now: Date;
  readonly weather: string | undefined;
  readonly done: number;
  readonly total: number;
  readonly left: number;
  readonly late: number;
  readonly week: readonly WeekDay[];
  readonly zones: readonly Zone[];
  readonly marks: ReadonlyMap<Ulid, number>;
}) {
  const date = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const plan = hasPlan(zones);

  return (
    <header className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 data-title="Today" className="text-ink">
          Today
        </h1>
        <p className="m-0 text-density text-muted">{date}</p>
        <p className="m-0 min-h-5 basis-full text-sm text-muted">{weather}</p>
      </div>

      <div className={`grid min-w-0 gap-3 ${plan ? "lg:grid-cols-[minmax(0,1fr)_22rem]" : ""}`}>
        <div className="flex min-w-0 flex-col gap-3">
          <Tally done={done} total={total} left={left} late={late} />
          <WeekStrip week={week} left={left} />
        </div>
        {plan ? (
          <PlanCard
            zones={zones}
            marks={marks}
            late={late}
            animals={animals}
            assignments={assignments}
            now={now}
          />
        ) : null}
      </div>
    </header>
  );
}

/** Up to three dots: one thing, two things, three or more. */
function Dots({ count }: { readonly count: number }) {
  return (
    <span aria-hidden className="flex h-1.5 items-center gap-0.5">
      {Array.from({ length: Math.min(count, 3) }, (_, index) => (
        <span key={index} className="h-1.5 w-1.5 rounded-full bg-current" />
      ))}
    </span>
  );
}

/**
 * The next seven days across the top. Today is the filled one and goes to the
 * jobs; a coming day with something on it goes to that day in the list under
 * the jobs; a quiet day is not a link, since it has nowhere to go.
 */
function WeekStrip({ week, left }: { readonly week: readonly WeekDay[]; readonly left: number }) {
  const cell = "flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-density";

  return (
    <nav aria-label="The next seven days">
      <ol className="m-0 grid list-none grid-cols-7 gap-1 p-0">
        {week.map((day, index) => {
          const weekday = day.date.toLocaleDateString("en-US", { weekday: "short" });
          const count = index === 0 ? left + day.entries.length : day.entries.length;
          const things =
            count === 0
              ? index === 0
                ? "nothing left"
                : "nothing on"
              : `${count} ${count === 1 ? "thing" : "things"}`;
          const face = (
            <>
              <span className="text-xs">{weekday}</span>
              <span className="font-heading text-lg font-bold leading-none [font-variant-numeric:tabular-nums]">
                {day.date.getDate()}
              </span>
              <Dots count={count} />
            </>
          );

          return (
            <li key={day.key} className="min-w-0">
              {index === 0 ? (
                <a
                  href="#today-jobs"
                  onClick={jumpTo}
                  aria-current="date"
                  aria-label={`Today, ${weekday} ${day.date.getDate()}: ${things}`}
                  className={`${cell} bg-action text-action-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action`}
                >
                  {face}
                </a>
              ) : count === 0 ? (
                // Not a link, so the words are in the cell: a label on a plain span is not read out.
                <span className={`${cell} text-muted`}>
                  {face}
                  <span className="sr-only">{things}</span>
                </span>
              ) : (
                <a
                  href={`#week-${day.key}`}
                  onClick={jumpTo}
                  aria-label={`${weekday} ${day.date.getDate()}: ${things}`}
                  className={`${cell} border border-rule bg-panel text-ink hover:border-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action`}
                >
                  {face}
                </a>
              )}
            </li>
          );
        })}
      </ol>
      {/* The dots read as decoration without this (audit 2026-12-14). */}
      <p className="m-0 mt-1 flex items-center gap-1.5 text-xs text-muted">
        <span aria-hidden className="flex items-center gap-0.5">
          <span className="h-1.5 w-1.5 rounded-full bg-current" />
        </span>
        A dot for each thing that day, three for three or more. Tap a day to go to it.
      </p>
    </nav>
  );
}

/** The small plan, with a red mark and its count where something is late. Opens the full plan. */
function PlanCard({
  zones,
  marks,
  late: lateJobs,
  animals,
  assignments,
  now,
}: {
  readonly animals: readonly Animal[];
  readonly assignments: readonly ZoneAssignment[];
  readonly now: Date;
  readonly zones: readonly Zone[];
  readonly marks: ReadonlyMap<Ulid, number>;
  /** Every late job, marked on the plan or not. */
  readonly late: number;
}) {
  const late = zones.filter((zone) => marks.has(zone.id)).map((zone) => zone.name);
  const flight = useCheckFlight(zones);
  // A late job with no one place has no mark, so no mark is not "nothing late".
  const caption =
    late.length > 0
      ? `Late at ${listed(late)}`
      : lateJobs === 0
        ? "Nothing late on the place"
        : "Open the plan";

  return (
    <Link
      href="/admin/farm"
      className="flex min-w-0 items-stretch overflow-hidden rounded-density border border-rule bg-panel hover:border-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action lg:flex-col"
    >
      {/* Beside its words on a phone, so the plan costs one short row; over them on a laptop. */}
      <span ref={flight} hidden>
        <Check weight="bold" aria-hidden size={14} />
      </span>
      <div className="flex h-20 min-w-0 flex-1 items-center justify-center lg:h-auto lg:min-h-24">
        {/* The plan's own shape, so the herd drawn over it lines up with it. */}
        <div className="relative aspect-[8/3] h-full max-w-full lg:h-auto lg:w-full">
          <PlacePlan
            zones={zones}
            marks={marks}
            label="Plan of the place"
            className="block h-full w-full"
          />
          <TodayHerd zones={zones} animals={animals} assignments={assignments} now={now} />
        </div>
      </div>
      <span
        className={`flex w-32 shrink-0 items-center border-l border-rule px-3 text-sm lg:w-auto lg:border-l-0 lg:border-t lg:py-1.5 ${
          late.length === 0 ? "text-muted" : "font-semibold text-danger"
        }`}
      >
        {caption}
      </span>
    </Link>
  );
}

/**
 * The herd on the small plan. Drawn a moment after the page shows, so the jobs
 * are never held up for a picture; the people on each pen come from the
 * animals and moves this screen already holds, so it asks for nothing more.
 */
function TodayHerd({
  zones,
  animals,
  assignments,
  now,
}: {
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  readonly assignments: readonly ZoneAssignment[];
  readonly now: Date;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 600);
    return () => clearTimeout(timer);
  }, []);

  const residents = useMemo(() => {
    const byPlace = new Map<Ulid, Resident[]>();
    for (const animal of animals) {
      if (!isOnFarm(animal) || (animal.species !== "cattle" && animal.species !== "horse"))
        continue;
      const here = openAssignments(assignments, animal.id);
      const place = here.find((one) => one.slot === "outside") ?? here[0];
      if (place === undefined) continue;
      const row: Resident = {
        id: animal.id,
        group: animal.species === "horse" ? "horses" : "cattle",
        selectable: true,
        badge: undefined,
        onFarm: true,
        outside: { id: place.zoneId },
        inside: undefined,
      };
      byPlace.set(place.zoneId, [...(byPlace.get(place.zoneId) ?? []), row]);
    }
    return byPlace;
  }, [animals, assignments]);
  const animalById = useMemo(
    () => new Map(animals.map((one) => [one.id, one] as const)),
    [animals],
  );

  if (!ready) return null;
  return (
    <LiveHerd zones={zones} residents={residents} animalById={animalById} now={now} height={120} />
  );
}

/**
 * A ticked job flies to its place on the small plan and the place rings once.
 * Returns the ref of a hidden icon the flying check is copied from, so it is
 * the same Phosphor check the list draws. Nothing flies for anyone who asked
 * for less motion, or when the job's place is not on the plan.
 */
function useCheckFlight(zones: readonly Zone[]) {
  const icon = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const land = (event: Event) => {
      const { zoneId, from } = (event as CustomEvent<ChoreFlight>).detail;
      const target = drawnPlace(zoneId as Ulid, zones);
      const shape = target === undefined ? null : document.querySelector(`[data-zone="${target}"]`);
      const svg = icon.current?.innerHTML;
      if (shape === null || svg === undefined) return;
      const box = shape.getBoundingClientRect();
      if (box.width === 0) return;
      const to = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      const token = document.createElement("div");
      token.setAttribute("aria-hidden", "true");
      token.innerHTML = svg;
      Object.assign(token.style, {
        position: "fixed",
        left: "-14px",
        top: "-14px",
        width: "28px",
        height: "28px",
        borderRadius: "9999px",
        display: "grid",
        placeItems: "center",
        background: "var(--gf-action)",
        color: "var(--gf-action-ink)",
        pointerEvents: "none",
        zIndex: "60",
      });
      document.body.append(token);
      const path = arc(from, to);
      const flying = token.animate(
        path.map((point, index) => ({
          transform: `translate(${point.x}px, ${point.y}px) scale(${index === path.length - 1 ? 0.5 : 1})`,
          opacity: index === path.length - 1 ? 0.2 : 1,
        })),
        { duration: 650, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
      flying.onfinish = () => {
        // crud-guard: allow-unconfirmed — takes a flying picture off the screen, nothing persisted
        token.remove();
        // The place rings once where the check lands.
        const ring = document.createElement("div");
        ring.setAttribute("aria-hidden", "true");
        Object.assign(ring.style, {
          position: "fixed",
          left: `${to.x - 14}px`,
          top: `${to.y - 14}px`,
          width: "28px",
          height: "28px",
          borderRadius: "9999px",
          border: "2px solid var(--gf-action)",
          pointerEvents: "none",
          zIndex: "60",
        });
        document.body.append(ring);
        ring
          .animate(
            [
              { transform: "scale(0.4)", opacity: 0.9 },
              { transform: "scale(2.6)", opacity: 0 },
            ],
            { duration: 520, easing: "ease-out" },
          )
          .finished.then(() => {
            // crud-guard: allow-unconfirmed — takes a ring picture off the screen, nothing persisted
            ring.remove();
          });
      };
    };
    window.addEventListener(CHORE_FLIGHT, land);
    return () => window.removeEventListener(CHORE_FLIGHT, land);
  }, [zones]);
  return icon;
}
