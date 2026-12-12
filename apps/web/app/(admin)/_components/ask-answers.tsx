"use client";

import Link from "next/link";

import { faceOf } from "@galaxy-farm/ui";
import type { Animal, AnimalStatus, Ulid, Zone, ZoneAssignment } from "@galaxy-farm/core";
import {
  animalsUnderWithdrawal,
  ourBreedings,
  projectedDueDate,
  serviceGroups,
  type BreedingRecord,
  type CalvingRecord,
  type HealthRecord,
} from "@galaxy-farm/module-cattle";
import {
  expectedHarvestDate,
  type Bed,
  type Crop,
  type Planting,
  type Variety,
} from "@galaxy-farm/module-garden";
import type { EggLog, Flock } from "@galaxy-farm/module-poultry";

import { countLine, eggsLately, type AskQuestionId } from "@/app/(admin)/_components/ask";
import { ResultRows } from "@/app/(admin)/_components/result-rows";
import type { SearchRow } from "@/app/(admin)/_components/search-rank";
import { useChoreSheet } from "@/app/(admin)/admin/_components/chores-card";
import { animalPage } from "@/lib/animal-slug";
import { dueNews, storyDay } from "@/lib/animal-story";
import { bedHref } from "@/lib/bed-story";
import { dueLine } from "@/lib/due-list";
import { flockHref } from "@/lib/flock-slug";
import { byId, varietyLabel } from "@/lib/garden";
import { LEFT_THE_FARM, NO_PLACE, placeTitle, standingZones } from "@/lib/herd-places";
import type { LocalStoreName } from "@/lib/local/store";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useGestationDays } from "@/lib/local/use-gestation-days";
import { useRecords, useStoresReady } from "@/lib/local/use-records";
import { placeHref } from "@/lib/places";
import { TODAY_STORES } from "@/lib/today-stores";
import { useDueList } from "@/lib/use-due-list";

/**
 * Ask's answers (look K6): one sentence, then the animals, beds or machines it
 * is about, each a link. Read from this device, like everything in the admin,
 * so a question is answered with no signal. Each answer mounts only when its
 * question is asked, so opening Ask reads nothing it does not show.
 */

interface AnswerProps {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly now: Date;
  readonly onPick: (row: SearchRow) => void;
}

/** The page an answer came from, for anybody who wants the whole of it. */
interface Source {
  readonly href: string;
  readonly label: string;
}

function Answer({
  ready,
  sentence,
  rows,
  source,
  onPick,
}: {
  readonly ready: boolean;
  readonly sentence: string;
  readonly rows: readonly SearchRow[];
  readonly source?: Source;
  readonly onPick: (row: SearchRow) => void;
}) {
  return (
    <section aria-label="Answer" className="flex flex-col gap-2">
      {ready ? (
        <>
          <p role="status" className="text-density font-semibold text-ink">
            {sentence}
          </p>
          {rows.length === 0 ? null : <ResultRows rows={rows} onPick={onPick} />}
          {source === undefined ? null : (
            <Link
              href={source.href}
              onClick={() =>
                onPick({ key: source.href, href: source.href, title: source.label, line: "" })
              }
              className="inline-flex min-h-target items-center self-start text-sm font-medium text-action underline underline-offset-4"
            >
              {`Open ${source.label}`}
            </Link>
          )}
        </>
      ) : (
        <p role="status" className="text-sm text-muted">
          Looking on this device…
        </p>
      )}
    </section>
  );
}

/** An animal as an answer's row: her face, her name as every list writes it, and the line about her. */
function useAnimalRow(propertyId: Ulid): (animal: Animal, line: string) => SearchRow {
  const label = useAnimalLabel(propertyId);
  return (animal, line) => {
    const name = label(animal);
    return {
      key: animal.id,
      href: animalPage(animal),
      title: name,
      line,
      face: faceOf(animal, name),
    };
  };
}

/**
 * An animal that is not on the place, in the words for why. Retired is not
 * here: a retired cow is still fed and still stands in a pasture.
 */
