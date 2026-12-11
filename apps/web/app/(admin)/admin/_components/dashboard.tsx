"use client";

import {
  Baby,
  CalendarCheck,
  CaretRight,
  CloudArrowUp,
  Cow,
  Envelope,
  ListChecks,
  Package,
  Syringe,
  ThermometerCold,
  Wrench,
} from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ComponentProps, CSSProperties } from "react";

import {
  buttonClass,
  CardGrid,
  EmptyState,
  PageBody,
  PageHeader,
  Pill,
  RecordCard,
  SafetyBadge,
  SkeletonScreen,
  StatRow,
  Tile,
  AnimalFace,
  faceOf,
} from "@galaxy-farm/ui";
import {
  addCalendarDays,
  effectiveSafetyLevel,
  frostRisk,
  type Forecast,
  type Animal,
  type AnimalLabel,
  type SafetyLevel,
  type WatchSettings,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import { penAssignments } from "@galaxy-farm/module-pets";
import { expiringSoon, isExpired, type MedInventory } from "@galaxy-farm/module-cattle";

import { AfterMount } from "@/lib/device-clock";

import {
  CalvingWatchDetail,
  damName,
  useCalvingWatch,
  type CalvingWatch,
} from "@/app/(admin)/admin/_components/calving-watch-card";
import {
  TickList,
  useChoreSheet,
  type ChoreSheet,
  type PeopleNames,
} from "@/app/(admin)/admin/_components/chores-card";
import { AllClear, NeedsYou, type Need } from "@/app/(admin)/admin/_components/needs-you";
import {
  BreedingGroupEntry,
  breedingHead,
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
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords, useStoresReady } from "@/lib/local/use-records";
import { TODAY_STORES } from "@/lib/today-stores";
import { dueLine } from "@/lib/due-list";
import { useDueList, type DueView } from "@/lib/use-due-list";
import type { WeatherChores } from "@/lib/use-weather-chores";
import { isForecastDay, type WeatherJobs } from "@/lib/weather-jobs";
import { useShareSummary } from "@/app/(admin)/_components/share-button";
import { useForecast } from "@/lib/use-forecast";

/**
 * The admin dashboard — "Today".
 *
 * The day's one weekly-shaped job first: how far through feeding and chores
 * the place is, on the same list the barn kiosk ticks, so somebody away from
 * the farm can see what got done and by whom. Then status by exception — a
 * cow in her window, calves to wean, a cover off a tank, a chore gone overdue
 * — and everything that is fine collapses into one green line instead of a
 * card apiece saying so. A dashboard where every card always has something on
 * it is one people stop reading.
 *
 * Everything here is derived from records rather than entered — the pen board
 * from assignments, the effective safety level from the animals standing in a
 * zone, the freeze list from which tanks lack heaters. §2: derive, don't
 * duplicate.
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
  // Outside the mount gate, so the first paint already has the desk
  // (catalog.css). The skeleton and the empty state sit inside it too.
  return (
    <div data-look="catalog">
      <AfterMount>
        <DashboardBody {...props} />
      </AfterMount>
    </div>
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

/** How many overdue chores get a row of their own before the rest share one. */
const LATE_ROWS = 3;

/**
 * Overdue chores, each a row that is ticked where it is read (audit B1): the
 * old single row sent you to another page for chores that were on this one.
 * Un-ticking is on the list below, where the chore stays, struck through.
 */
function choreNeeds(chores: ChoreSheet): Need[] {
  const late = chores.sheet.filter((entry) => entry.completedAt === undefined && entry.overdue);
  const rows = late.slice(0, LATE_ROWS).map((entry): Need => ({
    key: `chore-${entry.id}`,
    kind: "overdue",
    icon: ListChecks,
    title: entry.title,
    line: `Late · due by ${entry.dueAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`,
    action: "Done",
    actionLabel: `Done: ${entry.title}`,
    onAct: () => void chores.tick(entry),
  }));
  const rest = late.slice(LATE_ROWS);
  if (rest.length === 0) return rows;

  return [
    ...rows,
    {
      key: "chores",
      kind: "overdue",
      icon: ListChecks,
      title: `${rest.length} more overdue`,
      line: names(rest.map((entry) => entry.title)),
      action: "Show",
      href: "#today-chores",
    },
  ];
}

/** How many dated reminders get a row of their own before the rest share one. */
const DUE_ROWS = 3;

/**
 * The due list as "Needs you" rows (X-R2): service owed on a machine, papers
 * running out, a withdrawal ending, a preg check, the nitrogen check. An alert
 * on the semen tank comes back separately, because it leads the whole list.
 * Medicine going out of date is on the due list too and is left to its own row.
 */
function dueNeeds(due: DueView): { readonly alerts: Need[]; readonly coming: Need[] } {
  const row = (item: DueView["items"][number]): Need => ({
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
    action: "Open",
    actionLabel: `Open: ${item.title}`,
    href: due.hrefFor(item),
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
  const hay = useHayProjection(propertyId, now);
  const due = dueNeeds(useDueList(propertyId, now));
  const sync = useSync();
  const askSummary = useSettled(asks);
  const needsHeight = useNeedsHeight(asks !== undefined && askSummary === undefined);
  // Whose phone this is decides where the office board sits (lib/today-focus.ts).
  // Read from the device on the first draw, so the board is never moved after it lands.
  const [focus] = useTodayFocus({ immediate: true });

  // Pens hold stock, not pets (§5.8). A dog with a placement behind him — a
  // mis-drag on the property map writes one — must not put a pen "in use" or
  // hand it his handling level on the board below.
  const placements = penAssignments(assignments, animals);

  // Covers, ice and the garden are chores now, on this list and the kiosk's;
  // the forecast's verdict on them is read here only for the quiet line.
  const jobs = chores.weather.jobs;

  // The order is the order of the audit's list: heats, protocol steps, requests,
  // medicine, what is coming due, changes not sent, then calving, weaning and
  // overdue chores. A semen tank at risk leads all of it: nothing else on the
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
    ...choreNeeds(chores),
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
    coversFine(jobs),
  ].filter((part): part is string => part !== undefined);
  const allClear = `Nothing needs you. Checked ${listed(checked)}.`;

  const weather = weatherFact(calving.forecast, calving.settings, chores.weather, now);
  // The masthead's figures, each from a real count; a figure with no source is left out.
  const lateChores = chores.sheet.filter(
    (entry) => entry.completedAt === undefined && entry.overdue,
  ).length;
  const headInGroup = breedingHead(breeding, now);
  const figures: Figure[] = [
    chores.progress.total === 0
      ? undefined
      : {
          value: chores.progress.done,
          caption: `of ${chores.progress.total} done`,
        },
    { value: lateChores, caption: "running late", late: true },
    headInGroup === undefined ? undefined : { value: headInGroup, caption: "in the group" },
  ].filter((figure): figure is Figure => figure !== undefined);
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
      ...needs.map((need) => `${need.title}${need.line === "" ? "" : ` — ${need.line}`}`),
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

  return (
    <PageBody>
      <TodayHeader now={now} weather={weather} figures={figures} />

      <div style={{ minHeight: needsHeight.held }}>
        <div ref={needsHeight.inner}>
          {needs.length === 0 ? <AllClear>{allClear}</AllClear> : <NeedsYou needs={needs} />}
        </div>
      </div>

      <BreedingGroupEntry breeding={breeding} />

      {focus === "business" && office !== undefined ? <TodayOffice notes={office} open /> : null}

      {chores.progress.total === 0 ? null : (
        <ChoresBlock
          chores={chores}
          animals={animals}
          label={label}
          zones={zones}
          actorId={actorId}
          names={peopleNamesPromise}
        />
      )}

      {focus !== "business" && office !== undefined ? (
        <TodayOffice notes={office} open={false} />
      ) : null}

      <AroundThePlace zones={zones} animals={animals} placements={placements} label={label} />
    </PageBody>
  );
}

/**
 * Feeding and chores: one count and one meter for the day, then the two lists
 * the barn kiosk ticks, side by side on a laptop and stacked on a phone with
 * feeding first (flex-wrap, so it breaks wherever the column is too narrow).
 */
function ChoresBlock({
  chores,
  animals,
  zones,
  actorId,
  names,
  label,
}: {
  readonly chores: ChoreSheet;
  readonly animals: readonly Animal[];
  readonly zones: readonly Zone[];
  readonly actorId: Ulid;
  readonly names: Promise<PeopleNames> | undefined;
  readonly label: AnimalLabel;
}) {
  const { done, total } = chores.progress;
  const share = total === 0 ? 0 : done / total;
  const open = (entries: ChoreSheet["sheet"]) =>
    entries.some((entry) => entry.completedAt === undefined);
  // The list with work left comes first; a finished one folds to a line under it (audit B1).
  const lists = [
    {
      id: "today-feeding",
      title: "Feeding",
      entries: chores.feeding,
      action: { href: "/admin/feed", label: "Feed" },
    },
    {
      id: "today-chores-list",
      title: "Chores",
      entries: chores.chores,
      action: { href: "/admin/chores", label: "All chores" },
    },
  ]
    .filter((list) => list.entries.length > 0)
    .sort((a, b) => Number(open(b.entries)) - Number(open(a.entries)));

  return (
    <section aria-labelledby="today-chores" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="today-chores" className="gf-label look-sec">
            Today's list
          </h2>
          <span className="text-sm text-muted [font-variant-numeric:tabular-nums]">
            {done} of {total} done
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Feeding and chores done today"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          className="h-2 overflow-hidden rounded-full bg-rule"
        >
          <div
            className="h-full rounded-full bg-action transition-[width] duration-500 ease-out"
            style={{ width: `${Math.round(share * 100)}%` }}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
        {lists.map((list) => (
          <div key={list.id} className="min-w-0 flex-[1_1_320px]">
            <TickList
              {...list}
              chores={chores}
              animals={animals}
              zones={zones}
              actorId={actorId}
              names={names}
              label={label}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Medicine that is out of date, or will be within the month (expired first). */
function medicineNeed(items: readonly MedInventory[], now: Date): Need | undefined {
  const flagged = expiringSoon(items, now, 30);
  if (flagged.length === 0) return undefined;
  const expired = flagged.filter((item) => isExpired(item, now)).length;
  const products = [...new Set(flagged.map((item) => item.product))];

  return {
    key: "medicine",
    kind: expired > 0 ? "overdue" : "withheld",
    icon: Package,
    title:
      expired > 0
        ? expired === 1
          ? "Medicine out of date"
          : `${expired} medicines out of date`
        : flagged.length === 1
          ? "Medicine expiring soon"
          : `${flagged.length} medicines expiring soon`,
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
    line: status.line,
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

function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 5) return "Late night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/**
 * The top of Today: the greeting on one line, the date and the weather under
 * it in small type. `data-title` keeps "Today" as the page's name for the back
 * link and for sharing, so the heading can say hello.
 */
interface Figure {
  readonly value: number;
  readonly caption: string;
  /** Red only above zero: a count of late work, read with its caption, never by colour alone. */
  readonly late?: boolean;
}

function TodayHeader({
  now,
  weather,
  figures,
}: {
  readonly now: Date;
  readonly weather: string | undefined;
  readonly figures: readonly Figure[];
}) {
  const date = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  // The weather lands after the first paint, so it has a line of its own that
  // is there (and as tall) from the start: the cover does not grow under the reader.
  // The greeting is hidden on a phone (catalog.css), where the band has no room for it.
  return (
    <div>
      <header className="look-cover">
        <h1 data-title="Today" className="look-title">
          Today
        </h1>
        <div className="look-dek">
          <p className="m-0">
            <span className="look-greeting">{`${greeting(now)} · `}</span>
            {date}
          </p>
          <p className="look-weather m-0">{weather}</p>
        </div>
        <div className="look-rule-double" />
      </header>
      <div
        className="look-sheet look-figures"
        style={{ "--look-figures": figures.length } as CSSProperties}
      >
        {figures.map((figure) => (
          <div key={figure.caption} className="look-figure">
            <span
              className={`look-figure-num${figure.late === true && figure.value > 0 ? " is-late" : ""}`}
            >
              {figure.value}
            </span>
            <span className="look-figure-cap">{figure.caption}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Standing facts, folded shut at the foot of the page.
 *
 * Not today's work, so not on today's screen unless asked for: the counts
 * somebody repeats on the phone and who is standing in which pen. Kept as one
 * quiet fold rather than dropped, because nothing else in the app puts the
 * pen board's effective safety levels side by side.
 */
function AroundThePlace({
  zones,
  animals,
  placements,
  label,
}: {
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  readonly placements: readonly ZoneAssignment[];
  readonly label: AnimalLabel;
}) {
  const inUse = new Set(placements.filter((a) => a.periodTo === undefined).map((a) => a.zoneId))
    .size;

  return (
    <details className="group rounded-density border border-rule bg-panel look-sheet look-fold-sheet">
      <summary className="flex min-h-target cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden look-sec look-sec-fold">
        <span className="flex items-center gap-2 font-semibold text-ink">
          <CaretRight
            aria-hidden
            size={16}
            weight="bold"
            className="text-muted transition-transform group-open:rotate-90"
          />
          Around the place
        </span>
        <span className="text-sm text-muted">{inUse} in use</span>
      </summary>

      <div className="flex flex-col gap-density border-t border-rule p-density">
        <StatRow>
          {/*
            Cattle, not every animal on the place. One Animal model serves every
            species (§2), so the unfiltered list is the herd plus the flock, the
            dogs and the horses — and a tile labeled "Cattle" that counts the
            hens is wrong in the quietest possible way.
          */}
          <Tile
            label="Cattle"
            value={animals.filter((a) => a.species === "cattle" && a.status === "active").length}
            tone="identity"
          />
          <Tile
            label="Pens in use"
            value={inUse}
            hint={`of ${zones.filter((z) => z.active).length} active`}
          />
          <Tile label="Zones resting" value={zones.filter((z) => z.resting).length} tone="calm" />
        </StatRow>

        <PenBoard zones={zones} animals={animals} assignments={placements} label={label} />
      </div>
    </details>
  );
}

interface PenRow {
  readonly zone: Zone;
  readonly occupants: readonly Animal[];
  readonly safety: SafetyLevel;
}

/**
 * Who is where, and how careful to be.
 *
 * Cards rather than a table (§8). A table is the right shape for comparing
 * forty rows on one number; this is nine pens where the question is "what is
 * in this one and do I need to be careful", which is three facts about each
 * and no comparison at all. The accent edge carries the safety level, so a pen
 * holding a fresh cow is findable by color before anybody reads a word.
 *
 * The safety shown is the *effective* level — the higher of the zone's own
 * baseline and whatever is standing in it. A quiet pen holding a fresh cow is
 * not a quiet pen, and a board that showed the baseline would say it was.
 */
function PenBoard({
  zones,
  animals,
  assignments,
  label,
}: {
  readonly zones: readonly Zone[];
  readonly animals: readonly Animal[];
  readonly assignments: readonly ZoneAssignment[];
  readonly label: AnimalLabel;
}) {
  const byId = new Map(animals.map((animal) => [animal.id, animal]));

  const rows: PenRow[] = zones
    // An area is not a place — it is North, holding four pens — so it must not
    // sit on the board as an empty card among them. Same reason
    // `working_facility` exists: the board is what is standing where, and a
    // row nothing can stand in is a row that trains people to skim it.
    .filter((zone) => zone.active && zone.type !== "area")
    .map((zone) => {
      // The open assignment is the current one — a closed period is history,
      // and history is never overwritten (§5.1).
      const occupants = assignments
        .filter((a) => a.zoneId === zone.id && a.periodTo === undefined)
        .map((a) => byId.get(a.animalId))
        .filter((animal): animal is Animal => animal !== undefined);

      return {
        zone,
        occupants,
        safety: effectiveSafetyLevel(
          zone.baselineSafetyLevel,
          occupants.map((animal) => animal.safetyLevel),
        ),
      };
    });

  return (
    <CardGrid columns={3}>
      {rows.map((row) => {
        const raised = row.safety > row.zone.baselineSafetyLevel;

        return (
          <RecordCard
            key={row.zone.id}
            title={row.zone.name}
            subtitle={row.zone.resting ? "Resting" : row.zone.indoor ? "Indoor" : undefined}
            // Level 3 and up is the point at which somebody should not walk
            // in without thinking, so that is where the card turns.
            tone={row.safety >= 4 ? "danger" : row.safety >= 3 ? "identity" : "calm"}
            actions={
              <SafetyBadge
                level={row.safety}
                size="default"
                {...(raised ? { raisedBy: row.occupants.map((a) => label(a)).join(", ") } : {})}
              />
            }
            meta={
              row.occupants.length === 0 ? (
                <Pill>Empty</Pill>
              ) : (
                row.occupants.map((animal) => (
                  <span
                    key={animal.id}
                    className={`inline-flex items-center gap-2 rounded-density border py-0.5 pl-0.5 pr-3 text-sm ${
                      animal.safetyLevel >= 3
                        ? "border-danger font-semibold text-danger"
                        : "border-rule text-ink"
                    }`}
                  >
                    <AnimalFace {...faceOf(animal, label(animal))} size="sm" />
                    {label(animal)}
                  </span>
                ))
              )
            }
          />
        );
      })}
    </CardGrid>
  );
}
