"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { Button, Card, TextInput } from "@galaxy-farm/ui";

import { requestPasswordReset } from "./request-reset";

const LINK =
  "inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline";

/** Ask for a reset link. Says the same thing whether or not the address has an account. */
export function ForgotForm() {
  const sending = useRef(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | undefined>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await requestPasswordReset(email);
      if (result.ok) setSentTo(email.trim());
      else setError(result.error);
    } catch {
      setError("That did not reach us. Check the signal and try again.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  if (sentTo !== undefined) {
    return (
      <Card title="Check your email" className="w-full">
        <p className="text-density text-ink" role="status">
          If {sentTo} has an account here, a link is on its way. It works once, and for an hour.
        </p>
        <p className="mt-density text-sm text-muted">
          Nothing after a few minutes? Look in spam, or ask the farm for a new link. Your old
          password still works until you choose a new one.
        </p>
        <Link href="/login" className={`mt-density ${LINK}`}>
          Back to sign in
        </Link>
      </Card>
    );
  }

  return (
    <Card title="Forgot your password?" className="w-full">
      <form onSubmit={submit} className="flex flex-col gap-density" noValidate>
        <p className="text-sm text-muted">
          Type the email address you sign in with and we will send a link to choose a new one.
        </p>
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={error}
          required
        />
        <Button type="submit" variant="primary" block busy={busy}>
          {busy ? "Sending…" : "Email me a link"}
        </Button>
        <Link href="/login" className={LINK}>
          Back to sign in
        </Link>
      </form>
    </Card>
  );
}
