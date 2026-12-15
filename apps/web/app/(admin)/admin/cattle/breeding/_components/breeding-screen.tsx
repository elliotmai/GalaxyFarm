"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";

import type { Icon } from "@phosphor-icons/react";
import { ArrowClockwise, CheckCircle, XCircle } from "@phosphor-icons/react/dist/ssr";

import {
  AnimalRow,
  Button,
  type Column,
  DataTable,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Pill,
  PlusIcon,
  StatusChip,
  type SearchOption,
  SearchSelect,
  Section,
  Select,
  StatRow,
  Tabs,
  TextInput,
  Tile,
  Callout,
  toOptions,
  useConfirmDelete,
  useToast,
  faceOf,
  AnimalFace,
} from "@galaxy-farm/ui";
import { asDate, type Animal, type AnimalLabel, type Ulid } from "@galaxy-farm/core";
import {
  BREEDING_METHODS,
  calfIdsOf,
  predictCalfColor,
  breedingRecordSchema,
  inferAncestorSexes,
  calvingWindow,
  daysBred,
  daysCarried,
  drawStraw,
  returnStraw,
  awaitingCalving,
  ourBreedings,
  groupOf,
  isInCalvingWindow,
  cameBackOpen,
  needsRebreeding,
  serviceGroups,
  producedLiveCalf,
  PREG_CHECK_METHODS,
  pregCheckDaysEarly,
  pregCheckDue,
  projectedDueDate,
  semenInventorySchema,
  sireUnknown,
  type BreedingMethod,
  type BreedingRecord,
  type CalvingRecord,
  type CattleProfile,
  type ServiceGroup,
  type ExternalAnimal,
  type OpenCowDecision,
  type PregCheckMethod,
  type PregCheckPlan,
  type PregCheckResult,
  type SemenInventory,
  type SexVerdict,
} from "@galaxy-farm/module-cattle";

