"use client";

import Link from "next/link";
import { useMemo, useState, type ComponentProps } from "react";

import {
  Button,
  Checkbox,
  EmptyState,
  HalterSwatch,
  PageBody,
  PlusIcon,
  buttonClass,
  useToast,
} from "@galaxy-farm/ui";
import { animalSchema, formatMoney, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import {
  programEnrollmentSchema,
  type ProgramEnrollment,
  type TrainingLog,
} from "@galaxy-farm/module-business";

import { facts, ScreenHeader } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { EnrollForm, type EnrollValues } from "@/app/(admin)/admin/glxy/_components/enroll-form";
import { halterName, showCalves, type ShowCalf } from "@/lib/glxy";
import { AfterMount } from "@/lib/device-clock";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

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
            <Button variant="primary" onClick={() => setEnrolling(true)}>
              <PlusIcon /> Put a calf on
            </Button>
          }
        />

        <p className="max-w-[65ch] text-density text-muted">
          GLXY halter breaking and show prep. Eli is the contact. The barn day is ticked off on the
          barn screen, and owners see notes, milestones, shows, photos and the bill on their own
          page.
        </p>

        {loading ? (
          <p className="text-muted">Loading…</p>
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
          <ul className="grid gap-density md:grid-cols-2 xl:grid-cols-3">
            {current.map((calf) => (
              <CalfCard key={calf.enrollment.id} calf={calf} />
            ))}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Checkbox
            label="Show calves that have gone home"
            checked={showEnded}
            onChange={(event) => setShowEnded(event.target.checked)}
          />
          <Link href="/kiosk/program-day" className={buttonClass("secondary")}>
            Open the barn day board
          </Link>
        </div>

        {showEnded && ended.length > 0 ? (
          <ul className="grid gap-density md:grid-cols-2 xl:grid-cols-3">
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

function CalfCard({ calf }: { readonly calf: ShowCalf }) {
  const done = calf.steps.filter((step) => calf.ticked.has(step.key)).length;
  const gone = calf.enrollment.endedOn !== undefined;
  const color = calf.enrollment.halterColor;

  return (
    <li>
      <Link
        href={`/admin/glxy/${calf.enrollment.id}`}
        className="flex h-full flex-col gap-3 rounded-density border border-rule bg-panel p-density shadow-card hover:bg-canvas"
      >
        <header className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 flex-col">
            <span className="font-heading text-xl leading-tight text-ink">{calf.label}</span>
            <span className="text-sm text-muted">
              {calf.owner} · {calf.packages || "No package yet"}
            </span>
          </span>
          <HalterSwatch color={color} name={halterName(color) ?? "Halter"} size="default" />
        </header>

        {gone ? (
          <p className="text-density text-muted">
            Went home{" "}
            {new Date(calf.enrollment.endedOn as Date).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
            , after {calf.bill.days} days.
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="flex items-baseline justify-between text-sm">
              <span className="text-ink">Day {calf.day}</span>
              <span className="tabular-nums text-muted">
                {done} of {calf.steps.length} done today
              </span>
            </span>
            <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-raised">
              <span
                className="block h-full bg-calm"
                style={{
                  width: `${calf.steps.length === 0 ? 0 : (done / calf.steps.length) * 100}%`,
                }}
              />
            </span>
          </div>
        )}

        <footer className="mt-auto flex items-baseline justify-between gap-2 border-t border-rule pt-2 text-sm">
          <span className="text-muted">{calf.milestones.size} of 5 milestones</span>
          <span className="font-semibold tabular-nums text-ink">
            {calf.ours
              ? "Ours"
              : calf.bill.unpriced
                ? "No rates yet"
                : formatMoney(calf.bill.total)}
          </span>
        </footer>
      </Link>
    </li>
  );
}
