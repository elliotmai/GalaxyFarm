"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Button } from "@galaxy-farm/ui";

import { logHayDelivery } from "@/app/(breeder)/breeder/_actions";
import type { HayView } from "@/lib/office-store";

/**
 * Hay dropped off: count the bales with the buttons, check who brought it,
 * and put it in. It goes into the farm's own feed on hand.
 */

const UNIT_WORDS: Record<string, [string, string]> = {
  round_bale: ["round bale", "round bales"],
  square_bale: ["square bale", "square bales"],
};

export function OfficeHay({ hay }: { readonly hay?: HayView | undefined }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [count, setCount] = useState(hay?.last?.quantity ?? 10);
  const [vendor, setVendor] = useState(hay?.lastVendorId ?? "");
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | undefined>();
  const id = useId();
  if (hay === undefined) return null;

  const [one, many] = UNIT_WORDS[hay.unit] ?? ["bale", "bales"];
  const words = (n: number) => `${n} ${n === 1 ? one : many}`;
  const step = (by: number) => setCount((value) => Math.min(500, Math.max(1, value + by)));

  return (
    <section className="flex flex-col gap-3" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-ink">
        Hay came
      </h2>
      {hay.last === undefined ? null : (
        <p className="text-density text-muted">
          Last load: {words(hay.last.quantity)}
          {hay.last.from === undefined ? "" : ` from ${hay.last.from}`},{" "}
          {new Date(hay.last.on).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button disabled={pending || count <= 1} onClick={() => step(-1)} aria-label="One fewer">
          −
        </Button>
        <output
          aria-live="polite"
          className="min-w-24 text-center font-heading text-4xl font-semibold tabular-nums text-ink"
        >
          {count}
        </output>
        <Button disabled={pending} onClick={() => step(1)} aria-label="One more">
          +
        </Button>
        <span className="text-density text-ink">{count === 1 ? one : many}</span>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-from`} className="text-density font-semibold text-ink">
          Brought by
        </label>
        <select
          id={`${id}-from`}
          value={vendor}
          onChange={(event) => setVendor(event.target.value)}
          className="min-h-target w-full rounded-density border-2 border-edge bg-panel px-3 text-density text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          <option value="">Not saying</option>
          {hay.vendors.map((one) => (
            <option key={one.id} value={one.id}>
              {one.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Button
          variant="primary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await logHayDelivery({
                feedTypeId: hay.feedTypeId,
                quantity: count,
                ...(vendor === "" ? {} : { vendorContactId: vendor }),
              });
              setSaid(
                result.ok
                  ? { text: `${words(count)} put in` }
                  : { text: result.error ?? "That did not save.", bad: true },
              );
              router.refresh();
            })
          }
        >
          Put in {words(count)}
        </Button>
      </div>
      {said === undefined ? null : (
        <p
          role="status"
          className={`text-density font-semibold ${said.bad === true ? "text-danger" : "text-calm"}`}
        >
          {said.text}
        </p>
      )}
    </section>
  );
}
