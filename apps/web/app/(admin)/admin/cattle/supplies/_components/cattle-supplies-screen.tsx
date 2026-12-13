"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { CaretRight, Minus, PencilSimple, Plus } from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import {
  Button,
  DetailList,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Pill,
  PlusIcon,
  SearchSelect,
  Select,
  StatusChip,
  Tabs,
  TextInput,
  toOptions,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  displayName,
  formatMoney,
  fromDollars,
  type Animal,
  type Contact,
  type Ulid,
} from "@galaxy-farm/core";
import {
  allRegistrations,
  expiringSoon,
  inferAncestorSexes,
  isExpired,
  isLowStock,
  isLowSemenInventory,
  tankName,
  MED_CATEGORIES,
  medInventorySchema,
  PROTOCOL_ACTIONS,
  semenInventorySchema,
  syncProtocolSchema,
  type CattleProfile,
  type ExternalAnimal,
  type MedCategory,
  type MedInventory,
  type SemenInventory,
  type SyncProtocol,
} from "@galaxy-farm/module-cattle";

import { OrdersTab } from "./orders-tab";
import { TankNitrogen } from "./tank-nitrogen";
import { TankScales } from "./tank-scales";
import { animalHref } from "@/lib/animal-slug";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { bullOptions, parseSire, strawSire, type SireLookup } from "@/lib/sires";

/**
 * The tank, the fridge, and the protocols (spec §5.2, issue #20).
 *
 * Three inventories on one screen because they are one errand: what is on hand
 * for breeding and treating, and what is running out. Splitting them across
 * three routes would mean three places to look before an AI appointment.
 *
 * Each carries its own reorder signal, and both are the farm's numbers rather
 * than ours — §6's "low semen inventory" and "med expiring" notifications read
 * exactly these fields.
 *
 * Status by exception: what is low or going out of date is one line each above
 * the tabs, and a quiet line when nothing is. Each inventory is a list of rows
 * with one chip, and adding to one is a side panel opened from the header.
 */

