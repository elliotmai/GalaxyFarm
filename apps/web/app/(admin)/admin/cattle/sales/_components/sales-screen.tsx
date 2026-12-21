"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { Trash } from "@phosphor-icons/react/dist/ssr";

import { useId, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  AnimalRow,
  Button,
  Callout,
  EmptyState,
  Modal,
  optionLabel,
  PageBody,
  Pill,
  PlusIcon,
  Section,
  Select,
  StatRow,
  Tabs,
  TextInput,
  Tile,
  useConfirmDelete,
  useToast,
  faceOf,
} from "@galaxy-farm/ui";
import {
  animalSchema,
  formatMoney,
  fromDollars,
  ownershipChangeSchema,
  type Animal,
  type Contact,
  type Money,
  type OwnershipChange,
  type Ulid,
} from "@galaxy-farm/core";
import {
  acquisitionRecordSchema,
  animalProfitAndLoss,
  deliveryRefusal,
  dressingPercentage,
  herdRollup,
  holdingLabel,
  holdingPeriod,
  netSaleProceeds,
  processingRecordSchema,
  saleRecordSchema,
  TRANSACTION_TYPES,
  type AcquisitionRecord,
  type HealthRecord,
  type ProcessingRecord,
  type SaleRecord,
  type TransactionType,
} from "@galaxy-farm/module-cattle";

import {
  facts,
  Row,
  Rows,
  ScreenHeader,
} from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { animalHref } from "@/lib/animal-slug";
import { planSaleUndo } from "@/lib/cattle-sale";
import { useMutations } from "@/lib/local/mutations";
import { SaleFields } from "./sale-fields";
import { useSaleForm } from "./use-sale-form";
import { useRecords } from "@/lib/local/use-records";
import { todayInput } from "@/lib/date-input";

import { useAnimalLabel } from "@/lib/local/use-animal-label";
/**
 * What animals cost, what they brought, and what is left (spec §5.2).
 *
 * Two things this screen refuses to do quietly.
 *
 * It will not sell an animal that is under withdrawal without saying so. The
 * clearance date is computed from the treatment (§5.2's hard flag), and a
 * screen that let somebody record a sale over the top of it would make the
 * flag decorative.
 *
 * And it marks a per-animal profit **incomplete** when a cost line has no
 * figure behind it. A home-raised calf with no feed allocation yet shows a
 * flattering number that is arithmetically right and practically misleading,
 * and the honest thing is to say which ones those are rather than to present
 * a herd total that quietly includes them.
 */

