"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { Button, Card, TextInput, useToast } from "@galaxy-farm/ui";
import { MINIMUM_PASSWORD_LENGTH } from "@galaxy-farm/core";

import { updatePassword, updateProfile } from "./_actions";

export function ProfileForm(props: {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
}) {
  const router = useRouter();
  const { show } = useToast();
  const saving = useRef(false);
  const [name, setName] = useState(props.name);
  const [phone, setPhone] = useState(props.phone);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const changed = name !== props.name || phone !== props.phone;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);
    saving.current = true;
    setBusy(true);
    try {
      const result = await updateProfile({ name, phone });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      show({ message: "Details saved", tone: "success" });
      router.refresh();
    } catch {
      setError("That did not save. Check the signal and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Card title="Your details" className="max-w-xl">
      <form onSubmit={submit} className="flex flex-col gap-density">
        <TextInput
          label="Name"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
        <TextInput
          label="Phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          hint="So the farm can call or text you about your cattle."
        />
        <TextInput
          label="Email"
          type="email"
          value={props.email}
          readOnly
          hint="This is how you sign in. Ask the farm if it needs to change."
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div>
          <Button
            type="submit"
            variant="primary"
            busy={busy}
            disabled={!changed}
            why={"Nothing changed yet"}
          >
            {busy ? "Saving…" : "Save details"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function PasswordForm() {
  const { show } = useToast();
  const saving = useRef(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);
    saving.current = true;
    setBusy(true);
    try {
      const result = await updatePassword({ current, next });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCurrent("");
      setNext("");
      show({ message: "Password changed", tone: "success" });
    } catch {
      setError("Your password was not changed. Check the signal and try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Card title="Change password" className="max-w-xl">
      <form onSubmit={submit} className="flex flex-col gap-density">
        <TextInput
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
        />
        <TextInput
          label="New password"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          minLength={MINIMUM_PASSWORD_LENGTH}
          hint={`At least ${MINIMUM_PASSWORD_LENGTH} characters. A phrase you will remember works well.`}
          required
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div>
          <Button type="submit" variant="secondary" busy={busy}>
            {busy ? "Changing…" : "Change password"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
