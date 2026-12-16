"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "@phosphor-icons/react/dist/ssr";

import {
  Button,
  Callout,
  Checkbox,
  EmptyState,
  HalterSwatch,
  Meter,
  Modal,
  PageBody,
  PageHeader,
  Section,
  Select,
  StatusChip,
  TextArea,
  TextInput,
  useToast,
} from "@galaxy-farm/ui";
import {
  animalSchema,
  crossesStateLine,
  formatMoney,
  startOfDay,
  stateName,
  travelPapersOf,
  type Animal,
  type Contact,
  type Property,
  type Ulid,
  type UsState,
} from "@galaxy-farm/core";
import {
  animalsUnderWithdrawal,
  tripGapLine,
  tripGaps,
  type CattleProfile,
  type HealthRecord,
  type WeightRecord,
} from "@galaxy-farm/module-cattle";
import {
  BARN_PARTS,
  BARN_PART_LABELS,
  packedCount,
  placingWords,
  programEnrollmentSchema,
  SHOW_BOX_MOST,
  SHOW_BOX_START,
  showEntrySchema,
  trainingLogSchema,
  type Milestone,
  type ProgramEnrollment,
  type PackingLine,
  type ShowEnteredBy,
  type ShowEntry,
  type TrainingLog,
} from "@galaxy-farm/module-business";

import { facts, ScreenHeader } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { WeightsTab } from "@/app/(admin)/admin/cattle/[id]/_components/animal-tabs";
import {
  EnrollForm,
  dateValue,
  fromDateValue,
  type EnrollValues,
} from "@/app/(admin)/admin/glxy/_components/enroll-form";
import { PhotoPanel } from "@/app/_components/photo-panel";

import { LeavingForm, type Leaving } from "./leaving-form";
import {
  MILESTONES,
  MILESTONE_LABELS,
  daysWorked,
  halterName,
  leftWord,
  progressNotes,
  showCalves,
} from "@/lib/glxy";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { NotFoundTitle } from "@/lib/not-found-title";
import { STATE_OPTIONS } from "@/lib/state-options";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * One calf on the GLXY program (spec §5.7; Eli, 2026-12-01): today's barn
 * day, the milestones, the notes (each one marked for the owner or not), her
 * shows and how they went, photos, and the bill. Everything the owner sees on
 * their page is here first, so what they read is what was written.
 */

function shortDay(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** Noon today, so a tick belongs to today in every timezone the farm reads it. */
function noonToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
}