import { BullPicker } from "@/app/(admin)/admin/cattle/_shared/bull-picker";
import { EmbryoFields, useEmbryoPick } from "@/app/(admin)/admin/cattle/_shared/embryo-fields";
import { FlushLog } from "@/app/(admin)/admin/cattle/breeding/_components/flush-log";
import { PairingPlanner } from "@/app/(admin)/admin/cattle/breeding/_components/pairing-planner";
import { animalHref } from "@/lib/animal-slug";
import { coatResolver } from "@/lib/coat";
import { fromDateInput, toDateInput, todayInput } from "@/lib/date-input";
import { useMutations } from "@/lib/local/mutations";
import { useGestationDays, usePregCheckPlan } from "@/lib/local/use-gestation-days";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords } from "@/lib/local/use-records";
import {
  breedingSire,
  bullOptions,
  parseSire,
  sireDisplay,
  sireValue,
  sireValueOf,
  strawOptions,
  type SireLookup,
} from "@/lib/sires";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Breeding, and the dates that fall out of it (spec §5.2, issue #12).
 *
 * The screen that races a real date. Andromeda was bred by AI on 14 February
 * 2026; at §12 decision 2's flat 283 days that is 24 November, with the watch
 * opening on the 10th.
 *
 * Two things are typed — the date and the sire — and everything else on this
 * page is derived from them: the due date, the fortnight either side of it,
 * when to preg check, and how far along she is today. §2's "derive, don't
 * duplicate", which is also what makes correcting a mistyped breeding date fix
 * every downstream date at once instead of leaving four stale copies.
 *
 * The log is the screen's one job, so it leads. Recording a service is the
 * primary action and opens a side panel rather than a form that pushes the
 * log down; the pairing planner is a second view, a tab away, because it is
 * consulted before a breeding rather than every time the page is opened.
 */

/**
 * Through `asDate` because one of these is a date out of a JSON column.
 *
 * `pregCheck.date` came off the wire as a string on any device that pulled it
 * before the transport revived nested timestamps, and formatting one threw
 * mid-render — which takes the whole app down, not just the row.
 */
function formatDate(value: Date | undefined): string {
  const date = asDate(value);
  return date === undefined
    ? "—"
    : date.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

/** "1st", "2nd", "3rd" — how somebody says which try it was. */
function ordinal(place: number): string {
  const tens = place % 100;
  if (tens >= 11 && tens <= 13) return `${place}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[place % 10] ?? "th";
  return `${place}${suffix}`;
}

// A 44px tap area in both directions (a short tag like 601P is narrower than
// that on its own), with a matching negative margin so the text does not move.
const LINK =
  "-my-3 inline-flex min-h-target min-w-target items-center py-3 font-medium text-ink underline decoration-edge underline-offset-4 hover:decoration-action";

export function BreedingScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { records: animals } = useRecords<Animal>("animals", { propertyId });
  const label = useAnimalLabel(propertyId);
  const { records: outsiders } = useRecords<ExternalAnimal>("externalAnimals", { propertyId });
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", { propertyId });
  const { records: everyBreeding, loading } = useRecords<BreedingRecord>("breedingRecords", {
    propertyId,
  });
  // Customers' cows are bred from the breeding group; this screen is our herd.
  const breedings = useMemo(() => ourBreedings(everyBreeding, animals), [everyBreeding, animals]);
  const { records: straws } = useRecords<SemenInventory>("semenInventory", { propertyId });
  // What became of each service. The link is `breedingRecordId`, written by
  // the calving flow — this screen is where it is read back.
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", { propertyId });
  // The farm's gestation setting: every due date, window and hint on this page.
  const gestationDays = useGestationDays(propertyId);
  // How the vet checks here, and the farm's day for each way (AI-R10).
  const plan = usePregCheckPlan(propertyId);

  const breedingsApi = useMutations<BreedingRecord>(
    "breedingRecords",
    "breedingRecords",
    breedingRecordSchema,
    propertyId,
    actorId,
  );
  const strawsApi = useMutations<SemenInventory>(
    "semenInventory",
    "semenInventory",
    semenInventorySchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  // Whether the record panel is open, and — when it is answering a service
  // that came back open — which one, so the form can say what failed without
  // assuming anything about what to try next.
  const [recording, setRecording] = useState(false);
  const [rebreedFrom, setRebreedFrom] = useState<BreedingRecord | undefined>();
  // The view on screen, lifted so "Plan with" on the pairing planner can switch
  // to the log, and the service it was planned as can open pre-filled.
  const [tab, setTab] = useState("log");
  const [planned, setPlanned] = useState<PlannedService | undefined>();
  // The service whose preg check is being entered. A panel rather than two
  // selects unfolding inside a table row, which widened the row it was in.
  const [checking, setChecking] = useState<BreedingRecord | undefined>();
  // The flush whose panel is open: its id, "new" for a blank one, or none.
  const [flushOpen, setFlushOpen] = useState<string | undefined>();

  const now = new Date();
  const byId = useMemo(() => new Map(animals.map((animal) => [animal.id, animal])), [animals]);
  const damOf = (record: BreedingRecord) => byId.get(record.damId);

  // Females are the only ones that can be bred, and offering the whole herd in
  // the dam picker is how a steer ends up with a due date. Customers' cows
  // are bred through their breeding group, so this list is ours only, the
  // same as the log below it.
  const dams = animals.filter(
    (animal) =>
      animal.species === "cattle" &&
      animal.sex === "female" &&
      animal.status === "active" &&
      animal.ownership !== "client",
  );

  /**
   * Every way of saying who the bull was, in one list.
   *
   * Four of them, because four are true: a straw out of our own tank, a bull
   * standing here, an ancestor already on file, and a name typed in for semen
   * this farm never held or a cow bred at somebody else's place. The last one
   * is not a fallback for a picker that failed — it is the commonest AI on
   * this farm, and requiring one of the other three is what made an AI
   * breeding impossible to record at all.
   *
   * A cow in the list is how a cow gets recorded as somebody's sire, so the
   * bulls-only rule applies to every group that comes off a record.
   */
  const sexes = useMemo(
    () => inferAncestorSexes(outsiders, [...profiles, ...outsiders]),
    [outsiders, profiles],
  );
  const lookup: SireLookup = useMemo(
    () => ({ animals, outsiders, straws }),
    [animals, outsiders, straws],
  );

  /**
   * The attempts, which is what a breeding log is actually about.
   *
   * A cow that comes back open is bred again — maybe to another bull, maybe by
   * another method — and the row that matters is not any one service but what
   * it took to get her in calf. Everything below reads off these: which
   * service still stands, which were answered by a re-breeding, and which cows
   * are waiting on a decision.
   */
  const attempts = useMemo(() => serviceGroups(breedings, calvings), [breedings, calvings]);
  const attemptOf = (record: BreedingRecord) => groupOf(attempts, record);

  const watched = awaitingCalving(breedings, calvings, now, {
    defaultGestationDays: gestationDays,
  });
  // Open cows still here: one that has been sold or has died is decided.
  const toRebreed = attempts.filter(
    (attempt) => needsRebreeding(attempt) && damOf(attempt.standing)?.status === "active",
  );
  const cameOpen = attempts
    .filter((attempt) => cameBackOpen(attempt) && damOf(attempt.standing)?.status === "active")
    .map((attempt) => attempt.standing);

  /**
   * Re-breed her or cull her, in one tap, kept on her check (CATTLE-R14).
   * Undo puts back what was there, decided or not.
   */
  async function decide(record: BreedingRecord, decision: OpenCowDecision | undefined) {
    if (record.pregCheck === undefined) return;
    const before = record.pregCheck;
    const saved = await breedingsApi.update(record.id, {
      pregCheck: { ...before, decision },
    } as Partial<BreedingRecord>);
    if (!saved.ok) {
      show({ message: "Could not save that", tone: "danger" });
      return;
    }
    const dam = damOf(record);
    const name = dam === undefined ? "She" : label(dam);
    show({
      message:
        decision === "cull"
          ? `${name} is on the cull list`
          : decision === "rebreed"
            ? `${name} is on the re-breed list`
            : `${name} is undecided`,
      action: {
        label: "Undo",
        onAct: () =>
          void breedingsApi.update(record.id, { pregCheck: before } as Partial<BreedingRecord>),
      },
    });
  }
  const openChecks = attempts
    .filter((attempt) => attempt.calving === undefined)
    .map((attempt) => attempt.standing)
    .filter((record) => {
      const due = pregCheckDue(record, plan.method, plan.days);
      // Only the service that still stands. A cow with a calf on the ground
      // needs no scan, and neither does a service her re-breeding answered.
      return due !== undefined && due <= now;
    });
  const nextDue = breedings
    .filter((record) => record.pregCheck?.result !== "open")
    .map((record) => projectedDueDate(record, gestationDays))
    .filter((due) => due >= now)
    .sort((left, right) => left.getTime() - right.getTime())[0];

  function startRecording(from?: BreedingRecord) {
    setRebreedFrom(from);
    setRecording(true);
  }

  /** Opens the log's service form with the dam and bull the planner was looking at. */
  function planWith(plan: PlannedService) {
    setRebreedFrom(undefined);
    setPlanned(plan);
    setRecording(true);
    setTab("log");
  }

  function stopRecording() {
    setRecording(false);
    setRebreedFrom(undefined);
    setPlanned(undefined);
  }

  async function remove(record: BreedingRecord) {
    const dam = damOf(record);
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: `${dam === undefined ? "this cow" : label(dam)}, bred ${formatDate(record.date)}`,
      entity: "breeding record",
      // Naming what goes with it, per §4.5 clause 3. These are not separate
      // records to be tidied up afterwards — they stop existing with it.
      dependents: [
        {
          entity: "Projected due date",
          label: formatDate(projectedDueDate(record, gestationDays)),
          effect: "deleted" as const,
        },
        {
          entity: "Calving window",
          label: "and any watch card raised from it",
          effect: "deleted" as const,
        },
        ...(record.pregCheck === undefined
          ? []
          : [
              {
                entity: "Pregnancy check",
                label: `${record.pregCheck.result} on ${formatDate(record.pregCheck.date)}`,
                effect: "deleted" as const,
              },
            ]),
        // Detached, not deleted, and said out loud: the calving stays and the
        // calf stays, but the calving stops knowing which service it answered
        // — which is where its sire came from.
        ...(attemptOf(record)?.calving === undefined
          ? []
          : [
              {
                entity: "Calving record",
                label: `calved ${formatDate(attemptOf(record)?.calving?.date)} — keeps the calf, loses the sire`,
                effect: "detached" as const,
              },
            ]),
      ],
      action: "Delete",
    });
    if (!confirmed) return;

    const removed = await breedingsApi.remove(record.id, "Removed from the breeding log");
    // A service that took a straw from the tank gives it back when it is
    // reversed (Eli, 2026-12-15). Never blocks the delete.
    const straw =
      record.method === "AI" && record.semenInventoryId !== undefined
        ? straws.find((candidate) => candidate.id === record.semenInventoryId)
        : undefined;
    let tankNote = "";
    if (removed.ok && straw !== undefined) {
      const back = returnStraw(straw, new Date());
      const saved = await strawsApi.update(straw.id, { strawsOnHand: back.strawsOnHand });
      tankNote = saved.ok
        ? `, straw of ${straw.sireName} back in the tank`
        : ", the tank count could not be updated";
    }
    show({ message: `Breeding record deleted${tankNote}`, tone: "danger" });
  }

  const columns: readonly Column<BreedingRecord>[] = [
    {
      key: "dam",
      header: "Dam",
      render: (record) => {
        const dam = damOf(record);
        const attempt = attemptOf(record);
        // Which try this was, under her name. Absent for a cow who took the
        // first time, because "1st of 1" on every row of a log is noise.
        const place =
          attempt === undefined || attempt.services.length === 1
            ? undefined
            : attempt.services.findIndex((service) => service.id === record.id) + 1;
        return (
          <span className="flex flex-col">
            {dam === undefined ? (
              <span className="text-muted">Unknown</span>
            ) : (
              <Link href={animalHref(dam)} className={LINK}>
                {label(dam)}
              </Link>
            )}
            {place === undefined || attempt === undefined ? null : (
              <span className="text-sm font-normal text-muted">
                {ordinal(place)} of {attempt.services.length}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: "sire",
      header: "Sire",
      // The sire is half the answer to "what is this calf", and until there
      // was a field for him he lived in a note nobody could see from here. The
      // method rides along in front of him, since it is how he got there.
      render: (record) => {
        const sire = sireDisplay(record, lookup);
        const donor =
          record.embryoDonorId === undefined ? undefined : byId.get(record.embryoDonorId);
        return (
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="text-muted">{record.method}</span>
            {sire === undefined ? null : <span>{sire}</span>}
            {record.semenInventoryId === undefined ? null : <Pill tone="neutral">straw</Pill>}
            {sireUnknown(record) ? <Pill tone="danger">sire unknown</Pill> : null}
            {/* Whose embryo it was: the calf's papers will name her as its dam. */}
            {record.method !== "ET" || record.embryoDonorId === undefined ? null : (
              <span className="flex w-full flex-wrap items-baseline gap-x-1 text-sm font-normal text-muted">
                <span>
                  {record.embryoCode === undefined ? "Embryo" : `Embryo ${record.embryoCode}`} out
                  of
                </span>
                {donor === undefined ? (
                  <span>a cow no longer on file</span>
                ) : (
                  <Link href={animalHref(donor)} className={LINK}>
                    {label(donor)}
                  </Link>
                )}
              </span>
            )}
          </span>
        );
      },
    },
    { key: "date", header: "Bred", render: (record) => formatDate(record.date) },
    {
      key: "due",
      header: "Due",
      render: (record) => (
        <span className="gf-numeric">{formatDate(projectedDueDate(record, gestationDays))}</span>
      ),
    },
    {
      key: "day",
      header: "Day",
      numeric: true,
      // The number the calving-watch alert says out loud.
      render: (record) => {
        // Frozen at the calving: what she carried, not days since the service.
        const day = daysCarried(record, calvings, now);
        return day === undefined ? "—" : day;
      },
    },
    {
      key: "state",
      header: "State",
      render: (record) => {
        const attempt = attemptOf(record);

        // Calved first, ahead of every projection: what happened outranks what
        // was expected to. A service she has answered is finished, and the
        // window, the preg check and the day count are all history.
        const calving = attempt?.calving;
        if (calving !== undefined && attempt?.standing.id === record.id) {
          return <StatusChip kind="done" label="Calved" />;
        }
        // Answered by breeding her again. It keeps its place in the history
        // and loses its future: no due date, no window, no preg check.
        if (attempt !== undefined && attempt.standing.id !== record.id) {
          return <StatusChip kind="neutral" label="Re-bred" />;
        }
        if (record.pregCheck?.result === "open") return <StatusChip kind="overdue" label="Open" />;
        if (isInCalvingWindow(record, now, { defaultGestationDays: gestationDays })) {
          return <StatusChip kind="due" label="Calving window" />;
        }
        if (record.pregCheck?.result === "bred")
          return <StatusChip kind="done" label="Confirmed bred" />;
        const due = pregCheckDue(record, plan.method, plan.days);
        if (due !== undefined && due <= now)
          return <StatusChip kind="due" label="Preg check due" />;
        return <StatusChip kind="neutral" label="Waiting" />;
      },
    },
    {
      key: "outcome",
      header: "Outcome",
      // The end of the story the row starts. A breeding log that stops at
      // "due" makes somebody open the calving screen to find out whether the
      // calf ever came.
      render: (record) => {
        const attempt = attemptOf(record);

        // A service answered by a re-breeding points at the one that answered
        // it, rather than showing the outcome of a pregnancy it never made.
        if (attempt !== undefined && attempt.standing.id !== record.id) {
          return <span className="text-muted">Bred again {formatDate(attempt.standing.date)}</span>;
        }

        const calving = attempt?.calving;
        if (calving === undefined) return <span className="text-muted">—</span>;

        // Both calves, when the service made twins.
        const calves = calfIdsOf(calving)
          .map((id) => byId.get(id))
          .filter((calf): calf is Animal => calf !== undefined);
        const when = formatDate(calving.date);

        if (!producedLiveCalf(calving)) {
          return <span className="text-muted">Stillborn · {when}</span>;
        }

        return (
          <span className="flex flex-wrap items-center gap-x-2">
            {calves.length === 0 ? (
              <span>Calved</span>
            ) : (
              calves.map((calf) => (
                <Link key={calf.id} href={animalHref(calf)} className={LINK}>
                  {label(calf)}
                </Link>
              ))
            )}
            {calving.twin === undefined ? null : <span className="text-muted">twins</span>}
            <span className="text-muted">{when}</span>
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "",
      render: (record) => (
        <span className="flex flex-wrap gap-1">
          {attemptOf(record)?.standing.id !== record.id ||
          !needsRebreeding(attemptOf(record) as ServiceGroup<CalvingRecord>) ? null : (
            <Button onClick={() => startRecording(record)}>Re-breed</Button>
          )}
          <Button variant="ghost" onClick={() => setChecking(record)}>
            {record.pregCheck === undefined ? "Preg check" : "Re-check"}
          </Button>
          <Button variant="ghost" onClick={() => void remove(record)}>
            Delete
          </Button>
        </span>
      ),
    },
  ];

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Cattle"
          title="Breeding log"
          subtitle={`${breedings.length} bred · ${gestationDays}-day gestation`}
          actions={
            // Hidden on a phone by a wrapper, not a class on the button: the
            // button's own `inline-flex` wins over a `hidden` passed in.
            // One main action, and it is the tab's own: a flush on Flushes.
            <span className="block">
              {tab === "flushes" ? (
                <Button variant="primary" onClick={() => setFlushOpen("new")}>
                  <PlusIcon />
                  Record a flush
                </Button>
              ) : (
                <Button variant="primary" onClick={() => startRecording()}>
                  <PlusIcon />
                  Record a breeding
                </Button>
              )}
            </span>
          }
        />

        <Tabs
          label="Breeding log views"
          activeTab={tab}
          onTabChange={setTab}
          tabs={[
            { id: "log", label: "Log" },
            { id: "plan", label: "Try a pairing" },
            { id: "flushes", label: "Flushes" },
          ]}
        >
          {(active) =>
            active === "plan" ? (
              /*
                A view of its own rather than a panel above the form. The
                questions it answers — what the calf will be, what color, how
                close these two are, what the pairing could carry — are asked
                before the straw is pulled, not every time the log is opened.
              */
              <PairingPlanner
                animals={animals}
                propertyId={propertyId}
                onPlan={(plan) =>
                  planWith({
                    damId: plan.damId,
                    // The log's own values for a bull on the farm or on the papers.
                    sire: sireValue(plan.sireKind === "animal" ? "bull" : "external", plan.sireId),
                  })
                }
              />
            ) : active === "flushes" ? (
              <FlushLog
                propertyId={propertyId}
                actorId={actorId}
                animals={animals}
                // Every breeding: an embryo in a customer's cow is used too.
                breedings={everyBreeding}
                calvings={calvings}
                label={label}
                lookup={lookup}
                sexes={sexes}
                open={flushOpen}
                onOpen={setFlushOpen}
              />
            ) : (
              <div className="flex flex-col gap-density">
                <StatRow>
                  <Tile
                    label="In the window"
                    value={watched.length}
                    emphasis={watched.length > 0}
                    hint={watched.length > 0 ? "Watch these" : undefined}
                  />
                  <Tile label="Preg checks due" value={openChecks.length} />
                  <Tile
                    label="To re-breed"
                    value={toRebreed.length}
                    emphasis={toRebreed.length > 0}
                    hint={toRebreed.length > 0 ? "Came back open" : undefined}
                  />
                  <Tile
                    label="Next due"
                    value={breedings.length === 0 ? "—" : formatDate(nextDue)}
                  />
                </StatRow>

                {watched.length === 0 ? null : (
                  <Section title="In the calving window" description="Due date ± a fortnight.">
                    <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
                      {watched.map((record) => {
                        const window = calvingWindow(record, {
                          defaultGestationDays: gestationDays,
                        });
                        const dam = damOf(record);
                        return (
                          <li key={record.id} className="flex items-center gap-3 px-density py-3">
                            <AnimalFace
                              {...faceOf(dam, dam === undefined ? "Unknown" : label(dam))}
                              size="sm"
                            />
                            <span className="flex min-w-0 flex-col gap-0.5">
                              {dam === undefined ? (
                                <span className="font-semibold text-muted">Unknown</span>
                              ) : (
                                <Link href={animalHref(dam)} className={`${LINK} font-semibold`}>
                                  {label(dam)}
                                </Link>
                              )}
                              <span className="text-sm text-muted">
                                Day {daysBred(record, now)} · due{" "}
                                {formatDate(projectedDueDate(record, gestationDays))} · window{" "}
                                {formatDate(window.from)} – {formatDate(window.to)} ·{" "}
                                {record.method}
                              </span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </Section>
                )}

                {openChecks.length === 0 ? null : (
                  <Section
                    title="Preg checks due"
                    description="Bred, past the day to check, and no result yet."
                  >
                    <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
                      {openChecks.map((record) => {
                        const dam = damOf(record);
                        const name = dam === undefined ? "Unknown" : label(dam);
                        return (
                          <li key={record.id} className="px-density py-3">
                            <AnimalRow
                              face={{ ...faceOf(dam, name), size: "md" }}
                              title={
                                dam === undefined ? (
                                  name
                                ) : (
                                  <Link href={animalHref(dam)} className={LINK}>
                                    {name}
                                  </Link>
                                )
                              }
                              sub={`Day ${daysBred(record, now)} · bred ${formatDate(record.date)}`}
                              chip={
                                <StatusChip
                                  kind="due"
                                  label={
                                    record.pregCheck === undefined ? "Check due" : "Recheck due"
                                  }
                                />
                              }
                              action={
                                <Button variant="primary" onClick={() => setChecking(record)}>
                                  {record.pregCheck === undefined ? "Check" : "Recheck"}
                                </Button>
                              }
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </Section>
                )}

                {cameOpen.length === 0 ? null : (
                  <Section
                    title="Came back open"
                    description="Re-breed her or cull her. The choice stays on her check."
                  >
                    <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel">
                      {cameOpen.map((record) => {
                        const dam = damOf(record);
                        const name = dam === undefined ? "Unknown" : label(dam);
                        const decision = record.pregCheck?.decision;
                        return (
                          <li key={record.id} className="px-density py-3">
                            <AnimalRow
                              face={{ ...faceOf(dam, name), size: "md" }}
                              title={
                                dam === undefined ? (
                                  name
                                ) : (
                                  <Link href={animalHref(dam)} className={LINK}>
                                    {name}
                                  </Link>
                                )
                              }
                              sub={`Open ${formatDate(record.pregCheck?.date)} · bred ${formatDate(record.date)}`}
                              chip={
                                decision === "cull" ? (
                                  <StatusChip kind="overdue" label="To cull" />
                                ) : decision === "rebreed" ? (
                                  <StatusChip kind="due" label="To re-breed" />
                                ) : (
                                  <StatusChip kind="due" label="Undecided" />
                                )
                              }
                              action={
                                <span className="flex flex-wrap gap-2">
                                  {decision === "rebreed" ? (
                                    <Button
                                      key="first"
                                      variant="primary"
                                      aria-label={`Breed her: ${name}`}
                                      onClick={() => startRecording(record)}
                                    >
                                      Breed her
                                    </Button>
                                  ) : (
                                    <Button
                                      key="first"
                                      variant={decision === "cull" ? "secondary" : "primary"}
                                      aria-label={`Re-breed ${name}`}
                                      onClick={() => void decide(record, "rebreed")}
                                    >
                                      Re-breed
                                    </Button>
                                  )}
                                  <Button
                                    aria-label={`Cull ${name}`}
                                    disabled={decision === "cull"}
                                    why="She is on the cull list. Re-breed takes her off it."
                                    onClick={() => void decide(record, "cull")}
                                  >
                                    Cull
                                  </Button>
                                </span>
                              }
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </Section>
                )}

                <Section title="Every breeding">
                  {loading ? (
                    <RecordsWait />
                  ) : (
                    <DataTable
                      caption="Breeding records"
                      columns={columns}
                      // Grouped, not merely sorted: the services of one attempt
                      // sit together, earliest first, under the most recent
                      // attempt. A log sorted by date alone scatters a cow's
                      // three tries across eleven months of other people's rows.
                      rows={attempts.flatMap((attempt) => attempt.services)}
                      rowKey={(record) => record.id}
                      empty={
                        <EmptyState
                          title="Nothing bred yet"
                          detail="The due date, calving window and preg-check reminder all follow from a service."
                          action={
                            <Button variant="primary" onClick={() => startRecording()}>
                              Record the first breeding
                            </Button>
                          }
                        />
                      }
                    />
                  )}
                </Section>
              </div>
            )
          }
        </Tabs>
      </div>

      {recording ? (
        <AddBreeding
          // A fresh form per service answered, so a re-breed opened straight
          // after another starts from her and nothing left over.
          key={
            planned === undefined
              ? (rebreedFrom?.id ?? "new")
              : `plan-${planned.damId}-${planned.sire}`
          }
          plannedDamId={planned?.damId}
          plannedSire={planned?.sire}
          propertyId={propertyId}
          donors={animals.filter(
            (animal) => animal.species === "cattle" && animal.sex === "female",
          )}
          dams={dams}
          label={label}
          sexes={sexes}
          lookup={lookup}
          api={breedingsApi}
          strawsApi={strawsApi}
          profiles={profiles}
          gestationDays={gestationDays}
          rebreedFrom={rebreedFrom}
          onAnswerNothing={() => setRebreedFrom(undefined)}
          onDone={stopRecording}
        />
      ) : null}

      {checking === undefined ? null : (
        <PregCheckPanel
          record={checking}
          plan={plan}
          damName={(() => {
            const dam = damOf(checking);
            return dam === undefined ? "this cow" : label(dam);
          })()}
          api={breedingsApi}
          onDone={() => setChecking(undefined)}
        />
      )}
    </PageBody>
  );
}

/**
 * Every straw, bull and ancestor worth offering for this method.
 *
 * The tank belongs to AI and only to AI. A straw is not a natural service, and
 * an embryo's sire is on its papers rather than in our canister — offering it
 * there would draw a straw down for a breeding that used none.
 */
function sireOptions(
  method: BreedingMethod,
  lookup: SireLookup,
  sexes: ReadonlyMap<Ulid, SexVerdict>,
): SearchOption[] {
  const tank = method === "AI" ? strawOptions(lookup.straws ?? []) : [];
  return [...tank, ...bullOptions(lookup, sexes)];
}

type Api = ReturnType<typeof useMutations<BreedingRecord>>;

/**
 * Recording a service, in a side panel (a bottom sheet on a phone).
 *
 * The panel unmounts on close, so every opening starts clean — the old inline
 * form kept the last cow selected between services, which is how a second
 * breeding gets recorded against the first cow.
 */
function AddBreeding({
  propertyId,
  donors,
  dams,
  sexes,
  lookup,
  label,
  api,
  strawsApi,
  profiles,
  gestationDays,
  rebreedFrom,
  plannedDamId,
  plannedSire,
  onAnswerNothing,
  onDone,
}: {
  readonly propertyId: Ulid;
  /** Every female on file: the donor of an embryo may have left since. */
  readonly donors: readonly Animal[];
  readonly dams: readonly Animal[];
  readonly label: AnimalLabel;
  /** From the pairing planner: a dam and sire already chosen there. */
  readonly plannedDamId?: string | undefined;
  readonly plannedSire?: string | undefined;
  readonly sexes: ReadonlyMap<Ulid, SexVerdict>;
  /** Everything a sire could be picked from, and matched back out of. */
  readonly lookup: SireLookup;
  readonly api: Api;
  /** The tank, so drawing a straw takes it off the count (§5.2).  */
  readonly strawsApi: ReturnType<typeof useMutations<SemenInventory>>;
  readonly profiles: readonly CattleProfile[];
  /** The farm's gestation setting, the default for a blank gestation field. */
  readonly gestationDays: number;
  /** The service that came back open, when this form is answering one. */
  readonly rebreedFrom?: BreedingRecord | undefined;
  /** Keeps the panel open but stops it answering the open service. */
  readonly onAnswerNothing: () => void;
  readonly onDone: () => void;
}) {
  const { show } = useToast();
  const formId = useId();
  // A planned pairing only fills the form when the pick is one this form offers
  // (a cow on our list, a bull on the list); anything else starts blank.
  const [damId, setDamId] = useState(() =>
    plannedDamId !== undefined && dams.some((dam) => dam.id === plannedDamId) ? plannedDamId : "",
  );
  const [method, setMethod] = useState<BreedingMethod>("AI");
  const [sire, setSire] = useState(() =>
    plannedSire !== undefined &&
    sireOptions("AI", lookup, sexes).some((option) => option.value === plannedSire)
      ? plannedSire
      : "",
  );
  const [date, setDate] = useState(() => todayInput());
  const [gestation, setGestation] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // An embryo transfer: whose embryo, and which one off her flush.
  const embryo = useEmbryoPick(propertyId);

  // Midday local, like every other date field on the farm: a bare `new Date`
  // on `2026-02-14` is midnight UTC, which renders as the 13th here.
  const bredOn = fromDateInput(date);
  const options = useMemo(() => sireOptions(method, lookup, sexes), [method, lookup, sexes]);
  const choice = useMemo(() => parseSire(sire), [sire]);
  const chosenStraw =
    choice?.kind === "straw"
      ? (lookup.straws ?? []).find((entry) => entry.id === choice.id)
      : undefined;

  /**
   * What color the calf can be, before the breeding is even recorded.
   *
   * The moment to know is while the bull is still a choice. Worked out from
   * the parents' inferred genotypes rather than from hair cards — this farm
   * has cards for almost nothing, and a prediction that needs one would be
   * blank on every pairing anybody actually makes.
   *
   * A sire typed in rather than picked is still matched back by name, because
   * a bull can be on file as an ancestor and not be what somebody reached for
   * in the list. A name matching nothing simply yields nothing, which is the
   * honest answer for semen bought from a stranger.
   */
  const calfColor = useMemo(() => {
    if (damId === "" || choice === undefined) return undefined;

    const resolve = coatResolver({ profiles, outsiders: lookup.outsiders });
    const damCoat = resolve.of({ kind: "animal", id: damId as Ulid });

    const named =
      choice.kind === "name" ? choice.name : (breedingSire(choice, lookup).sireName ?? "the sire");
    const animalId =
      choice.kind === "bull"
        ? choice.id
        : choice.kind === "name"
          ? lookup.animals.find((animal) => label(animal) === choice.name)?.id
          : chosenStraw?.sireAnimalId;
    const externalId =
      choice.kind === "external"
        ? choice.id
        : choice.kind === "name"
          ? lookup.outsiders.find((entry) => entry.name === choice.name)?.id
          : chosenStraw?.sireExternalId;

    const sireCoat =
      animalId !== undefined
        ? resolve.of({ kind: "animal", id: animalId })
        : externalId !== undefined
          ? resolve.of({ kind: "external", id: externalId })
          : undefined;

    // Which side is missing, said out loud. Rendering nothing when one of them
    // cannot be worked out leaves somebody staring at a blank space with no
    // idea whether the app is thinking, broken, or simply has nothing — and no
    // idea which record to go and fill in.
    const blocked: string[] = [];
    if (sireCoat === undefined) {
      blocked.push(
        animalId === undefined && externalId === undefined
          ? `${named} is not on file, so there is no pedigree to work from.`
          : `Nothing settles ${named}'s color yet.`,
      );
    }
    if (damCoat === undefined) {
      blocked.push("Nothing settles the cow's color yet.");
    }
    if (sireCoat === undefined || damCoat === undefined) return { blocked };

    return { prediction: predictCalfColor(sireCoat, damCoat), blocked };
  }, [damId, choice, chosenStraw, lookup, profiles]);

  /**
   * Answering a service that came back open.
   *
   * The cow is filled in, and the sire is deliberately *not*. She may go back
   * to the same bull and she may go to a different one by a different method —
   * that is the whole reason a second service exists — and a form that
   * prefilled the bull that just failed would be one tap away from recording
   * a breeding that never happened. The previous service is named instead,
   * with a button for the case where it really is the same again.
   */
  useEffect(() => {
    if (rebreedFrom === undefined) return;
    setDamId(rebreedFrom.damId);
    setSire("");
    setMethod(rebreedFrom.method);
  }, [rebreedFrom]);

  // Shown before saving, because the date is the whole point of the record and
  // a typo in the year is invisible until eleven months later.
  const preview =
    bredOn === undefined
      ? undefined
      : {
          due: projectedDueDate(
            { date: bredOn, gestationDays: gestation === "" ? undefined : Number(gestation) },
            gestationDays,
          ),
          // Both dates off the one reading of the field, rather than parsing
          // it again down in the markup where the guard above cannot reach.
          opens: calvingWindow(
            {
              date: bredOn,
              gestationDays: gestation === "" ? undefined : Number(gestation),
            },
            { defaultGestationDays: gestationDays },
          ).from,
        };

  /**
   * Take the straw off the count (§5.2: "decremented by AI breeding records").
   *
   * Runs after the breeding is saved, and never blocks it. A tank count that
   * refused to go negative — the §4.5 invariant `drawStraw` enforces — is not
   * a reason to lose the service: a breeding entered a fortnight late, against
   * a cane already emptied, is still that cow's breeding and still her due
   * date. What comes back is what to say about the tank, not whether to save.
   */
  async function drawFromTank(straw: SemenInventory): Promise<string> {
    const drawn = drawStraw(straw, new Date());
    if (!drawn.ok) return ` · tank left alone — ${straw.sireName} shows none on hand`;

    const updated = await strawsApi.update(straw.id, {
      strawsOnHand: drawn.item.strawsOnHand,
    } as Partial<SemenInventory>);
    if (!updated.ok) return " · the tank count could not be updated";

    const left = drawn.item.strawsOnHand;
    return ` · ${left} straw${left === 1 ? "" : "s"} of ${straw.sireName} left`;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    // A busy button still submits its form: one embryo goes in one cow, once.
    if (busy) return;
    setError(undefined);

    if (damId === "") {
      setError("Choose the cow");
      return;
    }
    if (bredOn === undefined) {
      setError("Say what day she was bred");
      return;
    }
    // No bull picked is saved with the sire unknown (Eli, 2026-12-07); the
    // row shows it, and the due date stands either way.
    setBusy(true);
    try {
      const result = await api.create({
        damId: damId as Ulid,
        method,
        date: bredOn,
        ...(choice === undefined ? {} : breedingSire(choice, lookup)),
        ...(method === "ET" ? embryo.fields() : {}),
        ...(notes.trim() === "" ? {} : { notes: notes.trim() }),
        ...(gestation === "" ? {} : { gestationDays: Number(gestation) }),
      } as never);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }

      const tank = chosenStraw === undefined ? "" : await drawFromTank(chosenStraw);

      onDone();
      show({
        message: `Bred. Due ${formatDate(projectedDueDate(result.value, gestationDays))}${tank}`,
      });
    } finally {
      setBusy(false);
    }
  }

  const previousSire = rebreedFrom === undefined ? undefined : sireDisplay(rebreedFrom, lookup);
  const caveats =
    calfColor === undefined ? [] : [...calfColor.blocked, ...(calfColor.prediction?.missing ?? [])];

  return (
    <Modal
      title={rebreedFrom === undefined ? "Record a breeding" : "Breeding her again"}
      placement="side"
      onClose={onDone}
      footer={
        <>
          {/* Outside the form in the markup, tied to it by `form`, so the
              footer stays pinned while the fields scroll. */}
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Record breeding
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        {rebreedFrom === undefined ? null : (
          <div className="flex flex-col gap-2 rounded-density bg-raised p-density text-sm">
            <p className="text-ink">
              Her {formatDate(rebreedFrom.date)} service ({rebreedFrom.method}
              {previousSire === undefined ? "" : ` to ${previousSire}`}) came back open. Bull and
              method can differ this time.
            </p>
            <span className="flex flex-wrap gap-2">
              {previousSire === undefined ? null : (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setMethod(rebreedFrom.method);
                    setSire(sireValueOf(rebreedFrom));
                  }}
                >
                  Same bull and method
                </Button>
              )}
              <Button variant="ghost" onClick={onAnswerNothing}>
                Not answering that service
              </Button>
            </span>
          </div>
        )}

        <SearchSelect
          label="Dam"
          value={damId}
          onChange={setDamId}
          placeholder="Choose a cow"
          options={dams.map((animal) => ({
            value: animal.id,
            label: label(animal),
            ...(animal.tagNumber === undefined ? {} : { detail: animal.tagNumber }),
          }))}
          required
        />
        <Select
          label="Method"
          value={method}
          onChange={(event) => setMethod(event.target.value as BreedingMethod)}
          options={toOptions(BREEDING_METHODS)}
        />
        {method === "ET" ? (
          <EmbryoFields pick={embryo} donors={donors} label={label} sire={sire} onSire={setSire} />
        ) : null}
        {/* The one bull picker (pain 3). The options are the method's (see
            sireOptions); a typed name is chosen with "Use this bull", never by
            typing and walking away. */}
        <BullPicker
          label={method === "natural" ? "Bull" : method === "ET" ? "Sire of the embryo" : "Sire"}
          method={method}
          typed
          options={options}
          value={sire}
          onChange={setSire}
        />
        {/* What the straw does to the tank, said before it happens. */}
        {chosenStraw === undefined ? null : (
          <p className="-mt-2 text-sm text-muted">
            {chosenStraw.strawsOnHand === 0
              ? `${chosenStraw.sireName} shows none on hand — the tank count stays put.`
              : `Draws one straw; ${chosenStraw.strawsOnHand - 1} would be left.`}
          </p>
        )}
        <div className="grid grid-cols-2 gap-density">
          <TextInput
            label="Date bred"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
          <TextInput
            label="Gestation days"
            hint={`Blank = ${gestationDays}`}
            type="number"
            value={gestation}
            onChange={(event) => setGestation(event.target.value)}
          />
        </div>
        {preview === undefined ? null : (
          <p className="-mt-2 text-sm text-muted">
            Due <span className="font-medium text-ink">{formatDate(preview.due)}</span> · window
            opens {formatDate(preview.opens)}
          </p>
        )}
        <TextInput
          label="Notes"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          {...(error === undefined ? {} : { error })}
        />

        {calfColor === undefined ? null : (
          <div className="flex flex-col gap-2 border-t border-rule pt-density">
            <p className="text-sm font-semibold text-ink">What color the calf can be</p>
            {calfColor.prediction === undefined ? null : (
              <ul className="flex flex-wrap gap-2">
                {calfColor.prediction.outcomes.map((outcome) => (
                  <li key={outcome.name}>
                    <Pill tone={outcome.chance === 1 ? "identity" : "neutral"}>
                      {outcome.name} · {Math.round(outcome.chance * 100)}%
                    </Pill>
                  </li>
                ))}
              </ul>
            )}

            {/*
              Half an answer said to be half an answer, and no answer said to
              be no answer. A confident-looking list covering one locus is
              worse than one admitting the other is open, and a blank space is
              worse than either.
            */}
            {caveats.length === 0 ? null : (
              <ul className="flex flex-col gap-1 text-sm text-muted">
                {caveats.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

/** A pairing the planner was looking at, carried into the log's form. */
interface PlannedService {
  readonly damId: string;
  /** A `bull:` or `external:` sire value, as the log's sire field writes it. */
  readonly sire: string;
}

/**
 * The preg check answers, as big choices rather than a dropdown: one tap each,
 * the word and the icon always shown, and the picked one says so in shape and
 * weight as well as color.
 */
const RESULT_CHOICES: readonly {
  readonly value: string;
  readonly label: string;
  readonly icon: Icon;
}[] = [
  { value: "bred", label: "Bred", icon: CheckCircle },
  { value: "open", label: "Open", icon: XCircle },
  { value: "recheck", label: "Recheck", icon: ArrowClockwise },
];

/** Optional: left unchosen she shows as undecided under Came back open. */
const DECISION_CHOICES = [
  { value: "rebreed", label: "Re-breed her" },
  { value: "cull", label: "Cull her" },
  { value: "", label: "Not yet" },
] as const;

/** The three ways, named as the vet and the lab name them. */
const METHOD_LABEL: Readonly<Record<PregCheckMethod, string>> = {
  blood: "Blood test",
  ultrasound: "Ultrasound",
  palpation: "Palpation",
};

const METHOD_CHOICES: readonly { readonly value: string; readonly label: string }[] =
  PREG_CHECK_METHODS.map((value) => ({ value, label: METHOD_LABEL[value] }));

/**
 * A row of native radio buttons drawn as tiles. The input is still a real radio
 * (arrow keys, the group's name, a label a screen reader reads), it is only
 * visually hidden behind its label, which is the 48px tap target.
 */
function ChoiceGroup({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  readonly legend: string;
  readonly name: string;
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
    readonly icon?: Icon;
  }[];
  readonly onChange: (value: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const Glyph = option.icon;
          const picked = value === option.value;
          return (
            <label
              key={option.value}
              className={[
                "flex min-h-target min-w-[7rem] flex-1 cursor-pointer items-center justify-center gap-2",
                "rounded-density border px-3 text-density font-semibold",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action",
                picked
                  ? "border-action bg-action/10 text-action"
                  : "border-edge bg-panel text-ink hover:bg-canvas",
              ].join(" ")}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={picked}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {Glyph === undefined ? null : <Glyph aria-hidden size={18} weight="bold" />}
              {option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Recording the check.
 *
 * A result of `open` ends the watch: a cow that came back open is not about to
 * calve, and leaving her on the dashboard for a month teaches people to ignore
 * the card.
 */
function PregCheckPanel({
  record,
  plan,
  damName,
  api,
  onDone,
}: {
  readonly record: BreedingRecord;
  readonly plan: PregCheckPlan;
  readonly damName: string;
  readonly api: Api;
  readonly onDone: () => void;
}) {
  const { show } = useToast();
  const formId = useId();
  // Nothing preselected: the result is what the vet or scan said, so it is
  // chosen, not assumed. The date is the day of the check, which may not be today.
  const [result, setResult] = useState<PregCheckResult | "">("");
  const [method, setMethod] = useState<PregCheckMethod>(plan.method);
  const [decision, setDecision] = useState<OpenCowDecision | "">(record.pregCheck?.decision ?? "");
  const [date, setDate] = useState(() => todayInput());
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  // Said, not refused (CATTLE-R5): the result stands, and an early "open" is
  // the one worth a second look before she is sold or bred again.
  const checkedOn = fromDateInput(date);
  const early =
    checkedOn === undefined
      ? undefined
      : pregCheckDaysEarly(record.date, checkedOn, method, plan.days);

  async function save() {
    setError(undefined);
    if (result === "") {
      setError("Choose the result");
      return;
    }
    const when = fromDateInput(date);
    if (when === undefined) {
      setError("Say what day the check was");
      return;
    }
    if (date < toDateInput(record.date)) {
      setError(`A check cannot be before the breeding on ${formatDate(record.date)}`);
      return;
    }
    setBusy(true);
    try {
      const saved = await api.update(record.id, {
        pregCheck: {
          date: when,
          result,
          method,
          ...(result === "open" && decision !== "" ? { decision } : {}),
        },
      } as Partial<BreedingRecord>);
      if (!saved.ok) {
        setError("Could not save that");
        return;
      }
      onDone();
      show({
        message:
          result !== "open"
            ? result === "recheck"
              ? "Recorded, check again"
              : "Recorded bred"
            : decision === "cull"
              ? "Recorded open, on the cull list"
              : decision === "rebreed"
                ? "Recorded open, on the re-breed list"
                : "Recorded open",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`${record.pregCheck === undefined ? "Preg check" : "Re-check"} · ${damName}`}
      description={`Bred ${formatDate(record.date)}. Choose the result and the day of the check.`}
      placement="side"
      onClose={onDone}
      footer={
        <>
          <Button variant="primary" busy={busy} onClick={() => void save()}>
            Save result
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      {error === undefined ? null : (
        <p role="alert" className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
      <TextInput
        label="Date of the check"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
        required
      />
      <ChoiceGroup
        legend="She is"
        name={`${formId}-result`}
        value={result}
        options={RESULT_CHOICES}
        onChange={(value) => setResult(value as PregCheckResult)}
      />
      <ChoiceGroup
        legend="Method"
        name={`${formId}-method`}
        value={method}
        options={METHOD_CHOICES}
        onChange={(value) => setMethod(value as PregCheckMethod)}
      />
      {result !== "open" ? null : (
        <ChoiceGroup
          legend="Then"
          name={`${formId}-decision`}
          value={decision}
          options={DECISION_CHOICES}
          onChange={(value) => setDecision(value as OpenCowDecision | "")}
        />
      )}
      {early === undefined ? null : (
        <Callout
          tone="danger"
          title={`${early} day${early === 1 ? "" : "s"} earlier than ${aCheck(method)} reads`}
        >
          {capitalize(aCheck(method))} reads from day {plan.days[method]} after breeding. An open
          result this early may be wrong: check her again before she is sold or bred.
        </Callout>
      )}
    </Modal>
  );
}

/** The check as said in a sentence: "an ultrasound reads from day 35". */
function aCheck(method: PregCheckMethod): string {
  return { blood: "a blood test", ultrasound: "an ultrasound", palpation: "palpation" }[method];
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
