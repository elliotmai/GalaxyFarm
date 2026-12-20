"use client";

import { useRef, useState } from "react";

import { Button, Card, Select, TextArea, TextInput } from "@galaxy-farm/ui";

import { placeOrder } from "@/app/(public)/eggs/place-order";
import { HALF_DOZEN_OPTIONS, dozensLabel } from "@/lib/egg-orders";

type FieldName = "name" | "city";

/** The public egg order form. Mistakes are said under the field they belong to. */
export function EggOrderForm() {
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [halfDozens, setHalfDozens] = useState("2");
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
        halfDozens: Number(halfDozens),
        comments,
        website,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSent(dozensLabel(Number(halfDozens)).toLowerCase());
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
            setComments("");
            setHalfDozens("2");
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
        <Select
          label="How many?"
          name="halfDozens"
          value={halfDozens}
          onChange={(event) => setHalfDozens(event.target.value)}
          options={HALF_DOZEN_OPTIONS}
          hint="A half dozen is 6 eggs."
          required
        />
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
        <Button type="submit" busy={busy}>
          Send order
        </Button>
      </form>
    </Card>
  );
}
