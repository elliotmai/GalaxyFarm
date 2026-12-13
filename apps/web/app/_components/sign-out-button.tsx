"use client";

import { signOut } from "next-auth/react";

import { snapshotKeysIn } from "@/lib/open-snapshot";
import { forgetShells } from "@/lib/shell-routes";
import { holdSignIn } from "@/lib/sign-out-hold";
import { APP_SHELL_CACHE } from "@/lib/sw-contract";

/**
 * The saved pictures of the last few screens (`lib/open-snapshot.ts`) go with
 * the session. They are already keyed to the person, so nobody else would be
 * shown them; clearing them is so a signed-out phone keeps nothing of the farm.
 */
function forgetSnapshots(): void {
  try {
    for (const key of snapshotKeysIn(localStorage)) localStorage.removeItem(key);
  } catch {
    // Blocked storage has nothing in it to forget.
  }
}

/**
 * The owner's screens kept for offline (audit J1) go with the session as well:
 * they were drawn for the person signing out.
 */
async function forgetKeptShells(): Promise<void> {
  try {
    if ("caches" in window) await forgetShells(await caches.open(APP_SHELL_CACHE));
  } catch {
    // No cache storage: nothing was kept.
  }
}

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
      onClick={() => {
        forgetSnapshots();
        // Or the login page signs straight back in with Hive (lib/sign-out-hold.ts).
        holdSignIn();
        void forgetKeptShells().then(() => signOut({ redirectTo: "/login" }));
      }}
      className={
        className ??
        "inline-flex min-h-target items-center self-start text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
      }
    >
      Sign out
    </button>
  );
}
