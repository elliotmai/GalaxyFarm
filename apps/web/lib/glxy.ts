import { displayNameOr, ownedName, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  MILESTONES,
  barnDayKey,
  barnStepsFor,
  milestoneStateOf,
  runningBill,
  type BarnStep,
  type Milestone,
  type ProgramEnrollment,
  type ProgramPackage,
  type RunningBill,
  type TrainingLog,
} from "@galaxy-farm/module-business";
import { HALTER_COLORS } from "@galaxy-farm/ui";

import { ownerNamesById } from "@/lib/cattle-names";

/**
 * GLXY's show string, worded for the screens (spec §5.7; Eli, 2026-12-01).
 *
 * The admin list, the calf's page, the barn day board and the owner's portal
 * all say the same things about a calf: whose she is, what halter she wears,
 * what she is on the program for, how far through today she is, and what
 * the bill stands at. One place to say them, so the four never disagree.
 */

export const PACKAGE_LABELS: Readonly<Record<ProgramPackage, string>> = {
  halter_breaking: "Halter breaking",
  hair_growing: "Hair growing",
  showing_service: "Showing",
  clipping: "Clipping",
  hauling: "Hauling",
};

export const MILESTONE_LABELS: Readonly<Record<Milestone, string>> = {
  haltered: "Haltered",
  leads: "Leads",
  sets_up: "Sets up",
  washed_blown: "Washed and blown",
  loads: "Loads",
};

export { MILESTONES };

/** "Royal blue" for a known halter color, or nothing for a custom one. */
export function halterName(color: string): string | undefined {
  return HALTER_COLORS.find((entry) => entry.color.toLowerCase() === color.toLowerCase())?.name;
}

export interface ShowCalf {
  readonly enrollment: ProgramEnrollment;
  readonly animal?: Animal | undefined;
  /** "Andromeda 6001A", a customer's "Waller 52", or "A calf" until it syncs. */
  readonly label: string;
  /** The owner's name, or "Ours". */
  readonly owner: string;
  readonly ours: boolean;
  /** Day 1 is the day she came. */
  readonly day: number;
  readonly packages: string;
  readonly steps: readonly BarnStep[];
  /** Step keys ticked today, and the tick each is stored as. */
  readonly ticked: ReadonlyMap<string, TrainingLog>;
  readonly milestones: ReadonlyMap<Milestone, Date>;
  readonly bill: RunningBill;
}

/**
 * How a calf that is off the program left it. A customer's calf sold here
 * keeps her sale; one of ours is sold on the Sales screen, so her herd record
 * says it and this only says she is off.
 */
export function leftWord(calf: Pick<ShowCalf, "enrollment" | "ours" | "animal">): string {
  if (calf.enrollment.sale !== undefined) return "Sold";
  return calf.ours && calf.animal?.status === "sold" ? "Off the program" : "Went home";
}

/** The ticks for one calf on one day, by step key. */
export function ticksOn(
  logs: readonly TrainingLog[],
  enrollmentId: Ulid,
  date: Date,
): Map<string, TrainingLog> {
  const key = barnDayKey(date);
  const ticks = new Map<string, TrainingLog>();
  for (const log of logs) {
    if (log.enrollmentId !== enrollmentId || log.routineStep === undefined) continue;
    if (log.deletedAt !== undefined || barnDayKey(log.loggedOn) !== key) continue;
    ticks.set(log.routineStep, log);
  }
  return ticks;
}

export function showCalves({
  enrollments,
  animals,
  contacts,
  logs,
  date,
  includeEnded = false,
}: {
  readonly enrollments: readonly ProgramEnrollment[];
  readonly animals: readonly Animal[];
  readonly contacts: readonly Pick<Contact, "id" | "name" | "lastName">[];
  readonly logs: readonly TrainingLog[];
  readonly date: Date;
  readonly includeEnded?: boolean;
}): ShowCalf[] {
  const animalById = new Map(animals.map((animal) => [animal.id, animal]));
  const ownerById = new Map(contacts.map((contact) => [contact.id, contact.name]));
  const ownerNames = ownerNamesById(contacts);
  const startOf = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();

  return enrollments
    .filter((enrollment) => enrollment.deletedAt === undefined)
    .filter((enrollment) => includeEnded || (enrollment.active && enrollment.endedOn === undefined))
    .map((enrollment) => {
      const animal = animalById.get(enrollment.animalId);
      const ours = enrollment.customerId === undefined;
      return {
        enrollment,
        animal,
        // A customer's calf by the name picked for her, or her tag (Eli, 2026-12-03).
        label:
          animal === undefined
            ? "A calf"
            : ours
              ? displayNameOr(animal, "A calf")
              : ownedName(
                  { ...animal, ownership: "client" },
                  ownerNames.get(enrollment.customerId as Ulid),
                ),
        owner: ours ? "Ours" : (ownerById.get(enrollment.customerId as Ulid) ?? "Their owner"),
        ours,
        day: Math.round((startOf(date) - startOf(enrollment.startDate)) / 86_400_000) + 1,
        packages: enrollment.packages.map((name) => PACKAGE_LABELS[name]).join(", "),
        steps: barnStepsFor(enrollment, date),
        ticked: ticksOn(logs, enrollment.id, date),
        milestones: milestoneStateOf(
          logs.filter((log) => log.deletedAt === undefined),
          enrollment.id,
        ),
        bill: runningBill(enrollment, date),
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label, undefined, { numeric: true }));
}

/** The notes somebody wrote, newest first: not the barn day ticks. */
export function progressNotes(
  logs: readonly TrainingLog[],
  enrollmentId: Ulid,
  { ownerView = false }: { readonly ownerView?: boolean } = {},
): TrainingLog[] {
  return logs
    .filter(
      (log) =>
        log.enrollmentId === enrollmentId &&
        log.routineStep === undefined &&
        log.deletedAt === undefined &&
        (!ownerView || log.visibleToOwner),
    )
    .sort((left, right) => right.loggedOn.getTime() - left.loggedOn.getTime());
}

/** How many days the whole routine was done, for the owner's summary. */
export function daysWorked(logs: readonly TrainingLog[], enrollmentId: Ulid): number {
  return new Set(
    logs
      .filter(
        (log) =>
          log.enrollmentId === enrollmentId &&
          log.routineStep !== undefined &&
          log.deletedAt === undefined,
      )
      .map((log) => barnDayKey(log.loggedOn)),
  ).size;
}