function formatDate(value: Date | undefined): string {
  return value === undefined
    ? "—"
    : value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

type TabId = "semen" | "orders" | "meds" | "protocols";

const TABS: readonly { readonly id: TabId; readonly label: string }[] = [
  // One word each: four fit a phone without running into each other (audit A7).
  { id: "semen", label: "Tank" },
  { id: "orders", label: "Orders" },
  { id: "meds", label: "Fridge" },
  { id: "protocols", label: "Protocols" },
];

/** What the header's one button adds, on each tab. */
const ADD_LABEL: Readonly<Record<TabId, string>> = {
  semen: "Add sire",
  orders: "Record order",
  meds: "Add product",
  protocols: "Add protocol",
};

const LIST =
  "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";

const ICON_BUTTON =
  "inline-flex min-h-target min-w-target shrink-0 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-action disabled:opacity-40";

export function CattleSuppliesScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: straws } = useRecords<SemenInventory>("semenInventory", query);
  const { records: meds } = useRecords<MedInventory>("medInventory", query);
  const { records: protocols } = useRecords<SyncProtocol>("syncProtocols", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: outsiders } = useRecords<ExternalAnimal>("externalAnimals", query);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  // Whose straws they are: ZNT keeps customers' semen in its tanks too.
  const owners = useMemo(
    () =>
      contacts
        .filter((contact) => contact.tags?.includes("customer"))
        .map((contact) => ({ id: contact.id, name: contact.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [contacts],
  );

  const [tab, setTab] = useState<TabId>("semen");
  // Which tab's add panel is open. Held here so the header button can open
  // it; the tab owns the form itself.
  const [adding, setAdding] = useState<TabId | undefined>();

  /**
   * Who a straw can be joined to: our bulls, and every ancestor on file.
   *
   * The sexes are worked out from where each ancestor sits in the pedigrees
   * already here, because a certificate has a sire column and a dam column
   * rather than a sex field — and a cow offered as a sire is a mistake that
   * looks perfectly ordinary afterwards.
   */
  const sexes = useMemo(
    () => inferAncestorSexes(outsiders, [...profiles, ...outsiders]),
    [outsiders, profiles],
  );
  const lookup: SireLookup = useMemo(() => ({ animals, outsiders }), [animals, outsiders]);

  const now = new Date();
  const lowStraws = straws.filter((entry) => isLowSemenInventory(entry));
  const expired = meds.filter((entry) => isExpired(entry, now));

  /**
   * How far ahead to warn about expiry (#17).
   *
   * Configurable because the right answer depends on the product and on how
   * often you get to the co-op. Thirty days is the default; a fortnight suits
   * somebody in town twice a week, and ninety suits an annual order. Kept on
   * the device rather than in a record: it is a preference about a screen, not
   * a fact about the farm.
   */
  const [leadDays, setLeadDays] = useState(30);
  const expiringMeds = expiringSoon(meds, now, leadDays);

  const strawCount = straws.reduce((total, entry) => total + entry.strawsOnHand, 0);
  const activeProtocols = protocols.filter((protocol) => protocol.active).length;

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Cattle"
          title="Tank and fridge"
          subtitle={
            [
              strawCount === 0 ? undefined : `${strawCount} straw${strawCount === 1 ? "" : "s"}`,
              meds.length === 0
                ? undefined
                : `${meds.length} product${meds.length === 1 ? "" : "s"}`,
              activeProtocols === 0
                ? undefined
                : `${activeProtocols} protocol${activeProtocols === 1 ? "" : "s"}`,
            ]
              .filter(Boolean)
              .join(" · ") || undefined
          }
          actions={
            // A wrapper hides it on a phone: the button's own `inline-flex`
            // would win over a `hidden` passed to it.
            <span className="block">
              <Button variant="primary" onClick={() => setAdding(tab)}>
                <PlusIcon />
                {ADD_LABEL[tab]}
              </Button>
            </span>
          }
        />

        {/*
          What is running out, one line each, and one quiet line when nothing
          is. Each line is also the way to the tab it is about. Expired stock
          stays in the count: a bottle that went out of date last month is
          still in the fridge, and still the one somebody reaches for at six in
          the morning.
        */}
        <div className="flex flex-col gap-1 text-sm" aria-live="polite">
          {lowStraws.length === 0 && expiringMeds.length === 0 ? (
            <p className="text-muted">Everything stocked and in date.</p>
          ) : null}
          {lowStraws.length === 0 ? null : (
            <p className="text-danger">
              {lowStraws.length} sire{lowStraws.length === 1 ? "" : "s"} at or below reorder.{" "}
              {tab === "semen" ? null : (
                <button
                  type="button"
                  onClick={() => setTab("semen")}
                  className="inline-flex min-h-target items-center font-semibold underline underline-offset-2"
                >
                  Show them
                </button>
              )}
            </p>
          )}
          {expiringMeds.length === 0 ? null : (
            <p className="text-danger">
              {expiringMeds.length} product{expiringMeds.length === 1 ? "" : "s"} expiring within{" "}
              {leadDays} days
              {expired.length === 0 ? "" : ` (${expired.length} already out of date)`}.{" "}
              {tab === "meds" ? null : (
                <button
                  type="button"
                  onClick={() => setTab("meds")}
                  className="inline-flex min-h-target items-center font-semibold underline underline-offset-2"
                >
                  Show them
                </button>
              )}
            </p>
          )}
        </div>

        <Tabs
          tabs={TABS}
          label="Cattle supplies"
          activeTab={tab}
          onTabChange={(id) => setTab(id as TabId)}
        >
          {(active) =>
            active === "semen" ? (
              <SemenTab
                straws={straws}
                owners={owners}
                lookup={lookup}
                sexes={sexes}
                propertyId={propertyId}
                actorId={actorId}
                adding={adding === "semen"}
                onAdding={(open) => setAdding(open ? "semen" : undefined)}
              />
            ) : active === "orders" ? (
              <OrdersTab
                propertyId={propertyId}
                actorId={actorId}
                owners={owners}
                adding={adding === "orders"}
                onAdding={(open) => setAdding(open ? "orders" : undefined)}
              />
            ) : active === "meds" ? (
              <MedsTab
                meds={meds}
                now={now}
                leadDays={leadDays}
                onLeadDays={setLeadDays}
                propertyId={propertyId}
                actorId={actorId}
                adding={adding === "meds"}
                onAdding={(open) => setAdding(open ? "meds" : undefined)}
              />
            ) : (
              <ProtocolsTab
                protocols={protocols}
                propertyId={propertyId}
                actorId={actorId}
                adding={adding === "protocols"}
                onAdding={(open) => setAdding(open ? "protocols" : undefined)}
              />
            )
          }
        </Tabs>
      </div>
    </PageBody>
  );
}

/** One row of an inventory: a bold name, one muted line, one chip, its controls. */
function SupplyRow({
  title,
  line,
  chip,
  children,
}: {
  readonly title: ReactNode;
  readonly line: ReactNode;
  readonly chip?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    // Wraps rather than squeezes: on a phone the chip and the controls drop
    // under the name instead of leaving the name a few letters wide.
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 pl-density pr-1">
      <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5 py-1">
        <span className="truncate font-semibold text-ink">{title}</span>
        <span className="text-sm text-muted">{line}</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {chip === undefined ? null : <span className="mr-1">{chip}</span>}
        {children}
      </span>
    </li>
  );
}

function PencilIcon() {
  return <PencilSimple aria-hidden size={18} weight="regular" />;
}

/** The validation message a failed write came back with, in words. */
function failure(error: {
  readonly kind: string;
  readonly issues?: readonly { message: string }[];
}) {
  return error.kind === "validation"
    ? humanizeValidationMessage(error.issues?.[0]?.message ?? "That is not valid")
    : "Could not save that";
}

function SemenTab({
  straws,
  owners,
  lookup,
  sexes,
  propertyId,
  actorId,
  adding,
  onAdding,
}: {
  readonly straws: readonly SemenInventory[];
  /** Customers whose straws can sit in our tanks. */
  readonly owners: readonly { readonly id: Ulid; readonly name: string }[];
  /** Our bulls and the ancestors on file, to join a cane to one of them. */
  readonly lookup: SireLookup;
  readonly sexes: ReturnType<typeof inferAncestorSexes>;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly adding: boolean;
  readonly onAdding: (open: boolean) => void;
}) {
  const api = useMutations<SemenInventory>(
    "semenInventory",
    "semenInventory",
    semenInventorySchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  // The cane open in its panel, and whether it opened straight onto the join.
  const [open, setOpen] = useState<{ readonly id: Ulid; readonly joining: boolean } | undefined>();
  const [find, setFind] = useState("");
  const opened = open === undefined ? undefined : straws.find((entry) => entry.id === open.id);
  // Canes with a draw still being written. A second tap in that gap would read
  // the old count and write it again, losing a straw with no toast to say so.
  const drawing = useRef(new Set<Ulid>());
  // The counts as they stand now, for an Undo tapped after something else changed.
  const latest = useRef(straws);
  useEffect(() => {
    latest.current = straws;
  }, [straws]);

  /**
   * Drawing a straw is the ordinary write here, so it is one tap. The toast
   * says the new count and takes the straw back: a straw drawn for the wrong
   * cow is the commonest slip at a chute.
   */
  async function draw(entry: SemenInventory, by: number) {
    if (drawing.current.has(entry.id)) return;
    drawing.current.add(entry.id);
    const before = entry.strawsOnHand;
    const next = Math.max(0, before + by);
    const result = await api
      .update(entry.id, { strawsOnHand: next } as Partial<SemenInventory>)
      .catch(() => undefined);
    drawing.current.delete(entry.id);
    if (result === undefined || !result.ok) {
      show({ message: "Could not save that", tone: "danger" });
      return;
    }
    const moved = `1 straw ${by < 0 ? "drawn" : "added"}, ${next} left`;
    show({
      message: moved,
      ...(next === 0 ? { tone: "warning" as const } : {}),
      action: {
        label: "Undo",
        // One step back from the count as it stands, not back to the old count:
        // a second draw made since this one must not come back with it.
        onAct: () => {
          const now = latest.current.find((cane) => cane.id === entry.id)?.strawsOnHand ?? next;
          void api.update(entry.id, {
            strawsOnHand: Math.max(0, now - (next - before)),
          } as Partial<SemenInventory>);
        },
      },
    });
  }

  async function remove(entry: SemenInventory) {
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: `${entry.sireName} — ${entry.strawsOnHand} straw${entry.strawsOnHand === 1 ? "" : "s"}`,
      entity: "semen record",
      // Breedings reference the straw they came from, and that reference is
      // what pedigrees a calf. Saying so is the difference between tidying up
      // and losing which bull sired a heifer.
      dependents: [
        {
          entity: "Breeding records",
          label: "that name this straw",
          effect: "detached" as const,
        },
      ],
      consequence: "Any breeding drawn from this will no longer resolve its sire.",
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(entry.id, "Removed from the tank");
    show({ message: "Removed from the tank", tone: "danger" });
  }

  // Ours first, then each customer's canes under their name. Each group folds
  // away, so a tank of two hundred canes is a short list of names until one is
  // opened (the page was one long run before).
  const ownerName = (entry: SemenInventory) =>
    entry.ownerContactId === undefined
      ? undefined
      : (owners.find((one) => one.id === entry.ownerContactId)?.name ?? "A customer");
  const tankGroups = [
    {
      key: "ours",
      title: "Ours",
      items: straws.filter((entry) => entry.ownerContactId === undefined),
    },
    ...[
      ...straws
        .filter((entry) => entry.ownerContactId !== undefined)
        .reduce((byOwner, entry) => {
          const name = ownerName(entry) ?? "A customer";
          byOwner.set(name, [...(byOwner.get(name) ?? []), entry]);
          return byOwner;
        }, new Map<string, SemenInventory[]>())
        .entries(),
    ]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, items]) => ({ key: `owner:${name}`, title: name, items })),
  ].filter((group) => group.items.length > 0);
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const found = tankGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((entry) => {
        // The words the row shows, so "gold tank" or "canister 5" finds it.
        const text = [
          group.title,
          entry.sireName,
          entry.tank === undefined ? undefined : tankName(entry.tank),
          entry.canister === undefined ? undefined : `canister ${entry.canister}`,
          entry.cane === undefined ? undefined : `cane ${entry.cane}`,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      <TankNitrogen straws={straws} propertyId={propertyId} actorId={actorId} />
      <TankScales />
      {straws.length === 0 ? (
        <EmptyState
          title="The tank is empty"
          detail="Straws drawn for an AI breeding come off here."
          action={
            <Button variant="primary" onClick={() => onAdding(true)}>
              Add sire
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-2">
          {straws.length < TANK_SEARCH_FROM ? null : (
            <TextInput
              label="Find a bull"
              type="search"
              value={find}
              onChange={(event) => setFind(event.target.value)}
            />
          )}
          {found.length === 0 ? (
            <p className="text-density text-muted">No bull matches that.</p>
          ) : null}
          {found.map((group) => (
            <details
              key={`${group.key}${searching ? ":found" : ""}`}
              open={searching || group.key === "ours"}
              className="group rounded-density border border-rule bg-panel"
            >
              <summary className="flex min-h-target cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-semibold text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
                <span>{group.title}</span>
                <span className="flex items-center gap-2 text-sm font-normal text-muted">
                  <span className="gf-numeric">
                    {group.items.length} {group.items.length === 1 ? "cane" : "canes"}
                  </span>
                  <CaretRight
                    aria-hidden
                    size={16}
                    weight="bold"
                    className="transition-transform group-open:rotate-90"
                  />
                </span>
              </summary>
              <ul
                aria-label={`${group.title} in the tank`}
                className={`${LIST} border-t border-rule`}
              >
                {group.items.map((entry) => {
                  const low = isLowSemenInventory(entry);
                  const where = [
                    entry.tank === undefined ? undefined : tankName(entry.tank),
                    entry.canister === undefined ? undefined : `canister ${entry.canister}`,
                    entry.cane === undefined ? undefined : `cane ${entry.cane}`,
                  ].filter((part): part is string => part !== undefined);
                  const nameOnly = sireOf(entry, lookup) === undefined;
                  const second = [...(nameOnly ? ["Name only"] : []), ...where].join(" · ");
                  return (
                    // Two lines a sire at 390 px: the name and the count, then where
                    // it sits. The papers and the rest are one tap away (AI-R4, B11).
                    <li key={entry.id} className="flex items-center gap-2 py-1 pl-1 pr-1">
                      <button
                        type="button"
                        onClick={() => setOpen({ id: entry.id, joining: false })}
                        className="flex min-h-target min-w-0 flex-1 flex-col justify-center rounded-density px-density py-1 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:outline-action"
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-semibold text-ink">
                            {entry.sireName}
                          </span>
                          <span
                            className={`shrink-0 tabular-nums ${entry.strawsOnHand === 0 ? "font-semibold text-danger" : low ? "font-semibold text-ink" : "text-ink"}`}
                          >
                            {entry.strawsOnHand === 0
                              ? "None left"
                              : `${entry.strawsOnHand} straw${entry.strawsOnHand === 1 ? "" : "s"}${low ? ", low" : ""}`}
                          </span>
                        </span>
                        {second === "" ? null : (
                          <span className="truncate text-sm text-muted">{second}</span>
                        )}
                      </button>
                      {/* At none left the row says so; the sheet says how to restock. */}
                      {entry.strawsOnHand === 0 ? null : (
                        <Button
                          aria-label={`Draw one straw of ${entry.sireName}`}
                          onClick={() => void draw(entry, -1)}
                          className="shrink-0"
                        >
                          Draw one
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
        </div>
      )}

      {adding ? (
        <AddStraw
          lookup={lookup}
          sexes={sexes}
          owners={owners}
          api={api}
          onClose={() => onAdding(false)}
        />
      ) : null}

      {opened === undefined || open === undefined ? null : (
        <Modal
          title={opened.sireName}
          placement="side"
          onClose={() => setOpen(undefined)}
          footer={
            <>
              <Button onClick={() => setOpen(undefined)}>Close</Button>
              {/* Closed first, so the confirmation is the only dialog showing. */}
              <Button
                variant="danger"
                className="ml-auto"
                onClick={() => {
                  setOpen(undefined);
                  void remove(opened);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <span className="flex flex-wrap gap-2">
            <Button
              aria-label={`Draw one straw of ${opened.sireName}`}
              onClick={() => void draw(opened, -1)}
              disabled={opened.strawsOnHand === 0}
              why="None left to draw. Restock to take one out."
            >
              <Minus aria-hidden size={18} weight="bold" />
              Draw one
            </Button>
            <Button
              aria-label={`Add one straw of ${opened.sireName}`}
              onClick={() => void draw(opened, 1)}
            >
              <Plus aria-hidden size={18} weight="bold" />
              Add one
            </Button>
          </span>
          {sireOf(opened, lookup) === undefined ? (
            <p className="text-sm text-muted">Name only: a calf out of it cannot be pedigreed.</p>
          ) : null}
          <DetailList
            items={[
              { label: "On hand", value: opened.strawsOnHand },
              {
                label: "Whose",
                value:
                  opened.ownerContactId === undefined
                    ? "Ours"
                    : (owners.find((one) => one.id === opened.ownerContactId)?.name ??
                      "A customer"),
              },
              { label: "Reorder at", value: opened.reorderThreshold },
              { label: "Tank", value: opened.tank },
              { label: "Canister", value: opened.canister },
              { label: "Cane", value: opened.cane },
              {
                label: "Price per straw",
                value:
                  opened.pricePerStraw === undefined
                    ? undefined
                    : formatMoney(opened.pricePerStraw),
              },
            ]}
          />
          <StrawSire
            entry={opened}
            lookup={lookup}
            sexes={sexes}
            api={api}
            startOpen={open.joining}
            onJoined={() => setOpen(undefined)}
          />
        </Modal>
      )}
    </>
  );
}

/** A search above the tank once it is longer than a glance, as the bull pickers do. */
const TANK_SEARCH_FROM = 8;

/** Who a cane is joined to, as its sheet says it — or undefined for a name only. */
function sireOf(
  entry: SemenInventory,
  lookup: SireLookup,
): { readonly line: string; readonly bull?: Animal } | undefined {
  const bull =
    entry.sireAnimalId === undefined
      ? undefined
      : lookup.animals.find((animal) => animal.id === entry.sireAnimalId);
  if (bull !== undefined) return { line: "Collected here", bull };

  const outsider =
    entry.sireExternalId === undefined
      ? undefined
      : lookup.outsiders.find((record) => record.id === entry.sireExternalId);
  if (outsider === undefined) return undefined;

  const papers = allRegistrations(outsider)
    .map((registration) => `${registration.association} ${registration.regNumber}`)
    .join(" · ");
  return { line: papers === "" ? "On the papers" : papers };
}

function AddStraw({
  lookup,
  sexes,
  owners,
  api,
  onClose,
}: {
  readonly lookup: SireLookup;
  readonly sexes: ReturnType<typeof inferAncestorSexes>;
  readonly owners: readonly { readonly id: Ulid; readonly name: string }[];
  readonly api: ReturnType<typeof useMutations<SemenInventory>>;
  readonly onClose: () => void;
}) {
  const { show } = useToast();
  const formId = useId();
  const [sire, setSire] = useState("");
  const [count, setCount] = useState("");
  const [tank, setTank] = useState("");
  const [canister, setCanister] = useState("");
  const [threshold, setThreshold] = useState("");
  const [price, setPrice] = useState("");
  const [owner, setOwner] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const sireChoices = useMemo(() => bullOptions(lookup, sexes), [lookup, sexes]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      // Whichever way he was picked. A bull on file hands over his id as well
      // as his name, and that reference is what the breeding drawn from this
      // straw inherits — nobody is asked who the sire was a second time in the
      // chute, and the calf is pedigreed from it at calving.
      const chosen = parseSire(sire);
      const named = chosen === undefined ? undefined : strawSire(chosen, lookup);
      if (named === undefined) {
        setError("Name the sire — a straw with no sire cannot pedigree a calf");
        return;
      }

      const result = await api.create({
        ...named,
        strawsOnHand: Number(count || "0"),
        ...(tank.trim() === "" ? {} : { tank: tank.trim() }),
        ...(canister.trim() === "" ? {} : { canister: canister.trim() }),
        ...(threshold === "" ? {} : { reorderThreshold: Number(threshold) }),
        ...(price === "" ? {} : { pricePerStraw: fromDollars(Number(price)) }),
        ...(owner === "" ? {} : { ownerContactId: owner }),
      } as never);

      if (!result.ok) {
        setError(failure(result.error));
        return;
      }
      onClose();
      show({ message: "Added to the tank", tone: "success" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add sire"
      placement="side"
      onClose={onClose}
      footer={
        <>
          {/* Tied to the form by `form`, so it stays pinned while fields scroll. */}
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Add to the tank
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void add(event)} className="flex flex-col gap-density">
        <SearchSelect
          label="Sire"
          hint="Picking a bull on file carries his pedigree into every breeding from this cane."
          value={sire}
          placeholder="Choose a bull, or type the cane"
          options={sireChoices}
          // Picking one is what joins the cane to a pedigree. Typing is
          // still a real answer — a cane from a bull nobody here will ever
          // own — and it has to be chosen from the list, so nothing is
          // recorded by typing and walking away.
          allowCustom={(typed) => `Use "${typed}" — not on file`}
          onChange={setSire}
          required
        />
        {/* A bull not here yet is brought across from the catalog first —
            that is what the catalog is for. */}
        <p className="-mt-2 text-sm text-muted">
          Not on file?{" "}
          <Link className="text-action underline" href="/admin/cattle/catalog">
            Find him in the catalog
          </Link>
        </p>
        {owners.length === 0 ? null : (
          <Select
            label="Whose straws"
            value={owner}
            onChange={(event) => setOwner(event.target.value)}
            options={[
              { value: "", label: "Ours" },
              ...owners.map((one) => ({ value: one.id, label: one.name })),
            ]}
          />
        )}
        <div className="grid grid-cols-2 gap-density">
          <TextInput
            label="Straws"
            type="number"
            inputMode="numeric"
            value={count}
            onChange={(event) => setCount(event.target.value)}
            required
          />
          <TextInput
            label="Reorder at"
            type="number"
            inputMode="numeric"
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
          />
          <TextInput label="Tank" value={tank} onChange={(event) => setTank(event.target.value)} />
          <TextInput
            label="Canister"
            value={canister}
            onChange={(event) => setCanister(event.target.value)}
          />
          <TextInput
            label="Price per straw ($)"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </div>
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
 * Which bull this cane is, and joining it to one that is not yet said.
 *
 * A straw carrying only a name is a straw that can never pedigree a calf: the
 * breeding drawn from it inherits the name and nothing else, and at calving
 * the sire column comes up blank. Every cane already in the tank was entered
 * that way, so the join has to be reachable from here rather than only on the
 * form that adds a new one — otherwise the tank has to be deleted and typed in
 * again to gain a pedigree, and nobody will.
 */
function StrawSire({
  entry,
  lookup,
  sexes,
  api,
  startOpen,
  onJoined,
}: {
  readonly entry: SemenInventory;
  readonly lookup: SireLookup;
  readonly sexes: ReturnType<typeof inferAncestorSexes>;
  readonly api: ReturnType<typeof useMutations<SemenInventory>>;
  /** Opened from the row's "Join to a sire", straight onto the picker. */
  readonly startOpen: boolean;
  readonly onJoined: () => void;
}) {
  const { show } = useToast();
  const [openForm, setOpenForm] = useState(startOpen);
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);

  const options = useMemo(() => bullOptions(lookup, sexes), [lookup, sexes]);
  const joined = sireOf(entry, lookup);

  async function join() {
    const chosen = parseSire(choice);
    if (chosen === undefined) return;

    setBusy(true);
    try {
      const named = strawSire(chosen, lookup);
      if (named === undefined) return;

      // The name goes with the reference. A cane says a name on it whatever
      // the app decides the bull is, and the two disagreeing is worse than
      // either — so picking a bull renames the straw to what he is called.
      await api.update(entry.id, named as Partial<SemenInventory>);
      setOpenForm(false);
      onJoined();
      show({
        message: `${named.sireName} joined to this cane`,
        action: {
          label: "Undo",
          // The cane goes back to the name and the bull it had.
          onAct: () =>
            void api.update(entry.id, {
              sireName: entry.sireName,
              sireAnimalId: entry.sireAnimalId,
              sireExternalId: entry.sireExternalId,
            } as Partial<SemenInventory>),
        },
      });
    } finally {
      setBusy(false);
    }
  }

  if (joined?.bull !== undefined) {
    return (
      <p className="text-sm text-muted">
        <Link className="text-action underline" href={animalHref(joined.bull)}>
          {displayName(joined.bull)}
        </Link>{" "}
        — collected here.
      </p>
    );
  }

  if (joined !== undefined) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <Pill tone="identity">on the papers</Pill>
        <span>{joined.line}</span>
      </p>
    );
  }

  if (!openForm) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>A name only.</span>
        <Button variant="ghost" onClick={() => setOpenForm(true)}>
          Join to a sire
        </Button>
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2 border-t border-rule pt-density">
      <SearchSelect
        label="Sire"
        hint="Picking a bull renames the cane to what he is called."
        value={choice}
        placeholder={`Who is ${entry.sireName}?`}
        options={options}
        onChange={setChoice}
      />
      <span className="flex flex-wrap gap-2">
        <Button
          onClick={() => void join()}
          busy={busy}
          disabled={choice === ""}
          why={"Pick the sire first"}
        >
          Join
        </Button>
        {choice === "" ? (
          <span className="self-center text-sm text-muted">Pick the sire to join.</span>
        ) : null}
        <Button variant="ghost" onClick={() => setOpenForm(false)}>
          Cancel
        </Button>
      </span>
    </div>
  );
}

function MedsTab({
  meds,
  now,
  leadDays,
  onLeadDays,
  propertyId,
  actorId,
  adding,
  onAdding,
}: {
  readonly meds: readonly MedInventory[];
  readonly now: Date;
  readonly leadDays: number;
  readonly onLeadDays: (days: number) => void;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly adding: boolean;
  readonly onAdding: (open: boolean) => void;
}) {
  const api = useMutations<MedInventory>(
    "medInventory",
    "medInventory",
    medInventorySchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const [editing, setEditing] = useState<MedInventory | undefined>();

  // What is going out of date first, soonest at the top — the old "coming out
  // of date" section, folded into the list it duplicated.
  const expiring = new Set(expiringSoon(meds, now, leadDays).map((entry) => entry.id));
  const ordered = [...meds].sort((left, right) => {
    const soon = Number(expiring.has(right.id)) - Number(expiring.has(left.id));
    if (soon !== 0) return soon;
    return (left.expiresOn?.getTime() ?? Infinity) - (right.expiresOn?.getTime() ?? Infinity);
  });

  // Out of date first, then low on stock, then everything else: the three
  // things a fridge check is for, each under its own heading so the list
  // reads as a status report rather than one run of rows.
  const fridgeGroups = [
    {
      key: "expired",
      title: "Out of date",
      items: ordered.filter((entry) => isExpired(entry, now)),
    },
    {
      key: "low",
      title: "Low",
      items: ordered.filter((entry) => !isExpired(entry, now) && isLowStock(entry)),
    },
    {
      key: "stocked",
      title: "Stocked",
      items: ordered.filter((entry) => !isExpired(entry, now) && !isLowStock(entry)),
    },
  ].filter((group) => group.items.length > 0);

  async function remove(entry: MedInventory) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: entry.product,
      entity: "medicine",
      dependents: [],
      // The treatment copies the withdrawal at the time it is given, so
      // deleting the bottle cannot move a clearance date. Worth saying.
      consequence:
        "Treatments already recorded keep their own withdrawal period — it was copied from the label, not read from here.",
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(entry.id, "Removed from the fridge");
    show({ message: "Removed from the fridge", tone: "danger" });
  }

  return (
    <div className="flex flex-col gap-density">
      <div className="flex justify-end">
        <Select
          label="Warn me this far ahead"
          hideLabel
          value={String(leadDays)}
          onChange={(event) => onLeadDays(Number(event.target.value))}
          options={[
            { value: "14", label: "Warn 14 days ahead" },
            { value: "30", label: "Warn 30 days ahead" },
            { value: "60", label: "Warn 60 days ahead" },
            { value: "90", label: "Warn 90 days ahead" },
          ]}
        />
      </div>

      {meds.length === 0 ? (
        <EmptyState
          title="Nothing in the fridge"
          detail="A product's withdrawal period fills in on every treatment given from it."
          action={
            <Button variant="primary" onClick={() => onAdding(true)}>
              Add product
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-density">
          {fridgeGroups.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`fridge-${group.key}`}
              className="flex flex-col gap-2"
            >
              <h2
                id={`fridge-${group.key}`}
                className="flex items-baseline justify-between gap-2 font-heading text-lg font-semibold text-ink"
              >
                {group.title}
                <span className="gf-numeric text-sm font-normal text-muted">
                  {group.items.length}
                </span>
              </h2>
              <ul aria-label={`${group.title} in the fridge`} className={LIST}>
                {group.items.map((entry) => {
                  const out = isExpired(entry, now);
                  const days =
                    entry.expiresOn === undefined
                      ? undefined
                      : Math.ceil((entry.expiresOn.getTime() - now.getTime()) / 86_400_000);
                  const line = [
                    entry.category,
                    `${entry.onHand.amount} ${entry.onHand.unit}`,
                    entry.lowStockAt === undefined
                      ? undefined
                      : `reorder at ${entry.lowStockAt} ${entry.onHand.unit}`,
                    entry.expiresOn === undefined
                      ? undefined
                      : `${out ? "expired" : "expires"} ${formatDate(entry.expiresOn)}`,
                    entry.defaultWithdrawalDays === undefined
                      ? undefined
                      : `${entry.defaultWithdrawalDays} d withdrawal`,
                  ].filter((part): part is string => part !== undefined);
                  return (
                    <SupplyRow
                      key={entry.id}
                      title={entry.product}
                      line={line.join(" · ")}
                      chip={
                        out ? (
                          <StatusChip kind="overdue" label="Out of date" />
                        ) : group.key === "low" ? (
                          <StatusChip kind="withheld" label="Low" />
                        ) : expiring.has(entry.id) && days !== undefined ? (
                          <StatusChip kind="due" label={`${days} d left`} />
                        ) : undefined
                      }
                    >
                      <Button variant="ghost" onClick={() => setEditing(entry)}>
                        Edit
                      </Button>
                      <Button variant="ghost" onClick={() => void remove(entry)}>
                        Delete
                      </Button>
                    </SupplyRow>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {adding ? <AddMed api={api} onClose={() => onAdding(false)} /> : null}
      {editing === undefined ? null : (
        <AddMed
          key={editing.id}
          api={api}
          editing={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
    </div>
  );
}

function AddMed({
  api,
  editing,
  onClose,
}: {
  readonly api: ReturnType<typeof useMutations<MedInventory>>;
  /** Present when editing a product already in the fridge. */
  readonly editing?: MedInventory | undefined;
  readonly onClose: () => void;
}) {
  const { show } = useToast();
  const formId = useId();
  const [product, setProduct] = useState(editing?.product ?? "");
  const [category, setCategory] = useState<MedCategory>(editing?.category ?? "vaccine");
  const [amount, setAmount] = useState(editing === undefined ? "" : String(editing.onHand.amount));
  const [expires, setExpires] = useState(
    editing?.expiresOn === undefined ? "" : editing.expiresOn.toISOString().slice(0, 10),
  );
  const [lot, setLot] = useState(editing?.lotNumber ?? "");
  const [withdrawal, setWithdrawal] = useState(
    editing?.defaultWithdrawalDays === undefined ? "" : String(editing.defaultWithdrawalDays),
  );
  const [lowAt, setLowAt] = useState(
    editing?.lowStockAt === undefined ? "" : String(editing.lowStockAt),
  );
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      // An edit keeps the unit the bottle was counted in; the form only shows ml.
      const payload = {
        product: product.trim(),
        category,
        onHand: { amount: Number(amount || "0"), unit: editing?.onHand.unit ?? "ml" },
        expiresOn: expires === "" ? undefined : new Date(`${expires}T12:00:00`),
        lotNumber: lot.trim() === "" ? undefined : lot.trim(),
        defaultWithdrawalDays: withdrawal === "" ? undefined : Number(withdrawal),
        lowStockAt: lowAt === "" ? undefined : Number(lowAt),
      };

      const result =
        editing === undefined
          ? await api.create(payload as never)
          : await api.update(editing.id, payload as Partial<MedInventory>);

      if (!result.ok) {
        setError(failure(result.error));
        return;
      }
      onClose();
      show({
        message: editing === undefined ? "Added to the fridge" : "Product saved",
        tone: "success",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing === undefined ? "Add product" : `Edit ${editing.product}`}
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            {editing === undefined ? "Add to the fridge" : "Save product"}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void add(event)} className="flex flex-col gap-density">
        <TextInput
          label="Product"
          value={product}
          onChange={(event) => setProduct(event.target.value)}
          required
        />
        <Select
          label="Category"
          value={category}
          onChange={(event) => setCategory(event.target.value as MedCategory)}
          options={toOptions(MED_CATEGORIES)}
        />
        <div className="grid grid-cols-2 gap-density">
          <TextInput
            label="On hand (ml)"
            type="number"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
          <TextInput
            label="Expires"
            type="date"
            value={expires}
            onChange={(event) => setExpires(event.target.value)}
          />
        </div>
        <TextInput
          label="Lot number"
          hint="On the label, so a recall can find this bottle."
          value={lot}
          onChange={(event) => setLot(event.target.value)}
        />
        <TextInput
          label="Withdrawal (days)"
          hint="Copied onto every treatment from this bottle."
          type="number"
          inputMode="numeric"
          value={withdrawal}
          onChange={(event) => setWithdrawal(event.target.value)}
        />
        <TextInput
          label="Reorder at (ml)"
          hint="Flagged as low at or below this amount. Blank means no flag."
          type="number"
          inputMode="decimal"
          value={lowAt}
          onChange={(event) => setLowAt(event.target.value)}
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function ProtocolsTab({
  protocols,
  propertyId,
  actorId,
  adding,
  onAdding,
}: {
  readonly protocols: readonly SyncProtocol[];
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly adding: boolean;
  readonly onAdding: (open: boolean) => void;
}) {
  const api = useMutations<SyncProtocol>(
    "syncProtocols",
    "syncProtocols",
    syncProtocolSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  // The protocol whose steps are open. Read back off the live list, so a step
  // added in the panel shows there the moment it is written.
  const [openId, setOpenId] = useState<Ulid | undefined>();
  const opened = protocols.find((protocol) => protocol.id === openId);

  async function addStep(protocol: SyncProtocol, dayOffset: number, action: string, label: string) {
    const result = await api.update(protocol.id, {
      steps: [...protocol.steps, { dayOffset, action, label }],
    } as Partial<SyncProtocol>);
    if (!result.ok) {
      show({ message: "Could not save that step", tone: "danger" });
      return;
    }
    show({
      message: `${label} added to ${protocol.name}`,
      tone: "success",
      action: {
        label: "Undo",
        onAct: () =>
          void api.update(protocol.id, { steps: protocol.steps } as Partial<SyncProtocol>),
      },
    });
  }

  async function remove(protocol: SyncProtocol) {
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: protocol.name,
      entity: "sync protocol",
      dependents: [],
      consequence:
        "Breedings already recorded against it keep their reference; nothing scheduled from it is rebuilt.",
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(protocol.id, "Removed from the protocols");
    show({ message: "Protocol deleted", tone: "danger" });
  }

  const ordered = (protocol: SyncProtocol) =>
    [...protocol.steps].sort((left, right) => left.dayOffset - right.dayOffset);

  return (
    <>
      {protocols.length === 0 ? (
        <EmptyState
          title="No protocols yet"
          detail="A protocol turns one date into a schedule of dated steps."
          action={
            <Button variant="primary" onClick={() => onAdding(true)}>
              Add protocol
            </Button>
          }
        />
      ) : (
        <ul aria-label="Protocols" className={LIST}>
          {protocols.map((protocol) => (
            <SupplyRow
              key={protocol.id}
              title={protocol.name}
              line={ordered(protocol)
                .map((step) => `Day ${step.dayOffset} ${step.label}`)
                .join(" · ")}
              chip={protocol.active ? undefined : <Pill tone="neutral">Inactive</Pill>}
            >
              <button
                type="button"
                aria-label={`Edit ${protocol.name}`}
                onClick={() => setOpenId(protocol.id)}
                className={ICON_BUTTON}
              >
                <PencilIcon />
              </button>
            </SupplyRow>
          ))}
        </ul>
      )}

      {adding ? (
        <AddProtocol
          api={api}
          onClose={() => onAdding(false)}
          onCreated={(id) => {
            onAdding(false);
            // Straight on to its steps: it was saved with only the first one.
            setOpenId(id);
          }}
        />
      ) : null}

      {opened === undefined ? null : (
        <Modal
          title={opened.name}
          placement="side"
          onClose={() => setOpenId(undefined)}
          footer={
            <>
              <Button onClick={() => setOpenId(undefined)}>Done</Button>
              <Button
                variant="danger"
                className="ml-auto"
                onClick={() => {
                  setOpenId(undefined);
                  void remove(opened);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <ol className="flex flex-col divide-y divide-rule rounded-density border border-rule">
            {ordered(opened).map((step, index) => (
              <li
                key={`${step.dayOffset}-${step.action}-${index}`}
                className="flex items-baseline gap-3 px-density py-2 text-density"
              >
                <span className="gf-numeric w-14 shrink-0 text-sm text-muted">
                  Day {step.dayOffset}
                </span>
                <span className="text-ink">{step.label}</span>
              </li>
            ))}
          </ol>
          <AddStep onAdd={(day, action, label) => void addStep(opened, day, action, label)} />
        </Modal>
      )}
    </>
  );
}

/**
 * A protocol starts with one step and grows.
 *
 * The schema requires at least one, and a form that made somebody build the
 * whole seven-step CIDR sequence before it would save is a form nobody
 * finishes standing at a chute.
 */
function AddProtocol({
  api,
  onClose,
  onCreated,
}: {
  readonly api: ReturnType<typeof useMutations<SyncProtocol>>;
  readonly onClose: () => void;
  readonly onCreated: (id: Ulid) => void;
}) {
  const { show } = useToast();
  const formId = useId();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      const result = await api.create({
        name: name.trim(),
        active: true,
        steps: [{ dayOffset: 0, action: "cidr_in", label: "CIDR in" }],
      } as never);

      if (!result.ok) {
        setError(failure(result.error));
        return;
      }
      onCreated(result.value.id);
      show({ message: "Protocol added — add its steps", tone: "success" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add protocol"
      description="Starts with CIDR in on day 0; add the rest next."
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Add protocol
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void add(event)} className="flex flex-col gap-density">
        <TextInput
          label="Name"
          placeholder="7-day CO-Synch + CIDR"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function AddStep({
  onAdd,
}: {
  readonly onAdd: (day: number, action: string, label: string) => void;
}) {
  const [day, setDay] = useState("0");
  const [action, setAction] = useState<string>(PROTOCOL_ACTIONS[0]);

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-[6rem_1fr] gap-density">
        <TextInput
          label="Day"
          type="number"
          inputMode="numeric"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
        <Select
          label="Step"
          value={action}
          onChange={(event) => setAction(event.target.value)}
          options={toOptions(PROTOCOL_ACTIONS)}
        />
      </div>
      <span>
        <Button onClick={() => onAdd(Number(day), action, action.replace(/_/g, " "))}>
          Add step
        </Button>
      </span>
    </div>
  );
}
