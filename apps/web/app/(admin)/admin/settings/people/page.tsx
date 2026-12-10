import { redirect } from "next/navigation";

import { can } from "@galaxy-farm/core";

import {
  PeopleScreen,
  type PersonRow,
} from "@/app/(admin)/admin/settings/_components/people-screen";
import { SettingsFrame } from "@/app/(admin)/admin/settings/_components/settings-frame";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { listDeletedUsers, listUsers } from "@/lib/user-store";

export const metadata = { title: "Settings: People" };

/**
 * Settings › People (§4.3). `users` is read here, on the server, because it
 * carries password hashes and invitation tokens (see the Settings index).
 * Gated on `users.manage`: anybody else is sent back to the index, and the
 * actions behind the screen check the capability again.
 *
 * A database that cannot be reached is a missing list, not a broken page.
 */
export default async function SettingsPeoplePage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/settings/people");

  const now = new Date();
  if (!can(actor, "users.manage", now)) redirect("/admin/settings");

  let people: readonly PersonRow[] = [];
  let deleted: readonly PersonRow[] = [];
  let unavailable: string | undefined;
  try {
    [people, deleted] = await withDeadline(
      Promise.all([listUsers(actor.propertyId, now), listDeletedUsers(actor.propertyId, now)]),
      "the people list",
    );
  } catch (error) {
    // Logged, because a page that renders an apology and records nothing can
    // only be diagnosed by reproducing it.
    console.error("[settings:people]", error);
    unavailable =
      "Could not reach the database, so the list of people is not here. Everything else on this page is read from this device and is unaffected.";
  }

  return (
    <SettingsFrame title="People">
      <PeopleScreen
        propertyId={actor.propertyId}
        people={people}
        deleted={deleted}
        actorId={actor.id}
        {...(unavailable === undefined ? {} : { unavailable })}
      />
    </SettingsFrame>
  );
}