function formatDate(value: Date | undefined): string {
  return value === undefined
    ? "—"
    : value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

function money(value: Money | undefined): string {
  return value === undefined ? "—" : formatMoney(value);
}

function lb(value: number | undefined): string {
  return value === undefined ? "—" : `${Math.round(value)} lb`;
}

const TABS = [
  { id: "pl", label: "Profit and loss" },
  { id: "sales", label: "Sales" },
  { id: "acquisitions", label: "Acquisitions" },
  { id: "processing", label: "Processing" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** What the header's one button records, on each tab. */
const ADD_LABEL: Record<TabId, string> = {
  pl: "Record sale",
  sales: "Record sale",
  acquisitions: "Record acquisition",
  processing: "Record delivery",
};

export function SalesScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const label = useAnimalLabel(propertyId);
  const query = { propertyId };
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: sales } = useRecords<SaleRecord>("saleRecords", query);
  const { records: acquisitions } = useRecords<AcquisitionRecord>("acquisitionRecords", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: processing } = useRecords<ProcessingRecord>("processingRecords", query);

  const [tab, setTab] = useState<TabId>("pl");
  /** Whether the current tab's form panel is open. */
  const [adding, setAdding] = useState(false);

  // Every animal on the place, for reading a record back. One Animal model
  // serves every species (§2), so a row written before an animal changed hands
  // still finds its name here whatever it is.
  const byId = useMemo(() => new Map(animals.map((a) => [a.id, a])), [animals]);

  // What the pickers below offer. This is a cattle screen, and an unfiltered
  // list puts the hens and the dogs in the dropdown that books a steer to the
  // processor — the same rule the breeding and calving pickers already keep.
  const cattle = useMemo(() => animals.filter((a) => a.species === "cattle"), [animals]);

  // Every animal that has a figure of any kind against it. An animal with
  // nothing recorded has no P&L worth a row — it would read as a clean zero.
  const rows = useMemo(() => {
    const touched = new Set([
      ...sales.map((s) => s.animalId),
      ...acquisitions.map((a) => a.animalId),
      ...health.filter((h) => h.cost !== undefined).map((h) => h.animalId),
      ...processing.map((p) => p.animalId),
    ]);

    return [...touched]
      .map((animalId) => animalProfitAndLoss({ animalId, acquisitions, sales, health, processing }))
      .sort((left, right) => right.net.cents - left.net.cents);
  }, [sales, acquisitions, health, processing]);

  const rollup = herdRollup(rows);
  const incomplete = rollup.animals - rollup.completeAnimals;

  function startAdd() {
    // From the P&L the commonest thing to record is a sale, so the button
    // goes there rather than being missing.
    if (tab === "pl") setTab("sales");
    setAdding(true);
  }

  const shared = {
    cattle,
    byId,
    propertyId,
    actorId,
    open: adding,
    onClose: () => setAdding(false),
  };

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <ScreenHeader
          title="Sales and finance"
          facts={facts(
            `${rollup.animals} with a cost entered`,
            rollup.animals > 0 && `net ${money(rollup.net)}`,
            incomplete > 0 && `${incomplete} incomplete`,
          )}
          action={
            <span className="block">
              <Button variant="primary" aria-haspopup="dialog" onClick={startAdd}>
                <PlusIcon />
                {ADD_LABEL[tab]}
              </Button>
            </span>
          }
        />

        <Tabs
          tabs={TABS}
          label="Cattle finance"
          activeTab={tab}
          onTabChange={(id) => {
            setTab(id as TabId);
            setAdding(false);
          }}
        >
          {(active) =>
            active === "pl" ? (
              <div className="flex flex-col gap-density">
                {rows.length === 0 ? null : (
                  <StatRow>
                    <Tile
                      label="Net"
                      value={money(rollup.net)}
                      tone={rollup.net.cents >= 0 ? "calm" : "danger"}
                      emphasis
                      hint={
                        incomplete === 0
                          ? "Every figure complete"
                          : `${incomplete} missing an input`
                      }
                    />
                    <Tile label="Revenue" value={money(rollup.totalRevenue)} />
                    <Tile label="Cost" value={money(rollup.totalCost)} />
                  </StatRow>
                )}

                <Section
                  title="Per animal"
                  description="A figure marked incomplete is missing a cost line — usually feed, which is apportioned in §5.3."
                >
                  {rows.length === 0 ? (
                    <EmptyState
                      title="Nothing costed yet"
                      detail="Record an acquisition or a sale and the picture builds from what is logged."
                    />
                  ) : (
                    <Rows label="Profit and loss by animal">
                      {rows.map((row) => {
                        const animal = byId.get(row.animalId);
                        return (
                          <Row
                            key={row.animalId}
                            face={faceOf(
                              animal,
                              animal === undefined ? "Unknown animal" : label(animal),
                            )}
                            title={animal === undefined ? "Unknown animal" : label(animal)}
                            href={animal === undefined ? undefined : animalHref(animal)}
                            line={facts(
                              `${money(row.totalRevenue)} in`,
                              `${money(row.totalCost)} out`,
                              row.acquisitionCost.cents > 0 &&
                                `bought ${money(row.acquisitionCost)}`,
                              row.healthCost.cents > 0 && `health ${money(row.healthCost)}`,
                              row.feedCost.cents > 0 && `feed ${money(row.feedCost)}`,
                            )}
                            chip={
                              <span className="flex items-center gap-2">
                                {row.complete ? null : (
                                  <Pill tone="action" dot>
                                    Incomplete
                                  </Pill>
                                )}
                                <span
                                  className={`gf-numeric font-semibold ${row.net.cents >= 0 ? "text-ink" : "text-danger"}`}
                                >
                                  {money(row.net)}
                                </span>
                              </span>
                            }
                          />
                        );
                      })}
                    </Rows>
                  )}
                </Section>
              </div>
            ) : active === "sales" ? (
              <SalesTab
                {...shared}
                sales={sales}
                acquisitions={acquisitions}
                health={health}
                animals={animals}
                contacts={contacts}
              />
            ) : active === "acquisitions" ? (
              <AcquisitionsTab {...shared} acquisitions={acquisitions} />
            ) : (
              <ProcessingTab {...shared} processing={processing} health={health} />
            )
          }
        </Tabs>
      </div>
    </PageBody>
  );
}

