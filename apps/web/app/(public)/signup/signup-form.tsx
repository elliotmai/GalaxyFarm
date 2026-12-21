"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { signIn } from "next-auth/react";

import { MINIMUM_PASSWORD_LENGTH } from "@galaxy-farm/core";
import { Button, Card, Select, TextInput } from "@galaxy-farm/ui";

import { PasswordField } from "@/app/(public)/_components/password-field";
import { signUp } from "@/app/(public)/signup/sign-up";
import { releaseSignIn } from "@/lib/sign-out-hold";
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

type FieldName = "firstName" | "lastName" | "email" | "head" | "password";

/**
 * Making a customer account. Mistakes are said in a sentence under the field
 * they belong to, not in the browser's own bubbles (audit I6, C13), and a new
 * customer is signed straight in (I2).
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
  const [kind, setKind] = useState<ServiceKind>("breeding");
  const [service, setService] = useState<GroupService>("full");
  const [head, setHead] = useState("");
  const [when, setWhen] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [problems, setProblems] = useState<Partial<Record<FieldName, string>>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  /** What is wrong with each field, in the order they sit on the page. */
  function check(): Partial<Record<FieldName, string>> {
    const found: Partial<Record<FieldName, string>> = {};
    if (firstName.trim() === "") found.firstName = "Type your first name.";
    if (lastName.trim() === "") found.lastName = "Type your last name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      found.email = "Enter an email address, like name@example.com.";
    }
    const count = Number(head);
    if (head.trim() === "" || !Number.isInteger(count) || count < 1 || count > MAX_HEAD) {
      found.head = `Type about how many head, from 1 to ${MAX_HEAD}. A guess is fine.`;
    }
    if (password.normalize("NFKC").length < MINIMUM_PASSWORD_LENGTH) {
      found.password = `Use at least ${MINIMUM_PASSWORD_LENGTH} characters. A phrase you will remember beats a word you will not.`;
    }
    return found;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);
    const found = check();
    setProblems(found);
    const first = (Object.keys(found) as FieldName[])[0];
    if (first !== undefined) {
      form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    saving.current = true;
    let leaving = false;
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
      // Straight in with what they just typed (audit I2). If that does not go
      // through, the account is still made and the card below says to sign in.
      const signedIn = await signIn("credentials", { email, password, redirect: false }).catch(
        () => undefined,
      );
      if (signedIn !== undefined && (signedIn.error === undefined || signedIn.error === null)) {
        releaseSignIn();
        leaving = true;
        window.location.assign("/login/continue?next=%2Faccount");
        return;
      }
      setDone(true);
    } catch {
      setError("Your account was not made. Check the signal and try again.");
    } finally {
      // Busy until the page is gone, so nothing is sent twice on the way out.
      if (!leaving) {
        saving.current = false;
        setBusy(false);
      }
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
      <form ref={form} onSubmit={submit} className="flex flex-col gap-density" noValidate>
        <p className="text-sm text-muted">
          For people who bring cattle to the farm. Sign up, add your cows, and the farm gets in
          touch to set up a breeding group.
        </p>

        <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
          <TextInput
            label="First name"
            name="firstName"
            error={problems.firstName}
            autoComplete="given-name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            required
          />
          <TextInput
            label="Last name"
            name="lastName"
            error={problems.lastName}
            autoComplete="family-name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            required
          />
        </div>
        <TextInput
          label="Email"
          name="email"
          error={problems.email}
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
          name="head"
          error={problems.head}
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
        <PasswordField
          value={password}
          onChange={setPassword}
          hint={`At least ${MINIMUM_PASSWORD_LENGTH} characters.`}
          error={problems.password}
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
