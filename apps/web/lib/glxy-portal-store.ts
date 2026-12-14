import {
  displayNameOr,
  encodeUlid,
  isImage,
  taggedForOwner,
  type Actor,
  type Animal,
  type Attachment,
  type Money,
  type TaggedAnimal,
  type Ulid,
} from "@galaxy-farm/core";
import { repositoryFor, type Database } from "@galaxy-farm/infra-db";
import {
  milestoneStateOf,
  placingWords,
  runningBill,
  showEntrySchema,
  type Milestone,
  type ProgramEnrollment,
  type RunningBill,
  type ShowEntry,
  type TrainingLog,
} from "@galaxy-farm/module-business";

import { database } from "@/lib/credential-store";
import { daysWorked, MILESTONES, PACKAGE_LABELS, progressNotes, showCalves } from "@/lib/glxy";
import { writeRecords } from "@/lib/server-write";
import { fileStorage } from "@/lib/storage";
import { findUser } from "@/lib/user-store";

/**
 * What an owner sees of their calves on the GLXY program (spec §5.7; Eli,
 * 2026-12-01): the notes marked for them, the milestones, how many days she
 * has been worked, her shows and how they went, photos, and the bill so far.
 *
 * Read on the server for the signed-in customer only, by the contact their
 * account is linked to. Notes kept for the farm, and the barn day's own
 * ticks, never leave here: the routine reaches the owner as a count of days.
 */

export interface OwnerShowNote {
  readonly id: Ulid;
  readonly on: Date;
  readonly activity: string;
  readonly notes?: string | undefined;
  readonly milestones: readonly Milestone[];
}

export interface OwnerShow {
  readonly id: Ulid;
  readonly name: string;
  readonly on: Date;
  readonly location?: string | undefined;
  readonly result?: string | undefined;
  /** Her class, where she placed and what the judge said (SHOW-R11). */
  readonly showClass?: string | undefined;
  readonly placing?: string | undefined;
  readonly judgeRemarks?: string | undefined;
}

export interface OwnerShowCalf {
  readonly id: Ulid;
  readonly label: string;
  /** What the calf's face is drawn from, once it is on the records. */
  readonly mark?: TaggedAnimal | undefined;
  readonly halterColor: string;
  readonly packages: string;
  readonly startDate: Date;
  readonly estPickupDate?: Date | undefined;
  readonly endedOn?: Date | undefined;
  /**
   * What she sold for, when she left by being sold (the owner, 2026-12-10:
   * "yes they see the sale price"). The price only: the buyer, her weight and
   * any withdrawal note stay with the farm.
   */
  readonly soldFor?: Money | undefined;
  readonly daysWorked: number;
  readonly milestones: readonly { readonly milestone: Milestone; readonly on?: Date | undefined }[];
  readonly notes: readonly OwnerShowNote[];
  readonly shows: readonly OwnerShow[];
  readonly photos: readonly {
    readonly id: Ulid;
    readonly url: string;
    readonly caption?: string | undefined;
  }[];
  readonly bill: RunningBill;
  readonly dailyFeedRate?: Money | undefined;
  readonly dailyServiceRate?: Money | undefined;
}

export interface OwnerShowView {
  readonly linked: boolean;
  readonly calves: readonly OwnerShowCalf[];
}

const PHOTOS_PER_CALF = 24;