const AWAY: Readonly<
  Partial<Record<AnimalStatus, { readonly line: string; readonly sentence: string }>>
> = {
  expected: { line: "Not here yet", sentence: "is not here yet" },
  sold: { line: "Sold", sentence: "was sold" },
  deceased: { line: "Died", sentence: "has died" },
  processed: { line: "Processed", sentence: "was processed" },
  departed: { line: LEFT_THE_FARM, sentence: "has left the farm" },
};

/**
 * Chores left from earlier or past their part of the day, then every reminder
 * past its day. The chores and the reminders are Today's, so this waits for
 * the stores Today waits for: "Nothing is late" must not be said early.
 */
function Late({ propertyId, actorId, now, onPick }: AnswerProps) {
  const ready = useStoresReady(TODAY_STORES, propertyId);
  const due = useDueList(propertyId, now);
  const chores = useChoreSheet(propertyId, actorId);

  const rows: SearchRow[] = [
    ...chores.sheet
      .filter((entry) => entry.completedAt === undefined && (entry.overdue || entry.carriedOver))
      .map((entry) => ({
        key: `chore:${entry.id}`,
        href: "/admin",
        title: entry.title,
        line: entry.carriedOver ? "Chore, left from earlier" : "Chore, late today",
      })),
    ...due.items
      .filter((item) => item.late)
      .map((item) => ({
        key: `due:${item.id}`,
        href: due.hrefFor(item),
        title: item.title,
        line: dueLine(item),
      })),
  ];

  return (
    <Answer
      ready={ready}
      sentence={countLine(
        rows.length,
        "1 thing is late.",
        `${rows.length} things are late.`,
        "Nothing is late.",
      )}
      rows={rows}
      source={{ href: "/admin", label: "Today" }}
      onPick={onPick}
    />
  );
}

const CALVING_READS: readonly LocalStoreName[] = [
  "animals",
  "breedingRecords",
  "calvingRecords",
  "properties",
  "contacts",
];

/** A due date this far past with no calf on record is a record nobody closed, not a cow to watch. */
const STALE_DAYS = 45;

/**
 * Our cows bred and not yet calved, soonest first, each with her date and how
 * far off it is. The calving watch names only the ones within two weeks; this
 * is the whole list, because "who's due" is asked months ahead too. A
 * customer's cow is her owner's to watch.
 */
function Calving({ propertyId, now, onPick }: AnswerProps) {
  const query = { propertyId };
  const ready = useStoresReady(CALVING_READS, propertyId);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const gestationDays = useGestationDays(propertyId);
  const row = useAnimalRow(propertyId);

  const soonest = new Map<Ulid, Date>();
  const stale = now.getTime() - STALE_DAYS * 86_400_000;
  for (const group of serviceGroups(ourBreedings(breedings, animals), calvings)) {
    const record = group.standing;
    if (group.calving !== undefined || record.pregCheck?.result === "open") continue;
    const due = projectedDueDate(record, gestationDays);
    const held = soonest.get(record.damId);
    if (due.getTime() >= stale && (held === undefined || due < held))
      soonest.set(record.damId, due);
  }

  const rows = [...soonest]
    .sort((left, right) => left[1].getTime() - right[1].getTime())
    .flatMap(([damId, due]) => {
      const dam = animals.find((animal) => animal.id === damId);
      if (dam === undefined || dam.status !== "active") return [];
      const news = dueNews(due, now);
      return [row(dam, [news.text, news.detail].filter(Boolean).join(", "))];
    });

  return (
    <Answer
      ready={ready}
      sentence={countLine(
        rows.length,
        "1 is due to calve.",
        `${rows.length} are due to calve, soonest first.`,
        "Nobody is due to calve.",
      )}
      rows={rows}
      source={{ href: "/admin/cattle/calving", label: "Calving" }}
      onPick={onPick}
    />
  );
}

const WITHDRAWAL_READS: readonly LocalStoreName[] = ["animals", "healthRecords", "contacts"];

