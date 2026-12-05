"use client";

import { useId, useMemo, useState } from "react";

import { Button, EmptyState, Modal, Pill, Select, TextInput, useToast } from "@galaxy-farm/ui";
import { formatMoney, fromDollars, type Ulid } from "@galaxy-farm/core";
import { orderStraws, shippingShares, type SemenOrder } from "@galaxy-farm/module-cattle";

import { fromDateInput, toDateInput } from "@/lib/date-input";
import { useInvoicing } from "@/lib/invoicing";

/**
 * Semen orders (Eli, 2026-12-05). One shipment from a vendor: who each straw
 * is for, what each cost, and the shipping paid, which is shared out per straw
 * when the owner's bill is built. Recording one also puts the straws in the
 * tank, so the tank and the bill never disagree.
 */

const LIST =
  "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel";

function day(value: Date): string {
  return value.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function OrdersTab({
  propertyId,
  actorId,
  owners,
  adding,
  onAdding,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly owners: readonly { readonly id: Ulid; readonly name: string }[];
  readonly adding: boolean;
  readonly onAdding: (open: boolean) => void;
}) {
  const invoicing = useInvoicing(propertyId, actorId);
  const nameOf = (id: Ulid | undefined) =>
    id === undefined ? "Ours" : (owners.find((owner) => owner.id === id)?.name ?? "Customer");
  const orders = [...invoicing.orders]
    .filter((order) => order.deletedAt === undefined)
    .sort((a, b) => b.orderedOn.getTime() - a.orderedOn.getTime());

  return (
    <div className="flex flex-col gap-density">
      {orders.length === 0 ? (
        <EmptyState
          title="No semen orders yet"
          detail="Record a shipment and each owner's straws go in the tank and onto their bill."
        />
      ) : (
        <ul className={LIST}>
          {orders.map((order) => {
            const shares = shippingShares(order);
            const total = order.lines.reduce((sum, line) => sum + line.straws, 0);
            return (
              <li key={order.id} className="flex flex-col gap-1 p-density">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold text-ink">{order.vendor}</span>
                  <span className="text-sm text-muted">
                    {day(order.orderedOn)} · {total} straw{total === 1 ? "" : "s"} · shipping{" "}
                    {formatMoney({ cents: order.shippingCents })}
                  </span>
                </p>
                <ul className="flex flex-col gap-0.5 text-sm">
                  {order.lines.map((line, index) => (
                    <li key={index} className="flex flex-wrap items-center gap-x-2">
                      <span className="text-ink">
                        {nameOf(line.ownerContactId)}: {line.straws} × {line.sireName}
                      </span>
                      <span className="text-muted">
                        {formatMoney({ cents: line.pricePerStrawCents })} each + shipping{" "}
                        {formatMoney({ cents: shares[index] ?? 0 })}
                      </span>
                      {line.billedOn === undefined ? (
                        line.ownerContactId === undefined ? null : (
                          <Pill tone="action">To bill</Pill>
                        )
                      ) : (
                        <Pill tone="calm">Billed</Pill>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
      {adding ? (
        <RecordOrder owners={owners} invoicing={invoicing} onClose={() => onAdding(false)} />
      ) : null}
    </div>
  );
}

interface Row {
  readonly key: number;
  owner: string;
  sire: string;
  straws: string;
  price: string;
}

function RecordOrder({
  owners,
  invoicing,
  onClose,
}: {
  readonly owners: readonly { readonly id: Ulid; readonly name: string }[];
  readonly invoicing: ReturnType<typeof useInvoicing>;
  readonly onClose: () => void;
}) {
  const { show } = useToast();
  const formId = useId();
  const [date, setDate] = useState(toDateInput(new Date()));
  const [vendor, setVendor] = useState("Genesource");
  const [shipping, setShipping] = useState("");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>([
    { key: 1, owner: "", sire: "", straws: "1", price: "" },
  ]);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const change = (key: number, patch: Partial<Row>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  // The shipping share each line will carry, shown as it is typed.
  const preview = useMemo(() => {
    const draft = {
      shippingCents: Math.round(Number(shipping || "0") * 100),
      lines: rows.map((row) => ({
        sireName: row.sire,
        straws: Math.max(0, Math.floor(Number(row.straws || "0"))),
        pricePerStrawCents: 0,
      })),
    } as unknown as SemenOrder;
    return shippingShares(draft);
  }, [rows, shipping]);
  const totalStraws = orderStraws({
    lines: rows.map((row) => ({ straws: Math.max(0, Math.floor(Number(row.straws || "0"))) })),
  } as unknown as SemenOrder);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    const orderedOn = fromDateInput(date);
    if (orderedOn === undefined) return setError("Pick the order date");
    const lines = rows.filter((row) => row.sire.trim() !== "");
    if (lines.length === 0) return setError("Add at least one bull");
    if (lines.some((row) => !(Number(row.straws) >= 1) || row.price === "")) {
      return setError("Every bull needs straws and a price per straw");
    }
    setBusy(true);
    try {
      const made = await invoicing.recordOrder({
        orderedOn,
        vendor: vendor.trim() === "" ? "Genesource" : vendor.trim(),
        shippingCents: fromDollars(Number(shipping || "0")).cents,
        notes,
        lines: lines.map((row) => ({
          ...(row.owner === "" ? {} : { ownerContactId: row.owner as Ulid }),
          sireName: row.sire.trim(),
          straws: Math.floor(Number(row.straws)),
          pricePerStrawCents: fromDollars(Number(row.price)).cents,
        })),
      });
      if (!made.ok) return setError("Could not save that order");
      onClose();
      show({ message: "Order recorded and straws added to the tank", tone: "success" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Record semen order"
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Record order
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-density"
      >
        <div className="grid grid-cols-2 gap-density">
          <TextInput
            label="Ordered on"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
          <TextInput
            label="Shipping total ($)"
            type="number"
            inputMode="decimal"
            step="0.01"
            value={shipping}
            onChange={(event) => setShipping(event.target.value)}
          />
        </div>
        <TextInput
          label="Vendor"
          value={vendor}
          onChange={(event) => setVendor(event.target.value)}
        />
        {rows.map((row, index) => (
          <fieldset
            key={row.key}
            className="flex flex-col gap-2 rounded-density border border-rule p-density"
          >
            <legend className="px-1 text-sm font-semibold text-muted">Bull {index + 1}</legend>
            <Select
              label="For"
              value={row.owner}
              onChange={(event) => change(row.key, { owner: event.target.value })}
              options={[
                { value: "", label: "Ours" },
                ...owners.map((one) => ({ value: one.id, label: one.name })),
              ]}
            />
            <TextInput
              label="Bull"
              value={row.sire}
              onChange={(event) => change(row.key, { sire: event.target.value })}
            />
            <div className="grid grid-cols-2 gap-density">
              <TextInput
                label="Straws"
                type="number"
                inputMode="numeric"
                value={row.straws}
                onChange={(event) => change(row.key, { straws: event.target.value })}
              />
              <TextInput
                label="Price per straw ($)"
                type="number"
                inputMode="decimal"
                step="0.01"
                value={row.price}
                onChange={(event) => change(row.key, { price: event.target.value })}
              />
            </div>
            <div className="flex items-center justify-between text-sm text-muted">
              <span>Shipping share {formatMoney({ cents: preview[index] ?? 0 })}</span>
              {rows.length > 1 ? (
                <Button
                  variant="ghost"
                  onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                >
                  Remove
                </Button>
              ) : null}
            </div>
          </fieldset>
        ))}
        <div>
          <Button
            onClick={() =>
              setRows((current) => [
                ...current,
                {
                  key: Math.max(...current.map((r) => r.key)) + 1,
                  owner: "",
                  sire: "",
                  straws: "1",
                  price: "",
                },
              ])
            }
          >
            Add another bull
          </Button>
        </div>
        <p className="text-sm text-muted">
          {totalStraws} straw{totalStraws === 1 ? "" : "s"} in all. Shipping is shared out per
          straw.
        </p>
        <TextInput label="Notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
