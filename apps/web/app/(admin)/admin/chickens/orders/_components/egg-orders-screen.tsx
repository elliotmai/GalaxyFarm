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
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

import {
  addEggOrder,
  changeEggOrder,
  moveEggOrder,
} from "@/app/(admin)/admin/chickens/orders/_components/egg-order-actions";
import {
  EGG_ORDER_STATUS_LABELS,
  HALF_DOZEN_OPTIONS,
  dozensLabel,
  eggsLabel,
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
  unavailable,
}: {
  readonly orders: readonly EggOrder[];
  readonly unavailable: boolean;
}) {
  const router = useRouter();
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [busy, startTransition] = useTransition();
  const [editing, setEditing] = useState<EggOrder | "new" | undefined>();

  const open = orders.filter((order) => order.status === "new");
  const rest = orders.filter((order) => order.status !== "new");
  const toFill = open.reduce((sum, order) => sum + order.halfDozens, 0);

  function move(order: EggOrder, status: "new" | "filled" | "cancelled", message: string) {
    startTransition(async () => {
      const result = await moveEggOrder(order.id, status);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message, tone: "success" });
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
            : `${open.length} to fill, ${dozensLabel(toFill).toLowerCase()} in all (${toFill * 6} eggs).`
        }
        actions={<Button onClick={() => setEditing("new")}>Add an order</Button>}
      />
      <PageBody>
        {unavailable ? (
          <Callout tone="danger" title="The orders did not load">
            Check the signal and reload. Nothing was lost.
          </Callout>
        ) : null}
        <Callout tone="calm" title="The order page">
          People order at <strong>/eggs</strong> with no login. They never see how many eggs you
          have, and you get a notification for each one.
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
                  <p className="text-density text-ink">{eggsLabel(order.halfDozens)}</p>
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
              <div className="mt-density flex flex-wrap gap-2">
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

function OrderSheet({
  order,
  onClose,
  onSaved,
}: {
  readonly order: EggOrder | undefined;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const { show } = useToast();
  const [name, setName] = useState(order?.name ?? "");
  const [city, setCity] = useState(order?.city ?? "");
  const [halfDozens, setHalfDozens] = useState(String(order?.halfDozens ?? 2));
  const [comments, setComments] = useState(order?.comments ?? "");
  const [error, setError] = useState<string | undefined>();
  const [busy, startTransition] = useTransition();

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    const input = { name, city, halfDozens: Number(halfDozens), comments };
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
        <Select
          label="How many?"
          value={halfDozens}
          onChange={(e) => setHalfDozens(e.target.value)}
          options={HALF_DOZEN_OPTIONS}
          hint="A half dozen is 6 eggs."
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
