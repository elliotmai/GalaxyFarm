import { Callout } from "@galaxy-farm/ui";

import { portalPage } from "@/app/(account)/account/_components/portal";
import { SignOutButton } from "@/app/_components/sign-out-button";
import { readProfile } from "@/lib/profile-store";

import { PasswordForm, ProfileForm } from "./profile-forms";

export const metadata = { title: "Profile" };
export const dynamic = "force-dynamic";

/**
 * The customer's own details (spec §5.7): their name and phone as the farm
 * sees them, the email they sign in with, a new password, and signing out.
 */
export default async function ProfilePage() {
  const { actor, view } = await portalPage("/account/profile");
  const profile = await readProfile(actor.id).catch(() => undefined);

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Profile</h1>
        <p className="text-density text-muted">How the farm knows you and reaches you.</p>
      </header>

      {profile === undefined ? (
        <Callout tone="danger" title="Could not load your details">
          Try again in a minute.
        </Callout>
      ) : (
        <>
          {view.state === "linked" && view.name !== undefined ? (
            <p className="text-density text-ink">
              Your cattle are listed under <strong>{view.name}</strong>.
            </p>
          ) : null}
          <ProfileForm name={profile.name} phone={profile.phone} email={profile.email} />
          <PasswordForm />
        </>
      )}

      <section aria-label="Sign out" className="flex flex-col gap-1 border-t border-rule pt-4">
        <p className="text-sm text-muted">Signed in as {profile?.email ?? "you"}.</p>
        <SignOutButton />
      </section>
    </>
  );
}