export async function ownerShowCalves(
  actor: Actor,
  now: Date = new Date(),
  db: Database = database(),
): Promise<OwnerShowView> {
  const found = await findUser(actor.id, now, db);
  if (found === undefined || found.user.role !== "customer" || found.user.contactId === undefined) {
    return { linked: false, calves: [] };
  }
  const contactId = found.user.contactId;
  const { propertyId } = actor;

  const enrollments = (
    await repositoryFor<ProgramEnrollment>(db, "programEnrollments").list({ propertyId })
  ).filter(
    (enrollment) => enrollment.customerId === contactId && enrollment.deletedAt === undefined,
  );
  if (enrollments.length === 0) return { linked: true, calves: [] };

  const ids = new Set(enrollments.map((enrollment) => enrollment.id));
  const [animals, logs, shows, attachments] = await Promise.all([
    repositoryFor<Animal>(db, "animals").list({ propertyId }),
    repositoryFor<TrainingLog>(db, "trainingLogs").list({ propertyId }),
    repositoryFor<ShowEntry>(db, "showEntries").list({ propertyId }),
    repositoryFor<Attachment>(db, "attachments").list({ propertyId }),
  ]);
  const animalById = new Map(animals.map((animal) => [animal.id, animal]));
  const theirLogs = logs.filter((log) => ids.has(log.enrollmentId) && log.deletedAt === undefined);
  const storage = fileStorage();

  const calves = await Promise.all(
    enrollments.map(async (enrollment): Promise<OwnerShowCalf> => {
      const animal = animalById.get(enrollment.animalId);
      const reached = milestoneStateOf(theirLogs, enrollment.id);
      const photos = attachments
        .filter(
          (attachment) =>
            attachment.ownerEntity === "ProgramEnrollment" &&
            attachment.ownerId === enrollment.id &&
            attachment.deletedAt === undefined &&
            attachment.uploaded &&
            isImage(attachment),
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, PHOTOS_PER_CALF);
      const signed =
        storage === undefined
          ? []
          : await Promise.all(
              photos.map(async (photo) => {
                try {
                  const url = await storage.presignDownload({ key: photo.key });
                  return { id: photo.id, url, caption: photo.caption };
                } catch {
                  return undefined;
                }
              }),
            );

      return {
        id: enrollment.id,
        label: animal === undefined ? "Your calf" : displayNameOr(animal, "Your calf"),
        ...(animal === undefined ? {} : { mark: taggedForOwner(animal) }),
        halterColor: enrollment.halterColor,
        packages: enrollment.packages.map((name) => PACKAGE_LABELS[name]).join(", "),
        startDate: enrollment.startDate,
        estPickupDate: enrollment.estPickupDate,
        endedOn: enrollment.endedOn,
        ...(enrollment.sale === undefined || enrollment.endedOn === undefined
          ? {}
          : { soldFor: { cents: enrollment.sale.price.cents } }),
        daysWorked: daysWorked(theirLogs, enrollment.id),
        milestones: MILESTONES.map((milestone) => ({ milestone, on: reached.get(milestone) })),
        notes: progressNotes(theirLogs, enrollment.id, { ownerView: true }).map((log) => ({
          id: log.id,
          on: log.loggedOn,
          activity: log.activity,
          notes: log.notes,
          milestones: log.milestonesAchieved,
        })),
        shows: shows
          .filter((entry) => entry.enrollmentId === enrollment.id && entry.deletedAt === undefined)
          .sort((a, b) => b.showDate.getTime() - a.showDate.getTime())
          .map((entry) => ({
            id: entry.id,
            name: entry.showName,
            on: entry.showDate,
            location: entry.location,
            result: entry.result,
            showClass: entry.showClass,
            placing: placingWords(entry),
            judgeRemarks: entry.judgeRemarks,
          })),
        photos: signed.filter((photo) => photo !== undefined),
        bill: runningBill(enrollment, now),
        dailyFeedRate: enrollment.dailyFeedRate,
        dailyServiceRate: enrollment.dailyServiceRate,
      };
    }),
  );

  // Calves still here first, then the ones gone home, newest first.
  calves.sort(
    (a, b) =>
      Number(a.endedOn !== undefined) - Number(b.endedOn !== undefined) ||
      b.startDate.getTime() - a.startDate.getTime(),
  );
  return { linked: true, calves };
}

export interface ShowStringSummary {
  readonly onProgram: number;
  readonly customers: number;
  /** Customers' running bills together, in cents. */
  readonly running: number;
  readonly stepsToday: number;
  readonly doneToday: number;
}

