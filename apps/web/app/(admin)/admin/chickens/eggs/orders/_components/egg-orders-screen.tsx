"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  Button,
  EmptyState,
  Modal,
  PageHeader,
  Pill,
  Section,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

import {
  addEggOrder,
  changeEggOrder,
  markEggOrder,
  removeEggOrder,
} from "@/app/(admin)/admin/chickens/eggs/orders/_components/order-actions";
import { MAX_EGG_COMMENTS, MAX_HALF_DOZENS, eggCountLabel, type EggOrder } from "@/lib/egg-orders";

const COUNTS = Array.from({ length: MAX_HALF_DOZENS }, (_, index) => ({
  value: String(index + 1),
  label: eggCountLabel(index + 1),
}));

function when(date: Date): string {
  return new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Add an order, or change one. */
function OrderSheet({
  order,
  onClose,
}: {
  readonly order?: EggOrder | undefined;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const [name, setName] = useState(order?.name ?? "");
  const [city, setCity] = useState(order?.city ?? "");
  const [count, setCount] = useState(String(order?.halfDozens ?? 1));
  const [comments, setComments] = useState(order?.comments ?? "");
  const [error, setError] = useState<string | undefined>();

  function save() {
    setError(undefined);
    const form = { name, city, halfDozens: Number(count), comments };
    startTransition(async () => {
      const result =
        order === undefined ? await addEggOrder(form) : await changeEggOrder(order.id, form);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: order === undefined ? "Order added" : "Order saved", tone: "success" });
      router.refresh();
      onClose();
    });
  }

  return (
    <Modal
      title={order === undefined ? "Add an egg order" : `Change ${order.name}'s order`}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} onClick={save}>
            {order === undefined ? "Add order" : "Save"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-density">
        <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <TextInput label="City" value={city} onChange={(e) => setCity(e.target.value)} required />
        <Select
          label="How many?"
          value={count}
          onChange={(e) => setCount(e.target.value)}
          options={COUNTS}
        />
        <TextArea
          label="Comments (optional)"
          value={comments}
          maxLength={MAX_EGG_COMMENTS}
          onChange={(e) => setComments(e.target.value)}
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}

function OrderRow({ order, onEdit }: { readonly order: EggOrder; readonly onEdit: () => void }) {
  const router = useRouter();
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [busy, startTransition] = useTransition();
  const filled = order.status === "filled";

  function mark() {
    startTransition(async () => {
      const result = await markEggOrder(order.id, filled ? "open" : "filled");
      if (!result.ok) show({ message: result.error, tone: "danger" });
      router.refresh();
    });
  }

  async function remove() {
    const ok = await confirm({
      tier: "standard",
      action: "Delete",
      recordName: `${order.name}'s order`,
      entity: "egg order",
      dependents: [],
      consequence: "It goes to Trash and can be restored.",
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await removeEggOrder(order.id);
      if (!result.ok) show({ message: result.error, tone: "danger" });
      router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-rule bg-panel p-density">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-ink">{order.name}</span>
        <span className="text-muted">{order.city}</span>
        <Pill tone={filled ? "neutral" : "action"}>{filled ? "Filled" : "Open"}</Pill>
        {order.source === "manual" ? <Pill tone="neutral">By hand</Pill> : null}
      </div>
      <p className="text-density text-ink">
        {eggCountLabel(order.halfDozens)}{" "}
        <span className="text-muted">· {when(order.createdAt)}</span>
      </p>
      {order.comments === undefined ? null : (
        <p className="text-sm text-muted">&ldquo;{order.comments}&rdquo;</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant={filled ? "secondary" : "primary"} busy={busy} onClick={mark}>
          {filled ? "Reopen" : "Mark filled"}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onEdit}>
          Change
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void remove()}>
          Delete
        </Button>
      </div>
    </li>
  );
}

/** Egg orders: the open ones first, then what has been filled. */
export function EggOrdersScreen({
  orders,
  unavailable,
}: {
  readonly orders: readonly EggOrder[];
  readonly unavailable: boolean;
}) {
  const [sheet, setSheet] = useState<{ order?: EggOrder } | undefined>();
  const open = orders.filter((order) => order.status === "open");
  const filled = orders.filter((order) => order.status === "filled");
  const halves = open.reduce((sum, order) => sum + order.halfDozens, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Egg orders"
        subtitle={
          open.length === 0
            ? "People order from the public egg page. Anything you type in yourself shows here too."
            : `${open.length} open, ${eggCountLabel(halves)} in all.`
        }
        actions={
          <Button variant="primary" onClick={() => setSheet({})}>
            Add an order
          </Button>
        }
      />
      {unavailable ? (
        <p role="alert" className="text-sm text-danger">
          The orders did not load. Refresh in a minute.
        </p>
      ) : null}
      <Section title="Open">
        {open.length === 0 ? (
          <EmptyState title="No open orders" detail="New orders from /eggs land here." />
        ) : (
          <ul className="flex flex-col gap-3">
            {open.map((order) => (
              <OrderRow key={order.id} order={order} onEdit={() => setSheet({ order })} />
            ))}
          </ul>
        )}
      </Section>
      {filled.length === 0 ? null : (
        <Section title="Filled">
          <ul className="flex flex-col gap-3">
            {filled.map((order) => (
              <OrderRow key={order.id} order={order} onEdit={() => setSheet({ order })} />
            ))}
          </ul>
        </Section>
      )}
      {sheet === undefined ? null : (
        <OrderSheet order={sheet.order} onClose={() => setSheet(undefined)} />
      )}
    </div>
  );
}