/** What every tab's form panel is handed. */
interface PanelProps {
  /** The herd, already narrowed to cattle — never the whole menagerie. */
  readonly cattle: readonly Animal[];
  readonly byId: ReadonlyMap<Ulid, Animal>;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly open: boolean;
  readonly onClose: () => void;
}

function DeleteButton({
  label,
  onClick,
}: {
  readonly label: string;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex min-h-target min-w-target items-center justify-center rounded-full text-muted hover:bg-raised hover:text-danger focus-visible:outline-2 focus-visible:outline-action"
    >
      <Trash aria-hidden size={18} weight="regular" />
    </button>
  );
}

/**
 * A form panel's footer: the submit, which names the form so Enter in a field
 * and the button are the same submit, and a way out. The panel stays open
 * after a save with the animal still chosen — a load going to the sale barn
 * is several rows in a row.
 */
function PanelFooter({
  formId,
  busy,
  disabled,
  why,
  label,
  onClose,
}: {
  readonly formId: string;
  readonly busy: boolean;
  readonly disabled?: boolean;
  /** Said beside the button while it is off. */
  readonly why?: string | undefined;
  readonly label: string;
  readonly onClose: () => void;
}) {
  return (
    <>
      <Button
        variant="primary"
        type="submit"
        form={formId}
        busy={busy}
        disabled={disabled}
        why={why}
      >
        {label}
      </Button>
      <Button onClick={onClose}>Done</Button>
    </>
  );
}