/** Everybody here held back from sale or slaughter, the one that clears first on top. */
function Withdrawal({ propertyId, now, onPick }: AnswerProps) {
  const query = { propertyId };
  const ready = useStoresReady(WITHDRAWAL_READS, propertyId);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const row = useAnimalRow(propertyId);

  const rows = animalsUnderWithdrawal(health, now).flatMap((held) => {
    const animal = animals.find((one) => one.id === held.animalId);
    // A cow sold last week is nobody's to hold back here.
    if (animal === undefined || AWAY[animal.status] !== undefined) return [];
    const product = held.product === undefined || held.product === "" ? "" : `, ${held.product}`;
    return [row(animal, `Clears ${storyDay(held.clearsOn, now)}${product}`)];
  });

  return (
    <Answer
      ready={ready}
      sentence={countLine(
        rows.length,
        "1 animal is on withdrawal.",
        `${rows.length} animals are on withdrawal.`,
        "Nobody is on withdrawal.",
      )}
      rows={rows}
      source={{ href: "/admin/cattle/health", label: "Health" }}
      onPick={onPick}
    />
  );
}

const EGG_READS: readonly LocalStoreName[] = ["eggLogs", "flocks"];

/** The last seven days of baskets, today included, and each flock's share. */
function Eggs({ propertyId, now, onPick }: AnswerProps) {
  const query = { propertyId };
  const ready = useStoresReady(EGG_READS, propertyId);
  const { records: logs } = useRecords<EggLog>("eggLogs", query);
  const { records: flocks } = useRecords<Flock>("flocks", query);

  const { total, byFlock } = eggsLately(logs, now);
  const share = (laid: number) => `${laid} ${laid === 1 ? "egg" : "eggs"}`;
  const listed = flocks.flatMap((flock): SearchRow[] => {
    const laid = byFlock.get(flock.id) ?? 0;
    return laid === 0
      ? []
      : [{ key: flock.id, href: flockHref(flock), title: flock.name, line: share(laid) }];
  });
  // Baskets logged for no flock, or for one since put in the Trash: one row
  // for the rest, so the rows add up to the sentence.
  const loose = total - flocks.reduce((sum, flock) => sum + (byFlock.get(flock.id) ?? 0), 0);
  const rows: SearchRow[] = [
    ...listed,
    ...(loose === 0
      ? []
      : [{ key: "loose", href: "/admin/chickens/eggs", title: "Whole place", line: share(loose) }]),
  ];

  return (
    <Answer
      ready={ready}
      sentence={countLine(
        total,
        "1 egg in the last 7 days.",
        `${total} eggs in the last 7 days.`,
        "No eggs logged in the last 7 days.",
      )}
      rows={rows}
      source={{ href: "/admin/chickens/eggs", label: "Eggs" }}
      onPick={onPick}
    />
  );
}

const PICK_READS: readonly LocalStoreName[] = ["beds", "plantings", "varieties", "crops"];

/** What is being picked, and what has grown past the day it should be ready. */
function Pick({ propertyId, now, onPick }: AnswerProps) {
  const query = { propertyId };
  const ready = useStoresReady(PICK_READS, propertyId);
  const { records: beds } = useRecords<Bed>("beds", query);
  const { records: plantings } = useRecords<Planting>("plantings", query);
  const { records: varieties } = useRecords<Variety>("varieties", query);
  const { records: crops } = useRecords<Crop>("crops", query);

  const rows = plantings.flatMap((planting): SearchRow[] => {
    const variety = byId(varieties).get(planting.varietyId);
    const crop = variety === undefined ? undefined : byId(crops).get(variety.cropId);
    const expected =
      planting.status !== "growing" || variety === undefined
        ? undefined
        : expectedHarvestDate(planting, variety, crop);
    const ripe = expected !== undefined && expected.getTime() <= now.getTime();
    if (planting.status !== "harvesting" && !ripe) return [];

    const bed = planting.bedId === undefined ? undefined : byId(beds).get(planting.bedId);
    const since =
      ripe && expected !== undefined
        ? `ready since about ${storyDay(expected, now)}`
        : "being picked";
    return [
      {
        key: planting.id,
        href: bed === undefined ? "/admin/garden/plantings" : bedHref(bed.id),
        title: varietyLabel(variety, crops),
        line:
          bed === undefined
            ? since.charAt(0).toUpperCase() + since.slice(1)
            : `${bed.name}, ${since}`,
      },
    ];
  });

  return (
    <Answer
      ready={ready}
      sentence={countLine(
        rows.length,
        "1 planting is ready to pick.",
        `${rows.length} plantings are ready to pick.`,
        "Nothing is ready to pick.",
      )}
      rows={rows}
      source={{ href: "/admin/garden", label: "Garden" }}
      onPick={onPick}
    />
  );
}

