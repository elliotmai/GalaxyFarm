"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { signIn } from "next-auth/react";

import { Button, Card } from "@galaxy-farm/ui";
import { MINIMUM_PASSWORD_LENGTH } from "@galaxy-farm/core";

import { PasswordField } from "@/app/(public)/_components/password-field";
import { acceptInvite } from "@/app/(public)/invite/[token]/accept";
import { releaseSignIn } from "@/lib/sign-out-hold";

/**
 * Choosing a password from an invitation.
 *
 * Two boxes rather than one, because there is no way back from a typo here:
 * they cannot sign in to fix it, and the only remedy is asking the farm for
 * another link. The confirmation is checked in the browser — it is a typo
 * guard rather than a security control, and the server has no business
 * receiving a second copy of the password to compare.
 */
export function InviteForm({
  token,
  name,
  email,
  reset = false,
}: {
  readonly token: string;
  readonly name: string;
  /** The account's address, to sign them straight in once the password is set. */
  readonly email: string;
  /** A "forgot my password" link, not a first invitation: only the words differ. */
  readonly reset?: boolean;
}) {
  const saving = useRef(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    setError(undefined);

    saving.current = true;
    let leaving = false;
    setBusy(true);
    try {
      const result = await acceptInvite(token, password);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      // Straight in with what they just chose (audit I2, F5). If that does not
      // go through, the password is still saved and the card below says so.
      const signedIn = await signIn("credentials", { email, password, redirect: false }).catch(
        () => undefined,
      );
      if (signedIn !== undefined && (signedIn.error === undefined || signedIn.error === null)) {
        releaseSignIn();
        leaving = true;
        window.location.assign("/login/continue?next=%2Fadmin");
        return;
      }
      setDone(true);
    } catch {
      setError("Your password was not saved. Check the signal and try again.");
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
      <Card title="You are set up" className="w-full">
        <p className="text-density text-ink">
          Your password is saved. Sign in with it and your email address.
        </p>
        <Link
          href="/login"
          className="mt-density inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
        >
          Go to sign in
        </Link>
      </Card>
    );
  }

  return (
    <Card title={reset ? "Choose a new password" : `Welcome, ${name}`} className="w-full">
      <form onSubmit={submit} className="flex flex-col gap-density" noValidate>
        <p className="text-sm text-muted">
          {reset
            ? "Your old password stops working once this is set, and so does this link. Nobody at the farm sees it."
            : "Choose a password. Nobody at the farm sees it, and this link stops working once it is set."}
        </p>

        <PasswordField
          label={reset ? "New password" : "Password"}
          value={password}
          onChange={setPassword}
          hint={`At least ${MINIMUM_PASSWORD_LENGTH} characters.`}
          error={error}
        />

        <Button type="submit" variant="primary" block busy={busy}>
          {busy ? "Saving…" : "Set my password"}
        </Button>
      </form>
    </Card>
  );
}