function SalesTab({
  sales,
  acquisitions,
  health,
  byId,
  animals,
  contacts,
  propertyId,
  actorId,
  open,
  onClose,
}: Omit<PanelProps, "cattle"> & {
  readonly sales: readonly SaleRecord[];
  /** When each was bought, for how long she was held (Q10). */
  readonly acquisitions: readonly AcquisitionRecord[];
  readonly health: readonly HealthRecord[];
  /** Every animal on the place: a buyer's herd is checked against all of them. */
  readonly animals: readonly Animal[];
  readonly contacts: readonly Contact[];
}) {
  const label = useAnimalLabel(propertyId);
  const formId = useId();
  const api = useMutations<SaleRecord>(
    "saleRecords",
    "saleRecords",
    saleRecordSchema,
    propertyId,
    actorId,
  );
  const { records: ownershipChanges } = useRecords<OwnershipChange>("ownershipChanges", {
    propertyId,
  });
  const moveApi = useMutations<OwnershipChange>(
    "ownershipChanges",
    "ownershipChanges",
    ownershipChangeSchema,
    propertyId,
    actorId,
  );
  const animalApi = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  // One sale is recorded in one go: the sale, her status and her new owner.
  // The form closes once it has landed, as the Log's sale step does.
  const form = useSaleForm({
    propertyId,
    actorId,
    animals,
    sales,
    health,
    contacts,
    onSaved: ({ headline, detail }) => {
      show({ message: `${headline}. ${detail}`, tone: "success" });
      onClose();
    },
  });

  async function remove(record: SaleRecord) {
    const animal = byId.get(record.animalId);
    // Worked out before the dialog, so the dialog can say what will happen to her.
    const plan = planSaleUndo({ sale: record, animal, moves: ownershipChanges });
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: `${money(record.price)} for ${animal === undefined ? "an animal" : label(animal)} on ${formatDate(record.date)}`,
      entity: "sale",
      dependents: [
        { entity: "Profit and loss", label: "for this animal", effect: "deleted" as const },
        ...(plan.retire === undefined
          ? []
          : [{ entity: "Change of owner", label: "to the buyer", effect: "deleted" as const }]),
        ...(plan.animal === undefined
          ? []
          : [
              {
                entity: "Her status and owner",
                label: `put back to ${plan.animal.status}, ours`,
                effect: "detached" as const,
              },
            ]),
      ],
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(record.id, "Removed from the sales log");
    if (plan.retire !== undefined) await moveApi.remove(plan.retire.id, "Sale deleted");
    if (plan.animal !== undefined && animal !== undefined) {
      await animalApi.update(animal.id, plan.animal);
    }
    if (plan.leftAlone !== undefined) {
      show({ message: `Sale deleted. ${plan.leftAlone}`, tone: "warning" });
      return;
    }
    show({ message: "Sale deleted", tone: "danger" });
  }

  return (
    <>
      {sales.length === 0 ? (
        <EmptyState title="Nothing sold yet" />
      ) : (
        <ul aria-label="Sales" className="flex flex-col gap-2">
          {[...sales]
            .sort((a, b) => b.date.getTime() - a.date.getTime())
            .map((record) => {
              const animal = byId.get(record.animalId);
              const name = animal === undefined ? "Unknown animal" : label(animal);
              const buyer = contacts.find((contact) => contact.id === record.counterpartyId);
              // How long she was held, from purchase or birth (Q10): the
              // dates the tax preparer asks for, shown as a span.
              const held =
                animal === undefined
                  ? undefined
                  : holdingPeriod({
                      animal,
                      acquiredOn: acquisitions.find((entry) => entry.animalId === animal.id)?.date,
                      soldOn: record.date,
                    });
              return (
                <li
                  key={record.id}
                  className="rounded-density border border-rule bg-panel p-density"
                >
                  <AnimalRow
                    face={faceOf(animal, name)}
                    title={name}
                    owner={buyer?.name}
                    sub={
                      <span className="flex flex-col">
                        <span>
                          {facts(
                            formatDate(record.date),
                            record.type.replace(/_/g, " "),
                            `price ${money(record.price)}`,
                            held === undefined ? undefined : holdingLabel(held),
                          )}
                        </span>
                        {record.notes === undefined ? null : (
                          <span className="text-sm text-muted">{record.notes}</span>
                        )}
                      </span>
                    }
                    // The number that actually landed, after the barn took its cut.
                    chip={<Figure>{money(netSaleProceeds(record))}</Figure>}
                    action={
                      <DeleteButton
                        label={`Delete sale of ${name} on ${formatDate(record.date)}`}
                        onClick={() => void remove(record)}
                      />
                    }
                  />
                </li>
              );
            })}
        </ul>
      )}

      {!open ? null : (
        <Modal
          placement="side"
          title="Record a sale"
          onClose={onClose}
          footer={
            <PanelFooter
              formId={formId}
              busy={form.busy}
              disabled={form.blocked}
              why={
                form.override
                  ? "Give the reason for selling under withdrawal"
                  : "Still under withdrawal. Tick Sell it anyway and give a reason."
              }
              label={
                form.transfer
                  ? "Record transfer"
                  : form.clear || !form.override
                    ? "Record sale"
                    : "Record sale under override"
              }
              onClose={onClose}
            />
          }
        >
          <form
            id={formId}
            onSubmit={(event) => {
              event.preventDefault();
              void form.submit();
            }}
            className="flex flex-col gap-density"
          >
            <SaleFields form={form} />

            {form.error === undefined ? null : (
              <p role="alert" className="text-sm text-danger">
                {form.error}
              </p>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}

/** The figure a money row is about, in the numeric face so a column lines up. */
function Figure({ children }: { readonly children: ReactNode }) {
  return <span className="gf-numeric font-semibold text-ink">{children}</span>;
}

function AcquisitionsTab({
  cattle,
  acquisitions,
  byId,
  propertyId,
  actorId,
  open,
  onClose,
}: PanelProps & {
  readonly acquisitions: readonly AcquisitionRecord[];
}) {
  const label = useAnimalLabel(propertyId);
  const formId = useId();
  const api = useMutations<AcquisitionRecord>(
    "acquisitionRecords",
    "acquisitionRecords",
    acquisitionRecordSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [animalId, setAnimalId] = useState("");
  const [price, setPrice] = useState("");
  const [type, setType] = useState<TransactionType>("private");
  const [date, setDate] = useState(() => todayInput());
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    if (animalId === "") {
      setError("Choose the animal");
      return;
    }

    setBusy(true);
    try {
      const result = await api.create({
        animalId: animalId as Ulid,
        date: new Date(`${date}T12:00:00`),
        price: fromDollars(price),
        type,
      } as never);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }
      setPrice("");
      show({ message: "Acquisition recorded", tone: "success" });
    } finally {
      setBusy(false);
    }
  }

  async function remove(record: AcquisitionRecord) {
    const animal = byId.get(record.animalId);
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: `${money(record.price)} for ${animal === undefined ? "an animal" : label(animal)} on ${formatDate(record.date)}`,
      entity: "acquisition",
      dependents: [
        { entity: "Profit and loss", label: "for this animal", effect: "deleted" as const },
      ],
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(record.id, "Removed from the acquisitions log");
    show({ message: "Acquisition deleted", tone: "danger" });
  }

  return (
    <>
      {acquisitions.length === 0 ? (
        <EmptyState
          title="Nothing bought yet"
          detail="A home-raised calf has no acquisition — its cost is feed and health."
        />
      ) : (
        <Rows label="Acquisitions">
          {[...acquisitions]
            .sort((a, b) => b.date.getTime() - a.date.getTime())
            .map((record) => {
              const animal = byId.get(record.animalId);
              const name = animal === undefined ? "Unknown animal" : label(animal);
              return (
                <Row
                  key={record.id}
                  face={faceOf(animal, name)}
                  title={name}
                  line={facts(formatDate(record.date), record.type.replace(/_/g, " "))}
                  chip={<Figure>{money(record.price)}</Figure>}
                  action={
                    <DeleteButton
                      label={`Delete purchase of ${name} on ${formatDate(record.date)}`}
                      onClick={() => void remove(record)}
                    />
                  }
                />
              );
            })}
        </Rows>
      )}

      {!open ? null : (
        <Modal
          placement="side"
          title="Record an acquisition"
          onClose={onClose}
          footer={
            <PanelFooter formId={formId} busy={busy} label="Record acquisition" onClose={onClose} />
          }
        >
          <form
            id={formId}
            onSubmit={(event) => void submit(event)}
            className="flex flex-col gap-density"
          >
            <Select
              label="Animal"
              value={animalId}
              onChange={(event) => setAnimalId(event.target.value)}
              placeholder="Choose an animal"
              options={cattle.map((entry) => ({ value: entry.id, label: label(entry) }))}
              required
            />
            <TextInput
              label="Price ($)"
              type="number"
              inputMode="decimal"
              step="0.01"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              required
            />
            <Select
              label="How"
              value={type}
              onChange={(event) => setType(event.target.value as TransactionType)}
              options={TRANSACTION_TYPES.map((value) => ({
                value,
                label: optionLabel(value),
              }))}
            />
            <TextInput
              label="Date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />

            {error === undefined ? null : (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </form>
        </Modal>
      )}
    </>
  );
}

/**
 * The packer (spec §5.2, issue #17).
 *
 * Dressing percentage is the number this record exists for — hanging weight
 * over live weight is how you find out whether an animal that looked good
 * actually was.
 *
 * The withdrawal gate here is the serious one. A sale can be to another
 * producer; delivery to a processor is the food chain by definition, and an
 * animal delivered inside a withdrawal is a residue violation rather than a
 * data-quality annoyance. So there is no override (the owner, 2026-12-10):
 * the rule is `deliveryRefusal` in the cattle module, judged on the delivery
 * day, and the only way past it is a day on or after she clears.
 */
function ProcessingTab({
  cattle,
  processing,
  health,
  byId,
  propertyId,
  actorId,
  open,
  onClose,
}: PanelProps & {
  readonly processing: readonly ProcessingRecord[];
  readonly health: readonly HealthRecord[];
}) {
  const label = useAnimalLabel(propertyId);
  const formId = useId();
  const api = useMutations<ProcessingRecord>(
    "processingRecords",
    "processingRecords",
    processingRecordSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [animalId, setAnimalId] = useState("");
  const [delivered, setDelivered] = useState(() => todayInput());
  const [live, setLive] = useState("");
  const [hanging, setHanging] = useState("");
  const [cost, setCost] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const chosen = cattle.find((entry) => entry.id === animalId);
  const who = chosen === undefined ? "That animal" : label(chosen);
  // Held to the day typed in the form, not to today.
  const deliveredOn = delivered === "" ? undefined : new Date(`${delivered}T12:00:00`);
  const refusal =
    animalId === "" || deliveredOn === undefined
      ? undefined
      : deliveryRefusal(health, animalId as Ulid, deliveredOn);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);

    if (animalId === "") {
      setError("Choose the animal");
      return;
    }
    if (refusal !== undefined) {
      setError(
        `${who} is under withdrawal and must not enter the food chain before ${formatDate(refusal.clearsOn)}.`,
      );
      return;
    }

    setBusy(true);
    try {
      const result = await api.create({
        animalId: animalId as Ulid,
        deliveredOn: deliveredOn ?? new Date(`${delivered}T12:00:00`),
        ...(live === "" ? {} : { liveScaleWeightLb: Number(live) }),
        ...(hanging === "" ? {} : { hangingWeightLb: Number(hanging) }),
        ...(cost === "" ? {} : { processingCost: fromDollars(cost) }),
        cutLines: [],
      } as never);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }

      setLive("");
      setHanging("");
      setCost("");
      show({ message: "Delivery recorded", tone: "success" });
    } finally {
      setBusy(false);
    }
  }

  async function remove(record: ProcessingRecord) {
    const animal = byId.get(record.animalId);
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: `${animal === undefined ? "an animal" : label(animal)} delivered ${formatDate(record.deliveredOn)}`,
      entity: "processing record",
      dependents: [
        { entity: "Profit and loss", label: "for this animal", effect: "deleted" as const },
        { entity: "Dressing percentage", label: "cannot be computed", effect: "deleted" as const },
      ],
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(record.id, "Removed from the processing records");
    show({ message: "Processing record deleted", tone: "danger" });
  }

  return (
    <Section
      title="Deliveries"
      description="Dressing percentage is why this record exists: hanging weight over live weight is how you find out whether an animal that looked good actually was."
    >
      {processing.length === 0 ? (
        <EmptyState
          title="Nothing processed yet"
          detail="Live and hanging weight together give the dressing percentage."
        />
      ) : (
        <Rows label="Processing records">
          {[...processing]
            .sort((a, b) => b.deliveredOn.getTime() - a.deliveredOn.getTime())
            .map((record) => {
              const animal = byId.get(record.animalId);
              const name = animal === undefined ? "Unknown animal" : label(animal);
              const percent = dressingPercentage(record);
              return (
                <Row
                  key={record.id}
                  face={faceOf(animal, name)}
                  title={name}
                  href={animal === undefined ? undefined : animalHref(animal)}
                  line={facts(
                    `delivered ${formatDate(record.deliveredOn)}`,
                    record.liveScaleWeightLb !== undefined &&
                      `live ${lb(record.liveScaleWeightLb)}`,
                    record.hangingWeightLb !== undefined && `hanging ${lb(record.hangingWeightLb)}`,
                    record.processingCost !== undefined && money(record.processingCost),
                  )}
                  notes={record.notes}
                  chip={
                    percent === undefined ? undefined : (
                      // Sixty to sixty-four is the ordinary range for a finished animal.
                      <Pill tone={percent >= 60 && percent <= 64 ? "calm" : "action"}>
                        {percent.toFixed(1)}%
                      </Pill>
                    )
                  }
                  action={
                    <DeleteButton
                      label={`Delete delivery of ${name} on ${formatDate(record.deliveredOn)}`}
                      onClick={() => void remove(record)}
                    />
                  }
                />
              );
            })}
        </Rows>
      )}

      {!open ? null : (
        <Modal
          placement="side"
          title="Deliver to the processor"
          onClose={onClose}
          footer={
            <PanelFooter
              formId={formId}
              busy={busy}
              disabled={refusal !== undefined}
              why={
                refusal === undefined
                  ? undefined
                  : `Under withdrawal until ${formatDate(refusal.clearsOn)}`
              }
              label="Record delivery"
              onClose={onClose}
            />
          }
        >
          <form
            id={formId}
            onSubmit={(event) => void submit(event)}
            className="flex flex-col gap-density"
          >
            <Select
              label="Animal"
              value={animalId}
              onChange={(event) => setAnimalId(event.target.value)}
              placeholder="Choose an animal"
              options={cattle
                .filter((entry) => entry.status === "active")
                .map((entry) => ({
                  value: entry.id,
                  // Judged on the day in the form, as the save is: a label
                  // for today would contradict a delivery booked for after she clears.
                  label: `${label(entry)}${deliveredOn === undefined || deliveryRefusal(health, entry.id, deliveredOn) === undefined ? "" : " · under withdrawal that day"}`,
                }))}
              required
            />

            <TextInput
              label="Delivered"
              type="date"
              value={delivered}
              onChange={(event) => setDelivered(event.target.value)}
              required
            />

            {refusal === undefined ? null : (
              // Under the date it is judged on, and the reason the button is off.
              <Callout
                tone="danger"
                title={`${who} is under withdrawal until ${formatDate(refusal.clearsOn)}`}
              >
                <p>
                  {refusal.product === undefined ? "" : `${refusal.product}. `}A delivery to the
                  processor is the food chain, so it cannot be recorded for a day before then.
                  Nothing overrides this. Pick a delivery day on or after{" "}
                  {formatDate(refusal.clearsOn)}.
                </p>
              </Callout>
            )}
            <TextInput
              label="Live weight (lb)"
              type="number"
              inputMode="decimal"
              numeric
              value={live}
              onChange={(event) => setLive(event.target.value)}
            />
            <TextInput
              label="Hanging weight (lb)"
              hint="Hot carcass weight, off the processor's sheet."
              type="number"
              inputMode="decimal"
              numeric
              value={hanging}
              onChange={(event) => setHanging(event.target.value)}
            />
            <TextInput
              label="Processing cost"
              type="number"
              inputMode="decimal"
              step="0.01"
              numeric
              value={cost}
              onChange={(event) => setCost(event.target.value)}
            />

            {error === undefined ? null : (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </form>
        </Modal>
      )}
    </Section>
  );
}
