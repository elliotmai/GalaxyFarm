"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  AnimalFace,
  Button,
  Checkbox,
  type Column,
  DataTable,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  StatusChip,
  Pill,
  PlusIcon,
  Section,
  Select,
  TextInput,
  toOptions,
  useConfirmDelete,
  useToast,
  faceOf,
} from "@galaxy-farm/ui";
import {
  startOfDay,
  dayKey,
  animalSchema,
  type Animal,
  type AnimalLabel,
  type Contact,
  type SafetyLevel,
  type Sex,
  type Ulid,
} from "@galaxy-farm/core";
import {
  CALF_VIGOR,
  CALVING_EASE,
  calfIdsOf,
  calvesOf,
  daysSinceLastCalving,
  calvingRecordSchema,
  producedLiveCalf,
  projectedDueDate,
  awaitingCalving,
  ourBreedings,
  describeGestation,
  gestationLength,
  pedigreeDam,
  serviceFor,
  suggestedCalfTag,
  unmarkedCalves,
  type BreedingRecord,
  type CalfVigor,
  type CalvingEase,
  type CalvingRecord,
  type CattleProfile,
} from "@galaxy-farm/module-cattle";

import { animalHref } from "@/lib/animal-slug";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { labelerFor } from "@/lib/cattle-names";
import {
  CALF_SEX_OPTIONS,
  NEW_TWIN,
  TwinFields,
  twinInput,
  twinProblem,
  type CalfSexChoice,
  type TwinDraft,
} from "@/app/(admin)/admin/cattle/_shared/twin-fields";
import {
  useAddSecondCalf,
  useFinishCalf,
  useRecordCalving,
  type CalvingOutcome,
} from "@/lib/calving-flow";
import { useMutations } from "@/lib/local/mutations";
import { useGestationDays } from "@/lib/local/use-gestation-days";
import { useRecords } from "@/lib/local/use-records";
import { todayInput } from "@/lib/date-input";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Calving (spec §5.2, issue #13).
 *
 * The screen is a form and a list, and almost all of the work is what happens
 * between them: recording a calving creates the calf, wires its pedigree to the
 * dam and the service sire, files the birth weight as a `WeightRecord`, and
 * announces `CalvingRecorded` for the feed module to answer with a creep plan.
 * None of that is a step somebody has to remember.
 *
 * `?dam=<id>` opens the form with the cow already chosen, which is what makes
 * this two taps from her profile and from the calving-watch card rather than a
 * form to fill in from the top.
 *
 * The log leads; the form is a side panel (a bottom sheet on a phone) opened
 * from the header or from a cow in the window, so filling it in never pushes
 * the list about.
 */

function formatDate(value: Date | undefined): string {
  return value === undefined
    ? "—"
    : value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

// A 44px tap area in both directions (a short tag like 601P is narrower than
// that on its own), with a matching negative margin so the text does not move.
const LINK =
  "-my-3 inline-flex min-h-target min-w-target items-center py-3 font-medium text-ink underline decoration-edge underline-offset-4 hover:decoration-action";

/** Delete inside a sheet: plain red text, pushed away from Save. */
const DELETE_TEXT =
  "ml-auto inline-flex min-h-target items-center px-2 font-semibold text-danger underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

/** Statuses that mean the farm no longer has the cow: no calving is recorded for her here. */
const LEFT_THE_FARM: Readonly<Partial<Record<Animal["status"], string>>> = {
  sold: "sold",
  deceased: "dead",
  processed: "processed",
};

/** The reason Save is off with no day, said in the field and beside Save. */
const DATE_REASON = "Pick the day she calved.";

const EASE_LABELS: Readonly<Record<CalvingEase, string>> = {
  1: "1 — unassisted",
  2: "2 — easy pull",
  3: "3 — hard pull",
  4: "4 — malpresentation",
  5: "5 — cesarean",
};

export function CalvingScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const params = useSearchParams();
  const gestationDays = useGestationDays(propertyId);
  const { records: animals } = useRecords<Animal>("animals", { propertyId });
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", { propertyId });
  const { records: calvings, loading } = useRecords<CalvingRecord>("calvingRecords", {
    propertyId,
  });
  const { records: contacts } = useRecords<Contact>("contacts", { propertyId });
  // Customers' cattle carry their owner's name ("Morrison Green 75"); ours by name and tag.
  const label = useMemo(() => labelerFor(contacts), [contacts]);

  const calvingsApi = useMutations<CalvingRecord>(
    "calvingRecords",
    "calvingRecords",
    calvingRecordSchema,
    propertyId,
    actorId,
  );
  // The dam's safety level is the only thing this screen edits on an animal,
  // and it goes through the same validated path as everything else.
  const animalsApi = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  // Which cow the open form is for — "" for none chosen yet — or undefined
  // while it is closed. Opened at once when the link carried a cow, since
  // that link exists to land on her form.
  const [recordingFor, setRecordingFor] = useState<string | undefined>(() => {
    const dam = params.get("dam");
    return dam === null ? undefined : dam;
  });

  // The calving whose edit sheet is open.
  const [editing, setEditing] = useState<CalvingRecord | undefined>();

  const now = new Date();
  const byId = useMemo(() => new Map(animals.map((animal) => [animal.id, animal])), [animals]);

  // Memoised: a fresh array each render would re-run the effect that prefills
  // the calf tag, on every keystroke in the form.
  const tagsInUse = useMemo(() => animals.map((animal) => animal.tagNumber), [animals]);

  const dams = animals.filter(
    (animal) =>
      animal.species === "cattle" && animal.sex === "female" && animal.status === "active",
  );

  const watching = awaitingCalving(ourBreedings(breedings, animals), calvings, now, {
    defaultGestationDays: gestationDays,
  });
  const live = calvings.filter((record) => producedLiveCalf(record));

  async function remove(record: CalvingRecord) {
    const dam = byId.get(record.damId);
    // Both calves, when she had twins.
    const calves = calfIdsOf(record)
      .map((id) => byId.get(id))
      .filter((calf): calf is Animal => calf !== undefined);
    const names = calves.map((calf) => label(calf)).join(" and ");

    const confirmed = await confirmDelete({
      // Typed tier, per the issue: this record created a live animal, and a
      // dialog that can be dismissed by tapping in the wrong place is not
      // enough in front of that.
      tier: calves.length === 0 ? "elevated" : "typed",
      recordName: `${dam === undefined ? "this cow" : label(dam)}, calved ${formatDate(record.date)}`,
      entity: "calving record",
      dependents: calves.map((calf) => ({
        entity: "Calf",
        label: label(calf),
        // Detached, not deleted. The calf is a living animal and
        // deleting its birth record must not delete it — but its
        // pedigree and birth weight lose the record they came from,
        // which is what this says out loud.
        effect: "detached" as const,
      })),
      consequence:
        calves.length === 0
          ? undefined
          : calves.length === 1
            ? `${names} stays in the herd. Its pedigree and birth weight remain, but nothing will record where they came from.`
            : `${names} stay in the herd. Their pedigree and birth weights remain, but nothing will record where they came from.`,
      action: "Delete",
    });
    if (!confirmed) return;

    await calvingsApi.remove(record.id, "Removed from the calving log");
    setEditing(undefined);
    show({
      message: "Calving record deleted",
      tone: "danger",
      action: { label: "Undo", onAct: () => void calvingsApi.restoreRecord(record.id) },
    });
  }

  const columns: readonly Column<CalvingRecord>[] = [
    {
      key: "dam",
      header: "Dam",
      render: (record) => {
        const dam = byId.get(record.damId);
        return dam === undefined ? (
          <span className="text-muted">Unknown</span>
        ) : (
          <Link href={animalHref(dam)} className={LINK}>
            {label(dam)}
          </Link>
        );
      },
    },
    {
      key: "date",
      header: "Calved",
      // Her interval rides with the date, and only when there is an earlier
      // calving to measure from: a first calving has no interval to print.
      render: (record) => {
        const days = daysSinceLastCalving(calvings, record);
        return (
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span>{formatDate(record.date)}</span>
            {days === undefined ? null : (
              <span className="gf-numeric text-muted">{days} d after her last</span>
            )}
          </span>
        );
      },
    },
    {
      key: "calf",
      header: "Calf",
      // The calf and its birth weight together: the weight is a fact about
      // the calf, and a column of its own was mostly dashes.
      // Twins are two lines in the one cell: it is one calving.
      render: (record) => (
        <span className="flex flex-col">
          {/* Said in a word: two dead calves read as one line repeated. */}
          {record.twin === undefined ? null : <span className="text-sm text-muted">Twins</span>}
          {calvesOf(record).map((birth) => {
            const calf = birth.animalId === undefined ? undefined : byId.get(birth.animalId);
            return (
              <span
                key={birth.second ? "second" : "first"}
                className="flex flex-wrap items-baseline gap-x-2"
              >
                {calf === undefined ? (
                  <span className="text-muted">
                    {birth.vigor === "stillborn" ? "Stillborn" : "—"}
                  </span>
                ) : (
                  <Link href={animalHref(calf)} className={LINK}>
                    {label(calf)}
                  </Link>
                )}
                {birth.birthWeightLb === undefined ? null : (
                  <span className="gf-numeric text-muted">{birth.birthWeightLb} lb</span>
                )}
              </span>
            );
          })}
        </span>
      ),
    },
    { key: "ease", header: "Ease", numeric: true, render: (record) => record.calvingEase },
    {
      key: "vigor",
      header: "Vigor",
      // A chip only when it is news. A vigorous calf is the ordinary case, and
      // a column of green chips is a column nobody reads.
      render: (record) => (
        <span className="flex flex-col items-start gap-1">
          {calvesOf(record).map((birth) =>
            birth.vigor === "stillborn" ? (
              <Pill key={birth.second ? "second" : "first"} tone="danger">
                Stillborn
              </Pill>
            ) : birth.vigor === "vigorous" ? (
              <span key={birth.second ? "second" : "first"} className="text-muted">
                vigorous
              </span>
            ) : (
              <Pill key={birth.second ? "second" : "first"} tone="action">
                {birth.vigor}
              </Pill>
            ),
          )}
        </span>
      ),
    },
    {
      key: "service",
      header: "Service",
      // The breeding this calving answers, read back off `breedingRecordId`.
      // It is what the calf's sire came from, so a calving that lost its
      // service — or never had one — is worth seeing rather than guessing at.
      render: (record) => {
        const service =
          record.breedingRecordId === undefined
            ? undefined
            : breedings.find((breeding) => breeding.id === record.breedingRecordId);
        if (service === undefined) return <span className="text-muted">Not linked</span>;

        const carried = gestationLength(service, record);
        return (
          <span className="flex flex-wrap items-baseline gap-2">
            <span>
              {service.method} {formatDate(service.date)}
            </span>
            {carried === undefined ? null : (
              <span className="gf-numeric text-muted">{carried} d</span>
            )}
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "",
      // Edit is the one action on a row. Delete lives inside the sheet.
      render: (record) => {
        const dam = byId.get(record.damId);
        return (
          <Button
            aria-label={`Edit ${dam === undefined ? "this" : `${label(dam)}'s`} calving, ${formatDate(record.date)}`}
            onClick={() => setEditing(record)}
          >
            Edit
          </Button>
        );
      },
    },
  ];

  const unassisted =
    calvings.length === 0
      ? undefined
      : Math.round((calvings.filter((r) => !r.assisted).length / calvings.length) * 100);

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Cattle"
          title="Calving"
          subtitle={[
            `${calvings.length} calving${calvings.length === 1 ? "" : "s"}`,
            `${live.length} live`,
            ...(unassisted === undefined ? [] : [`${unassisted}% unassisted`]),
          ].join(" · ")}
          actions={
            // A wrapper hides it on a phone: the button's own `inline-flex`
            // would win over a `hidden` passed to it.
            <span className="block">
              <Button variant="primary" onClick={() => setRecordingFor("")}>
                <PlusIcon />
                Record a calving
              </Button>
            </span>
          }
        />

        {/*
          The cows in the window, only when there are any — a quiet week is no
          section at all. Each row opens the form with her already chosen.
        */}
        {watching.length === 0 ? null : (
          <Section title="Due now" description={`${watching.length} in the calving window`}>
            <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
              {watching.map((record) => {
                const dam = byId.get(record.damId);
                const name = dam === undefined ? "Unknown" : label(dam);
                const due = projectedDueDate(record, gestationDays);
                const days = Math.round(
                  (startOfDay(due).getTime() - startOfDay(new Date()).getTime()) / 86_400_000,
                );
                return (
                  <li key={record.id} className="flex items-center gap-3 py-2 pl-density pr-2">
                    <AnimalFace {...faceOf(dam, name)} size="sm" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      {dam === undefined ? (
                        <span className="font-semibold text-muted">{name}</span>
                      ) : (
                        <Link href={animalHref(dam)} className={`${LINK} truncate font-semibold`}>
                          {name}
                        </Link>
                      )}
                      <span className="text-sm text-muted">Due {formatDate(due)}</span>
                    </span>
                    {days < 0 ? (
                      <StatusChip kind="overdue" label={`Overdue ${-days} d`} />
                    ) : (
                      <StatusChip
                        kind="due"
                        label={days === 0 ? "Due today" : `Due in ${days} d`}
                      />
                    )}
                    <Button
                      aria-label={`Record ${name}'s calving`}
                      onClick={() => setRecordingFor(record.damId)}
                    >
                      Record
                    </Button>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        <Section title="Every calving">
          {loading ? (
            <RecordsWait />
          ) : (
            <DataTable
              caption="Calving records"
              columns={columns}
              rows={[...calvings].sort((left, right) => right.date.getTime() - left.date.getTime())}
              rowKey={(record) => record.id}
              empty={
                <EmptyState
                  title="Nothing has calved yet"
                  detail="Recording a calving creates the calf with its pedigree already wired."
                  action={
                    <Button variant="primary" onClick={() => setRecordingFor("")}>
                      Record a calving
                    </Button>
                  }
                />
              }
            />
          )}
        </Section>
      </div>

      {editing === undefined ? null : (
        <EditCalving
          key={editing.id}
          record={editing}
          label={label}
          dam={byId.get(editing.damId)}
          calf={editing.calfAnimalId === undefined ? undefined : byId.get(editing.calfAnimalId)}
          secondCalf={
            editing.twin?.animalId === undefined ? undefined : byId.get(editing.twin.animalId)
          }
          existingTags={tagsInUse}
          breedings={breedings}
          propertyId={propertyId}
          actorId={actorId}
          onCalfAdded={(message) => {
            setEditing(undefined);
            show({ message });
          }}
          onClose={() => setEditing(undefined)}
          onDelete={() => void remove(editing)}
          onSave={async (changes, said) => {
            const result = await calvingsApi.update(editing.id, changes);
            if (!result.ok) {
              return result.error.kind === "validation"
                ? (result.error.issues[0]?.message ?? "That is not valid")
                : "Could not save that";
            }
            setEditing(undefined);
            show({ message: said ?? "Calving saved" });
            return undefined;
          }}
        />
      )}

      {recordingFor === undefined ? null : (
        <RecordCalving
          key={recordingFor}
          dams={dams}
          animals={animals}
          gestationDays={gestationDays}
          existingTags={tagsInUse}
          breedings={breedings}
          calvings={calvings}
          defaultDamId={recordingFor}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setRecordingFor(undefined)}
          onDamLevel={async (dam, level) => {
            await animalsApi.update(dam.id, {
              safetyLevel: level,
              safetyNotes: `Calf at side since ${formatDate(new Date())} — protective. Clear this when the calf is weaned.`,
            } as Partial<Animal>);
            show({ message: `${label(dam)} raised to level ${level}` });
          }}
        />
      )}
    </PageBody>
  );
}

/**
 * The form.
 *
 * Two things are worth pointing at. The calf tag prefills from the dam and the
 * year — which is what actually gets written on the tag — because a calf with
 * neither a name nor a tag fails validation and would have made the whole flow
 * unsaveable. And the sire is shown, not asked for: it comes off the service,
 * and showing it is what tells somebody the pedigree is about to be right.
 *
 * Once saved, the panel turns into what was recorded — the calf, and the
 * dam's safety suggestion — rather than closing on it, because that
 * suggestion is the one follow-up §5.1 asks somebody to decide.
 */
function RecordCalving({
  dams,
  animals,
  gestationDays,
  existingTags,
  breedings,
  calvings,
  defaultDamId,
  propertyId,
  actorId,
  onClose,
  onDamLevel,
}: {
  readonly dams: readonly Animal[];
  /** Every animal on file, so a dam who has left the farm can be named as such. */
  readonly animals: readonly Animal[];
  /** The farm's gestation setting, the default for a service with none of its own. */
  readonly gestationDays: number;
  /** Every tag on the property, so the next calf number skips the ones in use. */
  readonly existingTags: readonly (string | undefined)[];
  readonly breedings: readonly BreedingRecord[];
  /** Already on file, so a service that produced a calf is not offered again. */
  readonly calvings: readonly CalvingRecord[];
  readonly defaultDamId: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
  readonly onDamLevel: (dam: Animal, level: SafetyLevel) => Promise<void>;
}) {
  const { show } = useToast();
  const label = useAnimalLabel(propertyId);
  const formId = useId();
  const record = useRecordCalving(propertyId, actorId);

  const [damId, setDamId] = useState(defaultDamId);
  const [date, setDate] = useState(() => todayInput());
  const [ease, setEase] = useState<CalvingEase>(1);
  const [vigor, setVigor] = useState<CalfVigor>("vigorous");
  const [calfSex, setCalfSex] = useState<CalfSexChoice>("unknown");
  const [birthWeight, setBirthWeight] = useState("");
  const [assisted, setAssisted] = useState(false);
  const [assistDetail, setAssistDetail] = useState("");
  const [notes, setNotes] = useState("");
  const [tagTouched, setTagTouched] = useState(false);
  const [calfTag, setCalfTag] = useState("");
  const [calfColor, setCalfColor] = useState("");
  // The second calf, when she had twins.
  const [twins, setTwins] = useState(false);
  const [twin, setTwin] = useState<TwinDraft>(NEW_TWIN);
  const [twinTagTouched, setTwinTagTouched] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<CalvingOutcome | undefined>();

  const dam = dams.find((animal) => animal.id === damId);
  // A customer's calves are a different series: no herd tag is offered or asked for.
  const customerCalf = dam?.ownership === "client";
  // A cow who has left the farm is not on the picker, but a form opened on her
  // (a link, or a stale pick) must say so rather than save a calving for her.
  const damOnFile = animals.find((animal) => animal.id === damId);
  const damLeft = damOnFile === undefined ? undefined : LEFT_THE_FARM[damOnFile.status];
  const service =
    damId === ""
      ? undefined
      : serviceFor(breedings, damId as Ulid, new Date(`${date}T12:00:00`), calvings);

  // Prefilled, not imposed: the field follows the dam and the date until
  // somebody types in it, and then it stops moving under them.
  useEffect(() => {
    if (tagTouched) return;
    setCalfTag(customerCalf ? "" : suggestedCalfTag(existingTags, new Date(`${date}T12:00:00`)));
  }, [existingTags, date, tagTouched, customerCalf]);

  // A tag typed for one of ours does not follow the form to a customer's cow,
  // or the other way: the two are different runs of numbers.
  useEffect(() => {
    setTagTouched(false);
    setTwinTagTouched(false);
  }, [customerCalf]);

  // The twin's tag is the next one after the first calf's, until it is typed in.
  useEffect(() => {
    if (!twins || twinTagTouched) return;
    // A first calf born dead wears no tag, so its number is still free.
    const worn = vigor === "stillborn" ? [] : [calfTag];
    const next = customerCalf
      ? ""
      : suggestedCalfTag([...existingTags, ...worn], new Date(`${date}T12:00:00`));
    setTwin((current) => ({ ...current, tag: next }));
  }, [twins, twinTagTouched, existingTags, calfTag, date, vigor, customerCalf]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // A busy button still submits its form: one calving, however often it is pressed.
    if (busy) return;
    setError(undefined);

    if (damId === "") {
      setError("Choose the cow that calved");
      return;
    }
    if (damOnFile !== undefined && LEFT_THE_FARM[damOnFile.status] !== undefined) {
      setError(
        `${label(damOnFile)} is ${LEFT_THE_FARM[damOnFile.status]}. A calving is only recorded for a cow still on the farm.`,
      );
      return;
    }
    if (date === "") {
      setError(DATE_REASON);
      return;
    }
    const liveCalf = vigor !== "stillborn";
    if (liveCalf && !customerCalf && calfTag.trim() === "") {
      setError("Give the calf a tag — an animal with no tag and no name cannot be found later");
      return;
    }
    if (liveCalf && customerCalf && calfTag.trim() === "" && calfColor.trim() === "") {
      setError("Give the calf's color, or its tag once it has one, so it can be found");
      return;
    }
    if (assisted && ease === 1) {
      setError("An assisted calving cannot be ease 1");
      return;
    }
    const twinStop = twins
      ? twinProblem(twin, { customerCalf, firstTag: liveCalf ? calfTag : undefined })
      : undefined;
    if (twinStop !== undefined) {
      setError(twinStop);
      return;
    }

    setBusy(true);
    try {
      const result = await record(
        {
          damId: damId as Ulid,
          date: new Date(`${date}T12:00:00`),
          calvingEase: ease,
          vigor,
          // A dead calf's sex is kept when it was looked at.
          ...(liveCalf || calfSex !== "unknown" ? { calfSex } : {}),
          ...(birthWeight === "" ? {} : { birthWeightLb: Number(birthWeight) }),
          assisted,
          ...(assistDetail.trim() === "" ? {} : { assistDetail: assistDetail.trim() }),
          ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
          calfTag: liveCalf ? calfTag.trim() : "",
          ...(liveCalf && customerCalf && calfColor.trim() !== ""
            ? { calfColor: calfColor.trim() }
            : {}),
          ...(twins ? { twin: twinInput(twin, customerCalf) } : {}),
        },
        { dam, breedings, calvings },
      );

      // Refused outright: nothing was written, so the form stays to be fixed.
      if (!result.ok && result.calving === undefined) {
        setError(result.message);
        return;
      }

      // From here the calving is on file, whether or not every calf made it.
      // The form is done with, so a second press cannot record it twice.
      setOutcome(result);
      setBirthWeight("");
      setNotes("");
      setAssistDetail("");
      setCalfColor("");
      setTagTouched(false);
      setTwins(false);
      setTwin(NEW_TWIN);
      setTwinTagTouched(false);
      show({ message: result.message, ...(result.ok ? {} : { tone: "danger" as const }) });
    } finally {
      setBusy(false);
    }
  }

  // Why Save is off, said beside it: the form cannot be saved with no cow, for
  // a cow who has left the farm, or with no day.
  const saveBlocked =
    damId === ""
      ? "Choose the cow that calved to save."
      : damOnFile !== undefined && damLeft !== undefined
        ? `${label(damOnFile)} is ${damLeft}, so a calving cannot be saved for her.`
        : date === ""
          ? DATE_REASON
          : undefined;

  if (outcome !== undefined) {
    return (
      <Modal
        title="Recorded"
        placement="side"
        onClose={onClose}
        footer={
          <>
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
            <Button
              onClick={() => {
                setOutcome(undefined);
                setDamId("");
              }}
            >
              Record another
            </Button>
          </>
        }
      >
        <AfterCalving outcome={outcome} dam={dam} label={label} onDamLevel={onDamLevel} />
      </Modal>
    );
  }

  return (
    <Modal
      title="Record a calving"
      placement="side"
      onClose={onClose}
      footer={
        <>
          {/* Tied to the form by `form`, so it stays pinned while fields scroll. */}
          <Button
            type="submit"
            form={formId}
            variant="primary"
            busy={busy}
            disabled={saveBlocked !== undefined}
            why={saveBlocked}
          >
            Record calving
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <fieldset className="flex flex-col gap-density">
          <legend className="gf-label mb-1">Who and when</legend>
          <Select
            label="Dam"
            value={damId}
            onChange={(event) => setDamId(event.target.value)}
            placeholder="Choose a cow"
            options={dams.map((animal) => ({ value: animal.id, label: label(animal) }))}
            required
          />
          {damOnFile === undefined || damLeft === undefined ? null : (
            <p role="alert" className="-mt-2 text-sm font-semibold text-danger">
              {label(damOnFile)} is {damLeft}. This calving cannot be saved.
            </p>
          )}
          {damOnFile === undefined || damOnFile.status !== "departed" ? null : (
            <p className="-mt-2 text-sm text-muted">
              {label(damOnFile)} has gone home. Record her calving here only if she calved on the
              farm.
            </p>
          )}
          {/* Where the calf's sire will come from, said before it is saved. */}
          {damId === "" ? null : (
            <p className="-mt-2 text-sm text-muted">
              {service === undefined
                ? "No service on file — the sire stays blank, not guessed."
                : `Sire from the ${service.method} service on ${formatDate(service.date)}. ` +
                  `${describeGestation(service, new Date(`${date}T12:00:00`), gestationDays)}`}
            </p>
          )}
          <TextInput
            label="Date calved"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            error={date === "" ? DATE_REASON : undefined}
            required
          />
        </fieldset>
        <fieldset className="flex flex-col gap-density">
          <legend className="gf-label mb-1">The calf</legend>
          <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
            <Select
              label="Calving ease"
              value={String(ease)}
              onChange={(event) => setEase(Number(event.target.value) as CalvingEase)}
              options={CALVING_EASE.map((value) => ({
                value: String(value),
                label: EASE_LABELS[value],
              }))}
            />
            <Select
              label="Vigor"
              value={vigor}
              onChange={(event) => setVigor(event.target.value as CalfVigor)}
              options={toOptions(CALF_VIGOR)}
            />
            <Select
              label="Calf sex"
              value={calfSex}
              onChange={(event) => setCalfSex(event.target.value as CalfSexChoice)}
              options={CALF_SEX_OPTIONS}
            />
            {vigor === "stillborn" ? null : (
              <>
                <TextInput
                  label={customerCalf ? "Calf tag (optional)" : "Calf tag"}
                  hint={
                    customerCalf ? "Leave blank until the calf has a tag." : "The next one free."
                  }
                  value={calfTag}
                  onChange={(event) => {
                    setTagTouched(true);
                    setCalfTag(event.target.value);
                  }}
                  required={!customerCalf}
                />
                {customerCalf ? (
                  <TextInput
                    label="Calf color"
                    hint="Used to find the calf until it has a tag."
                    value={calfColor}
                    onChange={(event) => setCalfColor(event.target.value)}
                  />
                ) : null}
              </>
            )}
            <TextInput
              label="Birth weight (lb)"
              hint={vigor === "stillborn" ? undefined : "Filed as a weight record."}
              type="number"
              inputMode="decimal"
              value={birthWeight}
              onChange={(event) => setBirthWeight(event.target.value)}
            />
            <TextInput
              label="Notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <Checkbox
            label="Twins"
            checked={twins}
            onChange={(event) => setTwins(event.target.checked)}
          />
        </fieldset>
        {twins ? (
          <TwinFields
            twin={twin}
            customerCalf={customerCalf}
            onChange={(changes) => {
              if (changes.tag !== undefined) setTwinTagTouched(true);
              setTwin((current) => ({ ...current, ...changes }));
            }}
          />
        ) : null}
        <fieldset className="flex flex-col gap-3">
          <legend className="gf-label mb-1">How it went</legend>
          <Checkbox
            label="Assisted"
            checked={assisted}
            onChange={(event) => setAssisted(event.target.checked)}
          />
          {assisted ? (
            <TextInput
              label="What was done"
              value={assistDetail}
              onChange={(event) => setAssistDetail(event.target.value)}
            />
          ) : null}
        </fieldset>

        {saveBlocked === undefined ? null : <p className="text-sm text-muted">{saveBlocked}</p>}
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/**
 * Edit one calving: the day and how it went.
 *
 * The calf's own facts (tag, sex, birth weight) live on the calf, so they are
 * fixed on its page, linked here. A live calving cannot be turned into a
 * stillbirth or back, since that would leave a calf with no birth or a birth
 * with no calf: delete the record and record it again instead.
 *
 * A second calf can be added here, for the twin that came after the first was
 * written down. It joins this calving; it is not a calving of its own.
 */
function EditCalving({
  record,
  dam,
  calf,
  secondCalf,
  existingTags,
  breedings,
  propertyId,
  actorId,
  label,
  onClose,
  onDelete,
  onSave,
  onCalfAdded,
}: {
  readonly record: CalvingRecord;
  readonly dam: Animal | undefined;
  readonly calf: Animal | undefined;
  /** The twin's animal, when she had twins and it lived. */
  readonly secondCalf: Animal | undefined;
  /** Every tag on the property, so a second calf's tag skips the ones in use. */
  readonly existingTags: readonly (string | undefined)[];
  /** So a second calf gets the sire of the service this calving answers. */
  readonly breedings: readonly BreedingRecord[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
  readonly onDelete: () => void;
  /**
   * Saves the changes; answers with what went wrong, or nothing when saved.
   * `said` is what to say in place of "Calving saved".
   */
  readonly onSave: (
    changes: Partial<CalvingRecord>,
    said?: string | undefined,
  ) => Promise<string | undefined>;
  /** A calf on this calving was added to the herd: what to say about it. */
  readonly onCalfAdded: (message: string) => void;
  readonly label: AnimalLabel;
}) {
  const formId = useId();
  const addSecond = useAddSecondCalf(propertyId, actorId);
  // The first calf and the twin, each for itself.
  const live = record.vigor !== "stillborn";
  const twinLive = record.twin !== undefined && record.twin.vigor !== "stillborn";
  const customerCalf = dam?.ownership === "client";

  const [date, setDate] = useState(() => dayKey(record.date));
  const [ease, setEase] = useState<CalvingEase>(record.calvingEase);
  const [vigor, setVigor] = useState<CalfVigor>(record.vigor);
  const [assisted, setAssisted] = useState(record.assisted);
  const [assistDetail, setAssistDetail] = useState(record.assistDetail ?? "");
  const [notes, setNotes] = useState(record.notes ?? "");
  const [twinVigor, setTwinVigor] = useState<CalfVigor>(record.twin?.vigor ?? "vigorous");
  // A second calf being added: closed until asked for.
  const [adding, setAdding] = useState(false);
  // What was said once the second calf was on file. The sheet holds the
  // calving as it was opened, so this is what stops a second press adding it
  // again when the save after it fails.
  const [secondSaid, setSecondSaid] = useState<string | undefined>();
  const saving = useRef(false);
  const [twin, setTwin] = useState<TwinDraft>(() => ({
    ...NEW_TWIN,
    // A customer's calves are a different series; ours take the next tag free.
    tag: customerCalf ? "" : suggestedCalfTag(existingTags, record.date),
  }));
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    if (date === "") {
      setError(DATE_REASON);
      return;
    }
    if (assisted && ease === 1) {
      setError("An assisted calving cannot be ease 1. Pick the ease, or untick Assisted.");
      return;
    }
    // A second calf being added is saved by the same Save, so Enter in one of
    // its fields, or Save pressed with them open, cannot drop it.
    const addNow = adding && secondSaid === undefined;
    const twinStop = addNow
      ? twinProblem(twin, { customerCalf, firstTag: calf?.tagNumber })
      : undefined;
    if (twinStop !== undefined) {
      setError(twinStop);
      return;
    }

    // One save at a time: a held Enter must not add the calf twice.
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      let said = secondSaid;
      if (addNow) {
        const added = await addSecond(record, twinInput(twin, customerCalf), { dam, breedings });
        // Nothing made: the fields stay, to be fixed and saved again.
        if (!added.ok && added.calf === undefined) {
          setError(added.message);
          return;
        }
        said = added.message;
        setSecondSaid(said);
        // The animal is made and the calving is not marked with it: say so.
        if (!added.ok) {
          setError(added.message);
          return;
        }
      }
      setError(
        await onSave(
          {
            // The day only moves when it was changed, so the time on file stays.
            ...(date === dayKey(record.date) ? {} : { date: new Date(`${date}T12:00:00`) }),
            calvingEase: ease,
            vigor,
            assisted,
            assistDetail: assistDetail.trim() === "" ? undefined : assistDetail.trim(),
            notes: notes.trim() === "" ? undefined : notes.trim(),
            ...(record.twin !== undefined && twinLive && twinVigor !== record.twin.vigor
              ? { twin: { ...record.twin, vigor: twinVigor } }
              : {}),
          },
          said,
        ),
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Edit this calving"
      description={`${dam === undefined ? "Unknown cow" : label(dam)}, calved ${formatDate(record.date)}`}
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            busy={busy}
            disabled={date === ""}
            why={"Enter the date"}
          >
            Save calving
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {/* Plain red text, away from Save: it asks before it deletes. */}
          <button type="button" onClick={onDelete} className={DELETE_TEXT}>
            Delete
          </button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextInput
          label="Date calved"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          error={date === "" ? DATE_REASON : undefined}
          required
        />
        <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
          <Select
            label="Calving ease"
            value={String(ease)}
            onChange={(event) => setEase(Number(event.target.value) as CalvingEase)}
            options={CALVING_EASE.map((value) => ({
              value: String(value),
              label: EASE_LABELS[value],
            }))}
          />
          {live ? (
            <Select
              label="Vigor"
              value={vigor}
              onChange={(event) => setVigor(event.target.value as CalfVigor)}
              options={toOptions(CALF_VIGOR.filter((value) => value !== "stillborn"))}
            />
          ) : null}
        </div>
        <Checkbox
          label="Assisted"
          checked={assisted}
          onChange={(event) => setAssisted(event.target.checked)}
        />
        {assisted ? (
          <TextInput
            label="What was done"
            value={assistDetail}
            onChange={(event) => setAssistDetail(event.target.value)}
          />
        ) : null}
        <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />

        {record.twin === undefined ? (
          secondSaid !== undefined ? (
            <p className="text-sm text-muted">The second calf is saved.</p>
          ) : adding ? (
            <>
              <TwinFields
                twin={twin}
                customerCalf={customerCalf}
                onChange={(changes) => setTwin((current) => ({ ...current, ...changes }))}
              />
              <span className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" onClick={() => setAdding(false)}>
                  Not twins
                </Button>
                <span className="text-sm text-muted">Save calving saves the second calf too.</span>
              </span>
            </>
          ) : (
            <span>
              <Button variant="ghost" onClick={() => setAdding(true)}>
                Add a second calf
              </Button>
            </span>
          )
        ) : twinLive ? (
          <Select
            label="Second calf vigor"
            value={twinVigor}
            onChange={(event) => setTwinVigor(event.target.value as CalfVigor)}
            options={toOptions(CALF_VIGOR.filter((value) => value !== "stillborn"))}
          />
        ) : (
          <p className="text-sm text-muted">Twins. The second calf was stillborn.</p>
        )}

        {/* A live calf with no animal: the write that makes it failed part way. */}
        {live && record.calfAnimalId === undefined ? (
          <MissingCalf
            record={record}
            which="first"
            dam={dam}
            otherTag={secondCalf?.tagNumber}
            existingTags={existingTags}
            breedings={breedings}
            propertyId={propertyId}
            actorId={actorId}
            onAdded={onCalfAdded}
          />
        ) : null}
        {twinLive && record.twin?.animalId === undefined ? (
          <MissingCalf
            record={record}
            which="second"
            dam={dam}
            otherTag={calf?.tagNumber}
            existingTags={existingTags}
            breedings={breedings}
            propertyId={propertyId}
            actorId={actorId}
            onAdded={onCalfAdded}
          />
        ) : null}

        <p className="text-sm text-muted">
          {calf === undefined && secondCalf === undefined ? (
            live || twinLive ? null : (
              "Stillborn. To record a live calf instead, delete this and record it again."
            )
          ) : (
            <>
              Tag, sex and birth weight are changed on{" "}
              {[calf, secondCalf]
                .filter((one): one is Animal => one !== undefined)
                .map((one, index) => (
                  <span key={one.id}>
                    {index === 0 ? "" : " and "}
                    <Link href={animalHref(one)} className={LINK}>
                      {label(one)}
                    </Link>
                    &apos;s
                  </span>
                ))}{" "}
              page.
            </>
          )}
        </p>
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/**
 * A live calf the calving holds that has no animal yet.
 *
 * The calving is written first and the calf after it, so a write that fails
 * part way leaves the calf on the calving and not in the herd. This adds it
 * from the calving, with its dam and sire, so the calving is never recorded a
 * second time to get it.
 */
function MissingCalf({
  record,
  which,
  dam,
  otherTag,
  existingTags,
  breedings,
  propertyId,
  actorId,
  onAdded,
}: {
  readonly record: CalvingRecord;
  readonly which: "first" | "second";
  readonly dam: Animal | undefined;
  /** The other calf's tag, which this one cannot share. */
  readonly otherTag: string | undefined;
  readonly existingTags: readonly (string | undefined)[];
  readonly breedings: readonly BreedingRecord[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onAdded: (message: string) => void;
}) {
  const finish = useFinishCalf(propertyId, actorId);
  const { records: animals } = useRecords<Animal>("animals", { propertyId });
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", { propertyId });
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", { propertyId });
  const customerCalf = dam?.ownership === "client";
  const noun = which === "first" ? "calf" : "second calf";
  const field = which === "first" ? "Calf" : "Second calf";

  const [tag, setTag] = useState(() =>
    // A customer's calves are a different series; ours take the next tag free.
    customerCalf ? "" : suggestedCalfTag([...existingTags, otherTag], record.date),
  );
  const [color, setColor] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // The animal a try made when marking the calving with it failed. The sheet
  // holds the calving as it was opened, so this is what stops a second animal.
  const [tried, setTried] = useState<Animal | undefined>();
  const running = useRef(false);

  // An animal an earlier try left behind: made for this calving, on no calving
  // yet. It is marked on this one, never made a second time.
  const found = useMemo(() => {
    const service = breedings.find((entry) => entry.id === record.breedingRecordId);
    const left = unmarkedCalves(record, {
      damId: pedigreeDam(record.damId, service),
      animals,
      profiles,
      calvings,
    });
    // A bull calf is not taken for the heifer's place: each calf fits its own
    // sex where both were written down. The first calf is made first, so of
    // two that fit, the first calf's is the earlier one.
    const fits = (sex: Sex | undefined) =>
      left.filter(
        (animal) =>
          sex === undefined || sex === "unknown" || animal.sex === "unknown" || animal.sex === sex,
      );
    const firstMissing = record.vigor !== "stillborn" && record.calfAnimalId === undefined;
    const forFirst = firstMissing ? fits(record.calfSex)[0] : undefined;
    return which === "first"
      ? forFirst
      : fits(record.twin?.sex).find((animal) => animal.id !== forFirst?.id);
  }, [animals, breedings, calvings, profiles, record, which]);
  const made = tried ?? found;

  async function add() {
    // One try at a time: a held Enter must not make the calf twice.
    if (running.current) return;
    setError(undefined);
    const typed = tag.trim();
    if (made !== undefined) {
      // Nothing to check: the animal exists and only the calving is unmarked.
    } else if (typed === "" && !customerCalf) {
      setError(`Give the ${noun} a tag. An animal with no tag and no name cannot be found later.`);
      return;
    } else if (typed === "" && color.trim() === "") {
      setError(`Give the ${noun}'s color, or its tag once it has one, so it can be found.`);
      return;
    } else if (typed !== "" && typed === otherTag?.trim()) {
      setError("The two calves need different tags.");
      return;
    }

    running.current = true;
    setBusy(true);
    try {
      const result = await finish(
        record,
        which,
        { tagNumber: typed, ...(color.trim() === "" ? {} : { color: color.trim() }) },
        { dam, breedings },
        made,
      );
      if (result.ok) {
        onAdded(result.message);
        return;
      }
      if (result.calf === undefined) {
        setError(result.message);
        return;
      }
      setTried(result.calf);
      setError(
        `${result.calf.tagNumber ?? `The ${noun}`} is in the herd, but this calving is not marked with it yet. Press Mark the calving to finish.`,
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <fieldset
      className="flex flex-col gap-density rounded-density border border-rule p-density"
      // Enter here adds the calf. It must not save and close the sheet around it.
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        void add();
      }}
    >
      <legend className="px-1 font-semibold text-ink">The {noun} is not in the herd yet</legend>
      {made !== undefined && tried === undefined ? (
        <p className="text-sm text-ink">
          {made.tagNumber ?? made.name ?? `A ${noun}`} was added for this calving, but the calving
          is not marked with it. Press Mark the calving to finish.
        </p>
      ) : (
        <p className="text-sm text-muted">
          It is on this calving, but it has no page of its own.{" "}
          {customerCalf ? "Give its tag or its color to add it." : "Give it a tag to add it."}
        </p>
      )}
      {made !== undefined ? null : (
        <TextInput
          label={customerCalf ? `${field} tag (optional)` : `${field} tag`}
          value={tag}
          onChange={(event) => setTag(event.target.value)}
        />
      )}
      {customerCalf && made === undefined ? (
        <TextInput
          label={`${field} color`}
          value={color}
          onChange={(event) => setColor(event.target.value)}
        />
      ) : null}
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <span>
        <Button onClick={() => void add()} busy={busy}>
          {made === undefined ? `Add the ${noun} to the herd` : "Mark the calving"}
        </Button>
      </span>
    </fieldset>
  );
}

/**
 * What §5.1 asks for after a calving: an elevated safety level on the *dam*.
 *
 * Suggested, not applied. A quiet cow does get protective with a calf at side,
 * and a helper walking up to her needs to know — but silently changing what an
 * animal's badge says, without anybody deciding to, would make the badge
 * something people stop believing.
 */
function AfterCalving({
  outcome,
  dam,
  label,
  onDamLevel,
}: {
  readonly outcome: CalvingOutcome;
  readonly dam: Animal | undefined;
  readonly label: AnimalLabel;
  readonly onDamLevel: (dam: Animal, level: SafetyLevel) => Promise<void>;
}) {
  const [done, setDone] = useState(false);
  const suggested = outcome.suggestedDamLevel;

  return (
    <div className="flex flex-col gap-density">
      {outcome.ok ? null : (
        <p role="alert" className="text-sm font-semibold text-danger">
          {outcome.message}
        </p>
      )}
      <p className="flex flex-wrap items-baseline gap-x-2 text-density text-ink">
        {(outcome.calves ?? []).length === 0
          ? outcome.ok
            ? outcome.calving?.twin === undefined
              ? "No calf — stillborn"
              : "No calf — twins, both stillborn"
            : "No calf in the herd yet"
          : (outcome.calves ?? []).map((calf) => (
              <Link key={calf.id} href={animalHref(calf)} className={`${LINK} font-semibold`}>
                {label(calf)}
              </Link>
            ))}
        <span className="text-muted">calved {formatDate(outcome.calving?.date)}</span>
      </p>
      {!outcome.ok ||
      outcome.calving?.twin === undefined ||
      (outcome.calves ?? []).length !== 1 ? null : (
        <p className="text-sm text-muted">Twins. The other calf was stillborn.</p>
      )}

      {dam === undefined ||
      suggested === undefined ||
      suggested <= dam.safetyLevel ||
      done ? null : (
        <div className="flex flex-col gap-3 rounded-density bg-raised p-density">
          <p className="text-sm text-ink">
            {label(dam)} is at level {dam.safetyLevel}. With a calf at side, §5.1 suggests level{" "}
            {suggested} until weaning.
          </p>
          <span className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                void onDamLevel(dam, suggested).then(() => setDone(true));
              }}
            >
              Raise her to level {suggested}
            </Button>
            <Button variant="ghost" onClick={() => setDone(true)}>
              Leave her at {dam.safetyLevel}
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