export function CalfScreen({
  propertyId,
  actorId,
  enrollmentId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly enrollmentId: Ulid;
}) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: enrollments, loading } = useRecords<ProgramEnrollment>(
    "programEnrollments",
    query,
  );
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: logs } = useRecords<TrainingLog>("trainingLogs", query);
  const { records: shows } = useRecords<ShowEntry>("showEntries", query);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  const { records: weights } = useRecords<WeightRecord>("weightRecords", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: properties } = useRecords<Property>("properties", query);
  const animalMutations = useMutations<Animal>(
    "animals",
    "animals",
    animalSchema,
    propertyId,
    actorId,
  );
  const enrollMutations = useMutations<ProgramEnrollment>(
    "programEnrollments",
    "programEnrollments",
    programEnrollmentSchema,
    propertyId,
    actorId,
  );
  const logMutations = useMutations<TrainingLog>(
    "trainingLogs",
    "trainingLogs",
    trainingLogSchema,
    propertyId,
    actorId,
  );
  const showMutations = useMutations<ShowEntry>(
    "showEntries",
    "showEntries",
    showEntrySchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const [editing, setEditing] = useState(false);
  const [ending, setEnding] = useState(false);
  const [noting, setNoting] = useState(false);
  const [addingShow, setAddingShow] = useState(false);
  const [resultFor, setResultFor] = useState<ShowEntry | undefined>();
  // The show whose box is open, by id, so a tick shows the saved list.
  const [packingFor, setPackingFor] = useState<Ulid | undefined>();

  const today = useMemo(() => new Date(), []);
  const calf = useMemo(
    () =>
      showCalves({
        enrollments: enrollments.filter((enrollment) => enrollment.id === enrollmentId),
        animals,
        contacts,
        logs,
        date: today,
        includeEnded: true,
      })[0],
    [enrollments, enrollmentId, animals, contacts, logs, today],
  );
  // The enrollment as it stands now. A toast's Undo is built on the tap, so it
  // would otherwise write back a day that something later has changed.
  const latestEnrollment = useRef<ProgramEnrollment | undefined>(undefined);
  useEffect(() => {
    latestEnrollment.current = enrollments.find((entry) => entry.id === enrollmentId);
  }, [enrollments, enrollmentId]);

  if (loading) {
    return (
      <PageBody>
        <RecordsWait />
      </PageBody>
    );
  }
  if (calf === undefined) {
    return (
      <PageBody>
        <NotFoundTitle propertyId={propertyId} />
        <PageHeader title="Not found" />
        <EmptyState
          title="This calf is not on the program"
          detail="She may have been taken off. The show string has everyone who is."
          action={
            <Link href="/admin/glxy" className="font-semibold text-action underline">
              Open the show string
            </Link>
          }
        />
      </PageBody>
    );
  }

  const { enrollment, bill } = calf;
  const gone = enrollment.endedOn !== undefined;
  // A customer's calf sold off the program keeps the sale here (SHOW-R12).
  const sale = enrollment.sale;
  const left = leftWord(calf);
  // One of ours sold on the Sales screen is still on the barn board until
  // somebody takes her off the program.
  const herdSold = calf.ours && calf.animal?.status === "sold";
  const soldStillOn = !gone && herdSold;
  // Her papers, which matter here and hardly anywhere else (Eli, 2026-12-01).
  const registrations = (
    profiles.find(
      (profile) => profile.deletedAt === undefined && profile.animalId === enrollment.animalId,
    )?.registrations ?? []
  )
    .map((entry) => `${entry.association} ${entry.regNumber}`)
    .join(", ");
  const notes = progressNotes(logs, enrollment.id);
  const theirShows = shows
    .filter((entry) => entry.enrollmentId === enrollment.id && entry.deletedAt === undefined)
    .sort((a, b) => new Date(b.showDate).getTime() - new Date(a.showDate).getTime());
  // A show in another state is a trip across a state line (SHOW-R23): what
  // she is short of for it is said on the show, while there is time to get it.
  const farm = properties.find((entry) => entry.id === propertyId);
  const her = animals.find((entry) => entry.id === enrollment.animalId);
  const papersFor = (entry: ShowEntry) => {
    const ahead = entry.result === undefined && startOfDay(entry.showDate) >= startOfDay(today);
    if (!ahead || her === undefined || !crossesStateLine(farm?.state, entry.state)) {
      return undefined;
    }
    return tripGaps({
      animal: her,
      on: entry.showDate,
      toState: entry.state,
      homeState: farm?.state,
      required: travelPapersOf(farm),
      shown: true,
    });
  };
  const color = enrollment.halterColor;
  // The last weigh, from the weights the farm already keeps for her (no new
  // record): the newest by date, not by when it was typed.
  const lastWeigh = weights
    .filter((entry) => entry.deletedAt === undefined && entry.animalId === enrollment.animalId)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
  // A drug she is still held for. Going home is not the food chain, so it is
  // said, not refused: whoever takes her has to know the day (SHOW-R6).
  const held = animalsUnderWithdrawal(
    health.filter((record) => record.animalId === enrollment.animalId),
    today,
  )[0];
  const heldUntil =
    held === undefined
      ? undefined
      : `${shortDay(held.clearsOn)}${held.product === undefined ? "" : ` (${held.product})`}`;
  // The routine meter: how many of today's steps are ticked. Counted from the
  // same ticks the list below shows, so the two cannot disagree.
  const stepsDone = calf.steps.filter((step) => calf.ticked.has(step.key)).length;

  // Every tick answers with Undo for ten seconds, as on the barn screen and
  // the chores card (SHOW-R19, decision 99): one toast at a time, so a run of
  // steps ticked down the list never stacks up over it.
  async function toggleStep(key: string) {
    const tick = calf?.ticked.get(key);
    const label = calf?.steps.find((step) => step.key === key)?.label ?? key;
    if (tick === undefined) {
      const made = await logMutations.create({
        enrollmentId,
        loggedOn: noonToday(),
        activity: label,
        milestonesAchieved: [],
        visibleToOwner: false,
        routineStep: key,
      });
      if (!made.ok) {
        show({ message: "That tick could not be saved.", tone: "danger" });
        return;
      }
      show({
        message: `${label}: done`,
        tone: "success",
        key: "tick",
        action: {
          label: "Undo",
          // crud-guard: allow-unconfirmed — the Undo on the toast for a tick just made
          onAct: () => void logMutations.remove(made.value.id, "Unticked"),
        },
      });
      return;
    }
    // crud-guard: allow-unconfirmed — an untick; Undo, or a tap on the step, puts it back.
    const removed = await logMutations.remove(tick.id, "Unticked");
    if (!removed.ok) {
      show({ message: "That tick could not be saved.", tone: "danger" });
      return;
    }
    show({
      message: `${label}: not done`,
      tone: "success",
      key: "tick",
      action: { label: "Undo", onAct: () => void logMutations.restoreRecord(tick.id) },
    });
  }

  async function saveDetails(values: EnrollValues): Promise<string | undefined> {
    const { animalId: _same, ...rest } = values;
    const result = await enrollMutations.update(enrollment.id, rest);
    if (!result.ok) return "That could not be saved. Check the dates and rates.";
    await animalMutations.update(enrollment.animalId, { halterColor: values.halterColor });
    setEditing(false);
    return undefined;
  }

  /** She left: the bill stops that day, and a sale is kept with it (SHOW-R12). */
  async function endProgram(leaving: Leaving): Promise<string | undefined> {
    const result = await enrollMutations.update(enrollment.id, {
      active: false,
      endedOn: leaving.endedOn,
      ...(leaving.sale === undefined ? {} : { sale: leaving.sale }),
    });
    if (!result.ok) return "That could not be saved. Check the day and the price.";
    setEnding(false);
    const stops =
      startOfDay(leaving.endedOn).getTime() === startOfDay(new Date()).getTime()
        ? "today"
        : shortDay(leaving.endedOn);
    show({
      message:
        leaving.sale !== undefined
          ? `Sold. The bill stops ${stops}.`
          : calf.ours
            ? "Off the string"
            : `Gone home. The bill stops ${stops}.`,
      tone: "success",
    });
    return undefined;
  }

  async function backOn() {
    const result = await enrollMutations.update(enrollment.id, {
      active: true,
      endedOn: undefined,
      sale: undefined,
    });
    if (!result.ok) {
      show({ message: "That could not be saved.", tone: "danger" });
      return;
    }
    // Undo puts back the day she left, her sale and the active flag as they were.
    const before = {
      active: enrollment.active,
      endedOn: enrollment.endedOn,
      sale: enrollment.sale,
    };
    show({
      message: "She is back on the program",
      tone: "success",
      action: { label: "Undo", onAct: () => void undoBackOn(before) },
    });
  }

  /**
   * Puts the going-home day back, but only while she is still back on the
   * program. If she has gone home since, that later day is the true one and
   * this says so rather than writing over it.
   */
  async function undoBackOn(before: Pick<ProgramEnrollment, "active" | "endedOn" | "sale">) {
    const now = latestEnrollment.current;
    if (now === undefined) return;
    if (now.active !== true || now.endedOn !== undefined) {
      show({ message: "Changed since, not undone", tone: "warning" });
      return;
    }
    const result = await enrollMutations.update(enrollment.id, before);
    if (!result.ok) show({ message: "Could not save that", tone: "danger" });
  }

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <ScreenHeader
          title={calf.label}
          facts={facts(
            calf.owner,
            calf.packages,
            registrations,
            gone ? `${left} ${shortDay(enrollment.endedOn as Date)}` : `Day ${calf.day}`,
          )}
          action={
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
          }
        />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-density">
          {gone ? (
            <StatusChip kind="done" label={`${left} ${shortDay(enrollment.endedOn as Date)}`} />
          ) : (
            <StatusChip kind="info" label="On the program" />
          )}
          {heldUntil === undefined ? null : (
            <StatusChip kind="withheld" label={`Under withdrawal until ${heldUntil}`} />
          )}
          <HalterSwatch color={color} name={halterName(color) ?? "Halter"} showName />
          {/* Her Weights section says it when she has a herd record. */}
          {calf.animal !== undefined ? null : (
            <span className="text-muted">
              {lastWeigh === undefined
                ? "Not weighed yet"
                : `Last weighed ${lastWeigh.weightLb.toLocaleString()} lb · ${shortDay(lastWeigh.date)}`}
            </span>
          )}
          <span className="text-muted">
            Came {shortDay(enrollment.startDate)}
            {enrollment.estPickupDate === undefined
              ? ""
              : ` · going home ${shortDay(enrollment.estPickupDate)}`}
          </span>
          <span className="text-muted">
            {enrollment.walks === false ? "Not leading yet: rinsed in the chute" : "Leads"}
          </span>
          {calf.animal === undefined ? null : (
            <Link
              href={`/admin/cattle/${calf.animal.id}`}
              className="inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
            >
              Her herd record
            </Link>
          )}
        </div>

        {soldStillOn ? (
          <Callout
            tone="action"
            title="Her herd record says she was sold"
            actions={
              <Button variant="secondary" onClick={() => setEnding(true)}>
                Take her off the program
              </Button>
            }
          >
            <p>She is still on the program, so the barn day still lists her.</p>
          </Callout>
        ) : null}

        <div className="grid items-start gap-density lg:grid-cols-2">
          {gone ? null : (
            <Section
              title="Today's barn day"
              description="Ticked here or on the barn screen; they are the same ticks."
            >
              <div className="flex flex-col gap-3">
                {calf.steps.length === 0 ? null : (
                  <Meter
                    label="Routine today"
                    detail={`${stepsDone} of ${calf.steps.length} done`}
                    value={stepsDone / calf.steps.length}
                    tone={stepsDone === calf.steps.length ? "calm" : "action"}
                  />
                )}
                {BARN_PARTS.map((part) => {
                  const steps = calf.steps.filter((step) => step.part === part);
                  if (steps.length === 0) return null;
                  return (
                    <div key={part} className="flex flex-col gap-1">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                        {BARN_PART_LABELS[part]}
                      </h3>
                      <ul className="flex flex-col gap-1">
                        {steps.map((step) => {
                          const done = calf.ticked.has(step.key);
                          return (
                            <li key={step.key}>
                              <button
                                type="button"
                                aria-pressed={done}
                                onClick={() => void toggleStep(step.key)}
                                className="flex min-h-target w-full items-center gap-3 rounded-density px-2 text-left hover:bg-canvas"
                              >
                                <span
                                  aria-hidden
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                                    done ? "border-calm bg-calm text-canvas" : "border-edge"
                                  }`}
                                >
                                  {done ? <Check size={14} weight="bold" /> : null}
                                </span>
                                <span className="flex flex-col">
                                  <span className={done ? "text-muted line-through" : "text-ink"}>
                                    {step.label}
                                  </span>
                                  {step.detail === undefined || done ? null : (
                                    <span className="text-sm text-muted">{step.detail}</span>
                                  )}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}

          <Section
            title="Bill"
            description={
              calf.ours
                ? "Our own calf: nothing to bill."
                : `${bill.days} ${bill.days === 1 ? "day" : "days"}, the day she came included${
                    gone ? " and the day she went" : ""
                  }.`
            }
          >
            {calf.ours ? null : bill.unpriced ? (
              <p className="text-density text-muted">
                No rates yet. Add the daily feed and service rates under Edit.
              </p>
            ) : (
              <dl className="flex flex-col divide-y divide-rule text-density">
                <div className="flex justify-between py-1.5">
                  <dt className="text-muted">
                    Feed
                    {enrollment.dailyFeedRate === undefined
                      ? ""
                      : ` · ${formatMoney(enrollment.dailyFeedRate)} a day`}
                  </dt>
                  <dd className="tabular-nums text-ink">{formatMoney(bill.feed)}</dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-muted">
                    Service
                    {enrollment.dailyServiceRate === undefined
                      ? ""
                      : ` · ${formatMoney(enrollment.dailyServiceRate)} a day`}
                  </dt>
                  <dd className="tabular-nums text-ink">{formatMoney(bill.service)}</dd>
                </div>
                <div className="flex justify-between py-1.5 font-semibold">
                  <dt className="text-ink">{gone ? "Final bill" : "So far"}</dt>
                  <dd className="tabular-nums text-ink">{formatMoney(bill.total)}</dd>
                </div>
              </dl>
            )}
          </Section>

          {sale === undefined ? null : (
            <Section
              title="Sale"
              description={`Sold ${shortDay(enrollment.endedOn as Date)}. Her owner sees the price.`}
            >
              <dl className="flex flex-col divide-y divide-rule text-density">
                <div className="flex justify-between gap-4 py-1.5 font-semibold">
                  <dt className="text-ink">Price</dt>
                  <dd className="tabular-nums text-ink">{formatMoney(sale.price)}</dd>
                </div>
                <div className="flex justify-between gap-4 py-1.5">
                  <dt className="text-muted">Buyer</dt>
                  <dd className="text-right text-ink">{sale.buyerName ?? "Not recorded"}</dd>
                </div>
                <div className="flex justify-between gap-4 py-1.5">
                  <dt className="text-muted">Final weight</dt>
                  <dd className="tabular-nums text-ink">
                    {sale.weightLb === undefined
                      ? "Not weighed"
                      : `${sale.weightLb.toLocaleString()} lb`}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-1.5">
                  <dt className="text-muted">Withdrawal</dt>
                  <dd className="text-right text-ink">
                    {sale.withdrawal === undefined
                      ? "Clear on the sale day"
                      : `Sold under withdrawal until ${shortDay(sale.withdrawal.clearsOn)}${
                          sale.withdrawal.product === undefined
                            ? ""
                            : ` (${sale.withdrawal.product})`
                        }. ${sale.withdrawal.reason}`}
                  </dd>
                </div>
              </dl>
            </Section>
          )}

          {/* Her weights, gain a day and the chart once two exist (SHOW-R4).
              No scale here, so a weight is added when there is one. */}
          {calf.animal === undefined ? null : (
            <WeightsTab animal={calf.animal} propertyId={propertyId} actorId={actorId} />
          )}

          <Section
            title="Milestones"
            description={`${daysWorked(logs, enrollment.id)} days worked. Tick a milestone on a note when she reaches it.`}
          >
            <ul className="flex flex-col divide-y divide-rule">
              {MILESTONES.map((milestone) => {
                const on = calf.milestones.get(milestone);
                return (
                  <li key={milestone} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden
                        className={`flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                          on === undefined ? "border-edge" : "border-calm bg-calm text-canvas"
                        }`}
                      >
                        {on === undefined ? null : <Check size={12} weight="bold" />}
                      </span>
                      <span className={on === undefined ? "text-muted" : "text-ink"}>
                        {MILESTONE_LABELS[milestone]}
                      </span>
                    </span>
                    <span className="text-sm tabular-nums text-muted">
                      {on === undefined ? "Not yet" : shortDay(on)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Section>

          <Section
            title="Notes"
            description={
              calf.ours
                ? "Our own calf: notes stay with us."
                : "Notes marked for the owner show on their page."
            }
            actions={
              <Button variant="secondary" onClick={() => setNoting(true)}>
                Add a note
              </Button>
            }
          >
            {notes.length === 0 ? (
              <p className="text-density text-muted">No notes yet.</p>
            ) : (
              <ol className="flex flex-col divide-y divide-rule">
                {notes.map((note) => (
                  <li key={note.id} className="flex flex-col gap-0.5 py-2">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold text-ink">{note.activity}</span>
                      <span className="text-sm tabular-nums text-muted">
                        {shortDay(note.loggedOn)}
                        {calf.ours ? "" : note.visibleToOwner ? " · owner sees it" : " · just us"}
                      </span>
                    </span>
                    {note.notes === undefined ? null : (
                      <span className="whitespace-pre-line text-density text-ink">
                        {note.notes}
                      </span>
                    )}
                    {note.milestonesAchieved.length === 0 ? null : (
                      <span className="text-sm text-calm">
                        {note.milestonesAchieved.map((m) => MILESTONE_LABELS[m]).join(", ")}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section
            title="Shows"
            description="Where she is going and how she did. Owners see the results."
            actions={
              <Button variant="secondary" onClick={() => setAddingShow(true)}>
                Add a show
              </Button>
            }
          >
            {theirShows.length === 0 ? (
              <p className="text-density text-muted">No shows yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-rule">
                {theirShows.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold text-ink">{entry.showName}</span>
                      <span className="text-sm text-muted">
                        {facts(
                          shortDay(entry.showDate),
                          entry.location,
                          entry.state === undefined ? undefined : stateName(entry.state),
                        )}
                      </span>
                      {entry.showClass === undefined &&
                      entry.entriesCloseOn === undefined &&
                      entry.entryFee === undefined &&
                      entry.enteredBy !== "owner" ? null : (
                        <span className="text-sm text-muted">
                          {facts(
                            entry.showClass,
                            entry.entriesCloseOn === undefined
                              ? undefined
                              : `entries close ${shortDay(entry.entriesCloseOn)}`,
                            entry.entryFee === undefined
                              ? undefined
                              : `fee $${centsValue(entry.entryFee)}`,
                            entry.enteredBy === "owner" ? "her owner enters her" : undefined,
                          )}
                        </span>
                      )}
                      {entry.result === undefined && placingWords(entry) === undefined ? null : (
                        <span className="text-density text-ink">
                          {[entry.result, placingWords(entry)].filter(Boolean).join(" · ")}
                        </span>
                      )}
                      {entry.judgeRemarks === undefined ? null : (
                        <span className="text-density text-ink">
                          The judge: {entry.judgeRemarks}
                        </span>
                      )}
                      <ShowPapers gaps={papersFor(entry)} animalId={enrollment.animalId} />
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <Button variant="ghost" onClick={() => setPackingFor(entry.id)}>
                        {entry.packing === undefined || entry.packing.length === 0
                          ? "Show box"
                          : `Show box ${packedCount(entry).packed} of ${packedCount(entry).of}`}
                      </Button>
                      <Button variant="ghost" onClick={() => setResultFor(entry)}>
                        {entry.result === undefined &&
                        placingWords(entry) === undefined &&
                        entry.judgeRemarks === undefined
                          ? "Add how she did"
                          : "Change"}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <PhotoPanel
          propertyId={propertyId}
          actorId={actorId}
          ownerEntity="ProgramEnrollment"
          ownerId={enrollment.id}
          recordName={calf.label}
          title={calf.ours ? "Photos" : "Photos (the owner sees these)"}
        />

        <div className="flex flex-wrap gap-3 border-t border-rule pt-density">
          {gone ? (
            <Button variant="secondary" onClick={() => void backOn()}>
              She is back on the program
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setEnding(true)}>
              {calf.ours ? "Take her off the string" : "She went home or was sold"}
            </Button>
          )}
        </div>
      </div>

      {editing ? (
        <EnrollForm
          title={`Edit ${calf.label}`}
          animals={animals}
          contacts={contacts}
          enrolledAnimalIds={new Set()}
          initial={enrollment}
          onSave={saveDetails}
          onClose={() => setEditing(false)}
        />
      ) : null}

      {ending ? (
        <LeavingForm
          label={calf.label}
          ours={calf.ours}
          herdSold={herdSold}
          enrollment={enrollment}
          health={health}
          lastWeigh={lastWeigh}
          onSave={endProgram}
          onClose={() => setEnding(false)}
        />
      ) : null}

      {noting ? (
        <NoteForm
          ours={calf.ours}
          onClose={() => setNoting(false)}
          onSave={async (values) => {
            const result = await logMutations.create({ enrollmentId, ...values });
            if (!result.ok) return "That note could not be saved.";
            setNoting(false);
            show({
              message: "Note saved",
              tone: "success",
              action: {
                label: "Undo",
                // crud-guard: allow-unconfirmed — the Undo on the toast for a note just saved
                onAct: () => void logMutations.remove(result.value.id, "Undone"),
              },
            });
            return undefined;
          }}
        />
      ) : null}

      {(() => {
        const entry = shows.find((candidate) => candidate.id === packingFor);
        return entry === undefined ? null : (
          <ShowBox
            entry={entry}
            onClose={() => setPackingFor(undefined)}
            onChange={async (packing) => {
              const saved = await showMutations
                .update(entry.id, { packing })
                .then((result) => result.ok)
                .catch(() => false);
              if (!saved) {
                show({ message: "The show box could not be saved. Try again.", tone: "danger" });
              }
              return saved;
            }}
          />
        );
      })()}

      {addingShow || resultFor !== undefined ? (
        <ShowForm
          initial={resultFor}
          ours={calf.ours}
          homeState={farm?.state}
          onClose={() => {
            setAddingShow(false);
            setResultFor(undefined);
          }}
          onSave={async (values) => {
            const result =
              resultFor === undefined
                ? await showMutations.create({
                    enrollmentId,
                    requestUsToShow: false,
                    packing: SHOW_BOX_START.map((item) => ({ item, packed: false })),
                    ...values,
                  })
                : await showMutations.update(resultFor.id, values);
            if (!result.ok) return "That show could not be saved.";
            setAddingShow(false);
            setResultFor(undefined);
            const before = resultFor;
            show({
              message: before === undefined ? "Show added" : "Show saved",
              tone: "success",
              action: {
                label: "Undo",
                onAct: () =>
                  before === undefined
                    ? // crud-guard: allow-unconfirmed — the Undo on the toast for a show just added
                      void showMutations.remove(result.value.id, "Undone")
                    : // Each box goes back to what it held before the save.
                      void showMutations.update(
                        before.id,
                        Object.fromEntries(
                          Object.keys(values).map((key) => [
                            key,
                            before[key as keyof typeof before],
                          ]),
                        ),
                      ),
              },
            });
            return undefined;
          }}
        />
      ) : null}
    </PageBody>
  );
}

function NoteForm({
  ours,
  onSave,
  onClose,
}: {
  readonly ours: boolean;
  readonly onSave: (
    values: Pick<
      TrainingLog,
      "loggedOn" | "activity" | "notes" | "milestonesAchieved" | "visibleToOwner"
    >,
  ) => Promise<string | undefined>;
  readonly onClose: () => void;
}) {
  const [day, setDay] = useState(dateValue(new Date()));
  const [activity, setActivity] = useState("");
  const [text, setText] = useState("");
  const [reached, setReached] = useState<readonly Milestone[]>([]);
  const [visible, setVisible] = useState(!ours);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function save() {
    const loggedOn = fromDateValue(day);
    if (loggedOn === undefined) return setError("Pick the day.");
    if (activity.trim() === "") return setError("Say what was worked on.");
    setBusy(true);
    try {
      const failure = await onSave({
        loggedOn,
        activity: activity.trim(),
        notes: text.trim() === "" ? undefined : text.trim(),
        milestonesAchieved: reached,
        visibleToOwner: !ours && visible,
      });
      if (failure !== undefined) setError(failure);
    } catch {
      setError("That note did not save. Check the signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add a note"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} busy={busy}>
            Save note
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <TextInput
          label="What was worked on"
          value={activity}
          onChange={(event) => setActivity(event.target.value)}
          placeholder="Leading at the walk, setting up"
          maxLength={160}
          required
        />
        <TextArea
          label="How it went"
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={4}
        />
        <TextInput
          label="Day"
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-semibold text-ink">Reached today</legend>
          <div className="flex flex-wrap gap-x-5">
            {MILESTONES.map((milestone) => (
              <Checkbox
                key={milestone}
                label={MILESTONE_LABELS[milestone]}
                checked={reached.includes(milestone)}
                onChange={() =>
                  setReached((current) =>
                    current.includes(milestone)
                      ? current.filter((item) => item !== milestone)
                      : [...current, milestone],
                  )
                }
              />
            ))}
          </div>
        </fieldset>
        {ours ? null : (
          <Checkbox
            label="The owner sees this note"
            checked={visible}
            onChange={(event) => setVisible(event.target.checked)}
          />
        )}
        {error === undefined ? null : (
          <p role="alert" className="text-density font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

/**
 * What a show in another state still needs, under the show it is about. Says
 * nothing for a show at home, one that is over, or one with no state on it.
 */
function ShowPapers({
  gaps,
  animalId,
}: {
  readonly gaps: ReturnType<typeof tripGaps> | undefined;
  readonly animalId: Ulid;
}) {
  if (gaps === undefined) return null;
  if (gaps.length === 0) {
    return <span className="text-sm text-calm">Out of state. Her papers on file cover it.</span>;
  }
  return (
    <span className="flex flex-col gap-0.5 pt-1 text-sm">
      <span className="font-semibold text-danger">Out of state. Still needed for the trip:</span>
      {gaps.map((gap) => (
        <span key={gap.what} className="text-ink">
          {tripGapLine(gap)}
        </span>
      ))}
      <Link
        href={`/admin/cattle/${animalId}#papers`}
        className="inline-flex min-h-target items-center self-start font-semibold text-action underline"
      >
        Open her papers
      </Link>
    </span>
  );
}

type ShowValues = Pick<
  ShowEntry,
  | "showName"
  | "showDate"
  | "location"
  | "state"
  | "result"
  | "showClass"
  | "entriesCloseOn"
  | "entryFee"
  | "enteredBy"
  | "placing"
  | "entrants"
  | "premium"
  | "judgeRemarks"
>;

/** Money as dollars in a box: "35" for 3,500 cents, blank for none. */
function centsValue(money: { readonly cents: number } | undefined): string {
  return money === undefined ? "" : (money.cents / 100).toFixed(2).replace(/\.00$/, "");
}

/** "35" or "$35.50" as money; blank is none, anything else is a mistake. */
function moneyOf(value: string): { cents: number } | undefined | "bad" {
  if (value.trim() === "") return undefined;
  const trimmed = value.trim().replace(/^\$/, "").replace(/,/g, "");
  if (trimmed === "") return "bad";
  const dollars = Number(trimmed);
  if (!Number.isFinite(dollars) || dollars < 0) return "bad";
  return { cents: Math.round(dollars * 100) };
}

/** A whole number above zero; blank is none. */
function wholeOf(value: string): number | undefined | "bad" {
  if (value.trim() === "") return undefined;
  const n = Number(value.trim());
  return Number.isInteger(n) && n >= 1 && n <= 999 ? n : "bad";
}

function ShowForm({
  initial,
  ours,
  homeState,
  onSave,
  onClose,
}: {
  readonly initial?: ShowEntry | undefined;
  /** The farm's own state: where a new show is assumed to be until told. */
  readonly homeState: UsState | undefined;
  /** One of ours: the farm entered her, so who entered her is not asked. */
  readonly ours: boolean;
  readonly onSave: (values: ShowValues) => Promise<string | undefined>;
  readonly onClose: () => void;
}) {
  const [showClass, setShowClass] = useState(initial?.showClass ?? "");
  const [closes, setCloses] = useState(dateValue(initial?.entriesCloseOn));
  const [fee, setFee] = useState(centsValue(initial?.entryFee));
  const [enteredBy, setEnteredBy] = useState<string>(
    initial === undefined ? "farm" : (initial.enteredBy ?? ""),
  );
  const [placing, setPlacing] = useState(initial?.placing?.toString() ?? "");
  const [entrants, setEntrants] = useState(initial?.entrants?.toString() ?? "");
  const [premium, setPremium] = useState(centsValue(initial?.premium));
  const [remarks, setRemarks] = useState(initial?.judgeRemarks ?? "");
  const [name, setName] = useState(initial?.showName ?? "");
  const [day, setDay] = useState(dateValue(initial?.showDate));
  const [location, setLocation] = useState(initial?.location ?? "");
  const [state, setState] = useState<string>(
    initial === undefined ? (homeState ?? "") : (initial.state ?? ""),
  );
  const [result, setResult] = useState(initial?.result ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function save() {
    const showDate = fromDateValue(day);
    if (name.trim() === "") return setError("Name the show.");
    if (showDate === undefined) return setError("Pick the day of the show.");
    const entryFee = moneyOf(fee);
    if (entryFee === "bad") return setError("Write the entry fee in dollars, like 35.");
    const prize = moneyOf(premium);
    if (prize === "bad") return setError("Write the premium in dollars, like 25.");
    const place = wholeOf(placing);
    const of = wholeOf(entrants);
    if (place === "bad" || of === "bad")
      return setError("Write the placing and the class size as whole numbers, like 3 and 11.");
    const entriesCloseOn = fromDateValue(closes);
    if (entriesCloseOn !== undefined && entriesCloseOn > showDate) {
      return setError("Entries close on or before the day of the show.");
    }
    if (place === undefined && of !== undefined) {
      return setError("Write where she placed, or leave Out of blank.");
    }
    if (place !== undefined && of !== undefined && place > of) {
      return setError(
        `She cannot place ${place} in a class of ${of}. Check the placing or the class size.`,
      );
    }
    setBusy(true);
    try {
      const failure = await onSave({
        showName: name.trim(),
        showDate,
        location: location.trim() === "" ? undefined : location.trim(),
        state: state === "" ? undefined : (state as UsState),
        result: result.trim() === "" ? undefined : result.trim(),
        showClass: showClass.trim() === "" ? undefined : showClass.trim(),
        entriesCloseOn,
        entryFee,
        enteredBy: ours ? "farm" : enteredBy === "" ? undefined : (enteredBy as ShowEnteredBy),
        placing: place,
        entrants: of,
        premium: prize,
        judgeRemarks: remarks.trim() === "" ? undefined : remarks.trim(),
      });
      if (failure !== undefined) setError(failure);
    } catch {
      setError("That show did not save. Check the signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={initial === undefined ? "Add a show" : initial.showName}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} busy={busy}>
            Save
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <TextInput
          label="Show"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="County fair"
          maxLength={160}
          required
        />
        <TextInput
          label="Day"
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
          required
        />
        <TextInput
          label="Where"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          maxLength={200}
        />
        <Select
          label="State"
          hint={
            homeState === undefined
              ? "Set the farm's own state in Settings, and a show in another state will ask for her papers."
              : `A show outside ${stateName(homeState)} asks for her health paper and official eartag.`
          }
          value={state}
          onChange={(event) => setState(event.target.value)}
          placeholder="Not set"
          placeholderChoosable
          options={STATE_OPTIONS}
        />
        <TextInput
          label="Class"
          value={showClass}
          onChange={(event) => setShowClass(event.target.value)}
          placeholder="Junior heifer"
          maxLength={120}
        />
        <div className="grid grid-cols-2 gap-3">
          <TextInput
            label="Entries close"
            type="date"
            value={closes}
            onChange={(event) => setCloses(event.target.value)}
          />
          <TextInput
            label="Entry fee ($)"
            inputMode="decimal"
            value={fee}
            onChange={(event) => setFee(event.target.value)}
          />
        </div>
        {ours ? null : (
          <Select
            label="Who enters her"
            value={enteredBy}
            onChange={(event) => setEnteredBy(event.target.value)}
            options={[
              ...(initial !== undefined && initial.enteredBy === undefined
                ? [{ value: "", label: "Not written down" }]
                : []),
              { value: "farm", label: "We do" },
              { value: "owner", label: "Her owner does" },
            ]}
          />
        )}
        <fieldset className="flex flex-col gap-3 border-t border-rule pt-3">
          <legend className="text-density font-semibold text-ink">How she did</legend>
          <p className="text-sm text-muted">Leave blank until the show is over. Owners see it.</p>
          <TextInput
            label="Award"
            value={result}
            onChange={(event) => setResult(event.target.value)}
            placeholder="Reserve champion heifer"
            maxLength={200}
          />
          <div className="grid grid-cols-3 gap-3">
            <TextInput
              label="Placed"
              inputMode="numeric"
              value={placing}
              onChange={(event) => setPlacing(event.target.value)}
            />
            <TextInput
              label="Out of"
              inputMode="numeric"
              value={entrants}
              onChange={(event) => setEntrants(event.target.value)}
            />
            <TextInput
              label="Premium ($)"
              inputMode="decimal"
              value={premium}
              onChange={(event) => setPremium(event.target.value)}
            />
          </div>
          <TextArea
            label="What the judge said"
            value={remarks}
            onChange={(event) => setRemarks(event.target.value)}
            maxLength={2000}
          />
        </fieldset>
        {error === undefined ? null : (
          <p role="alert" className="text-density font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

/**
 * The show box: what to pack for one show, a tick a line, saved as it is
 * ticked. A line can be added; an empty box starts from the farm's list.
 */
function ShowBox({
  entry,
  onChange,
  onClose,
}: {
  readonly entry: ShowEntry;
  readonly onChange: (packing: PackingLine[]) => Promise<boolean>;
  readonly onClose: () => void;
}) {
  const [lines, setLines] = useState<PackingLine[]>(() =>
    entry.packing === undefined || entry.packing.length === 0
      ? SHOW_BOX_START.map((item) => ({ item, packed: false }))
      : [...entry.packing],
  );
  const [adding, setAdding] = useState("");
  const { packed, of } = packedCount({ packing: lines });
  const already = lines.some((line) => line.item.toLowerCase() === adding.trim().toLowerCase());

  const full = lines.length >= SHOW_BOX_MOST;

  // The list as last saved, so a failed save goes back to what the store holds.
  const confirmed = useRef(lines);
  // Saves go one at a time in the order they were made, so the last tick is the one kept.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  function change(next: PackingLine[]): Promise<boolean> {
    setLines(next);
    const done = queue.current.then(async () => {
      const saved = await onChange(next).catch(() => false);
      if (saved) confirmed.current = next;
      // Only undo when nothing newer was ticked since; a later change carries its own save.
      else setLines((current) => (current === next ? confirmed.current : current));
      return saved;
    });
    queue.current = done;
    return done;
  }

  // Closing waits for the last save, so a box reopened at once starts from it.
  // A tick made while closing joins the queue, so wait until nothing new was added.
  async function close() {
    let tail: Promise<unknown>;
    do {
      tail = queue.current;
      await tail.catch(() => undefined);
    } while (tail !== queue.current);
    onClose();
  }

  function add() {
    const item = adding.trim();
    if (item === "" || already || full) return;
    setAdding("");
    void change([...lines, { item, packed: false }]).then((saved) => {
      // Put the text back only if nothing new was typed meanwhile.
      if (!saved) setAdding((current) => (current === "" ? item : current));
    });
  }

  return (
    <Modal
      title={`Show box · ${entry.showName}`}
      description={`${packed} of ${of} packed`}
      placement="side"
      onClose={() => void close()}
      footer={<Button onClick={() => void close()}>Done</Button>}
    >
      <ul className="flex flex-col divide-y divide-rule">
        {lines.map((line, index) => (
          <li key={line.item} className="flex items-center justify-between gap-2 py-1">
            <Checkbox
              label={line.item}
              checked={line.packed}
              onChange={(event) =>
                void change(
                  lines.map((other, at) =>
                    at === index ? { ...other, packed: event.target.checked } : other,
                  ),
                )
              }
            />
            <Button
              variant="ghost"
              aria-label={`Take ${line.item} off the list`}
              onClick={() => void change(lines.filter((_, at) => at !== index))}
            >
              <X aria-hidden size={18} />
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <TextInput
          label="Add to the box"
          value={adding}
          onChange={(event) => setAdding(event.target.value)}
          maxLength={80}
          error={already ? `${adding.trim()} is already in the box.` : undefined}
        />
        <Button
          type="submit"
          disabled={adding.trim() === "" || already || full}
          why={
            full
              ? `The box holds ${SHOW_BOX_MOST} lines. Take one off first.`
              : already
                ? "That is already in the box."
                : "Write what to add first."
          }
        >
          Add
        </Button>
      </form>
    </Modal>
  );
}
