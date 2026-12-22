"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  Button,
  Callout,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Pill,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

import { fromDollars, type Ulid } from "@galaxy-farm/core";
import { eggDispositionSchema, type EggDisposition } from "@galaxy-farm/module-poultry";

import { useMutations } from "@/lib/local/mutations";
import { todayInput } from "@/lib/date-input";
import { EggStepper } from "@/app/_components/egg-stepper";
import {
  addEggOrder,
  changeEggOrder,
  moveEggOrder,
  savePrice,
} from "@/app/(admin)/admin/chickens/orders/_components/egg-order-actions";
import {
  EGG_ORDER_STATUS_LABELS,
  centsFromText,
  dollars,
  dozensLabel,
  eggsLabel,
  orderTotalCents,
  phoneLabel,
  smsHref,
  telHref,
  type EggOrder,
} from "@/lib/egg-orders";

const when = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * Egg orders. Open ones first with the total to bring, filled and cancelled
 * below. The public page at /eggs feeds this list; "Add an order" is for ones
 * that come by phone or at the door.
 */
export function EggOrdersScreen({
  orders,
  priceCents,
  unavailable,
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly orders: readonly EggOrder[];
  readonly priceCents: number;
  readonly unavailable: boolean;
}) {
  const router = useRouter();
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [busy, startTransition] = useTransition();
  const [editing, setEditing] = useState<EggOrder | "new" | undefined>();
  // Filling an order writes a "sold" entry to the egg log, so the basket drops.
  const eggLog = useMutations<EggDisposition>(
    "eggDispositions",
    "eggDispositions",
    eggDispositionSchema,
    propertyId,
    actorId,
  );

  const open = orders.filter((order) => order.status === "new");
  const rest = orders.filter((order) => order.status !== "new");
  const toFill = open.reduce((sum, order) => sum + order.halfDozens, 0);
  const toCollect = open.reduce(
    (sum, order) => sum + orderTotalCents(order.halfDozens, order.priceCents),
    0,
  );

  function move(order: EggOrder, status: "new" | "filled" | "cancelled", message: string) {
    startTransition(async () => {
      let dispositionId: string | undefined;
      if (status === "filled") {
        const total = orderTotalCents(order.halfDozens, order.priceCents);
        const written = await eggLog.create({
          disposedOn: new Date(`${todayInput()}T12:00:00`),
          quantity: order.halfDozens * 6,
          kind: "sold",
          price: total > 0 ? fromDollars((total / 100).toFixed(2)) : undefined,
          notes: `Egg order: ${order.name}, ${order.city}`,
        } as never);
        if (!written.ok) {
          show({ message: "Could not take the eggs out of the basket", tone: "danger" });
          return;
        }
        dispositionId = written.value.id;
      }
      const result = await moveEggOrder(order.id, status, dispositionId);
      if (!result.ok) {
        // Nothing was filled, so the eggs go back in the basket.
        // crud-guard: allow-unconfirmed — undoing the entry this tap just wrote
        if (dispositionId !== undefined) await eggLog.remove(dispositionId as Ulid, "Undone");
        show({ message: result.error, tone: "danger" });
        return;
      }
      // Leaving "filled": the eggs go back in the basket.
      // crud-guard: allow-unconfirmed — undoing the entry this order wrote when it was filled
      if (result.released !== undefined) await eggLog.remove(result.released as Ulid, "Undone");
      show({
        message:
          status === "filled"
            ? `${message}. ${order.halfDozens * 6} eggs out of the basket`
            : result.released !== undefined
              ? `${message}. ${order.halfDozens * 6} eggs back in the basket`
              : message,
        tone: "success",
      });
      router.refresh();
    });
  }

  async function cancel(order: EggOrder) {
    const ok = await confirm({
      tier: "standard",
      action: "Cancel",
      recordName: `${order.name}'s order`,
      entity: "egg order",
      dependents: [],
      consequence: `${eggsLabel(order.halfDozens)} for ${order.name} comes off the list. It stays below as cancelled, and you can put it back.`,
    });
    if (ok) move(order, "cancelled", "Order cancelled");
  }

  return (
    <>
      <PageHeader
        title="Egg orders"
        subtitle={
          open.length === 0
            ? "Nothing waiting."
            : `${open.length} to fill, ${dozensLabel(toFill).toLowerCase()} in all (${toFill * 6} eggs)${toCollect > 0 ? `, ${dollars(toCollect)} to collect` : ""}.`
        }
        actions={<Button onClick={() => setEditing("new")}>Add an order</Button>}
      />
      <PageBody>
        {unavailable ? (
          <Callout tone="danger" title="The orders did not load">
            Check the signal and reload. Nothing was lost.
          </Callout>
        ) : null}
        <PriceBox priceCents={priceCents} />
        <Callout tone="calm" title="The order page">
          People order at <strong>/eggs</strong> with no login. They never see how many eggs you
          have, and you get a notification for each one. They see a price only if you set one below.
        </Callout>

        {orders.length === 0 && !unavailable ? (
          <EmptyState
            title="No orders yet"
            detail="Orders from the public page and ones you add by hand show up here."
            action={<Button onClick={() => setEditing("new")}>Add an order</Button>}
          />
        ) : null}

        <ul className="flex flex-col gap-density">
          {[...open, ...rest].map((order) => (
            <li
              key={order.id}
              className="rounded-lg border border-rule bg-panel p-density"
              aria-label={`${order.name}, ${eggsLabel(order.halfDozens)}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-ink">
                    {order.name} <span className="font-normal text-muted">· {order.city}</span>
                  </p>
                  <p className="text-density text-ink">
                    {eggsLabel(order.halfDozens)}
                    {order.priceCents > 0
                      ? ` · ${dollars(orderTotalCents(order.halfDozens, order.priceCents))}`
                      : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Pill tone={order.status === "new" ? "action" : "neutral"}>
                    {EGG_ORDER_STATUS_LABELS[order.status]}
                  </Pill>
                  <span className="text-sm text-muted">
                    {order.source === "web" ? "Web" : "By hand"} · {when(order.createdAt)}
                  </span>
                </div>
              </div>
              {order.comments === undefined ? null : (
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{order.comments}</p>
              )}
              {order.phone === undefined ? null : (
                <p className="mt-2 text-density text-ink">
                  <a
                    className="font-semibold text-action underline-offset-4 hover:underline"
                    href={telHref(order.phone)}
                  >
                    {phoneLabel(order.phone)}
                  </a>
                </p>
              )}
              <div className="mt-density flex flex-wrap gap-2">
                {order.phone === undefined ? null : (
                  <a
                    href={smsHref(order.phone)}
                    className="inline-flex min-h-target items-center rounded-density border border-rule bg-panel px-4 font-semibold text-ink hover:bg-canvas"
                  >
                    Text {order.name.split(" ")[0]}
                  </a>
                )}
                {order.status === "new" ? (
                  <>
                    <Button
                      busy={busy}
                      onClick={() => move(order, "filled", `${order.name}'s order filled`)}
                    >
                      Mark filled
                    </Button>
                    <Button variant="secondary" onClick={() => setEditing(order)}>
                      Edit
                    </Button>
                    <Button variant="secondary" onClick={() => void cancel(order)}>
                      Cancel order
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    busy={busy}
                    onClick={() => move(order, "new", "Put back on the list")}
                  >
                    Put back on the list
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </PageBody>
      {editing === undefined ? null : (
        <OrderSheet
          order={editing === "new" ? undefined : editing}
          priceCents={priceCents}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

/** The price per half dozen. At $0 customers see no price at all. */
function PriceBox({ priceCents }: { readonly priceCents: number }) {
  const router = useRouter();
  const { show } = useToast();
  const [text, setText] = useState(dollars(priceCents));
  const [error, setError] = useState<string | undefined>();
  const [busy, startTransition] = useTransition();
  const cents = centsFromText(text);
  const changed = cents !== undefined && cents !== priceCents;

  function save() {
    if (cents === undefined) {
      setError("Type a price like 5 or 4.50.");
      return;
    }
    setError(undefined);
    startTransition(async () => {
      const result = await savePrice(cents);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setText(dollars(cents));
      show({
        message: cents === 0 ? "Price hidden" : `Price is ${dollars(cents)}`,
        tone: "success",
      });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-rule bg-panel p-density">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-40 flex-1">
          <TextInput
            label="Price per half dozen"
            inputMode="decimal"
            value={text}
            error={error}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <Button
          variant="secondary"
          busy={busy}
          disabled={!changed}
          why="The price has not changed"
          onClick={save}
        >
          Save price
        </Button>
      </div>
      <p className="text-sm text-muted">
        $0 hides the price from customers. Each order keeps the price from the day it was placed.
      </p>
    </div>
  );
}

function OrderSheet({
  order,
  priceCents,
  onClose,
  onSaved,
}: {
  readonly order: EggOrder | undefined;
  readonly priceCents: number;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const { show } = useToast();
  const [name, setName] = useState(order?.name ?? "");
  const [city, setCity] = useState(order?.city ?? "");
  const [phone, setPhone] = useState(order?.phone ?? "");
  const [halfDozens, setHalfDozens] = useState(order?.halfDozens ?? 2);
  const [priceText, setPriceText] = useState(dollars(order?.priceCents ?? priceCents));
  const [comments, setComments] = useState(order?.comments ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, startTransition] = useTransition();

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    if (halfDozens < 1) {
      setError("Add at least a half dozen.");
      return;
    }
    const price = centsFromText(priceText);
    if (price === undefined) {
      setError("Type a price like 5 or 4.50.");
      return;
    }
    const input = { name, city, phone, halfDozens, comments, priceCents: price };
    startTransition(async () => {
      const result =
        order === undefined ? await addEggOrder(input) : await changeEggOrder(order.id, input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: order === undefined ? "Order added" : "Order saved", tone: "success" });
      onSaved();
    });
  }

  return (
    <Modal title={order === undefined ? "Add an egg order" : "Edit order"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-density" noValidate>
        <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <TextInput label="City" value={city} onChange={(e) => setCity(e.target.value)} required />
        <TextInput
          label="Phone (optional)"
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <EggStepper halfDozens={halfDozens} onChange={setHalfDozens} />
        <TextInput
          label="Price per half dozen"
          inputMode="decimal"
          value={priceText}
          hint="Starts at your price. Change it for this order if you like."
          onChange={(e) => setPriceText(e.target.value)}
        />
        <TextArea
          label="Comments (optional)"
          rows={3}
          value={comments}
          onChange={(e) => setComments(e.target.value)}
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>
            {order === undefined ? "Add order" : "Save"}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </form>
    </Modal>
  );
}