export const EMPTY_SHOW_STRING: ShowStringSummary = {
  onProgram: 0,
  customers: 0,
  running: 0,
  stepsToday: 0,
  doneToday: 0,
};

/** The Business room's GLXY block: how many, whose, the bill, today's barn day. */
export async function showStringSummary(
  propertyId: Ulid,
  now: Date = new Date(),
  db: Database = database(),
): Promise<ShowStringSummary> {
  const [enrollments, logs] = await Promise.all([
    repositoryFor<ProgramEnrollment>(db, "programEnrollments").list({ propertyId }),
    repositoryFor<TrainingLog>(db, "trainingLogs").list({ propertyId }),
  ]);
  const calves = showCalves({ enrollments, animals: [], contacts: [], logs, date: now });
  const theirs = calves.filter((calf) => !calf.ours);
  return {
    onProgram: calves.length,
    customers: theirs.length,
    running: theirs.reduce((sum, calf) => sum + calf.bill.total.cents, 0),
    stepsToday: calves.reduce((sum, calf) => sum + calf.steps.length, 0),
    doneToday: calves.reduce(
      (sum, calf) => sum + calf.steps.filter((step) => calf.ticked.has(step.key)).length,
      0,
    ),
  };
}

export type OwnerShowInput = {
  readonly enrollmentId: string;
  readonly showName: string;
  /** "YYYY-MM-DD", as a date box gives it. */
  readonly showDate: string;
  readonly location?: string | undefined;
  readonly showClass?: string | undefined;
  /** The owner would like the farm to show her, rather than showing her themselves. */
  readonly askFarmToShow: boolean;
};

/**
 * A show the calf's owner enters from the portal (the owner, 2026-12-10, Q23:
 * "either we do or owners do"). Only for a calf of theirs still on the
 * program, and marked as entered by the owner so the farm's calf page says so.
 */
export async function addOwnerShowEntry(
  actor: Actor,
  contactId: Ulid,
  input: OwnerShowInput,
  now: Date = new Date(),
  db: Database = database(),
): Promise<{ readonly ok: true } | { readonly ok: false; readonly error: string }> {
  const { propertyId } = actor;
  const enrollment = (
    await repositoryFor<ProgramEnrollment>(db, "programEnrollments").list({ propertyId })
  ).find(
    (held) =>
      held.id === input.enrollmentId &&
      held.customerId === contactId &&
      held.deletedAt === undefined,
  );
  if (enrollment === undefined) return { ok: false, error: "That calf is not one of yours." };
  if (enrollment.endedOn !== undefined) {
    return { ok: false, error: "She has gone home, so shows are entered by whoever has her now." };
  }

  const showName = input.showName.trim().slice(0, 160);
  if (showName === "") return { ok: false, error: "Give the show's name." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.showDate)) {
    return { ok: false, error: "Pick the day of the show." };
  }
  const location = input.location?.trim().slice(0, 200) ?? "";
  const showClass = input.showClass?.trim().slice(0, 120) ?? "";

  const entry = {
    id: encodeUlid(now.getTime()),
    propertyId,
    createdAt: now,
    updatedAt: now,
    enrollmentId: enrollment.id,
    showName,
    showDate: new Date(`${input.showDate}T12:00:00Z`),
    ...(location === "" ? {} : { location }),
    ...(showClass === "" ? {} : { showClass }),
    requestUsToShow: input.askFarmToShow,
    enteredBy: "owner" as const,
  };
  if (!showEntrySchema.safeParse(entry).success) {
    return { ok: false, error: "That show could not be saved. Check the name and the day." };
  }
  const saved = await writeRecords(
    db,
    propertyId,
    `person:${actor.id}`,
    [{ entity: "showEntries", operation: "create", recordId: entry.id as Ulid, after: entry }],
    now,
  );
  return saved.ok ? { ok: true } : { ok: false, error: saved.error };
}
