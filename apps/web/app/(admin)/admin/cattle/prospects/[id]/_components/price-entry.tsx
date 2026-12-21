"use client";

import { useRef, useState } from "react";

import { Button, Modal, TextInput } from "@galaxy-farm/ui";
import { fromDollars } from "@galaxy-farm/core";
import { lotOrder, type SaleLot } from "@galaxy-farm/module-cattle";

/**
 * Enter what everything sold for, fast (Eli, 2026-12-20).
 *
 * Type the lot number, type the price, press Enter. The next lot with no
 * result loads by itself, so a run of lots is a run of price-and-Enter. The
 * last entry can be taken back.
 */

export function PriceEntry({
  lots,
  onSave,
  onClose,
}: {
  readonly lots: readonly SaleLot[];
  readonly onSave: (lot: SaleLot, patch: Partial<SaleLot>) => Promise<string | undefined>;
  readonly onClose: () => void;
}) {
  const ordered = [...lots].sort(lotOrder);
  const firstOpen = ordered.find((lot) => lot.result === undefined);
  const [number, setNumber] = useState(firstOpen?.lotNumber ?? "");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [last, setLast] = useState<{ lot: SaleLot; text: string } | undefined>();
  const form = useRef<HTMLFormElement>(null);
  const focus = (field: "lot" | "price") =>
    form.current?.querySelector<HTMLInputElement>(`[data-field="${field}"]`)?.focus();

  const lot = ordered.find(
    (entry) => entry.lotNumber.toLowerCase() === number.trim().toLowerCase(),
  );

  function advance(from: SaleLot) {
    const index = ordered.findIndex((entry) => entry.id === from.id);
    const next = ordered.slice(index + 1).find((entry) => entry.result === undefined);
    setNumber(next?.lotNumber ?? "");
    setPrice("");
    focus(next === undefined ? "lot" : "price");
  }

  async function record(result: "sold" | "no_sale") {
    if (lot === undefined) return;
    if (result === "sold" && price.trim() === "") {
      setError("Type the price, or tap No sale.");
      return;
    }
    const money = result === "sold" ? fromDollars(price) : undefined;
    const problem = await onSave(lot, {
      result,
      soldPrice: money,
      ...(result === "no_sale" ? { bought: false } : {}),
    });
    if (problem !== undefined) {
      setError(problem);
      return;
    }
    setError(undefined);
    setLast({
      lot,
      text:
        result === "sold"
          ? `$${Math.round((money as NonNullable<typeof money>).cents / 100).toLocaleString("en-US")}`
          : "no sale",
    });
    advance(lot);
  }

  async function undo() {
    if (last === undefined) return;
    await onSave(last.lot, {
      result: last.lot.result,
      soldPrice: last.lot.soldPrice,
      bought: last.lot.bought,
    });
    setNumber(last.lot.lotNumber);
    setLast(undefined);
    focus("price");
  }

  return (
    <Modal
      title="Enter prices"
      description="Lot number, price, Enter."
      placement="side"
      onClose={onClose}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <form
        ref={form}
        className="flex flex-col gap-density"
        onSubmit={(event) => {
          event.preventDefault();
          void record("sold");
        }}
      >
        <TextInput
          data-field="lot"
          label="Lot"
          inputMode="text"
          autoCapitalize="characters"
          value={number}
          onChange={(event) => {
            setNumber(event.target.value);
            setError(undefined);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              focus("price");
            }
          }}
        />
        <p aria-live="polite" className="min-h-6 text-ink">
          {number.trim() === ""
            ? "Every lot has a result."
            : lot === undefined
              ? "No lot with that number."
              : `${lot.name}${lot.rating === undefined ? "" : ` · you rated ${lot.rating}/5`}${lot.result === undefined ? "" : " · already has a result"}`}
        </p>
        <TextInput
          data-field="price"
          label="Sold for ($)"
          type="number"
          inputMode="decimal"
          value={price}
          onChange={(event) => {
            setPrice(event.target.value);
            setError(undefined);
          }}
          {...(error === undefined ? {} : { error })}
        />
        <div className="flex gap-2">
          <Button
            type="submit"
            variant="primary"
            className="flex-1 !min-h-14"
            disabled={lot === undefined}
            why="Pick a lot first"
          >
            Sold
          </Button>
          <Button
            className="flex-1 !min-h-14"
            disabled={lot === undefined}
            why="Pick a lot first"
            onClick={() => void record("no_sale")}
          >
            No sale
          </Button>
        </div>
        {last === undefined ? null : (
          <p className="flex items-center gap-2 text-sm text-muted">
            Saved lot {last.lot.lotNumber}: {last.text}.
            <Button variant="ghost" onClick={() => void undo()}>
              Undo
            </Button>
          </p>
        )}
      </form>
    </Modal>
  );
}
