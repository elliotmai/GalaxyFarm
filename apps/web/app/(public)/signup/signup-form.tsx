"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { MINIMUM_PASSWORD_LENGTH } from "@galaxy-farm/core";
import { Button, Card, Select, TextInput } from "@galaxy-farm/ui";

import { signUp } from "@/app/(public)/signup/sign-up";
import { STATE_OPTIONS } from "@/lib/state-options";
import {
  GROUP_SERVICES,
  MAX_HEAD,
  REQUEST_SERVICE_HINTS,
  REQUEST_SERVICE_LABELS,
  SERVICE_LABELS,
  type GroupService,
  type ServiceKind,
} from "@/lib/service-requests";

const ASK_KINDS: readonly ServiceKind[] = ["breeding", "boarding"];

/**
 * Making a customer account. The password is typed twice in the browser as a
 * typo guard; the server only ever receives one copy.
 */
export function SignUpForm() {
  const saving = useRef(false);
  // First and last, because their cattle go by the last name here: the
  // Waller 52 cow (Eli, 2026-12-01).
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const name = `${firstName.trim()} ${lastName.trim()}`.trim();
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [state, setState] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [kind, setKind] = useState<ServiceKind>("breeding");
  const [service, setService] = useState<GroupService>("full");
  const [head, setHead] = useState("");
  const [when, setWhen] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);
    if (password !== again) {
      setError("The two passwords do not match. Type the same one in both boxes.");
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const result = await signUp({
        name,
        email,
        phone,
        state,
        password,
        website,
        kind,
        service: kind === "breeding" ? service : undefined,
        headCount: Number(head),
        preferredOn: when,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(true);
    } catch {
      setError("Your account was not made. Check the signal and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Card title="Your account is made" className="w-full">
        <p className="text-density text-ink">
          Sign in with your email and the password you chose, then add your cows. The farm will get
          in touch with you, usually within a day.
        </p>
        <Link
          href="/login?next=/account"
          className="mt-density inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
        >
          Go to sign in
        </Link>
      </Card>
    );
  }

  return (
    <Card title="Make an account" className="w-full">
      <form onSubmit={submit} className="flex flex-col gap-density">
        <p className="text-sm text-muted">
          For people who bring cattle to the farm. Sign up, add your cows, and the farm gets in
          touch to set up a breeding group.
        </p>

        <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
          <TextInput
            label="First name"
            autoComplete="given-name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            required
          />
          <TextInput
            label="Last name"
            autoComplete="family-name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            required
          />
        </div>
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <TextInput
          label="Phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          hint="The farm calls or texts you here before your cows go into a group."
        />
        <Select
          label="Which state are your cattle in?"
          value={state}
          onChange={(event) => setState(event.target.value)}
          placeholder="Not set"
          placeholderChoosable
          options={STATE_OPTIONS}
          hint="Cattle from another state need papers for the trip. The farm tells you which."
        />
        <Select
          label="What do you need?"
          value={kind}
          onChange={(event) => setKind(event.target.value as ServiceKind)}
          options={ASK_KINDS.map((value) => ({ value, label: SERVICE_LABELS[value] }))}
        />
        {kind === "breeding" ? (
          <Select
            label="What should the farm do?"
            value={service}
            onChange={(event) => setService(event.target.value as GroupService)}
            options={GROUP_SERVICES.map((value) => ({
              value,
              label: REQUEST_SERVICE_LABELS[value],
            }))}
            hint={`${REQUEST_SERVICE_HINTS[service]} You can change this later.`}
          />
        ) : null}
        <TextInput
          label="About how many head?"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_HEAD}
          value={head}
          onChange={(event) => setHead(event.target.value)}
          hint="A guess is fine. You add each cow after you sign in."
          required
        />
        <TextInput
          label="When would you like to start?"
          type="date"
          value={when}
          onChange={(event) => setWhen(event.target.value)}
          hint="Leave it empty if you are not sure yet."
        />
        <TextInput
          label="Password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={`At least ${MINIMUM_PASSWORD_LENGTH} characters.`}
          required
        />
        <TextInput
          label="Type it again"
          type="password"
          autoComplete="new-password"
          value={again}
          onChange={(event) => setAgain(event.target.value)}
          required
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
          {busy ? "Making your account…" : "Make my account"}
        </Button>
      </form>
    </Card>
  );
}
