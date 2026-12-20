"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, Callout, Modal, Select, TextArea, TextInput } from "@galaxy-farm/ui";
import { formatMoney, startOfDay } from "@galaxy-farm/core";
import { deliveryRefusal, type HealthRecord, type WeightRecord } from "@galaxy-farm/module-cattle";
import {
  runningBill,
  type ProgramEnrollment,
  type ProgramSale,
} from "@galaxy-farm/module-business";

import { dateValue, fromDateValue } from "@/app/(admin)/admin/glxy/_components/enroll-form";

/**
 * A calf leaving the program (SHOW-R12; the owner, 2026-12-10): she went
 * home, or a customer's calf was sold. Either way her bill stops on the day
 * she left, that day included. A sale keeps its price, the buyer, her last
 * weight if one was taken and the withdrawal she was sold under, and her
 * owner sees the price.
 *
 * One of ours is sold on the cattle Sales screen, which marks her herd
 * record, so this form only points there.
 */

export interface Leaving {
  readonly endedOn: Date;
  readonly sale?: ProgramSale | undefined;
}

const HOW_OPTIONS = [
  { value: "home", label: "She went home" },
  { value: "sold", label: "She was sold" },
];

function shortDay(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "2,400" or "$2400.50" as money above zero; anything else is not a price. */
function priceOf(value: string): ProgramSale["price"] | undefined {
  const dollars = Number(value.trim().replace(/^\$/, "").replace(/,/g, ""));
  if (value.trim() === "" || !Number.isFinite(dollars)) return undefined;
  // Rounded first, so half a cent is not a price of nothing.
  const cents = Math.round(dollars * 100);
  return cents > 0 ? { cents } : undefined;
}

export function LeavingForm({
  label,
  ours,
  herdSold = false,
  enrollment,
  health,
  lastWeigh,
  onSave,
  onClose,
}: {
  readonly label: string;
  readonly ours: boolean;
  /** One of ours whose herd record already says sold: this only takes her off. */
  readonly herdSold?: boolean;
  readonly enrollment: ProgramEnrollment;
  readonly health: readonly HealthRecord[];
  readonly lastWeigh: Pick<WeightRecord, "weightLb" | "date"> | undefined;
  /** Saves it. Returns what went wrong, in words, or nothing when it saved. */
  readonly onSave: (leaving: Leaving) => Promise<string | undefined>;
  readonly onClose: () => void;
}) {
  const [how, setHow] = useState<"home" | "sold">("home");
  const [day, setDay] = useState(dateValue(new Date()));
  const [price, setPrice] = useState("");
  const [buyer, setBuyer] = useState("");
  const [weight, setWeight] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const sold = !ours && how === "sold";
  const leftOn = fromDateValue(day);
  // The withdrawal as it stands on the day she left, day against day, so a
  // sale written down late is held to the day it happened (decision 88).
  const held =
    leftOn === undefined
      ? undefined
      : deliveryRefusal(
          health.filter((record) => record.deletedAt === undefined),
          enrollment.animalId,
          leftOn,
        );
  const heldUntil =
    held === undefined
      ? undefined
      : `${shortDay(held.clearsOn)}${held.product === undefined ? "" : ` (${held.product})`}`;
  const bill = runningBill({ ...enrollment, endedOn: leftOn }, leftOn ?? new Date());

  async function save() {
    if (busy) return;
    if (leftOn === undefined) return setError("Pick the day she left.");
    if (startOfDay(leftOn) < startOfDay(enrollment.startDate)) {
      return setError(`That is before the day she came, ${shortDay(enrollment.startDate)}.`);
    }
    if (startOfDay(leftOn) > startOfDay(new Date())) {
      return setError("That day has not come yet. Pick today or a day before it.");
    }

    let sale: ProgramSale | undefined;
    if (sold) {
      const amount = priceOf(price);
      if (amount === undefined) return setError("Enter the price she sold for, like 2400.");
      const pounds = weight.trim() === "" ? undefined : Number(weight.trim().replace(/,/g, ""));
      if (pounds !== undefined && (!Number.isFinite(pounds) || pounds <= 0 || pounds > 5000)) {
        return setError("A weight is pounds, like 1250. Leave it blank if she was not weighed.");
      }
      if (held !== undefined && reason.trim() === "") {
        return setError(
          `She is under withdrawal until ${heldUntil}. Say why she is being sold before then.`,
        );
      }
      sale = {
        price: amount,
        ...(buyer.trim() === "" ? {} : { buyerName: buyer.trim() }),
        ...(pounds === undefined ? {} : { weightLb: pounds }),
        ...(held === undefined
          ? {}
          : {
              withdrawal: {
                clearsOn: held.clearsOn,
                ...(held.product === undefined ? {} : { product: held.product }),
                reason: reason.trim(),
              },
            }),
      };
    }

    setBusy(true);
    setError(undefined);
    try {
      const failure = await onSave({ endedOn: leftOn, ...(sale === undefined ? {} : { sale }) });
      if (failure !== undefined) setError(failure);
    } catch {
      // A write that threw must not leave Save greyed out with nothing said.
      setError("That did not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={ours ? `Take ${label} off the string` : `${label} is leaving the program`}
      description={
        ours
          ? "She stays on the farm. Her barn days stop on the day she came off. You can put her back on if this was a mistake."
          : "Her bill stops on the day she left, that day included. You can put her back on if this was a mistake."
      }
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void save()} busy={busy}>
            {sold ? "Save the sale" : ours ? "Take her off the string" : "She went home"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {herdSold ? (
          <p className="text-density text-muted">
            Her herd record says she was sold. This takes her off the barn day.
          </p>
        ) : ours ? (
          <p className="text-density text-muted">
            Sold one of ours? Record it on the{" "}
            <Link
              href="/admin/cattle/sales"
              className="font-semibold text-action underline underline-offset-4"
            >
              Sales screen
            </Link>
            , which marks her herd record sold. Then come back and take her off the program.
          </p>
        ) : (
          <Select
            label="How she left"
            value={how}
            onChange={(event) => setHow(event.target.value === "sold" ? "sold" : "home")}
            options={HOW_OPTIONS}
          />
        )}
        <TextInput
          label={sold ? "Day she was sold" : ours ? "Day she came off" : "Day she left"}
          type="date"
          value={day}
          onChange={(event) => setDay(event.target.value)}
          min={dateValue(enrollment.startDate)}
          max={dateValue(new Date())}
          required
        />
        {sold ? (
          <>
            <TextInput
              label="Price"
              hint="What she sold for, in dollars. Her owner sees this."
              inputMode="decimal"
              numeric
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              required
            />
            <TextInput
              label="Buyer (optional)"
              value={buyer}
              onChange={(event) => setBuyer(event.target.value)}
              maxLength={200}
            />
            <TextInput
              label="Final weight in pounds (optional)"
              hint={
                lastWeigh === undefined
                  ? "Leave blank if she was not weighed."
                  : `Leave blank if she was not weighed again. Last weighed ${lastWeigh.weightLb.toLocaleString()} lb on ${shortDay(lastWeigh.date)}.`
              }
              inputMode="decimal"
              numeric
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
            />
          </>
        ) : null}
        {heldUntil === undefined ? null : (
          <Callout tone="danger" title={`She is under withdrawal until ${heldUntil}`}>
            <p>
              {sold
                ? "She must not go to slaughter or a processor before then. Tell the buyer the day."
                : ours
                  ? "She must not be sold for slaughter or taken to a processor before then."
                  : "Tell her owner: she must not be sold for slaughter or taken to a processor before then."}
            </p>
          </Callout>
        )}
        {sold && heldUntil !== undefined ? (
          <TextArea
            label="Why she is being sold under a withdrawal"
            hint="Kept on the sale, with the day she clears."
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={1000}
            rows={2}
            required
          />
        ) : null}
        {ours || leftOn === undefined ? null : (
          <p className="text-density text-ink">
            {bill.unpriced
              ? "No daily rates are set, so there is no bill to close."
              : `Final bill: ${formatMoney(bill.total)} for ${bill.days} ${bill.days === 1 ? "day" : "days"}.`}
          </p>
        )}
        {error === undefined ? null : (
          <p role="alert" className="text-density font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
