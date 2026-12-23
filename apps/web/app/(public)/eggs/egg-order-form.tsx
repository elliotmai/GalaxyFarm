"use client";

import { useRef, useState } from "react";

import { Button, Card, TextArea, TextInput } from "@galaxy-farm/ui";

import { EggStepper } from "@/app/_components/egg-stepper";
import { placeOrder } from "@/app/(public)/eggs/place-order";
import { dollars, dozensLabel, orderTotalCents, phoneLooksRight } from "@/lib/egg-orders";

type FieldName = "name" | "city" | "phone" | "halfDozens";

/** The public egg order form. Mistakes are said under the field they belong to. */
export function EggOrderForm({ priceCents }: { readonly priceCents: number }) {
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [halfDozens, setHalfDozens] = useState(2);
  const [comments, setComments] = useState("");
  const [website, setWebsite] = useState("");
  const [problems, setProblems] = useState<Partial<Record<FieldName, string>>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | undefined>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);
    const found: Partial<Record<FieldName, string>> = {};
    if (name.trim().length < 2) found.name = "Type your name.";
    if (city.trim().length < 2) found.city = "Type your city.";
    if (!phoneLooksRight(phone))
      found.phone = "Type a phone number we can text, like 940-555-0123.";
    if (halfDozens < 1) found.halfDozens = "Add at least a half dozen.";
    setProblems(found);
    const first = (Object.keys(found) as FieldName[])[0];
    if (first !== undefined) {
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const result = await placeOrder({
        name,
        city,
        phone,
        halfDozens,
        comments,
        website,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSent(dozensLabel(halfDozens).toLowerCase());
    } catch {
      setError("Your order was not sent. Check the signal and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (sent !== undefined) {
    return (
      <Card title="Thank you, your order is in" className="w-full">
        <p className="text-density text-ink" role="status">
          We have your order for {sent} of eggs, {name.trim()}. The farm will be in touch about
          pickup.
        </p>
        <button
          type="button"
          className="mt-density inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
          onClick={() => {
            setSent(undefined);
            setName("");
            setCity("");
            setPhone("");
            setComments("");
            setHalfDozens(2);
          }}
        >
          Order more
        </button>
      </Card>
    );
  }

  return (
    <Card title="Order farm eggs" className="w-full">
      <form ref={form} onSubmit={submit} className="flex flex-col gap-density" noValidate>
        <p className="text-sm text-muted">
          Fresh eggs by the half dozen. Tell us who you are and how many, and the farm will be in
          touch.
        </p>
        <TextInput
          label="Name"
          name="name"
          autoComplete="name"
          value={name}
          error={problems.name}
          onChange={(event) => setName(event.target.value)}
          required
        />
        <TextInput
          label="City"
          name="city"
          autoComplete="address-level2"
          value={city}
          error={problems.city}
          onChange={(event) => setCity(event.target.value)}
          required
        />
        <TextInput
          label="Phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          hint="So the farm can text you about pickup."
          value={phone}
          error={problems.phone}
          onChange={(event) => setPhone(event.target.value)}
          required
        />
        <EggStepper halfDozens={halfDozens} onChange={setHalfDozens} error={problems.halfDozens} />
        {priceCents > 0 && halfDozens > 0 ? (
          <p className="flex items-baseline justify-between rounded-density bg-canvas px-3 py-2 text-density text-ink">
            <span>
              {dozensLabel(halfDozens)} at {dollars(priceCents)} per half dozen
            </span>
            <strong>{dollars(orderTotalCents(halfDozens, priceCents))}</strong>
          </p>
        ) : null}
        <TextArea
          label="Comments (optional)"
          name="comments"
          rows={3}
          maxLength={1000}
          value={comments}
          onChange={(event) => setComments(event.target.value)}
        />
        {/* Hidden from people and screen readers; bots fill it in. */}
        <div aria-hidden="true" className="hidden">
          <label>
            Website
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>
        </div>
        {error !== undefined ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" busy={busy}>
          Send order
        </Button>
      </form>
    </Card>
  );
}
