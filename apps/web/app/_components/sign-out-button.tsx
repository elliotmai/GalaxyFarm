"use client";

import { signOut } from "next-auth/react";

/**
 * Signing out, for a person (never a paired screen, which unpairs instead).
 *
 * Sessions last for years, so without this the only way to change who is
 * signed in on a device was to clear the browser. Testing the portal as a
 * customer then left the owner's own phone stuck in the customer's view.
 */
export function SignOutButton({ className }: { readonly className?: string }) {
  return (
    <button
      type="button"
      onClick={() => void signOut({ redirectTo: "/login" })}
      className={
        className ??
        "inline-flex min-h-target items-center self-start text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
      }
    >
      Sign out
    </button>
  );
}
