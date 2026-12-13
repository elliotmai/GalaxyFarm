"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { todayInput } from "@/lib/date-input";
import { useEffect, useRef, useState } from "react";

import {
  Button,
  Callout,
  Checkbox,
  EmptyState,
  Modal,
  PlusIcon,
  Section,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import type { CrudError, Ulid } from "@galaxy-farm/core";
import {
  areaNeeded,
  companionsOf,
  MILESTONE_LABELS,
  plannedPlantingSchema,
  plantingSchedule,
  plantingWindow,
  plantingSchema,
  plantingToActual,
  plantingWindows,
  seasonPlanSchema,
  type Bed,
  type Crop,
  type PlannedPlanting,
  type Planting,
  type PlantingMethod,
  type SeasonPlan,
  type FrostDates,
  type Variety,
} from "@galaxy-farm/module-garden";

import {
  METHOD_LABEL,
  METHOD_OPTIONS,
  dateFromInput,
  dateInputValue,
  formatDate,
  optionalNumber,
  optionalText,
} from "@/app/(admin)/admin/garden/_components/labels";
import {
  AddAction,
  LandRow,
  RowAction,
  RowList,
} from "@/app/(admin)/admin/pastures/_components/land-kit";
import { GardenPlanner } from "@/app/(admin)/admin/garden/plantings/_components/garden-planner";
import { byId, varietyFacts, varietyLabel } from "@/lib/garden";
import { useMutations } from "@/lib/local/mutations";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * The season plan, and the one tap that makes it real (spec §5.5).
 *
 * This is the same planned→actual pattern as `PlannedMating → BreedingRecord`
 * and `PurchaseCandidate → Equipment`, and it is worth recognizing as a pattern
 * rather than reinventing it: the plan carries the variety, the method, the
 * bed and the quantity across, and the plan itself survives as the record of
 * what was decided in January. `plantingToActual` in the domain owns the
 * carry-over; this screen owns the tap.
 *
 * The plan is also the only thing that raises a notification. §5.5 is explicit
 * that alerts fire for what is in the plan and not for the whole seed
 * catalog — a seed box with forty varieties in it would otherwise produce
 * eighty emails a year about work nobody had decided to do.
 */

interface PlanDraft {
  readonly name: string;
  readonly year: string;
  readonly notes: string;
  readonly active: boolean;
}

interface EntryDraft {
  readonly seasonPlanId: string;
  readonly varietyId: string;
  readonly method: PlantingMethod;
  readonly bedId: string;
  readonly windowFrom: string;
  readonly windowTo: string;
  readonly quantity: string;
  readonly notes: string;
  /**
   * True while the window is the one worked out from the frost dates. Typing
   * a date takes it over; changing the variety or method then leaves it be.
   */
  readonly windowFromFrost: boolean;
}

export function SeasonPlanPanel({
  plans,
  planned,
  beds,
  varieties,
  crops,
  plantings = [],
  loading,
  propertyId,
  actorId,
  leadDays,
  frostFor,
}: {
  readonly plans: readonly SeasonPlan[];
  readonly planned: readonly PlannedPlanting[];
  /** What has grown where, so the planner can rotate away from it. */
  readonly plantings?: readonly Planting[];
  readonly beds: readonly Bed[];
  readonly varieties: readonly Variety[];
  readonly crops: readonly Crop[];
  readonly loading: boolean;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly leadDays: number;
  /** The farm's frost dates for a plan's year — what windows are worked out from. */
  readonly frostFor?: (year: number) => FrostDates | undefined;
}) {
  const planApi = useMutations<SeasonPlan>(
    "seasonPlans",
    "seasonPlans",
    seasonPlanSchema,
    propertyId,
    actorId,
  );
  const entryApi = useMutations<PlannedPlanting>(
    "plannedPlantings",
    "plannedPlantings",
    plannedPlantingSchema,
    propertyId,
    actorId,
  );
  // The conversion writes a real planting, which is a different table.
  const plantingApi = useMutations<Planting>(
    "plantings",
    "plantings",
    plantingSchema,
    propertyId,
    actorId,
  );

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [editingPlan, setEditingPlan] = useState<SeasonPlan | undefined>();
  const [planDraft, setPlanDraft] = useState<PlanDraft | undefined>();
  const [editingEntry, setEditingEntry] = useState<PlannedPlanting | undefined>();
  const [entryDraft, setEntryDraft] = useState<EntryDraft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [converting, setConverting] = useState<PlannedPlanting | undefined>();
  const [convertBed, setConvertBed] = useState("");
  /**
   * The planner, when open: which ideas it starts with (none means a blank
   * list) and the year it opens on. "Plan these" and "Plan it" on the Ideas
   * list land here through the address; "Add ideas" on a plan opens it direct.
   */
  const [planning, setPlanning] = useState<
    { readonly ideas: readonly Variety[]; readonly year?: number } | undefined
  >();
  const addressHandled = useRef(false);
  useEffect(() => {
    // The ideas arrive after the first render; the planner reads its starting
    // list once, so wait for them rather than open it empty.
    if (addressHandled.current || varieties.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("plan") !== "ideas") return;
    addressHandled.current = true;
    const one = params.get("idea");
    const ideas =
      one === null ? varieties : varieties.filter((variety) => variety.id === (one as Ulid));
    setPlanning({ ideas });
  }, [varieties]);

  const now = new Date();
  const openBeds = beds.filter((bed) => bed.active);
  const nameOf = (varietyId: Ulid) => varietyLabel(byId(varieties).get(varietyId), crops);
  const bedName = (id: Ulid | undefined) =>
    id === undefined ? undefined : byId(beds).get(id)?.name;

  /** Each plan's lines, gathered once and in window order. */
  const linesOf = new Map<Ulid, PlannedPlanting[]>();
  for (const entry of planned) {
    const list = linesOf.get(entry.seasonPlanId) ?? [];
    list.push(entry);
    linesOf.set(entry.seasonPlanId, list);
  }
  for (const list of linesOf.values()) {
    list.sort((left, right) => left.windowFrom.getTime() - right.windowFrom.getTime());
  }

  /** The beds a line can name: those in use, plus the one it already names. */
  const bedOptions = (current: string, blank: string) => [
    ...(blank === "" ? [] : [{ value: "", label: blank }]),
    ...openBeds.map((bed) => ({ value: bed.id, label: bed.name })),
    ...(current === "" || openBeds.some((bed) => bed.id === current)
      ? []
      : [{ value: current, label: `${bedName(current as Ulid) ?? "A bed"} (switched off)` }]),
  ];

  const windows = plantingWindows(planned, now, leadDays);

  /** Ideas with no live line in this plan yet — what "From ideas" would add. */
  const unplanned = (plan: SeasonPlan) => {
    const taken = new Set(
      (linesOf.get(plan.id) ?? [])
        .filter((entry) => entry.planStatus !== "abandoned")
        .map((entry) => entry.varietyId),
    );
    return varieties.filter((variety) => !taken.has(variety.id));
  };

  function reportErrors(error: CrudError, fallback: string) {
    setErrors(
      error.kind === "validation"
        ? Object.fromEntries(
            error.issues.map((issue) => [
              String(issue.path[0]),
              humanizeValidationMessage(issue.message),
            ]),
          )
        : { [fallback]: "Could not save. Check the fields and try again." },
    );
  }

  async function savePlan() {
    if (planDraft === undefined) return;
    setErrors({});

    const fields = {
      name: planDraft.name.trim(),
      year: planDraft.year.trim() === "" ? Number.NaN : Number(planDraft.year.trim()),
      notes: optionalText(planDraft.notes),
      active: planDraft.active,
    };

    const result =
      editingPlan === undefined
        ? await planApi.create(fields as never)
        : await planApi.update(editingPlan.id, fields as Partial<SeasonPlan>);

    if (!result.ok) {
      reportErrors(result.error, "name");
      return;
    }

    show({ message: editingPlan === undefined ? "Plan added" : "Plan saved", tone: "success" });
    setPlanDraft(undefined);
    setEditingPlan(undefined);
  }

  async function saveEntry() {
    if (entryDraft === undefined) return;
    setErrors({});

    const from = dateFromInput(entryDraft.windowFrom);
    const to = dateFromInput(entryDraft.windowTo);

    const fields = {
      seasonPlanId: entryDraft.seasonPlanId as Ulid,
      varietyId: entryDraft.varietyId as Ulid,
      method: entryDraft.method,
      bedId: entryDraft.bedId === "" ? undefined : (entryDraft.bedId as Ulid),
      windowFrom: from ?? new Date(Number.NaN),
      windowTo: to ?? new Date(Number.NaN),
      quantity: optionalNumber(entryDraft.quantity),
      planStatus: editingEntry?.planStatus ?? ("open" as const),
      notes: optionalText(entryDraft.notes),
    };

    const result =
      editingEntry === undefined
        ? await entryApi.create(fields as never)
        : await entryApi.update(editingEntry.id, fields as Partial<PlannedPlanting>);

    if (!result.ok) {
      reportErrors(result.error, "varietyId");
      return;
    }

    show({ message: editingEntry === undefined ? "Added to the plan" : "Plan entry saved" });
    setEntryDraft(undefined);
    setEditingEntry(undefined);
  }

  /**
   * The one tap (§5.5).
   *
   * Both writes or neither, in that order: the planting is created first, and
   * only a planting that actually saved gets recorded on the plan as what it
   * became. The other order would leave a plan pointing at an id nothing
   * answers to — and `realizedAs` is the thread that lets somebody ask, in
   * October, what the January plan actually turned into.
   *
   * The bed can be supplied here when the plan did not name one, which is the
   * ordinary case in January: you know you are starting tomatoes, not which
   * bed they end up in.
   */
  async function convert(entry: PlannedPlanting, bedId: Ulid | undefined) {
    const draft = plantingToActual(entry, new Date(), bedId);
    if (!draft.ok) {
      show({ message: draft.reason, tone: "warning" });
      return;
    }

    const created = await plantingApi.create(draft.draft as never);
    if (!created.ok) {
      show({ message: "Could not record that planting", tone: "danger" });
      return;
    }

    const closed = await entryApi.update(entry.id, {
      planStatus: "realized",
      realizedAs: created.value.id,
      realizedAt: created.value.plantedOn ?? created.value.indoorStartedOn ?? new Date(),
    } as Partial<PlannedPlanting>);

    if (!closed.ok) {
      // The planting is real and the plan is not closed out. Say so plainly
      // rather than silently leaving the window still raising notifications.
      show({
        message: `${nameOf(entry.varietyId)} is planted, but the plan entry could not be closed out — it will keep raising its window until it is.`,
        tone: "warning",
      });
      return;
    }

    setConverting(undefined);
    setConvertBed("");
    show({
      message:
        draft.draft.status === "started"
          ? `${nameOf(entry.varietyId)} started indoors — its transplant date is on the calendar`
          : `${nameOf(entry.varietyId)} planted in ${bedName(draft.draft.bedId) ?? "the bed"}`,
      tone: "success",
    });
  }

  /** Give up on a plan entry without pretending it happened. */
  async function abandon(entry: PlannedPlanting) {
    const result = await entryApi.update(entry.id, {
      planStatus: "abandoned",
      abandonedReason: "Not planted this season",
    } as Partial<PlannedPlanting>);

    if (!result.ok) {
      show({ message: "Could not close that out", tone: "danger" });
      return;
    }

    show({
      message: `${nameOf(entry.varietyId)} marked as not planted`,
      action: {
        label: "Undo",
        onAct: () =>
          void entryApi.update(entry.id, {
            planStatus: "open",
            abandonedReason: undefined,
          } as Partial<PlannedPlanting>),
      },
    });
  }

  /**
   * Deleting a plan is **cascade** over its entries, listed in the dialog.
   *
   * A planned planting is a line of that plan and means nothing outside it.
   * The plantings it already turned into are untouched — those are records of
   * ground, not of intentions, and they stop pointing back at a plan that no
   * longer exists without losing anything about what is growing.
   */
  async function removePlan(plan: SeasonPlan) {
    const entries = linesOf.get(plan.id) ?? [];
    const realized = entries.filter((entry) => entry.planStatus === "realized").length;

    const confirmed = await confirmDelete({
      tier: "typed",
      recordName: plan.name,
      entity: "season plan",
      dependents: entries.map((entry) => ({
        entity: "Planned planting",
        label: `${METHOD_LABEL[entry.method]} ${nameOf(entry.varietyId)}`,
        effect: "deleted" as const,
      })),
      consequence:
        realized === 0
          ? "The plan and every line of it go. Nothing that is in the ground is touched."
          : `The plan and every line of it go. The ${realized} planting${realized === 1 ? "" : "s"} already made from it stay exactly as they are.`,
      action: "Delete",
    });
    if (!confirmed) return;

    const result = await planApi.remove(plan.id, "Season plan removed");
    if (!result.ok) {
      show({ message: `Could not delete ${plan.name}`, tone: "danger" });
      return;
    }

    // Together: each line is a local write, and none waits on another.
    await Promise.all(
      entries.map((entry) => entryApi.remove(entry.id, `Plan ${plan.name} deleted`)),
    );

    show({
      message: `${plan.name} deleted`,
      action: {
        label: "Undo",
        onAct: () => {
          void (async () => {
            await planApi.restoreRecord(plan.id);
            await Promise.all(entries.map((entry) => entryApi.restoreRecord(entry.id)));
          })();
        },
      },
    });
  }

  /** One line of a plan. Standard tier — nothing hangs off it. */
  async function removeEntry(entry: PlannedPlanting) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${METHOD_LABEL[entry.method]} ${nameOf(entry.varietyId)}`,
      entity: "plan entry",
      dependents: [],
      consequence:
        entry.planStatus === "realized"
          ? "The planting it became stays where it is; only the plan line goes."
          : "Nothing else points at it.",
      action: "Delete",
    });
    if (!confirmed) return;

    const result = await entryApi.remove(entry.id, "Removed from the plan");
    if (!result.ok) {
      show({ message: "Could not delete that line", tone: "danger" });
      return;
    }

    show({
      message: "Removed from the plan",
      action: { label: "Undo", onAct: () => void entryApi.restoreRecord(entry.id) },
    });
  }

  function startCreatePlan() {
    setEditingPlan(undefined);
    setPlanDraft({
      name: `${new Date().getFullYear()} garden`,
      year: String(new Date().getFullYear()),
      notes: "",
      active: true,
    });
    setErrors({});
  }

  function startEditPlan(plan: SeasonPlan) {
    setEditingPlan(plan);
    setPlanDraft({
      name: plan.name,
      year: String(plan.year),
      notes: plan.notes ?? "",
      active: plan.active,
    });
    setErrors({});
  }

  function startCreateEntry(plan: SeasonPlan) {
    setEditingEntry(undefined);
    setEntryDraft({
      seasonPlanId: plan.id,
      varietyId: "",
      method: "direct_sow",
      bedId: "",
      windowFrom: todayInput(),
      windowTo: "",
      quantity: "",
      notes: "",
      windowFromFrost: true,
    });
    setErrors({});
  }

  function startEditEntry(row: PlannedPlanting) {
    setEditingEntry(row);
    setEntryDraft({
      seasonPlanId: row.seasonPlanId,
      varietyId: row.varietyId,
      method: row.method,
      bedId: row.bedId ?? "",
      windowFrom: dateInputValue(row.windowFrom),
      windowTo: dateInputValue(row.windowTo),
      quantity: row.quantity === undefined ? "" : String(row.quantity),
      notes: row.notes ?? "",
      // An existing entry keeps the window it was saved with until somebody
      // changes the variety or method on purpose.
      windowFromFrost: false,
    });
    setErrors({});
  }

  /** The plan's year, for the entry being written. */
  const entryYear = (seasonPlanId: string) =>
    plans.find((plan) => plan.id === seasonPlanId)?.year ?? new Date().getFullYear();

  /**
   * The draft with its window worked out from the frost dates, when it is
   * still the frost's to set. Called on every variety or method change.
   */
  function withFrostWindow(draft: EntryDraft): EntryDraft {
    if (!draft.windowFromFrost || draft.varietyId === "") return draft;
    const window = plantingWindow(
      varietyFacts(draft.varietyId as Ulid, varieties, crops),
      frostFor?.(entryYear(draft.seasonPlanId)),
      draft.method,
    );
    if (window === undefined) return draft;
    return {
      ...draft,
      windowFrom: dateInputValue(window.from),
      windowTo: dateInputValue(window.to),
    };
  }

  /** The whole year for the variety in the form: what it needs, when, and who with. */
  function scheduleFor(draft: EntryDraft): { line?: string; neighbors?: string } {
    if (draft.varietyId === "") return {};
    const facts = varietyFacts(draft.varietyId as Ulid, varieties, crops);
    const frost = frostFor?.(entryYear(draft.seasonPlanId));
    const steps = plantingSchedule(facts, frost, draft.method)
      .filter((step) => step.kind !== "fall_sow" || draft.method === "direct_sow")
      .map((step) =>
        step.from.getTime() === step.to.getTime()
          ? `${MILESTONE_LABELS[step.kind]} ${formatDate(step.from)}`
          : `${MILESTONE_LABELS[step.kind]} ${formatDate(step.from)} – ${formatDate(step.to)}`,
      );
    const variety = byId(varieties).get(draft.varietyId as Ulid);
    const crop = variety === undefined ? undefined : byId(crops).get(variety.cropId);
    const pairs = crop === undefined ? undefined : companionsOf(crop.name);
    const neighbors =
      pairs === undefined || pairs.good.length + pairs.bad.length === 0
        ? undefined
        : [
            pairs.good.length === 0
              ? undefined
              : `Good beside ${pairs.good.map((pairing) => pairing.with.toLowerCase()).join(", ")}`,
            pairs.bad.length === 0
              ? undefined
              : `keep away from ${pairs.bad.map((pairing) => pairing.with.toLowerCase()).join(", ")}`,
          ]
            .filter(Boolean)
            .join("; ");
    // How much bed it needs, for a count somebody has typed.
    const count = optionalNumber(draft.quantity);
    const space =
      count === undefined || facts?.spacingInches === undefined
        ? undefined
        : `${count} at ${facts.spacingInches}" apart need about ${Math.ceil(areaNeeded(count, facts.spacingInches))} sq ft.`;
    return {
      ...(steps.length === 0 ? {} : { line: steps.join(" · ") }),
      ...(neighbors === undefined && space === undefined
        ? {}
        : {
            neighbors: [neighbors === undefined ? undefined : `${neighbors}.`, space]
              .filter(Boolean)
              .join(" "),
          }),
    };
  }

  function startConvert(entry: PlannedPlanting) {
    setConverting(entry);
    setConvertBed(entry.bedId ?? openBeds[0]?.id ?? "");
  }

  function closeEntry() {
    setEntryDraft(undefined);
    setEditingEntry(undefined);
  }

  if (loading) return <RecordsWait label="Loading the season plan…" />;

  const plantIt = (entry: PlannedPlanting) => (
    <RowAction
      label={`${entry.method === "indoor_start" ? "Start" : "Plant"} ${nameOf(entry.varietyId)}`}
      onClick={() => startConvert(entry)}
    >
      {entry.method === "indoor_start" ? "Start it" : "Plant it"}
    </RowAction>
  );

  return (
    <div className="flex flex-col gap-density">
      {/* The way in for most people: say what you want, and let it plan. */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-density border border-rule bg-panel p-density">
        <div className="flex min-w-0 flex-col">
          <span className="font-medium text-ink">Plan what to grow</span>
          <span className="text-sm text-muted">
            Say what you want for the next few seasons — it works out when to start, sow and plant,
            which bed, and when to pick.
          </span>
        </div>
        <Button variant="primary" onClick={() => setPlanning({ ideas: [] })}>
          Plan my garden
        </Button>
      </div>
      {planning !== undefined ? (
        <GardenPlanner
          varieties={varieties}
          crops={crops}
          beds={beds}
          plantings={plantings}
          plans={plans}
          planned={planned}
          frostFor={frostFor ?? (() => undefined)}
          propertyId={propertyId}
          actorId={actorId}
          onClose={() => setPlanning(undefined)}
          startWith={planning.ideas}
          {...(planning.year === undefined ? {} : { startYear: planning.year })}
        />
      ) : null}
      {/*
        What the plan says is due inside the lead time. These are the only
        things the garden emails about — the seed catalog stays quiet — so
        they lead, as rows with the one tap that closes them.
      */}
      {windows.length === 0 ? null : (
        <Section title="Windows opening">
          <RowList label="Planting windows opening">
            {windows.map((window) => {
              const entry = window.planned;
              return (
                <LandRow
                  key={entry.id}
                  title={`${METHOD_LABEL[entry.method]} ${nameOf(entry.varietyId)}`}
                  openLabel={`Edit ${METHOD_LABEL[entry.method]} ${nameOf(entry.varietyId)}`}
                  line={[
                    window.open
                      ? `open through ${formatDate(entry.windowTo)}`
                      : `opens ${formatDate(window.opensOn)}`,
                    bedName(entry.bedId) ?? "no bed picked",
                    entry.quantity === undefined ? undefined : `${entry.quantity} planned`,
                  ]
                    .filter((part) => part !== undefined)
                    .join(" · ")}
                  chip={
                    window.closingSoon
                      ? { tone: "danger", label: "Closing" }
                      : window.open
                        ? { tone: "action", label: "Open" }
                        : undefined
                  }
                  onOpen={() => startEditEntry(entry)}
                  action={plantIt(entry)}
                />
              );
            })}
          </RowList>
        </Section>
      )}

      <Section
        title="Season plans"
        actions={
          plans.length === 0 ? undefined : <AddAction label="Add plan" onClick={startCreatePlan} />
        }
      >
        {plans.length === 0 ? (
          <EmptyState
            title="No season plan yet"
            detail="A plan turns what you want to grow into a set of dates. It is also the only thing the garden emails about."
            action={<Button onClick={startCreatePlan}>Start an empty one</Button>}
          />
        ) : (
          <div className="flex flex-col gap-density">
            {[...plans]
              .sort((left, right) => right.year - left.year || left.name.localeCompare(right.name))
              .map((plan) => {
                const entries = linesOf.get(plan.id) ?? [];
                const open = entries.filter((entry) => entry.planStatus === "open").length;

                return (
                  <section key={plan.id} aria-label={plan.name} className="flex flex-col gap-2">
                    <div className="flex min-h-target flex-wrap items-center justify-between gap-x-2">
                      <h3 className="flex min-w-0 items-baseline gap-2 text-sm font-semibold text-ink">
                        <span className="truncate">
                          {plan.name} · {plan.year}
                        </span>
                        <span className="shrink-0 font-normal text-muted">
                          {plan.active ? `${open} still to plant` : "switched off"}
                        </span>
                      </h3>
                      <span className="flex items-center">
                        <RowAction
                          label={`Add to ${plan.name}`}
                          onClick={() => {
                            if (varieties.length > 0) startCreateEntry(plan);
                            else
                              show({
                                message: "Add something to grow under Garden → Seeds first.",
                                tone: "warning",
                              });
                          }}
                        >
                          <PlusIcon />
                          Add
                        </RowAction>
                        {unplanned(plan).length === 0 ? null : (
                          <RowAction
                            label={`Plan ideas into ${plan.name}`}
                            onClick={() => setPlanning({ ideas: unplanned(plan), year: plan.year })}
                          >
                            From ideas
                          </RowAction>
                        )}
                        <RowAction label={`Edit ${plan.name}`} onClick={() => startEditPlan(plan)}>
                          Edit
                        </RowAction>
                      </span>
                    </div>
                    {plan.notes === undefined ? null : (
                      <p className="text-sm text-muted">{plan.notes}</p>
                    )}
                    {entries.length === 0 ? (
                      <p className="text-sm text-muted">Nothing planned under this yet.</p>
                    ) : (
                      <RowList label={`${plan.name} — planned plantings`}>
                        {entries.map((row) => (
                          <LandRow
                            key={row.id}
                            title={`${METHOD_LABEL[row.method]} ${nameOf(row.varietyId)}`}
                            openLabel={`Edit ${METHOD_LABEL[row.method]} ${nameOf(row.varietyId)}`}
                            line={[
                              `${formatDate(row.windowFrom)} – ${formatDate(row.windowTo)}`,
                              bedName(row.bedId) ?? "bed not decided",
                              row.quantity === undefined ? undefined : `${row.quantity} planned`,
                            ]
                              .filter((part) => part !== undefined)
                              .join(" · ")}
                            chip={
                              row.planStatus === "realized"
                                ? { tone: "calm", label: "Planted" }
                                : row.planStatus === "abandoned"
                                  ? { tone: "neutral", label: "Not planted" }
                                  : undefined
                            }
                            quiet={row.planStatus !== "open"}
                            onOpen={() => startEditEntry(row)}
                            action={
                              <span className="flex items-center">
                                <RowAction
                                  label={`Edit ${METHOD_LABEL[row.method]} ${nameOf(row.varietyId)}`}
                                  onClick={() => startEditEntry(row)}
                                >
                                  Edit
                                </RowAction>
                                {row.planStatus === "open" ? plantIt(row) : null}
                              </span>
                            }
                          />
                        ))}
                      </RowList>
                    )}
                  </section>
                );
              })}
          </div>
        )}
      </Section>

      {converting === undefined ? null : (
        <Modal
          title={`${converting.method === "indoor_start" ? "Start" : "Plant"} ${nameOf(converting.varietyId)}`}
          description="Variety, method and quantity come across from the plan."
          onClose={() => setConverting(undefined)}
          footer={
            <>
              <Button
                variant="primary"
                // A tray started indoors needs no bed yet.
                disabled={convertBed === "" && converting.method !== "indoor_start"}
                why={"Pick a bed"}
                onClick={() =>
                  void convert(converting, convertBed === "" ? undefined : (convertBed as Ulid))
                }
              >
                {converting.method === "indoor_start"
                  ? "Record it as started"
                  : "Record it as planted"}
              </Button>
              <Button onClick={() => setConverting(undefined)}>Cancel</Button>
            </>
          }
        >
          <div className="flex flex-col gap-density">
            {converting.method === "indoor_start" ? (
              <p className="text-sm text-muted">
                It starts on the windowsill — the bed is chosen when it goes out.
              </p>
            ) : openBeds.length === 0 ? (
              <Callout tone="danger" title="No beds to plant in">
                Add a bed first — a planting has to name the ground it is in.
              </Callout>
            ) : (
              <Select
                label="Bed"
                required
                hint={
                  converting.bedId === undefined
                    ? "The plan did not name one."
                    : "The plan's bed, unless it has changed."
                }
                options={openBeds.map((bed) => ({ value: bed.id, label: bed.name }))}
                value={convertBed}
                onChange={(event) => setConvertBed(event.target.value)}
              />
            )}
          </div>
        </Modal>
      )}

      {planDraft === undefined ? null : (
        <Modal
          key={editingPlan?.id ?? "new-plan"}
          placement="side"
          title={editingPlan === undefined ? "New season plan" : `Edit ${editingPlan.name}`}
          onClose={() => setPlanDraft(undefined)}
          footer={
            <>
              <Button variant="primary" onClick={() => void savePlan()}>
                {editingPlan === undefined ? "Add plan" : "Save changes"}
              </Button>
              <Button onClick={() => setPlanDraft(undefined)}>Cancel</Button>
              {editingPlan === undefined ? null : (
                <Button
                  variant="danger"
                  className="ml-auto"
                  onClick={() => {
                    const plan = editingPlan;
                    setPlanDraft(undefined);
                    setEditingPlan(undefined);
                    void removePlan(plan);
                  }}
                >
                  Delete
                </Button>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-density">
            <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">
              <TextInput
                label="Name"
                required
                placeholder="Fall brassicas"
                value={planDraft.name}
                error={errors["name"]}
                onChange={(event) => setPlanDraft({ ...planDraft, name: event.target.value })}
              />
              <TextInput
                label="Year"
                type="number"
                inputMode="numeric"
                min={1900}
                max={2100}
                step={1}
                numeric
                required
                value={planDraft.year}
                error={errors["year"]}
                onChange={(event) => setPlanDraft({ ...planDraft, year: event.target.value })}
              />
            </div>
            <Checkbox
              label="Still current"
              hint="Untick last year's. It keeps every line."
              checked={planDraft.active}
              onChange={(event) => setPlanDraft({ ...planDraft, active: event.target.checked })}
            />
            <TextArea
              label="Notes"
              rows={3}
              value={planDraft.notes}
              error={errors["notes"]}
              onChange={(event) => setPlanDraft({ ...planDraft, notes: event.target.value })}
            />
          </div>
        </Modal>
      )}

      {entryDraft === undefined ? null : (
        <Modal
          key={editingEntry?.id ?? "new-entry"}
          placement="side"
          title={editingEntry === undefined ? "Add to the plan" : "Edit plan entry"}
          description="A window is a fortnight, not a date — the notification speaks from it."
          onClose={closeEntry}
          footer={
            <>
              <Button variant="primary" onClick={() => void saveEntry()}>
                {editingEntry === undefined ? "Add to plan" : "Save changes"}
              </Button>
              <Button onClick={closeEntry}>Cancel</Button>
              {editingEntry === undefined ? null : (
                <>
                  {/* Giving up on an open line lives here, beside delete: it
                      closes the line out without pretending it happened. */}
                  {editingEntry.planStatus !== "open" ? null : (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        const entry = editingEntry;
                        closeEntry();
                        void abandon(entry);
                      }}
                    >
                      Not this year
                    </Button>
                  )}
                  <Button
                    variant="danger"
                    className="ml-auto"
                    onClick={() => {
                      const entry = editingEntry;
                      closeEntry();
                      void removeEntry(entry);
                    }}
                  >
                    Delete
                  </Button>
                </>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-density">
            {(() => {
              const { line, neighbors } = scheduleFor(entryDraft);
              if (line === undefined && neighbors === undefined) return null;
              return (
                <div className="flex flex-col gap-1 rounded-density bg-raised px-3 py-2 text-sm">
                  {line === undefined ? null : <p className="text-ink">{line}</p>}
                  {neighbors === undefined ? null : <p className="text-muted">{neighbors}</p>}
                </div>
              );
            })()}
            <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">
              <Select
                label="Plant"
                required
                options={[
                  { value: "", label: "Pick one" },
                  ...[...varieties]
                    .map((variety) => ({
                      value: variety.id,
                      label: varietyLabel(variety, crops),
                    }))
                    .sort((left, right) => left.label.localeCompare(right.label)),
                ]}
                value={entryDraft.varietyId}
                error={errors["varietyId"]}
                onChange={(event) =>
                  setEntryDraft(
                    withFrostWindow({
                      ...entryDraft,
                      varietyId: event.target.value,
                      windowFromFrost: entryDraft.windowFromFrost || editingEntry === undefined,
                    }),
                  )
                }
              />
              <Select
                label="Method"
                options={METHOD_OPTIONS}
                value={entryDraft.method}
                error={errors["method"]}
                onChange={(event) =>
                  setEntryDraft(
                    withFrostWindow({
                      ...entryDraft,
                      method: event.target.value as PlantingMethod,
                      windowFromFrost: true,
                    }),
                  )
                }
              />
              <TextInput
                label="Window opens"
                type="date"
                required
                hint={
                  entryDraft.windowFromFrost && scheduleFor(entryDraft).line !== undefined
                    ? "Worked out from your frost dates."
                    : undefined
                }
                value={entryDraft.windowFrom}
                error={errors["windowFrom"]}
                onChange={(event) =>
                  setEntryDraft({
                    ...entryDraft,
                    windowFrom: event.target.value,
                    windowFromFrost: false,
                  })
                }
              />
              <TextInput
                label="Window closes"
                type="date"
                required
                value={entryDraft.windowTo}
                error={errors["windowTo"]}
                onChange={(event) =>
                  setEntryDraft({
                    ...entryDraft,
                    windowTo: event.target.value,
                    windowFromFrost: false,
                  })
                }
              />
              <Select
                label="Bed"
                hint="Optional — it can be chosen when you plant."
                options={bedOptions(entryDraft.bedId, "Not decided")}
                value={entryDraft.bedId}
                error={errors["bedId"]}
                onChange={(event) => setEntryDraft({ ...entryDraft, bedId: event.target.value })}
              />
              <TextInput
                label="How many"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                numeric
                value={entryDraft.quantity}
                error={errors["quantity"]}
                onChange={(event) => setEntryDraft({ ...entryDraft, quantity: event.target.value })}
              />
            </div>

            <TextArea
              label="Notes"
              rows={3}
              value={entryDraft.notes}
              error={errors["notes"]}
              onChange={(event) => setEntryDraft({ ...entryDraft, notes: event.target.value })}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
