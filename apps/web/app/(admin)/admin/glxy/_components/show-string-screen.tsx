"use client";

import Link from "next/link";
import { useMemo, useState, type ComponentProps } from "react";

import {
  AnimalRow,
  Button,
  Checkbox,
  EmptyState,
  PageBody,
  PlusIcon,
  StatusChip,
  buttonClass,
  useToast,
  faceOf,
} from "@galaxy-farm/ui";
import { animalSchema, formatMoney, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  programEnrollmentSchema,
  type ProgramEnrollment,
  type TrainingLog,
} from "@galaxy-farm/module-business";

import { facts, ScreenHeader } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { EnrollForm, type EnrollValues } from "@/app/(admin)/admin/glxy/_components/enroll-form";
import { halterName, leftWord, showCalves, type ShowCalf } from "@/lib/glxy";
import { AfterMount } from "@/lib/device-clock";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Business › Show string: GLXY's calves on the program (spec §5.7; Eli,
 * 2026-12-01). A card a calf: the halter she wears, whose she is, what she is
 * here for, how far through today's barn day she is, and what the bill stands
 * at. Our own calves run the same program, so they are here too, marked
 * Ours, with no bill.
 */

/**
 * The show string. Drawn only after the device has mounted: the ages, the
 * enrolment dates and the "today" defaults are read from this device's clock
 * (see `AfterMount`).
 */
export function ShowStringScreen(props: ComponentProps<typeof ShowStringScreenBody>) {
  return (
    <AfterMount>
      <ShowStringScreenBody {...props} />
    </AfterMount>
  );
}

function ShowStringScreenBody({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: enrollments, loading } = useRecords<ProgramEnrollment>(
    "programEnrollments",
    query,
  );
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: logs } = useRecords<TrainingLog>("trainingLogs", query);
  const mutations = useMutations<ProgramEnrollment>(
    "programEnrollments",
    "programEnrollments",
    programEnrollmentSchema,
    propertyId,
    actorId,
  );
  const animalMutations = useMutations<Animal>(
    "animals",
    "animals",
    animalSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const [enrolling, setEnrolling] = useState(false);
  const [showEnded, setShowEnded] = useState(false);

  const today = useMemo(() => new Date(), []);
  const calves = useMemo(
    () =>
      showCalves({ enrollments, animals, contacts, logs, date: today, includeEnded: showEnded }),
    [enrollments, animals, contacts, logs, today, showEnded],
  );
  const current = calves.filter((calf) => calf.enrollment.endedOn === undefined);
  const ended = calves.filter((calf) => calf.enrollment.endedOn !== undefined);
  const enrolledAnimalIds = useMemo(
    () =>
      new Set(
        enrollments
          .filter((enrollment) => enrollment.deletedAt === undefined && enrollment.active)
          .map((enrollment) => enrollment.animalId),
      ),
    [enrollments],
  );

  const theirs = current.filter((calf) => !calf.ours);
  const owed = theirs.reduce((sum, calf) => sum + calf.bill.total.cents, 0);

  async function enroll(values: EnrollValues): Promise<string | undefined> {
    const result = await mutations.create({
      ...values,
      dropOffDate: values.startDate,
      active: true,
    });
    if (!result.ok) return "That could not be saved. Check the dates and rates.";
    // Her halter is hers (Eli, 2026-12-01): kept on her record for next time.
    await animalMutations.update(values.animalId, { halterColor: values.halterColor });
    setEnrolling(false);
    show({ message: "On the program.", tone: "success" });
    return undefined;
  }

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <ScreenHeader
          title="Show string"
          facts={facts(
            `${current.length} on the program`,
            theirs.length > 0 && `${theirs.length} customers'`,
            owed > 0 && `${formatMoney({ cents: owed })} running`,
          )}
          action={
            // Nobody on the program: the empty state below has the one button.
            current.length === 0 ? null : (
              <Button variant="primary" onClick={() => setEnrolling(true)}>
                <PlusIcon /> Put a calf on
              </Button>
            )
          }
        />

        <p className="max-w-[65ch] text-density text-muted">
          GLXY halter breaking and show prep. Eli is the contact. The barn day is ticked off on the
          barn screen, and owners see notes, milestones, shows, photos and the bill on their own
          page.
        </p>

        {loading ? (
          <RecordsWait />
        ) : current.length === 0 ? (
          <EmptyState
            title="No calves on the program"
            detail="Put a calf on to start her barn day, her notes and her bill."
            action={
              <Button variant="primary" onClick={() => setEnrolling(true)}>
                Put a calf on
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {current.map((calf) => (
              <CalfCard key={calf.enrollment.id} calf={calf} />
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Checkbox
            label="Show calves that have gone home or been sold"
            checked={showEnded}
            onChange={(event) => setShowEnded(event.target.checked)}
          />
          <Link href="/kiosk/program-day" className={buttonClass("secondary")}>
            Open the barn day board
          </Link>
        </div>

        {showEnded && ended.length > 0 ? (
          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
            {ended.map((calf) => (
              <CalfCard key={calf.enrollment.id} calf={calf} />
            ))}
          </ul>
        ) : showEnded ? (
          <p className="text-density text-muted">None yet.</p>
        ) : null}
      </div>

      {enrolling ? (
        <EnrollForm
          title="Put a calf on the program"
          animals={animals}
          contacts={contacts}
          enrolledAnimalIds={enrolledAnimalIds}
          onSave={enroll}
          onClose={() => setEnrolling(false)}
        />
      ) : null}
    </PageBody>
  );
}

/**
 * One calf in the show string, as a record row: the face and the name she goes
 * by, the owner under it when she is a customer's (ZNT and every other owner),
 * and the day's routine and the chip that says where she stands.
 */
function CalfCard({ calf }: { readonly calf: ShowCalf }) {
  const done = calf.steps.filter((step) => calf.ticked.has(step.key)).length;
  const gone = calf.enrollment.endedOn !== undefined;
  const color = calf.enrollment.halterColor;
  const endedOn = gone
    ? new Date(calf.enrollment.endedOn as Date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : undefined;
  return (
    <li>
      <Link
        href={`/admin/glxy/${calf.enrollment.id}`}
        className="block p-density hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
      >
        <AnimalRow
          face={faceOf(calf.animal, calf.label)}
          title={calf.label}
          owner={calf.ours ? undefined : calf.owner}
          sub={
            <span className="flex flex-col">
              <span>
                {gone
                  ? `After ${calf.bill.days} days · ${calf.packages || "No package yet"}`
                  : `Day ${calf.day} · ${calf.packages || "No package yet"}`}
                {` · ${halterName(color) ?? "Halter"} halter`}
              </span>
              <span className="text-sm text-muted">
                {calf.milestones.size} of 5 milestones ·{" "}
                {calf.ours
                  ? "Ours"
                  : calf.bill.unpriced
                    ? "No rates yet"
                    : formatMoney(calf.bill.total)}
              </span>
            </span>
          }
          chip={
            gone ? (
              <StatusChip kind="done" label={`${leftWord(calf)} ${endedOn}`} />
            ) : (
              <StatusChip
                kind={done === calf.steps.length && done > 0 ? "done" : "neutral"}
                label={`${done} of ${calf.steps.length} done`}
              />
            )
          }
        />
      </Link>
    </li>
  );
}
