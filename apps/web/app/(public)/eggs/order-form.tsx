"use client";

import { useRef, useState } from "react";

import { Button, Card, Select, TextArea, TextInput } from "@galaxy-farm/ui";

import { placeEggOrder } from "@/app/(public)/eggs/place-order";
import { MAX_EGG_COMMENTS, MAX_HALF_DOZENS, eggCountLabel } from "@/lib/egg-orders";

type FieldName = "name" | "city";

const COUNTS = Array.from({ length: MAX_HALF_DOZENS }, (_, index) => {
  const value = index + 1;
  return { value: String(value), label: eggCountLabel(value) };
});

/** The public egg order form: name, city, how many half dozen, optional comments. */
export function EggOrderForm() {
  const saving = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [count, setCount] = useState("1");
  const [comments, setComments] = useState("");
  const [website, setWebsite] = useState("");
  const [problems, setProblems] = useState<Partial<Record<FieldName, string>>>({});
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState<string | undefined>();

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
      const result = await placeEggOrder({
        name,
        city,
        halfDozens: Number(count),
        comments,
        website,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setPlaced(`${eggCountLabel(Number(count))} for ${name.trim()}`);
    } catch {
      setError("Your order was not sent. Check the signal and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (placed !== undefined) {
    return (
      <Card title="Your order is in" className="w-full">
        <p className="text-density text-ink">{placed}. The farm will be in touch about pickup.</p>
        <Button
          variant="secondary"
          className="mt-density"
          onClick={() => {
            setPlaced(undefined);
            setName("");
            setCity("");
            setCount("1");
            setComments("");
          }}
        >
          Order more
        </Button>
      </Card>
    );
  }

  return (
    <Card title="Order eggs" className="w-full">
      <form ref={form} onSubmit={submit} className="flex flex-col gap-density" noValidate>
        <p className="text-sm text-muted">Fresh eggs, sold by the half dozen. No account needed.</p>
        <TextInput
          label="Your name"
          name="name"
          error={problems.name}
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
        <TextInput
          label="City"
          name="city"
          error={problems.city}
          autoComplete="address-level2"
          value={city}
          onChange={(event) => setCity(event.target.value)}
          required
        />
        <Select
          label="How many?"
          value={count}
          onChange={(event) => setCount(event.target.value)}
          options={COUNTS}
        />
        <TextArea
          label="Comments (optional)"
          value={comments}
          maxLength={MAX_EGG_COMMENTS}
          onChange={(event) => setComments(event.target.value)}
          hint="A phone number or a day that works for pickup helps."
        />
        {/* Hidden from people and screen readers; bots fill it in. */}
        <div aria-hidden="true" className="hidden">
          <label>
            Website
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>
        </div>
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" block busy={busy}>
          {busy ? "Sending…" : "Place my order"}
        </Button>
      </form>
    </Card>
  );
}