const SERVICE_READS: readonly LocalStoreName[] = [
  "equipment",
  "maintenanceRules",
  "maintenanceLogs",
  "meterReadings",
];

/** Service owed on a machine within the week, and papers running out within the month. */
function Service({ propertyId, now, onPick }: AnswerProps) {
  const ready = useStoresReady(SERVICE_READS, propertyId);
  const due = useDueList(propertyId, now);

  const rows = due.items
    .filter((item) => item.kind === "maintenance_due" || item.kind === "paper_expiry")
    .map((item) => ({
      key: item.id,
      href: due.hrefFor(item),
      title: item.title,
      line: dueLine(item),
    }));

  return (
    <Answer
      ready={ready}
      sentence={countLine(
        rows.length,
        "1 job is due on the machines.",
        `${rows.length} jobs are due on the machines.`,
        "Nothing is due on the machines.",
      )}
      rows={rows}
      source={{ href: "/admin/equipment", label: "Equipment" }}
      onPick={onPick}
    />
  );
}

/** The answer to one of the questions Ask offers. */
export function AskAnswer({
  question,
  ...props
}: AnswerProps & { readonly question: AskQuestionId }) {
  switch (question) {
    case "late":
      return <Late {...props} />;
    case "calving":
      return <Calving {...props} />;
    case "withdrawal":
      return <Withdrawal {...props} />;
    case "eggs":
      return <Eggs {...props} />;
    case "pick":
      return <Pick {...props} />;
    case "service":
      return <Service {...props} />;
  }
}

const WHERE_READS: readonly LocalStoreName[] = ["zones", "zoneAssignments", "contacts"];

/** "Where is Daisy?": her place in a sentence, then her and the place to open. */
export function WhereAnswer({
  animals,
  propertyId,
  onPick,
}: {
  readonly animals: readonly Animal[];
  readonly propertyId: Ulid;
  readonly onPick: (row: SearchRow) => void;
}) {
  const query = { propertyId };
  const ready = useStoresReady(WHERE_READS, propertyId);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const label = useAnimalLabel(propertyId);
  const row = useAnimalRow(propertyId);

  const standing = standingZones(zones, assignments);
  const placeOf = (animal: Animal) =>
    AWAY[animal.status] === undefined ? standing.get(animal.id) : undefined;
  const whereLine = (animal: Animal) => {
    const zone = placeOf(animal);
    if (zone !== undefined) return `In ${placeTitle(zone, zones)}`;
    return AWAY[animal.status]?.line ?? NO_PLACE;
  };

  const only = animals.length === 1 ? animals[0] : undefined;
  const onlyZone = only === undefined ? undefined : placeOf(only);
  const sentence =
    only === undefined
      ? "Here is where they are."
      : onlyZone !== undefined
        ? `${label(only)} is in ${placeTitle(onlyZone, zones)}.`
        : `${label(only)} ${AWAY[only.status]?.sentence ?? "has no pen or pasture"}.`;

  const rows: SearchRow[] = [
    ...animals.map((animal) => row(animal, whereLine(animal))),
    ...(onlyZone === undefined
      ? []
      : [
          {
            key: onlyZone.id,
            href: placeHref(onlyZone.id),
            title: placeTitle(onlyZone, zones),
            line: "The place",
          },
        ]),
  ];

  return <Answer ready={ready} sentence={sentence} rows={rows} onPick={onPick} />;
}
